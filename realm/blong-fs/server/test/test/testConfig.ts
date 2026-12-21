import {handler} from '@feasibleone/blong';
import type {IAssert} from '@feasibleone/blong';
import {hostname} from 'node:os';

import {FS_DEFAULTS, fsConfigIssues, fsSettings, fsValidateSettings} from '../../../fs/fsConfig.ts';
import fsFsShellDefinition from '../../../orchestrator/fs/fsFsShell.ts';
import fsFsStatDefinition from '../../../orchestrator/fs/fsFsStat.ts';

const typedErrors = (): Record<string, (options?: {params?: Record<string, unknown>}) => Error> =>
    new Proxy(
        {},
        {
            get:
                (_target, name: string) =>
                (options?: {params?: Record<string, unknown>}) => {
                    const error = new Error(
                        `${String(name)} ${JSON.stringify(options?.params ?? {})}`,
                    ) as Error & {type?: string};
                    error.type = String(name);
                    return error;
                },
        },
    );

const handlerProxy = new Proxy(
    {},
    {
        get: () => () => {
            throw new Error('an injected handler must not be reached while the realm is disabled');
        },
    },
);

export default handler(({lib: {group}}) => ({
    testConfig: () =>
        group('config')([
            async function defaultsAreAccepted(assert: IAssert) {
                assert.deepEqual(fsConfigIssues(FS_DEFAULTS), [], 'the defaults are valid');
                assert.equal(fsSettings().enabled, false, 'the realm is disabled by default');
                assert.equal(fsSettings().shell.enabled, false, 'shell is disabled by default');
                assert.ok(fsSettings().roots['suite'], 'the suite root has a default');
                assert.ok(fsSettings().roots['gogo'], 'the gogo root has a default');
            },

            async function readsGroupAndPortBlocks(assert: IAssert) {
                const shaped = fsSettings(
                    {
                        roots: {suite: '/tmp/group', gogo: '/tmp/gogo'},
                        shell: {enabled: true},
                    },
                    {enabled: true, roots: {suite: '/tmp/port'}},
                );
                assert.equal(shaped.enabled, true, 'the port block enables the realm');
                assert.equal(shaped.roots.suite, '/tmp/port', 'the port root wins over the group root');
                assert.equal(shaped.roots.gogo, '/tmp/gogo', 'the group root remains');
                assert.equal(shaped.shell.enabled, true, 'shell comes from the group block');
            },

            async function invalidSettingsAreReported(assert: IAssert) {
                const base = fsSettings();
                const issues = (override: Record<string, unknown>) =>
                    fsConfigIssues({...base, ...override} as never);
                assert.match(
                    issues({roots: {}}).join(' '),
                    /at least one named root/,
                    'an empty roots map is refused',
                );
                assert.match(
                    issues({roots: {'../suite': '/tmp/suite'}}).join(' '),
                    /root alias/,
                    'an alias with traversal is refused',
                );
                assert.match(
                    issues({roots: {'a/b': '/tmp/suite'}}).join(' '),
                    /root alias/,
                    'an alias with a separator is refused',
                );
                assert.match(
                    issues({roots: {suite: 'relative/path'}}).join(' '),
                    /absolute directory/,
                    'a relative root path is refused',
                );
                assert.match(
                    issues({maxFileSize: 0}).join(' '),
                    /maxFileSize/,
                    'a zero file size is refused',
                );
                assert.match(
                    issues({gatewayPort: 70000}).join(' '),
                    /gatewayPort/,
                    'an impossible port is refused',
                );
                assert.match(
                    issues({shell: {enabled: true, timeoutMs: 0, maxOutputBytes: 10}}).join(' '),
                    /timeoutMs/,
                    'a zero timeout is refused',
                );
                assert.throws(
                    () => fsValidateSettings({...base, roots: {}}),
                    /fs configuration is invalid/,
                    'the validator throws with the issue list',
                );
            },

            async function disabledRealmRefuses(assert: IAssert) {
                const factory = fsFsStatDefinition as unknown as (api: unknown) => Record<
                    string,
                    (params: object, $meta: object) => Promise<unknown>
                >;
                const methods = factory({
                    errors: typedErrors(),
                    config: {},
                    handler: handlerProxy,
                    lib: handlerProxy,
                    schema: {},
                    utBus: {},
                    apiSchema: {},
                });
                let refused: unknown;
                try {
                    await methods['fsFsStat'].call(
                        {config: {enabled: false}},
                        {pod: 'me', '*': 'suite/a'},
                        {},
                    );
                } catch (error) {
                    refused = error;
                }
                assert.equal(
                    (refused as {type?: string})?.type,
                    'fs.notAvailable',
                    'the orchestrator throws a typed not-available error',
                );
            },

            async function shellDisabledAndMissingGrantAreRefused(assert: IAssert) {
                const factory = fsFsShellDefinition as unknown as (api: unknown) => Record<
                    string,
                    (params: object, $meta: object) => Promise<unknown>
                >;
                const methods = factory({
                    errors: typedErrors(),
                    config: {},
                    handler: handlerProxy,
                    lib: handlerProxy,
                    schema: {},
                    utBus: {},
                    apiSchema: {},
                });
                const params = {pod: hostname(), root: 'suite', command: 'true'};
                const disabled = async (portConfig: Record<string, unknown>, meta: object) => {
                    try {
                        await methods['fsFsShell'].call({config: portConfig}, params, meta);
                    } catch (error) {
                        return (error as {type?: string})?.type;
                    }
                    return undefined;
                };
                assert.equal(
                    await disabled(
                        {
                            enabled: true,
                            roots: {suite: '/tmp'},
                            shell: {enabled: false, timeoutMs: 1000, maxOutputBytes: 1024},
                        },
                        {},
                    ),
                    'fs.shellDisabled',
                    'shell disabled in the config is refused',
                );
                assert.equal(
                    await disabled(
                        {
                            enabled: true,
                            roots: {suite: '/tmp'},
                            shell: {enabled: true, timeoutMs: 1000, maxOutputBytes: 1024},
                        },
                        {auth: {actions: []}},
                    ),
                    'fs.shellDenied',
                    'a caller without the shell action is refused',
                );
            },
        ]),
}));
