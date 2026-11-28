import {handler, type IAssert} from '@feasibleone/blong';
import {USAGE, realmCommand} from '../../../bin/blongIntKustomizeCommand.ts';
import {latestMigrationJob} from '../../../lib/checks.ts';
import {identityEnsure} from '../../../lib/cluster.ts';
import {
    artifactSourceError,
    pageAnswer,
    privateKeyFields,
    serviceOffArguments,
    serviceOnArguments,
    servicesNamespaceFromNames,
    tokenAnswer,
    upgradeArguments,
    validationRefusal,
} from '../../../lib/rules.ts';
import {provisionUser} from '../../../lib/users.ts';
import {cycleOptions} from '../../../orchestrator/runbook/runbookMachinePrepare.ts';

/**
 * server/test/test/testScriptRules.ts — the decisions the k3d runbook makes, tested without a cluster.
 *
 * The runbook's assertions used to be `grep`, `awk` and `[[ ]]` inside a shell script, which made the
 * rules that matter most — the ones that decide whether a deployment is broken — the only ones nothing
 * could check without a cluster. They are functions now, and this is the half of their proof that runs
 * in a second: a Job's arguments, a login answer, an artifact source, a switch.
 *
 * Registered as the `test.script.rules` group (`integration.watch.test` in `index.ts`).
 */
