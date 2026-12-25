import {test} from 'tap';

import {generateSchemaSource} from './schemaGen.ts';
import Watch from './Watch.ts';

function memoryFiles(files: Record<string, string>) {
    return (filename: string): string | undefined => files[filename];
}

test('local interfaces and aliases resolve into concrete schemas', async t => {
    const source = `
import {handler} from '@feasibleone/blong';
import {type IMeta} from '@feasibleone/blong/types';

interface IMessage {
    title: string;
    count?: number | null;
}
type Status = 'new' | 'done';

/** @description "Handles a message" */
type Handler = (params: IMessage & {status: Status}) => Promise<{ok: boolean}>;

export default handler(() => () => ({}));
`;
    const output = await generateSchemaSource(
        [{filename: '/realm/eip/demoMessageHandle.ts', name: 'demoMessageHandle'}],
        {readFile: memoryFiles({'/realm/eip/demoMessageHandle.ts': source})},
    );
    t.ok(output, 'schema file generated');
    t.match(output!, /const IMessage = Type\.Object/);
    t.match(output!, /Type\.Optional\(Type\.Union\(\[Type\.Number\(\), Type\.Null\(\)\]\)\)/);
    t.match(output!, /Type\.Union\(\[Type\.Literal\('new'\), Type\.Literal\('done'\)\]\)/);
    t.match(output!, /const demoMessageHandle = Type\.Function/);
    t.match(output!, /description: 'Handles a message'/);
    t.match(output!, /Parameters<demoMessageHandle>\[0\]/);
    t.notMatch(output!, /key: string/);
    t.end();
});

test('sibling imported type declarations resolve recursively', async t => {
    const files: Record<string, string> = {
        '/realm/eip/types.ts': "import type {ICode} from './code.ts';\nexport interface IItem { code: ICode; label?: string }",
        '/realm/eip/code.ts': 'export type ICode = "a" | "b";',
        '/realm/eip/demoItemGet.ts': `import type {IItem} from './types.ts';
/** @description "Get an item" */
type Handler = (params: {item: IItem}) => Promise<IItem>;
`,
    };
    const output = await generateSchemaSource(
        [{filename: '/realm/eip/demoItemGet.ts', name: 'demoItemGet'}],
        {readFile: memoryFiles(files)},
    );
    t.ok(output);
    t.match(output!, /const IItem = Type\.Object/);
    t.match(output!, /const ICode = Type\.Union/);
    t.match(output!, /label: Type\.Optional\(Type\.String\(\)\)/);
    t.end();
});

test('duplicate local type names are scoped per handler', async t => {
    const files: Record<string, string> = {
        '/realm/eip/one.ts': `interface Props { one: string }
type Handler = (params: Props) => Promise<{ok: boolean}>;`,
        '/realm/eip/two.ts': `interface Props { two: number }
type Handler = (params: Props) => Promise<{ok: boolean}>;`,
    };
    const output = await generateSchemaSource(
        [
            {filename: '/realm/eip/one.ts', name: 'oneHandler'},
            {filename: '/realm/eip/two.ts', name: 'twoHandler'},
        ],
        {readFile: memoryFiles(files)},
    );
    t.ok(output);
    t.match(output!, /const oneHandlerProps = Type\.Object/);
    t.match(output!, /const twoHandlerProps = Type\.Object/);
    t.notMatch(output!, /const Props =/);
    t.match(output!, /const oneHandler = Type\.Function[\s\S]*?oneHandlerProps/);
    t.match(output!, /const twoHandler = Type\.Function[\s\S]*?twoHandlerProps/);
    t.end();
});

test('bare unknown in a handler type is rejected with the handler and type named', async t => {
    const files = {
        '/realm/eip/demoBadHandle.ts': `interface Props { value: unknown }
type Handler = (params: Props) => Promise<{ok: boolean}>;`,
    };
    await t.rejects(
        generateSchemaSource(
            [{filename: '/realm/eip/demoBadHandle.ts', name: 'demoBadHandle'}],
            {readFile: memoryFiles(files)},
        ),
        /Handler 'demoBadHandle' uses unsupported 'unknown' in type 'Props'/,
        'names the handler and type',
    );
    t.end();
});

test('unresolved references fail loudly naming the handler and type', async t => {
    const files = {
        '/realm/eip/demoMissingHandle.ts': `type Handler = (params: {value: MissingType}) => Promise<{ok: boolean}>;`,
    };
    await t.rejects(
        generateSchemaSource(
            [{filename: '/realm/eip/demoMissingHandle.ts', name: 'demoMissingHandle'}],
            {readFile: memoryFiles(files)},
        ),
        /Handler 'demoMissingHandle' references unresolved type 'MissingType' in type 'Handler'/,
        'names the handler and unknown type',
    );
    t.end();
});

test('Watch._generate writes the generated schema file through the platform', async t => {
    const source = `/** @description "Ping" */
type Handler = (params: {value: string}) => Promise<{ok: boolean}>;`;
    const reads = new Map([['/tmp/realm/eip/ping.ts', source]]);
    const writes: Array<{filename: string; content: string}> = [];
    const platform = {
        readFileSync: (filename: string) => {
            const found = reads.get(filename);
            if (found === undefined) throw new Error(`missing ${filename}`);
            return Buffer.from(found);
        },
        writeFileSync: (filename: string, content: string) => {
            writes.push({filename, content});
        },
        join: (...paths: string[]) => paths.join('/'),
    };
    const log = {
        logger: () => ({info() {}, error() {}, warn() {}, debug() {}}),
    };
    const watch = new Watch(
        {enabled: false, test: '', ignored: [], configs: [], logLevel: 'debug'},
        {
            error: {register: () => () => undefined},
            log,
            port: () => undefined,
            apiSchema: {},
            objectSchema: {},
            platform,
        } as never,
    );
    await (
        watch as unknown as {
            _generate: (
                files: Array<{filename: string; name: string}>,
                dir: string,
            ) => Promise<void>;
        }
    )._generate([{filename: '/tmp/realm/eip/ping.ts', name: 'ping'}], '/tmp/realm/eip');
    t.equal(writes.length, 1, 'one schema file written');
    t.equal(writes[0]?.filename, '/tmp/realm/eip/~.schema.ts');
    t.match(writes[0]?.content ?? '', /const ping = Type\.Function/);
    t.match(writes[0]?.content ?? '', /ping\(params: Parameters<ping>\[0\]/);
    t.end();
});

test('undefined in a union maps to null so the generated schema is valid JSON Schema', async t => {
    const source = `type Handler = (params: {value: string}) => Promise<string | undefined>;`;
    const output = await generateSchemaSource(
        [{filename: '/realm/eip/optional.ts', name: 'optionalHandler'}],
        {readFile: memoryFiles({'/realm/eip/optional.ts': source})},
    );
    t.ok(output, 'schema generated');
    t.match(output!, /Type\.Union\(\[Type\.String\(\), Type\.Null\(\)\]\)/);
    t.notMatch(output!, /Type\.Undefined\(\)/, 'no invalid JSON Schema undefined type');
    t.end();
});
