/**
 * The per-group config an adapter was given, kept in attach order (`@@D-1177`).
 *
 * A schema sync reads this map to learn which realm declared a table key and where the realm sits in
 * the suite's children order, so the map has to keep the order the groups attached in — a re-attach
 * must not move an existing group and a non-adapter attach must record nothing.
 */
import t from 'tap';
import Registry from './Registry.ts';

const components = {
    log: {logger: () => ({info() {}, error() {}, warn() {}, debug() {}})},
    error: {register: () => () => undefined},
    rpcServer: {},
    remote: {remote: () => ({})},
    gateway: {},
    local: {},
    resolution: {},
    watch: {},
    apiSchema: {},
    platform: {context: {}, timing: () => undefined},
};

const group = (tables: Record<string, number>) =>
    async ({local}: {local: Record<string, unknown>}) => {
        local.config = {schema: {tables}};
    };

const attach = async (registry: Registry, port: object, adapter = true) => {
    const target = {imported: {}, config: {}};
    const handler = (
        registry as unknown as {
            _attachHandlers(port: object): (
                target: object,
                patterns: RegExp,
                adapter?: boolean,
            ) => Promise<unknown>;
        }
    )._attachHandlers(port);
    await handler(target, /\.db$/, adapter);
    return target;
};

t.test('the contributions keep the groups in attach order', async t => {
    const registry = new Registry({}, components as never);
    registry.methods.set('sport.db', [group({'sport.athlete': 371})] as never);
    registry.methods.set('party.db', [group({'party.person': 360})] as never);
    const port = {config: {}};
    const target = await attach(registry, port);
    const contributions = registry.configContributions(port);
    t.same(Array.from(contributions?.keys() ?? []), ['sport.db', 'party.db'], 'in order');
    t.same(
        (contributions?.get('sport.db') as {schema: {tables: object}})?.schema.tables,
        {'sport.athlete': 371},
        'each group keeps the config it contributed',
    );
    t.same(
        (target.config as Record<string, unknown>).schema,
        {tables: {'sport.athlete': 371, 'party.person': 360}},
        'and the merged config is unchanged',
    );
    t.end();
});

t.test('procedurePaths are unioned from the adapter and every group', async t => {
    const registry = new Registry({}, components as never);
    const withPaths = (paths: string[]) =>
        async ({local}: {local: Record<string, unknown>}) => {
            local.config = {schema: {procedurePaths: paths}};
        };
    registry.methods.set('core.db', [withPaths(['core/schema'])] as never);
    registry.methods.set('sport.db', [withPaths(['sport/schema'])] as never);
    const target = {imported: {}, config: {schema: {procedurePaths: ['adapter/schema']}}};
    const handler = (
        registry as unknown as {
            _attachHandlers(port: object): (
                target: object,
                patterns: RegExp,
                adapter?: boolean,
            ) => Promise<unknown>;
        }
    )._attachHandlers({config: {}});
    await handler(target, /\.db$/, true);
    t.same(
        (target.config as {schema: {procedurePaths: string[]}}).schema.procedurePaths,
        ['adapter/schema', 'core/schema', 'sport/schema'],
        'every declared schema folder is kept',
    );
    t.end();
});

t.test('a non-adapter attach records nothing', async t => {
    const registry = new Registry({}, components as never);
    registry.methods.set('sport.db', [group({'sport.athlete': 371})] as never);
    const port = {config: {}};
    await attach(registry, port, false);
    t.equal(registry.configContributions(port), undefined, 'an orchestrator has no schema');
    t.end();
});

t.test('re-attaching a group keeps its position', async t => {
    const registry = new Registry({}, components as never);
    registry.methods.set('sport.db', [group({'sport.athlete': 371})] as never);
    registry.methods.set('party.db', [group({'party.person': 360})] as never);
    const port = {config: {}};
    await attach(registry, port);
    await attach(registry, port);
    t.same(
        Array.from(registry.configContributions(port)?.keys() ?? []),
        ['sport.db', 'party.db'],
        'the second attach does not move either group',
    );
    t.end();
});