export default handler(({lib: {group}}) => ({
    testScriptRules: ({name = 'script rules'}: {name?: string} = {}) =>
        group(name)([
            async function theMigrationStepRunsWhatItMust(assert: IAssert) {
                // The shape that shipped once lost the deployment's config because a positional followed
                // a flag, and the Job dialled `127.0.0.1:3306` while every pod beside it connected to
                // `db` (F-414, T-267). The positionals are the contract: the entry, `upgrade`, the
                // deployment's intents, and `release` last, because that is the name the rc files it
                // mounts are read by (T-268).
                assert.equal(
                    upgradeArguments(['./index.ts', 'upgrade', 'release']),
                    undefined,
                    'the entry, upgrade and release is what a migration Job runs',
                );
                assert.equal(
                    upgradeArguments(['./index.ts', 'upgrade', 'server', 'release']),
                    undefined,
                    'and the deployment intents sit between upgrade and release, in that order',
                );
                assert.match(
                    upgradeArguments([
                        './index.ts',
                        'upgrade',
                        'release',
                        '--db.port=3306',
                        'db',
                    ]) ?? '',
                    /after a flag/,
                    'while a positional after one is refused: the parser reads it as that flag value',
                );
                assert.match(
                    upgradeArguments(['./index.ts', 'release', 'upgrade']) ?? '',
                    /not the entry, upgrade and release/,
                    'and the order is part of the shape rather than a preference',
                );
            },

            async function aLoginAnswerIsJudgedByWhatItCarries(assert: IAssert) {
                // The one assertion that fails a run outright: the private signing key behind a
                // deployment mints tokens its gateway verifies, so a `d` in an answer hands the
                // deployment to every caller who can log in (T-274).
                assert.deepEqual(
                    privateKeyFields(JSON.stringify({result: {d: 'private', x: 'public'}})),
                    ['d'],
                    'a private member is named',
                );
                assert.deepEqual(
                    privateKeyFields(JSON.stringify({result: {keys: [{kty: 'EC', x: 'public'}]}})),
                    [],
                    'while the public half of a pair is not one',
                );
                assert.deepEqual(
                    privateKeyFields(JSON.stringify({result: {d: 5, p: 'prime'}})),
                    ['p'],
                    'and only a member a string holds counts as material',
                );
                // A body nobody can parse is decided by pattern rather than by parse: an answer that
                // cannot be read is not an answer that is clean.
                assert.deepEqual(
                    privateKeyFields('{"result":{"d":'),
                    ['<unparsed>'],
                    'an unreadable body that looks like a key is reported',
                );
                assert.deepEqual(
                    privateKeyFields('not json at all'),
                    [],
                    'and one that does not, is not',
                );
            },

            async function theRoundTripsReadAsTheyDid(assert: IAssert) {
                assert.equal(pageAnswer('<!doctype html><html>'), true, 'a page is a page');
                assert.equal(pageAnswer('<!DOCTYPE HTML>'), true, 'whatever case it arrives in');
                assert.equal(pageAnswer('{"error":"not found"}'), false, 'and an answer is not');
                assert.equal(
                    tokenAnswer('{"result":{"access_token":"x"}}'),
                    true,
                    'a token is a token',
                );
                assert.equal(
                    validationRefusal({
                        status: 400,
                        body: '{"error":{"type":"gateway.validationFailed","message":"isActive: must be boolean"}}',
                    }),
                    undefined,
                    'and a refusal is the 400 that names the type the model wanted (F-437)',
                );
                assert.match(
                    validationRefusal({
                        status: 500,
                        body: '{"error":{"message":"must be boolean"}}',
                    }) ?? '',
                    /answered 500/,
                    'an unhandled failure is not a refusal, however it is worded (@@D-957)',
                );
                assert.match(
                    validationRefusal({
                        status: 400,
                        body: '{"error":{"message":"must be boolean"}}',
                    }) ?? '',
                    /not typed as a validation failure/,
                    'and a 400 without the type is one a run cannot tell from another refusal',
                );
                assert.match(
                    validationRefusal({
                        status: 400,
                        body: '{"error":{"type":"gateway.validationFailed"}}',
                    }) ?? '',
                    /does not name the field's type/,
                    'while the field is what a person reads to fix the call',
                );
            },

            async function theRunRefusesWhatItCannotDo(assert: IAssert) {
                assert.match(
                    artifactSourceError({}) ?? '',
                    /ARTIFACT_URL .* or ARTIFACT_PATH/,
                    'a run with no artifact to deploy is refused before anything is created',
                );
                assert.equal(
                    artifactSourceError({artifactUrl: 'https://…/suite.zip'}),
                    undefined,
                    'and one that names either is not',
                );
                assert.equal(
                    artifactSourceError({artifactPath: '/tmp/shop-suite'}),
                    undefined,
                    'including the local path a run without egress uses',
                );
                assert.deepEqual(
                    serviceOffArguments('mysql'),
                    ['--kustomize.deploy.services.mysql=false'],
                    'the switch a deployment runs its own database with is one spelling',
                );
                assert.deepEqual(
                    serviceOffArguments(undefined),
                    [],
                    'and none when nothing is switched',
                );
                // And the other direction, which needs a state to switch off: the tenant's own database,
                // with the databases the `k8s` plan cannot read off the block that dials it, and the
                // credentials a generated one needs (`@@T-277` `@@D-509`).
                assert.deepEqual(
                    serviceOnArguments('mysql', ['blong-integration', 'second']),
                    [
                        '--kustomize.deploy.services.mysql.credentials.generate=true',
                        '--kustomize.deploy.services.mysql.databases=blong-integration',
                        '--kustomize.deploy.services.mysql.databases=second',
                    ],
                    'one flag per database, because a repeated flag is the only list a command line has',
                );
                assert.deepEqual(
                    serviceOnArguments(undefined, ['ignored']),
                    [],
                    'and none when nothing is brought',
                );
            },

            async function theLatestMigrationJobIsTheOneWaitedFor(assert: IAssert) {
                // A namespace keeps the failed attempts beside the one that worked, and the first
                // `migrate` match is the oldest: a run waited ten minutes on a Job that had already
                // failed while its own attempt was Complete.
                assert.equal(
                    latestMigrationJob([
                        {
                            metadata: {
                                name: 'sport-migrate-0.1.0-old',
                                creationTimestamp: '2026-01-01T00:00:00Z',
                            },
                        },
                        {
                            metadata: {
                                name: 'sport-migrate-0.1.0-new',
                                creationTimestamp: '2026-01-02T00:00:00Z',
                            },
                        },
                    ]),
                    'job.batch/sport-migrate-0.1.0-new',
                    'the newest attempt is the one a run waits on',
                );
                assert.equal(latestMigrationJob([]), undefined, 'and no Job is no Job');
            },

            async function theSuiteScenarioAndArtifactNameAreParameters(assert: IAssert) {
                // A realm other than blong-suite deploys its own scenario and names its own artifact;
                // the defaults keep the suite's path unchanged (D-641).
                const defaults = cycleOptions({});
                assert.equal(defaults.suiteScenario, 'suite', 'the suite scenario keeps its name');
                assert.equal(defaults.artifactName, 'suite.zip', 'and so does its artifact');
                const sport = cycleOptions({SUITE_SCENARIO: 'sport', ARTIFACT_NAME: 'sport.zip'});
                assert.equal(sport.suiteScenario, 'sport', 'a realm names its own scenario');
                assert.equal(sport.artifactName, 'sport.zip', 'and its own artifact');
                assert.match(USAGE, /--suite-scenario=NAME/, 'the scenario flag is documented');
                assert.match(USAGE, /--artifact-name=NAME/, 'and so is the artifact flag');
                const command = realmCommand({
                    positionals: ['machine', 'prepare'],
                    argv: {'suite-scenario': 'sport', 'artifact-name': 'sport.zip'},
                } as never);
                assert.deepEqual(
                    command?.params,
                    {suiteScenario: 'sport', artifactName: 'sport.zip'},
                    'and both reach the handler as params',
                );
            },

            async function aLoginWithNoDatabaseIsRefused(assert: IAssert) {
                // The login lives in a database, and a connection that names none leaves the
                // choice to `blong-dev user add`, which derives a *dev* name from the suite and the
                // local account — in a CI runner, `blong-suite-runner`, which the server refused.
                // The step asks for the missing answer instead of guessing, and it does that before
                // it touches the tool, so the refusal costs nothing (F-863).
                await assert.rejects(
                    provisionUser({namespace: 'shop', database: {port: 1}}, {
                        log: () => undefined,
                        say: () => undefined,
                        warn: () => undefined,
                        run: async () => {
                            throw new Error('the tool was reached before the check');
                        },
                        capture: async () => '',
                    } as never),
                    /names no database[\s\S]*database/,
                    'a connection with no database is named, not guessed',
                );
            },

            async function aTreeWithNoIdentityInTheNamespaceIsRefused(assert: IAssert) {
                // The `ServiceAccount` a tree's pods run as is the tenant's, written by the draft
                // rather than by a pass (`@@D-1045`), so a tree applied against a namespace whose
                // draft never ran produces pods refused for an identity nobody wrote — and the
                // runbook waits on them. The step asks first, and its answer names the command.
                const absent = {
                    log: () => undefined,
                    say: () => undefined,
                    warn: () => undefined,
                    run: async () => undefined,
                    capture: async () => '',
                } as never;
                await assert.rejects(
                    identityEnsure({namespace: 'shop'}, absent),
                    /no ServiceAccount blong[\s\S]*provision apply/,
                    'the missing identity is named, and so is what writes it',
                );
                const lines: string[] = [];
                await identityEnsure({namespace: 'shop'}, {
                    log: (message: string) => lines.push(message),
                    say: () => undefined,
                    warn: () => undefined,
                    run: async () => undefined,
                    capture: async () => 'serviceaccount/blong\n',
                } as never);
                assert.equal(
                    lines.join(''),
                    'identity: shop/blong',
                    'and a namespace that has it says so, once',
                );
            },

            async function theServicesNamespaceIsReadOffTheTree(assert: IAssert) {
                assert.equal(
                    servicesNamespaceFromNames(
                        ['blong-services.yaml', 'blong-suite.yaml', 'kustomization.yaml'],
                        'blong-suite',
                    ),
                    'blong-services',
                    'where the generated workloads went, rather than where the suite runs',
                );
                assert.equal(
                    servicesNamespaceFromNames(['kustomization.yaml'], 'blong-suite'),
                    undefined,
                    'and nothing at all when the tree brings no service',
                );
            },
        ]),
}));
