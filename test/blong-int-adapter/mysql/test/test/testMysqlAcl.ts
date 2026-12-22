import {handler, type IAssert} from '@feasibleone/blong';

type StepMeta = {$meta: Record<string, unknown>};

export default handler(({lib: {group}, handler: {sqlAclProbe}}) => ({
    testMysqlAcl: ({name = 'mysql ACL predicates'}: {name?: string} = {}) =>
        group(name)([
            async function setup(assert: IAssert, {$meta}: StepMeta) {
                const result = (await sqlAclProbe({action: 'setup'}, $meta)) as {
                    actorId: string;
                    targetOneId: string;
                };
                assert.ok(result?.actorId, 'ACL setup created the actor and target rows');
                return result;
            },
            async function check(assert: IAssert, {$meta, setup}: StepMeta & {setup: Promise<unknown>}) {
                await setup;
                const result = (await sqlAclProbe({action: 'check'}, $meta)) as {
                    allowed: {guarded: boolean; allowed: boolean};
                    denied: {guarded: boolean; allowed: boolean};
                    unknown: {guarded: boolean; allowed: boolean};
                };
                assert.equal(result.allowed.guarded, true, 'guarded table is reported as guarded');
                assert.equal(result.allowed.allowed, true, 'explicit allow grants the record');
                assert.equal(result.denied.guarded, true, 'deny target is guarded');
                assert.equal(result.denied.allowed, false, 'explicit deny refuses the record');
                assert.equal(result.unknown.allowed, false, 'unknown principal is denied');
            },
            async function filter(assert: IAssert, {$meta, check}: StepMeta & {check: Promise<unknown>}) {
                await check;
                const result = (await sqlAclProbe({action: 'filter'}, $meta)) as {
                    rows: string[];
                    sql?: string;
                };
                assert.ok(result.sql, 'aclFilter returns a correlated predicate');
                assert.deepEqual(result.rows, ['allowed'], 'filter keeps only allowed rows');
            },
        ]),
}));
