/**
 * The `blong-dev` commands, documented once for all three help levels.
 *
 * A summary is what the command list shows, the description is what the command's own
 * `--help` shows, and a verb carries its own usage, options and examples. Keep the
 * summaries to one line: they are a menu, and the detail belongs one level down.
 */

import type {IHelpCommand} from './types.ts';

export const COMMANDS: readonly IHelpCommand[] = [
    {
        name: 'lint',
        summary: 'Type-check, spell-check and lint the current package',
        description:
            "Runs tsc, cspell, eslint and markdownlint with blong-dev's own copies, so it works " +
            'from any package without that package declaring them. Named files narrow the spell ' +
            'and lint work; the type check still covers the package, because a file cannot be ' +
            'type-checked in isolation. `--fix` is the repair every other command here calls: ' +
            'prettier, then `markdownlint --fix`, then prettier again — the order that leaves a ' +
            'markdown file wrapped at the configured width and its tables aligned, which is what ' +
            'the editor does on save.',
        usage: 'blong-dev lint [files...] [--files <a,b>] [--fix]',
        options: [
            {
                flag: '--files <a,b>',
                description: 'comma-separated paths, instead of bare positionals',
            },
            {
                flag: '--fix',
                description:
                    'repair what prettier, eslint and markdownlint can — run it instead of ' +
                    'editing a wrapped paragraph or a table by hand',
            },
        ],
        examples: [
            'blong-dev lint --files $(git diff --name-only)',
            'blong-dev lint --fix --files docs/blong/docs/patterns/blob.md',
        ],
    },
    {
        name: 'lint-staged',
        summary: 'Lint the staged files, per package',
        description:
            'Applies `lint` to every package the staged files belong to, which is what the ' +
            'pre-commit hook runs and the same gate CI applies.',
        usage: 'blong-dev lint-staged',
    },
    {
        name: 'test',
        summary: "Run the package's tap tests and write its report",
        description:
            'Runs tap in the current package, keeps the full TAP stream in `.ci-report/tests.tap`, ' +
            'writes the `.ci-report/report.json` contract that `ci-report` aggregates, and prints ' +
            'only a compact failure view so the log stays readable. `--reporter` hands stdio back ' +
            'to tap and bypasses all of that.',
        usage: 'blong-dev test [globs...] [--timeout <seconds>] [--reporter <name>]',
        options: [
            {
                flag: '--timeout <seconds>',
                description: 'per-test budget handed to tap (default 240)',
            },
            {
                flag: '--reporter <name>',
                description: "one of tap's own reporters, instead of the compact view",
            },
        ],
        examples: ['blong-dev test "src/ci/*.test.ts"'],
    },
    {
        name: 'report',
        summary: 'Convert vitest or jest results into the CI report',
        description:
            'Lets a package whose tests are not driven by tap contribute the same machine-readable ' +
            'slice to `ci-report`. The exit code stays with the test runner: this command only ' +
            'reports.',
        helpOnBare: true,
        verbs: [
            {
                name: 'vitest',
                summary: 'Convert vitest JSON into .ci-report/',
                usage: 'blong-dev report vitest [--input <file>]',
                description:
                    "Reads the JSON vitest writes for its coverage run and writes this package's " +
                    'report slice from it.',
                options: [{flag: '--input <file>', description: 'default: coverage/vitest.json'}],
            },
            {
                name: 'jest',
                summary: 'Convert jest --json output into .ci-report/',
                usage: 'blong-dev report jest [--input <file>] [--runner <name>] [--status <code>]',
                description:
                    "For a leg that is jest underneath without being the package's only runner — " +
                    'the Storybook test runner beside tap. `--runner` names the slice, so the leg ' +
                    'reports under its own name and replaces only that slice.',
                options: [
                    {flag: '--input <file>', description: 'default: .ci-report/jest.json'},
                    {flag: '--runner <name>', description: 'the slice name, e.g. storybook'},
                    {flag: '--status <code>', description: "the leg's own exit code"},
                ],
                examples: [
                    'blong-dev report jest --input .ci-report/storybook.json --runner storybook',
                ],
            },
        ],
    },
    {
        name: 'ci-report',
        summary: "Aggregate every package's report into one file",
        description:
            'Merges the `.ci-report/` slice every package wrote into the run report, the failures ' +
            'bundle, the metrics document and a discussion bundle. It is the writer; `ci` reads ' +
            'the result back.',
        usage: 'blong-dev ci-report [--out <dir>] [--baseline <file>] [--base-history <file>]',
        options: [
            {
                flag: '--out <dir>',
                description: 'where the aggregate lands (default: the repository report-data)',
            },
            {flag: '--baseline <file>', description: 'a previous report to compare against'},
            {
                flag: '--base-history <file>',
                description: 'the trend history to seed the package pages from',
            },
        ],
    },
    {
        name: 'ci',
        summary: 'Explain a CI run: what failed, and why',
        description:
            "Merges the run's failure bundle, the job log's operation summary and, with `--full`, " +
            'the reports artifact — the three witnesses to a red run — into one verdict. It stays ' +
            'read-only and hypothesis-shaped: a verdict names the numbers it rests on, and a ' +
            'failure nothing explains is reported as `unknown`. With no target it diagnoses the ' +
            'release-please pull request and says which run it chose and what it passed over. ' +
            '`ci e2e` diagnoses a `Kustomize E2E` run instead, reading its diagnostics artifact ' +
            "before the failed step's log.",
        verbs: [
            {
                name: 'failures',
                summary: 'Explain the failures of one run',
                usage:
                    'blong-dev ci failures [--pr <n> | --run <n|id|url> | --sha <sha> | --branch <name>]\n' +
                    '                       [--repo <owner/name>] [--workflow <name>] [--site <url>]\n' +
                    '                       [--full] [--json] [--write] [--strict]',
                description:
                    'The default verb. `--full` reads the reasons out of the reports artifact — ' +
                    'the raw TAP stream a timeout is only readable from; `--write` stamps ' +
                    '`ci-diagnosis.md`; `--strict` exits non-zero when anything needs attention.',
                options: [
                    {
                        flag: '--pr <n>',
                        description: 'diagnose the newest completed run of a pull request',
                    },
                    {
                        flag: '--run <n|id|url>',
                        description:
                            'diagnose one run by number, by the id a GitHub run URL ends in, or by that URL',
                    },
                    {flag: '--sha <sha>', description: 'the newest run of a commit'},
                    {flag: '--branch <name>', description: 'the newest run of a branch'},
                    {
                        flag: '--repo <owner/name>',
                        description: 'another repository (default: the origin)',
                    },
                    {flag: '--workflow <name>', description: 'another workflow file'},
                    {flag: '--site <url>', description: 'where the published reports are served'},
                    {flag: '--full', description: 'read the reasons out of the reports artifact'},
                    {
                        flag: '--json',
                        description: 'print the machine document instead of the prose',
                    },
                    {flag: '--write', description: 'stamp ci-diagnosis.md with the same answer'},
                    {
                        flag: '--strict',
                        description: 'exit non-zero when the diagnosis needs attention',
                    },
                ],
                examples: [
                    'blong-dev ci failures',
                    'blong-dev ci failures --pr 200',
                    'blong-dev ci failures --run 622 --full',
                ],
            },
            {
                name: 'runs',
                summary: 'List recent runs and what failed in each',
                usage: 'blong-dev ci runs [--limit <n>] [--repo <owner/name>]',
                options: [{flag: '--limit <n>', description: 'how many runs to list'}],
            },
            {
                name: 'history',
                summary: "One package's verdict and test time, run by run",
                usage: 'blong-dev ci history <package...> [--limit <n>]',
                description:
                    'The comparison that separates a regression from a runner that was slow: the ' +
                    'same package across the runs that published it.',
                examples: ['blong-dev ci history blong-cli blong-kukum --limit 10'],
            },
            {
                name: 'e2e',
                summary: 'Explain a Kustomize E2E run, artifact first and step log second',
                usage:
                    'blong-dev ci e2e [--pr <n> | --run <n|id|url> | --sha <sha> | --branch <name>]\n' +
                    '                 [--repo <owner/name>] [--no-artifact] [--json] [--write]',
                description:
                    'Reads the run\'s `kustomize-diagnostics` artifact first — the CR, pods, Jobs ' +
                    'and operator log carry the reason — and prints the failed step\'s own tail ' +
                    'after it. Defaults to the newest completed `Kustomize E2E` run; `--write` ' +
                    'stamps `ci-e2e-diagnosis.md`.',
                options: [
                    {
                        flag: '--pr <n>',
                        description: 'diagnose the newest completed run of a pull request',
                    },
                    {
                        flag: '--run <n|id|url>',
                        description:
                            'diagnose one run by number, by the id a GitHub run URL ends in, or by that URL',
                    },
                    {flag: '--sha <sha>', description: 'the newest run of a commit'},
                    {flag: '--branch <name>', description: 'the newest run of a branch'},
                    {
                        flag: '--repo <owner/name>',
                        description: 'another repository (default: the origin)',
                    },
                    {
                        flag: '--no-artifact',
                        description: 'read the failed step\'s log alone, e.g. when the artifact expired',
                    },
                    {
                        flag: '--json',
                        description: 'print the machine document instead of the prose',
                    },
                    {
                        flag: '--write',
                        description: 'stamp ci-e2e-diagnosis.md with the same answer',
                    },
                ],
                examples: [
                    'blong-dev ci e2e',
                    'blong-dev ci e2e --run 1234',
                    'blong-dev ci e2e --run 1234 --json',
                ],
            },
        ],
    },
    {
        name: 'playwright',
        summary: 'Run the Playwright suite and build its reports',
        description:
            'Runs the browser suite and then assembles what a run publishes: a single-file Allure ' +
            'report under `.ci-report/publish/`, the `.ci-report/` contract for `ci-report`, and ' +
            "the package's Allure trend history. `--coverage` collects server-side V8 coverage " +
            'from the web servers Playwright starts.',
        usage: 'blong-dev playwright [playwright args...] [--coverage]',
        options: [
            {
                flag: '--coverage',
                description: 'collect V8 coverage and run the c8 report afterwards',
            },
            {
                flag: '<anything else>',
                description: 'passed through to Playwright, e.g. --update-snapshots',
            },
        ],
        examples: ['blong-dev playwright', 'blong-dev playwright --coverage'],
    },
    {
        name: 'browsers',
        summary: 'Install the browsers this package launches',
        description:
            'For the legs that do not run through `blong-dev playwright` — the Storybook test ' +
            'runner, whose Playwright is resolved by `@storybook/test-runner` rather than by the ' +
            'test script. Idempotent and silent when the browser is already cached, so a package ' +
            'script may prefix it unconditionally.',
        usage: 'blong-dev browsers [--with-deps]',
        options: [{flag: '--with-deps', description: 'also install the OS libraries (needs root)'}],
    },
    {
        name: 'proxy',
        summary: 'Plain JSON in front of the MLE RPC endpoint',
        description:
            'Sits between plain HTTP and the encrypted RPC endpoint: it performs the MLE ' +
            'handshake and, unless `--no-login`, logs in on startup, then forwards each request ' +
            'encrypted and returns the decrypted result. The method comes from the path ' +
            '(`/rpc/gateway/bundle/find`) or from a dotted `method` in the body.',
        usage:
            'blong-dev proxy [--server <alias>] [--port 8099] [--target <url>]\n' +
            '                  [--username <user>] [--password <secret>] [--no-login]',
        options: [
            {flag: '--server <alias>', description: 'a server named in .blong_callrc'},
            {flag: '--port <n>', description: 'the port the proxy listens on (default 8099)'},
            {flag: '--target <url>', description: 'the gateway to front, overriding the file'},
            {flag: '--username <user>', description: 'login name (falls back to $MLE_USERNAME)'},
            {
                flag: '--password <secret>',
                description: 'login secret (falls back to $MLE_PASSWORD)',
            },
            {
                flag: '--no-login',
                description: 'skip the startup login; login methods travel through the proxy',
            },
        ],
        examples: ['blong-dev proxy --server local --port 8099'],
    },
    {
        name: 'call',
        summary: 'Call one gateway method and print the result',
        description:
            'The same MLE session as `proxy` with the loop removed: resolve which gateway the ' +
            'method belongs to, merge the payload it starts from with what the command line adds, ' +
            "send it, print the result. A failing call exits non-zero with the gateway's message. " +
            'The payload is JSON or YAML; `--payload.<path>=<value>` sets one property and keeps ' +
            'its JSON type.',
        usage:
            'blong-dev call <method> [payload] [--server <alias>] [--payload.<path>=<value>]\n' +
            '                  [--plain] [--dry-run]',
        options: [
            {flag: '--server <alias>', description: 'a server named in .blong_callrc'},
            {
                flag: '--payload.<path>=<value>',
                description: 'set or override one property at a dotted path',
            },
            {
                flag: '--plain',
                description: 'send the params as JSON, for a route the gateway serves without auth',
            },
            {
                flag: '--dry-run',
                description: 'print the method, server and payload instead of sending',
            },
        ],
        examples: [
            "blong-dev call chat.prompt.ask '{platform: slack, kind: text, text: Deploy?}'",
            "blong-dev call access.user.find '{paging: {}}' --payload.paging.pageSize=10",
        ],
        note:
            'Servers, routes and payload defaults come from .blong_callrc (see docs/blong/docs/patterns/blong-dev.md). ' +
            'A sealed password in it opens with BLONG_MASTER_KEY.',
    },
    {
        name: 'trace',
        summary: 'Print a Playwright trace as an action timeline',
        description:
            'Extracts the action events and the network snapshots from a trace and prints the ' +
            'timeline plus the requests that failed — the failure a trace captures and a ' +
            'screenshot does not.',
        usage: 'blong-dev trace <trace.zip|dir>',
        examples: ['blong-dev trace .playwright/results/my-test/trace.zip'],
    },
    {
        name: 'log',
        summary: 'Read the log entries persisted on disk',
        description:
            'Exposes on the command line the entries the transport wrote to disk (default ' +
            '`~/.blong/log-cache`, `$BLONG_LOG_CACHE` to move it), which is what makes a log line ' +
            'from a run that has already finished recoverable. A ULID prints one entry in full ' +
            '(as JSON); without one, recent entries are listed in a compact form that is safe to ' +
            'grep. `--output pretty` is the colorized, human-readable form.',
        usage: 'blong-dev log [ulid] [options]',
        options: [
            {
                flag: '--cache-path <path>',
                description: 'the cacache directory (default ~/.blong/log-cache)',
            },
            {flag: '--output <format>', description: 'condensed | pretty | json'},
            {
                flag: '--level <level>',
                description: 'minimum level: trace | debug | info | warn | error | fatal',
            },
            {flag: '--name <name>', description: 'service name (case-insensitive substring)'},
            {flag: '--search <text>', description: 'free text across every entry property'},
            {flag: '--trace-id <id>', description: 'one trace, exactly'},
            {flag: '--method <method>', description: '$meta.method (case-insensitive substring)'},
            {flag: '--after <ulid>', description: 'only entries newer than this id'},
            {flag: '--limit <n>', description: 'how many entries (default 50; 0 = all)'},
            {flag: '--payloads', description: 'include the retained payload blobs'},
            {flag: '--no-color', description: 'no ANSI colors in the pretty output'},
        ],
        examples: [
            'blong-dev log --level error --name gateway --limit 20',
            'blong-dev log 01J8Z6...',
        ],
    },
    {
        name: 'sql',
        summary: 'Run a SQL query against the development database',
        description:
            'Opens a MySQL connection resolved from `.blong_devrc` (found in the current directory ' +
            'or above it, or in the home directory; the key defaults to `srv.db.knex.connection`), ' +
            'falling back to the shared dev defaults and deriving the database as `<suite>-<user>`. ' +
            'Several `;`-separated statements run in one round trip. JSON is the default off a TTY, ' +
            'which is what makes it usable from an agent.',
        usage: 'blong-dev sql "<query>" [--config <key>] [--output json|pretty] [--database <name>] [--no-color]',
        options: [
            {
                flag: '--config <key>',
                description: 'the .blong_devrc key to read (default srv.db.knex.connection)',
            },
            {flag: '--output <format>', description: 'json | pretty (default: json off a TTY)'},
            {flag: '--database <name>', description: 'the database to use'},
            {flag: '--host/--port/--user/--password', description: 'override the connection'},
        ],
        examples: [
            'blong-dev sql "SELECT * FROM access_role"',
            'blong-dev sql "SELECT 1" --output json',
        ],
    },
    {
        name: 'db',
        summary: 'Back a database up as a zip, or list the databases',
        description:
            'Dumps tables, views and rows through the same connection as `sql` — no mysqldump, no ' +
            'kubectl exec — and writes one `.zip` into a predefined host folder, so the next person ' +
            'or session finds it without being told.',
        helpOnBare: true,
        verbs: [
            {
                name: 'backup',
                summary: 'Dump one database (or --all) into a zip',
                usage: 'blong-dev db backup [--database <name> | --all] [--output <dir>] [--config <key>]',
                description:
                    'The archive lands in `--output`, else `$BLONG_BACKUP_DIR`, else `backup.path` ' +
                    'in `.blong_devrc`, else `dev/backup` beside `rush.json` — the folder a k3d node ' +
                    'can mount as a local-path volume. Take one before a schema change or a seed ' +
                    're-run. Tables, views and rows only: no routines, triggers or events.',
                options: [
                    {
                        flag: '--database <name>',
                        description: 'the database to dump (default: the derived dev name)',
                    },
                    {flag: '--all', description: 'every non-system database'},
                    {flag: '--output <dir>', description: 'the folder to write into'},
                    {flag: '--config <key>', description: 'the .blong_devrc key, as for sql'},
                ],
                examples: [
                    'blong-dev db backup --database blong-sport',
                    'blong-dev db backup --all',
                ],
            },
            {
                name: 'list',
                summary: 'List the databases on the server',
                usage: 'blong-dev db list',
            },
        ],
    },
    {
        name: 'user',
        summary: 'Add, list, re-password or remove access users',
        description:
            'Bootstraps a login straight in a database, which is how a first login is created when ' +
            'no gateway is reachable. The login name is the resource name — `access_user` holds no ' +
            'user name — so `add admin` creates a login called `admin`. Every verb finishes by ' +
            'reading back whether the granted roles reach the `accessLogin` action, because a login ' +
            'can fail away from the record that is missing it.',
        helpOnBare: true,
        verbs: [
            {
                name: 'add',
                summary: 'Create a user with a password and roles',
                usage:
                    'blong-dev user add <userName> --password <secret> [--role <a,b>] [--email <address>]\n' +
                    '                      [--inactive] [--update] [--database <db>] [--config <key>]',
                description:
                    'Writes the `core_resource`, the `access_user` row, the password credential, the ' +
                    '`hasRole` edges and the `access_pathRefresh()` call in one transaction. ' +
                    '`--update` re-applies the roles of a user that already exists.',
                options: [
                    {flag: '--password <secret>', description: "the new user's login secret"},
                    {flag: '--db-password <secret>', description: "the database's own password"},
                    {flag: '--role <a,b>', description: 'roles to grant'},
                    {flag: '--email <address>', description: 'the name the resource carries'},
                    {flag: '--update', description: 'update an existing user instead of refusing'},
                ],
                examples: ['blong-dev user add admin --password change-me --role Admin'],
            },
            {
                name: 'passwd',
                summary: 'Rotate a password the way the realm does',
                usage: 'blong-dev user passwd <userName> --password <newSecret> [--strict] [--force]',
                description:
                    'Deactivates the stored rows and inserts a new active one, so the previous ' +
                    "secret stops working when it commits. A secret below the active policy's " +
                    '`minLength` only warns; `--strict` refuses it and `--force` silences the warning.',
                options: [
                    {flag: '--password <secret>', description: 'the new secret'},
                    {
                        flag: '--strict',
                        description: 'refuse a secret shorter than the policy asks for',
                    },
                    {flag: '--force', description: 'silence the policy warning'},
                ],
            },
            {
                name: 'list',
                summary: 'List users with their roles and whether they can log in',
                usage: 'blong-dev user list [--role <name>] [--output json]',
            },
            {
                name: 'remove',
                summary: 'Remove a user and everything that points at it',
                usage: 'blong-dev user remove <userName> [--output json]',
                description:
                    "The counterpart of `add`, in the order the realm's own `access.user.remove` " +
                    'uses: graph edges in both directions, the ACL rules, the sessions (a foreign ' +
                    'key from `access_session.credentialId`), the credential and user rows, the ' +
                    'rebuilt paths and finally the resource row. A name that matches nothing is ' +
                    'answered `no user`, not an error: a cleanup that runs twice must not fail a run.',
                examples: ['blong-dev user remove runbook-7f3a91'],
            },
        ],
        note:
            'The connection resolves as `blong-dev sql` does: .blong_devrc, --config, --database, ' +
            "plus --host/--port/--user/--db-password/--suite. `--password` is the new user's " +
            "secret and `--db-password` the database's. A secret shorter than the active policy " +
            'warns unless --strict (refuse) or --force (quiet).',
    },
    {
        name: 'cspell',
        summary: 'Write and validate the cspell dictionary',
        description:
            'Owns the two lists a person appends to in `cspell.config.yaml` — `words` and ' +
            '`ignorePaths` — and the insertion point that makes editing them by hand expensive. ' +
            'Nothing else in the file is touched, and a run that changes nothing writes nothing.',
        helpOnBare: true,
        options: [
            {flag: '--section <name>', description: 'words | ignorePaths | ignoreRegExpList'},
            {flag: '--file <path>', description: 'a config other than the nearest one found'},
        ],
        verbs: [
            {
                name: 'add',
                summary: 'Insert words where they belong',
                usage: 'blong-dev cspell add <word...> [--section <name>] [--file <path>]',
                description:
                    'Inserts each word in sorted position and reports one the list already has.',
                options: [
                    {
                        flag: '--section <name>',
                        description: 'words (default) | ignorePaths | ignoreRegExpList',
                    },
                    {
                        flag: '--file <path>',
                        description: 'a config other than the nearest one found',
                    },
                ],
                examples: ['blong-dev cspell add kukum mxbai'],
            },
            {
                name: 'remove',
                summary: 'Remove words from a list',
                usage: 'blong-dev cspell remove <word...> [--section <name>] [--file <path>]',
            },
            {
                name: 'sort',
                summary: 'Put a drifted list back in order',
                usage: 'blong-dev cspell sort [--check] [--section <name>] [--file <path>]',
            },
            {
                name: 'check',
                summary: 'Fail when a list is not sorted (the gate)',
                usage: 'blong-dev cspell check [--section <name>] [--file <path>]',
            },
            {
                name: 'list',
                summary: 'Print a list',
                usage: 'blong-dev cspell list [--section <name>] [--file <path>]',
            },
        ],
    },
    {
        name: 'publish',
        summary: 'Check a published tarball against its entry points',
        description:
            "Fails when a package's published tarball would omit an entry point its package.json " +
            'declares — the mistake that only surfaces in the consumer.',
        usage: 'blong-dev publish check [--root <path>] [--json]',
        options: [
            {flag: '--root <path>', description: 'the package to check (default: the current one)'},
        ],
        examples: ['blong-dev publish check'],
    },
    {
        name: 'glossary',
        summary: 'Write and validate the documentation glossary',
        description:
            'Owns the vocabulary page: `add` inserts a term in sorted position and wraps its ' +
            'definition, and `check` is the gate for an unsorted or repeated term, a definition ' +
            'over forty words, or a link that does not resolve. Only the region between the ' +
            'markers is touched.',
        helpOnBare: true,
        verbs: [
            {
                name: 'add',
                summary: 'Insert a term and its definition',
                usage: 'blong-dev glossary add <term> --definition "<sentence>" [--file <path>]',
                description: 'One term, one sentence, one link to the page that explains it.',
                options: [
                    {
                        flag: '--definition <text>',
                        description: 'the sentence; replaced when the term exists',
                    },
                    {flag: '--file <path>', description: 'another glossary file'},
                ],
                examples: [
                    'blong-dev glossary add adapter --definition "A component that hides the protocol an external system speaks."',
                ],
            },
            {
                name: 'remove',
                summary: 'Remove terms',
                usage: 'blong-dev glossary remove <term...> [--file <path>]',
            },
            {
                name: 'list',
                summary: 'List the terms',
                usage: 'blong-dev glossary list [--json] [--file <path>]',
            },
            {
                name: 'show',
                summary: 'Show one term and its definition',
                usage: 'blong-dev glossary show <term> [--json] [--file <path>]',
            },
            {
                name: 'sort',
                summary: 'Put a drifted glossary back in order',
                usage: 'blong-dev glossary sort [--check] [--file <path>]',
            },
            {
                name: 'check',
                summary: 'Fail on an unsorted entry, a long definition or a dead link',
                usage: 'blong-dev glossary check [--json] [--file <path>]',
            },
        ],
    },
    {
        name: 'legacy',
        summary: 'List the level calls lukaot has not replaced yet',
        description:
            'The work order of the lukaot sweep: a package that still writes `log?.warn?.(…)` is ' +
            'unswept, and this counts those calls by package over the source rather than over a run, ' +
            'so a branch nobody exercised is counted too. `sites` prints file and line behind each ' +
            "count, and `check` exits non-zero while anything remains. fastify's own `request.log` " +
            "is not counted: it is the HTTP layer's logger, not a caller's.",
        helpOnBare: true,
        verbs: [
            {
                name: 'list',
                summary: 'The counts, one line per package',
                usage: 'blong-dev legacy list [--root <path>] [--json]',
            },
            {
                name: 'sites',
                summary: 'Every call site, with its file and line',
                usage: 'blong-dev legacy sites [--root <path>] [--json]',
            },
            {
                name: 'check',
                summary: 'Exit non-zero while any level call remains',
                usage: 'blong-dev legacy check [--root <path>]',
            },
        ],
        options: [
            {flag: '--root <path>', description: 'the tree to scan (default: the repository root)'},
            {flag: '--json', description: 'the inventory as JSON, for a script'},
        ],
        examples: ['blong-dev legacy', 'blong-dev legacy sites', 'blong-dev legacy check'],
    },
    {
        name: 'git',
        summary: 'Install repository git wiring such as the memory merge driver',
        description:
            '`merge-driver install` sets the local `merge.blong-memory.driver` config and writes ' +
            'the `.gitattributes` entries for memory files. GitHub does not execute custom merge ' +
            'drivers, so resolve a reported conflict locally with the installed driver or ' +
            '`blong-dev memory merge <base> <ours> <theirs>`.',
        usage: 'blong-dev git merge-driver install',
    },
    {
        name: 'memory',
        summary: 'Write and validate the agent memory files',
        description:
            'The writer and validator of the memory format: it owns the ids, the section an entry ' +
            'belongs in, the 100-column wrapping and the generated index, so a memory file stays ' +
            'consistent without anyone remembering the format. Every write also pushes the entry ' +
            'into a local semantic index, which is what `search` reads; the markdown stays the ' +
            'source of truth. `check` is the gate, and it is wired into the staged-file lint.',
        helpOnBare: true,
        verbs: [
            {
                name: 'add',
                summary: 'Append an entry of a kind',
                usage:
                    'blong-dev memory add <friction|todo|decision|faq|rationale> --title <title> [--area <area>]\n' +
                    '                         [--body <text>|--body-file <file>] [--status <status>]\n' +
                    '                         [--id <id>] [--plan <file|slug> | --no-plan]',
                description:
                    'Writes one entry with the next shared id from `core.counter.next`, in the ' +
                    'section its status names. The route comes from `.blong_callrc`; a workspace ' +
                    'that cannot resolve it refuses the write rather than minting a local id. ' +
                    'Write the body to a file and use `--body-file` when it carries backticks: bash ' +
                    'substitutes them inside a double-quoted `--body`. A decision or a friction has ' +
                    "to say whether it belongs on a plan: `--plan` lists it on that plan's board, " +
                    '`--no-plan` records it as not part of one. While a plan is active, saying ' +
                    'neither is refused — an entry the board never mentions is indistinguishable ' +
                    'from nothing having happened.',
                options: [
                    {
                        flag: '--title <title>',
                        description: 'one line naming the entry, at most 100 characters',
                    },
                    {
                        flag: '--area <area>',
                        description: 'the package or reserved area, e.g. core/blong-browser',
                    },
                    {
                        flag: '--body <text>',
                        description: 'the body, inline (a list is flattened)',
                    },
                    {
                        flag: '--body-file <file>',
                        description: 'the body, as prose (a list is flattened)',
                    },
                    {
                        flag: '--status <status>',
                        description:
                            'the section it is written in; the kind\u2019s first status otherwise',
                    },
                    {
                        flag: '--id <id>',
                        description:
                            'the id to use, e.g. F-861, instead of the next shared one — a ' +
                            'number held by an entry or retired line in another file is refused',
                    },
                    {
                        flag: '--plan <file|slug>',
                        description: 'list it on the plan (decision and friction)',
                    },
                    {
                        flag: '--no-plan',
                        description:
                            'record it as not part of a plan — required for a decision or a ' +
                            'friction while a plan is active',
                    },
                ],
                examples: [
                    'blong-dev memory add friction --title "<what cost the effort>" --area ci --body-file /tmp/body.md',
                ],
            },
            {
                name: 'list',
                summary: 'List entries with their ids and status',
                usage: 'blong-dev memory list [--kind <kind>] [--area <area>] [--status <status>] [--search <text>] [--json]',
                description:
                    'The cheap way to see what a file already holds, without reading the file.',
            },
            {
                name: 'show',
                summary: 'Print one entry',
                usage: 'blong-dev memory show <id|id@scope> [--json]',
            },
            {
                name: 'edit',
                summary: 'Correct an entry through the CLI',
                usage: 'blong-dev memory edit <id|id@scope> [--title <title>] [--body-file <file>] [--status <status>]',
                description:
                    'Never hand-edit a memory file, and never re-import a batch already written.',
            },
            {
                name: 'close',
                summary: 'Give an entry its terminal status',
                usage: 'blong-dev memory close <id|id@scope> [--note <text>] [--by <id>] [--reason <text>] [--plan <file>] [--no-plan]',
                description:
                    'A friction becomes resolved, a todo done, a decision superseded by the ' +
                    '`--by`/`--reason` it names, a rationale implemented with an `Implemented:` ' +
                    'date line; `--note` says what the outcome was. The entry and its body stay, ' +
                    'because the reasoning outlives the status. It ticks the plan\'s box through ' +
                    'the entry\'s reference. A question is closed by `memory answer`, not here.',
                options: [
                    {flag: '--note <text>', description: 'what the outcome was'},
                    {flag: '--by <id>', description: 'the successor of a superseded decision'},
                    {flag: '--reason <text>', description: 'why a decision was superseded'},
                    {flag: '--no-plan', description: 'do not tick the plan'},
                ],
                examples: ['blong-dev memory close T-345 --note "landed in the release build"'],
            },
            {
                name: 'retire',
                summary: 'Remove an entry that should not be in the files',
                usage: 'blong-dev memory retire <id|id@scope> [--reason <text>] [--purge]',
                description:
                    'Removes the entry and leaves its id in the local `## Retired` ledger. ' +
                    '`--purge` drops the local ledger line too; the shared counter never moves ' +
                    'back, so the number stays allocated across workspaces.',
            },
            {
                name: 'reopen',
                summary: 'Put a closed entry back to open',
                usage: 'blong-dev memory reopen <id|id@scope>',
                description:
                    'A rationale returns to `planned` and loses its `Implemented:` date line.',
            },
            {
                name: 'renumber',
                summary: 'Move an entry to the next or a reserved id',
                usage: 'blong-dev memory renumber <id|id@scope> [--to <id>] [--force]',
                description:
                    'Without `--to`, allocates the next shared id from `core.counter.next`. With ' +
                    '`--to`, reserves the target through the counter: a number held by any entry ' +
                    'or retired ledger line is refused, and one at or below the shared mark is ' +
                    'refused unless `--force`, which writes the target anyway and says what the ' +
                    'counter answered. A workspace whose `.blong_callrc` cannot resolve the route ' +
                    'refuses before the file is touched.',
                options: [
                    {
                        flag: '--to <id>',
                        description: 'reserve and move to this id instead of the next shared one',
                    },
                    {
                        flag: '--force',
                        description: 'write a `--to` target the shared mark has already reached',
                    },
                ],
                examples: [
                    'blong-dev memory renumber D-001',
                    'blong-dev memory renumber D-001 --to D-050',
                ],
            },
            {
                name: 'comply',
                summary: 'Report sites citing an entry this change touched',
                usage: 'blong-dev memory comply [--since <ref>] [--json]',
            },
            {
                name: 'move',
                summary: 'File an entry under another area',
                usage: 'blong-dev memory move <id|id@scope>[,<id>...] --area <area>',
            },
            {
                name: 'index',
                summary: 'Maintain the semantic index and strip legacy index blocks',
                usage: 'blong-dev memory index [--check] [--files <a,b>] [--semantic] [--dry-run] [--sources <entry,docs,skill>]',
            },
            {
                name: 'summary',
                summary: 'Print derived status totals per file and overall',
                usage: 'blong-dev memory summary [--files <a,b>] [--kind <kind>] [--area <area>] [--json]',
            },
            {
                name: 'sign',
                summary: 'Re-sign an entry after a reviewed manual edit',
                usage: 'blong-dev memory sign <id|id@scope>[,<id>...]',
            },
            {
                name: 'search',
                summary: 'Find entries by meaning',
                usage: 'blong-dev memory search <query> [--source entry|docs|skill] [--kind <kinds>] [--status <statuses>] [--area <area>] [--max-tokens <n>] [--limit <n>] [--no-record] [--json]',
                description:
                    'A semantic question. It is recorded as an `faq` entry, so answer it once the ' +
                    'hits are read (`memory answer`); `--no-record` skips the recording. ' +
                    '`--kind` and `--status` accept comma-separated or repeated values combined ' +
                    'with OR tag groups; `--max-tokens` (or `--budget`) sets the recall token budget.',
                examples: ['blong-dev memory search "why do agents edit memory files by hand"'],
            },
            {
                name: 'group',
                summary: 'Group related open entries from observations or budgeted recall',
                usage: 'blong-dev memory group [<query>] [--kind todo,friction,…] [--status open,planned] [--area <area>] [--max-tokens <n>] [--size <10-20>] [--from-observations] [--json]',
                description:
                    'A discovery read for planning: it prints groups of 10–20 related entries with ' +
                    'their ids, titles and statuses, and records no FAQ. Defaults to open `todo` ' +
                    'and `friction` entries; `--kind decision,rationale` adds context. With a query ' +
                    'or seed ids it runs budgeted recall; without one, or with ' +
                    '`--from-observations`, it reads Hindsight observation scopes and themes and ' +
                    'falls back to the query form when the bank has no observations.',
            },
            {
                name: 'answer',
                summary: 'Answer a recorded question with its evidence and certainty',
                usage: 'blong-dev memory answer <id|id@scope> --answer <text>|--answer-file <file> --certainty <n|low|medium|high> [--note <text>] [--confirmed <what checked it>]',
                description:
                    'The prose cites `@@F-...` or `@@doc:...` instead of repeating the reasoning.',
            },
            {
                name: 'confirm',
                summary: 'Record what checked an answer',
                usage: 'blong-dev memory confirm <id|id@scope> [--note <what confirmed it>]',
            },
            {
                name: 'merge',
                summary: 'Fold duplicate questions, or semantically merge one memory file',
                usage: 'blong-dev memory merge <keep> <id|id@scope>[,<id>...] [--reason <text>]',
                description:
                    'With two ids, folds a duplicate question into its keeper. With three file ' +
                    'paths (`<base> <ours> <theirs>`), performs the entry-id three-way merge the ' +
                    'git merge driver uses.',
            },
            {
                name: 'format',
                summary: 'Rewrite what the formatter can fix',
                usage: 'blong-dev memory format [--check] [--files <a,b>]',
            },
            {
                name: 'check',
                summary: 'Validate the memory files and their references',
                usage: 'blong-dev memory check [--files <a,b>] [--json] [--no-spell] [--refs]',
                description:
                    'The gate: the format, the wrapping, the index, and every reference into and out of the files.',
            },
            {
                name: 'manual',
                summary: "Read or change the user's own Manual list",
                usage: 'blong-dev memory manual <list|add <text>|done <n|text>>',
            },
            {
                name: 'audit',
                summary: 'Find the questions that ask nearly the same thing',
                usage: 'blong-dev memory audit [--json]',
            },
            {
                name: 'refs',
                summary: 'Lint and audit the @@ references',
                usage: 'blong-dev memory refs [<id|doc:page|skill:name>...] [--dangling] [--sites] [--changed] [--summary] [--json]',
                examples: ['blong-dev memory refs --dangling', 'blong-dev memory refs --sites'],
            },
            {
                name: 'export',
                summary: 'Write the index the editor reads',
                usage: 'blong-dev memory export [--out <file>]',
            },
            {
                name: 'migrate',
                summary: 'Bring a legacy file into the memory format, or migrate the repository',
                usage: 'blong-dev memory migrate [<file> --kind <kind> [--drop <file>]] [--apply]',
                description:
                    'Without a file, strips legacy index blocks, sorts entries by numeric id and ' +
                    'signs every entry in the repository memory files. With a legacy file and ' +
                    '`--kind`, converts that file.',
            },
            {
                name: 'import',
                summary: 'Import a batch of entries',
                usage: 'blong-dev memory import <file.json> [--kind <kind>] [--apply] [--force]',
            },
            {
                name: 'prune',
                summary: 'Delete entries and their index documents',
                usage: 'blong-dev memory prune <id,id> --reason "<why>" [--force] [--purge]',
            },
        ],
        note: 'The file format and the workflow around it: docs/blong/docs/patterns/memory.md and the blong-plan skill.',
    },
    {
        name: 'plan',
        summary: 'Run a plan: its tasks, issue and channel',
        description:
            'A plan is a board, not a document: the work breakdown is `- [ ] <title> · area: <area>` ' +
            'with the detail indented below it, and the decisions it rests on are `- <title> · ' +
            'area: <area>` under `### Decisions this plan takes`. `tasks` moves that detail into ' +
            'memory — a todo per task, a decision entry per decision — and leaves the titles and ' +
            'their references behind; `init` also mirrors the plan into a GitHub issue and opens ' +
            'its Slack channel, and claims the plan for this host; `sync` repairs the board from ' +
            'what the memory says. A plan is a local folder, so only one host may work it: `claim` ' +
            'records the owner in the front matter and in the issue, and the verbs that write ' +
            'refuse a plan another host holds. `release` lets it go — and `--remove` drops the ' +
            'local `plan.md` once the issue is the record.',
        helpOnBare: true,
        verbs: [
            {
                name: 'check',
                summary: 'Parse the work breakdown and report what would not create',
                usage: 'blong-dev plan check <plan> [--area <default>] [--json]',
            },
            {
                name: 'tasks',
                summary: 'Create one memory todo per task, one decision per decision',
                usage: 'blong-dev plan tasks <plan> [--apply] [--update] [--area <default>] [--slug <slug>] [--no-decisions]',
                description:
                    'A dry run is the default; `--apply` writes. `--no-decisions` leaves the ' +
                    '`### Decisions this plan takes` list as prose.',
            },
            {
                name: 'approve',
                summary: 'Confirm a draft: publish the plan and commit only the memory it wrote',
                usage:
                    'blong-dev plan approve [<plan>] [--repo <owner/name>] [--label plan] ' +
                    '[--tracker <github|blong-ticket>] [--invite <userId,...>] ' +
                    '[--channel <conversationId>] [--channel-name <name>] [--no-slack] ' +
                    '[--no-claim] [--no-rationale] [--rationale-area <package>] ' +
                    '[--no-commit] [--dry-run]',
                description:
                    'Runs the init flow — creating the tasks, decisions and rationale, publishing ' +
                    'the ticket or issue, releasing the review draft and writing `status: approved` ' +
                    '— then stages only the memory files the plan wrote (and `cspell.config.yaml` ' +
                    'when it changed) and commits them with `plan: <slug> #<issue-or-ticket>` and ' +
                    'the Co-authored-by trailer. With an ambient chat channel it publishes with ' +
                    '`--no-claim`, otherwise it claims the plan. `--no-commit` stops after init; ' +
                    '`--dry-run` prints the commit subject without running init. A second run with ' +
                    'nothing changed reports that and succeeds.',
                examples: [
                    'blong-dev plan approve',
                    'blong-dev plan approve seed-audit --no-commit',
                    'blong-dev plan approve seed-audit --dry-run',
                ],
            },
            {
                name: 'init',
                summary: 'Approve the plan: tasks, decisions, issue, channel and claim',
                usage:
                    'blong-dev plan init [<plan>] [--repo <owner/name>] [--label plan] ' +
                    '[--tracker <github|blong-ticket>] [--invite <userId,...>] ' +
                    '[--channel <conversationId>] [--channel-name <name>] [--no-slack] ' +
                    '[--no-claim] [--no-rationale] [--rationale-area <package>] [--dry-run]',
                description:
                    "Records the issue and the channel in the plan's front matter, and claims the " +
                    'plan for this host (`--no-claim` publishes it unowned). `<plan>` may be left ' +
                    'out when the run answers in a chat channel: the channel is `plan-<slug>`, so ' +
                    'the folder is named by it and the argument is the override. The first line of ' +
                    'the run says which happened — `# plan: <slug> — named by the channel …`, or ' +
                    'that no channel named it. Pass `--invite` with ' +
                    "the owner's Slack **member id** (`U…`, not the email): a private channel nobody " +
                    'is invited to is invisible to them, and Slack answers `name_taken` afterwards, so ' +
                    'the invitation cannot be added later by this tool. `--channel` records a ' +
                    'conversation that already exists — the one the agent was started in — instead of ' +
                    'creating one, with `--channel-name` naming it so the slug matches; the channel of ' +
                    'a plan is created bound to the `plan` workflow, so its agent never asks which ' +
                    'persona answers there. Inside an agent run the channel is already in the ' +
                    'environment (`BLONG_CHANNEL_ID`, `BLONG_CHANNEL_NAME`), so both flags are ' +
                    'overrides rather than things to remember. `--tracker blong-ticket` ' +
                    'publishes a claimable ticket instead of an issue, and writes `ticketId` and ' +
                    '`ticketUrl` into the front matter; the same key in the front matter or ' +
                    '`plan.tracker` in `.blong_callrc` answers it without the flag.',
                examples: [
                    'blong-dev plan init agent --repo feasibleone/blong --invite U123',
                    'blong-dev plan init seed-audit --channel C0ABCDEF --channel-name plan-seed-audit',
                    'blong-dev plan init --repo feasibleone/blong # in plan-seed-audit: the plan is seed-audit',
                    'blong-dev plan init ticket-ui --tracker blong-ticket',
                ],
            },
            {
                name: 'draft',
                summary: 'Publish the plan as a draft issue a reviewer can read anywhere',
                usage:
                    'blong-dev plan draft [<plan>] [--repo <owner/name>] [--channel <conversationId>] ' +
                    '[--dry-run]',
                description:
                    'Copies the whole plan — every section and every task detail, before `plan init` ' +
                    'moves that detail into memory — into a GitHub issue labelled `draft` with status ' +
                    '`status:backlog`, claimed by this host, and prints its link on the last line. ' +
                    'Run it after writing or revising `plans/<slug>/plan.md` and put the link in the ' +
                    'message that asks for the review; run it again after each round of feedback, ' +
                    'which rewrites the same issue. A draft this plan already has is updated, an ' +
                    'issue an earlier plan released is taken over, and only otherwise is a new one ' +
                    'created — `plan init` and `plan release` free the draft so the pool stays at ' +
                    'one. In a run with no chat channel it does nothing and prints nothing: the ' +
                    'reviewer is at this machine, and the plan file is the review.',
                examples: [
                    'blong-dev plan draft',
                    'blong-dev plan draft seed-audit --repo feasibleone/blong',
                ],
            },
            {
                name: 'claim',
                summary: 'Take the plan for this host, so no other one edits its memory',
                usage: 'blong-dev plan claim <plan|issue> [--host <name>] [--force] [--no-issue] [--slug <name>] [--repo <owner/name>]',
                description:
                    'The claim is written into the front matter and published into the issue as a ' +
                    'marker, a sentence and two labels — `plan-claimed` and `plan-host:<name>` — ' +
                    'because the local folder is the only thing gitignored: a second host reads ' +
                    'the claim from the issue and refuses to work the plan. Given an issue instead ' +
                    'of a plan, it rebuilds `plans/<slug>/plan.md` from the issue body first, which ' +
                    'is how a host that never had the folder takes a plan over: the front matter ' +
                    'comes back from the comment the issue carries, so the dates, the Slack channel ' +
                    'and a `closed` status are not lost, and an issue published before that comment ' +
                    'existed rebuilds from defaults and says so. The support files beside the plan ' +
                    'do not travel, and `--slug` names the folder when the title suggests the wrong ' +
                    'one. `--force` takes over a claim somebody else holds; `--host` names a ' +
                    'machine other than the current one.',
            },
            {
                name: 'release',
                summary: 'Let the plan go, and optionally drop the local plan.md',
                usage:
                    'blong-dev plan release <plan> [--host <name>] [--remove] [--force] ' +
                    '[--no-issue]',
                description:
                    'Clears the claim and rewrites the issue header. `--remove` deletes ' +
                    '`plans/<slug>/plan.md` — the folder and its support files stay — and points ' +
                    'every memory entry that said it was planned there at the issue instead. A plan ' +
                    'is released when it is finished or suspended; it is refused when another host ' +
                    'holds it, unless `--force` says you mean it. `<plan>` may also be the published ' +
                    'issue number, which names the local plan that carries it.',
            },
            {
                name: 'sync',
                summary: 'Tick the plan and republish the issue from the memory',
                usage: 'blong-dev plan sync <plan> [--no-issue] [--comment] [--topic] [--check] [--json]',
                description:
                    '`--topic` repairs the channel topic — the link to the issue, and the title a ' +
                    'retitled plan left behind. It is not `--channel`, which takes the channel id ' +
                    'on `init` and `draft`: a bare valued flag was rewritten as `--channel=true` ' +
                    'and recorded the word true.',
            },
            {
                name: 'status',
                summary: 'Print the progress line, with the issue and channel links',
                usage: 'blong-dev plan status <plan> [--json]',
            },
            {
                name: 'from-memory',
                summary: 'Scaffold a draft plan that links selected memory entries',
                usage:
                    'blong-dev plan from-memory <slug> <id...> [--title <title>] ' +
                    '[--primary-area <area>] [--force]',
                description:
                    'Writes a check-clean draft plan whose work breakdown links the selected ' +
                    'todos (checked when done) and whose Decisions and frictions section names ' +
                    'the selected decisions, frictions and rationales. It links the entries ' +
                    'rather than copying them; fill the overview paragraphs, then hand the plan ' +
                    'to `plan init`.',
            },
            {
                name: 'rationale',
                summary: 'Backfill rationale entries from GitHub-mirrored plan tickets',
                usage:
                    'blong-dev plan rationale --tickets [--apply] [--area <area>] [--server <alias>]',
                description:
                    'Reads the plan tickets, keeps the ones mirrored to a GitHub issue, and turns ' +
                    'each description\'s Overview paragraphs into a rationale entry. A dry run is ' +
                    'the default; `--apply` writes the entries, rewrites the ticket descriptions and ' +
                    'updates the matching local plan files. A second run creates nothing.',
            },
            {
                name: 'adopt',
                summary: 'Put existing work under the plan',
                usage: 'blong-dev plan adopt <plan> <id...> [--issue <url|number>]',
            },
        ],
        note: '<plan> is a file, a folder under plans/, or the folder name (e.g. `agent`) — or, for `claim`, the issue a plan is published in. See the blong-plan skill.',
    },
    {
        name: 'docs',
        summary: 'Write and validate the generated docs artefacts',
        description:
            'Some pages are generated rather than written: sequence diagrams from a real run, ' +
            'screenshots captured by Playwright, architecture diagrams drawn from the live registry. ' +
            'The register is `docs/blong/docs-artifacts.json`; `check` is the gate and proves an ' +
            'artefact is not stale without leaving a dirty tree.',
        helpOnBare: true,
        verbs: [
            {
                name: 'list',
                summary: 'List the register and whether each destination exists',
                usage: 'blong-dev docs list [--json]',
            },
            {
                name: 'generate',
                summary: 'Run the generators and write the artefacts',
                usage: 'blong-dev docs generate [--only <id[,id]>] [--filter <glob>] [--dry-run]',
            },
            {
                name: 'check',
                summary: 'Regenerate, compare and restore; non-zero when stale',
                usage: 'blong-dev docs check [--only <id[,id]>] [--filter <glob>]',
            },
            {
                name: 'verify',
                summary: 'Build and serve the site and load every page in Chromium',
                usage: 'blong-dev docs verify [--base <url>] [--filter <glob>] [--json]',
                description:
                    'Reports the diagrams and images it expected against those that rendered.',
            },
            {
                name: 'storybook',
                summary: 'Refresh the embedded Storybook builds',
                usage: 'blong-dev docs storybook [--only <name[,name]>] [--no-build] [--dry-run]',
            },
            {
                name: 'diagram',
                summary: 'Redraw the architecture diagrams',
                usage: 'blong-dev docs diagram [--only <slug[,slug]>] [--archify <path>] [--dry-run] [--no-posters]',
            },
            {
                name: 'serve',
                summary: 'Serve the built site locally',
                usage: 'blong-dev docs serve [--port <port>] [--dir <path>]',
            },
        ],
    },
    {
        name: 'session',
        summary: 'List Copilot sessions and export one as Markdown',
        description:
            'Reads the Copilot runtime\u2019s state directory directly — `session-state/<id>/` with ' +
            '`events.jsonl` beside a `workspace.yaml` — and renders one session with the same ' +
            'conversation-only Markdown the portal downloads: user and assistant text plus ' +
            '`askHuman` questions and answers, with statistics, excluding reasoning and tool ' +
            'traffic. The state directory is `--home`, else `COPILOT_HOME`, else `~/.copilot`. ' +
            'Errors exit non-zero and name the missing or ambiguous session.',
        helpOnBare: true,
        verbs: [
            {
                name: 'list',
                summary: 'List sessions newest first, with id prefix, time, model, repo and title',
                usage: 'blong-dev session list [--home <dir>] [--json]',
                description:
                    'Each row prints the short id, updated time, model, repository/branch and ' +
                    'title. `--json` prints one object per session for scripting.',
                options: [
                    {
                        flag: '--home <dir>',
                        description: 'Copilot state dir (default: COPILOT_HOME, else ~/.copilot)',
                    },
                    {flag: '--json', description: 'print the list as JSON'},
                ],
                examples: ['blong-dev session list --home /var/lib/blong/copilot-state'],
            },
            {
                name: 'export',
                summary: 'Render one session as Markdown to stdout or --out',
                usage:
                    'blong-dev session export [<id|prefix|dir|events.jsonl>] [--home <dir>]\n' +
                    '                          [--out <file>] [--latest]',
                description:
                    'Accepts a full session id, a unique id prefix, a session directory or an ' +
                    '`events.jsonl` path. With no id on a terminal it prints a numbered selection ' +
                    'and reads the choice from stdin; `--latest` exports the newest session for ' +
                    'scripts. Without `--out` the Markdown goes to stdout; with `--out` it is ' +
                    'written to the file. An ambiguous prefix, missing session or no-id call on a ' +
                    'non-terminal exits non-zero with a message.',
                options: [
                    {
                        flag: '--home <dir>',
                        description: 'Copilot state dir (default: COPILOT_HOME, else ~/.copilot)',
                    },
                    {flag: '--out <file>', description: 'write the Markdown to this file'},
                    {flag: '--latest', description: 'export the newest session without a prompt'},
                ],
                examples: [
                    'blong-dev session export 0339fd3b',
                    'blong-dev session export --latest --out transcript.md',
                ],
            },
        ],
        note: 'The CLI reads `COPILOT_HOME/session-state` on this host; a remote session is exported through `blong-dev call agent.session.export` instead.',
    },
    {
        name: 'mcp',
        summary: 'Serve an agent run context as an MCP server',
        description:
            'A native agent run works on another host, where the realm cannot export ' +
            '`BLONG_CHANNEL_*` into its shell. What it can start there is an MCP server, which ' +
            'is given an environment and a working directory — so `channel` serves the channel ' +
            'the run answers in, as an MCP tool for the model and as a Unix socket ' +
            '(`.blong_channel.sock`, or `BLONG_CONTEXT_SOCKET`) for every other tool. Nothing is ' +
            'written to stdout but the protocol.',
        helpOnBare: true,
        verbs: [
            {
                name: 'channel',
                summary: 'Serve the channel this session answers in',
                usage: 'blong-dev mcp channel',
                description:
                    'Started by the runtime with `BLONG_CHANNEL_*` in its environment and the ' +
                    'workspace as its directory, and shut down with the session, which unlinks ' +
                    'the socket.',
            },
        ],
    },
    {
        name: 'artifact',
        summary: 'Keep deploy artifacts to what they run: sync scenarios, check trees, normalize manifests',
        description:
            'One policy in tools/blong-dev/src/artifact/artifactPolicy.ts generates the ' +
            '`projectSettings` of every `common/config/rush/deploy*.json`: dev and test paths are ' +
            'filtered everywhere, browser-only UI dependencies stay out of server artifacts, and ' +
            "only the main portal keeps `dist/`. `check` fails on a missing or stale scenario and, " +
            'with `--tree`, audits an assembled deploy tree. `normalize` strips `devDependencies` ' +
            'from the deployed project manifests before zipping.',
        helpOnBare: true,
        verbs: [
            {
                name: 'sync',
                summary: 'Regenerate projectSettings in every deploy scenario from the policy',
                usage: 'blong-dev artifact sync [--check] [--root <path>] [--json]',
                description:
                    'Rewrites only the `projectSettings` property of each scenario, preserving ' +
                    'comments and every other key. With `--check` it writes nothing and exits ' +
                    'non-zero when a scenario is stale or a scenario the deployment map names is ' +
                    'missing.',
                options: [
                    {flag: '--check', description: 'report stale scenarios instead of writing them'},
                    {flag: '--root <path>', description: 'repository root (default: above cwd)'},
                    {flag: '--json', description: 'print the machine document'},
                ],
                examples: ['blong-dev artifact sync', 'blong-dev artifact sync --check'],
            },
            {
                name: 'check',
                summary: 'Check scenario files and, with --tree, an assembled deploy tree',
                usage:
                    'blong-dev artifact check [--tree <dir>] [--framework-root <dir>] [--root <path>] [--json]',
                description:
                    'A deploy tree is checked for dev/test paths, browser-only npm packages, dist ' +
                    'trees outside the main project, missing main dist/index.html and ' +
                    'devDependencies left in deployed manifests.',
                options: [
                    {flag: '--tree <dir>', description: 'an assembled deploy tree to audit'},
                    {
                        flag: '--framework-root <dir>',
                        description:
                            'deployed framework root whose extractor-metadata.json names platform projects (default: BLONG_FRAMEWORK_ROOT or /opt/blong/common/deploy)',
                    },
                    {flag: '--root <path>', description: 'repository root (default: above cwd)'},
                    {flag: '--json', description: 'print the findings as JSON'},
                ],
                examples: [
                    'blong-dev artifact check',
                    'blong-dev artifact check --tree /tmp/deploy-sport',
                ],
            },
            {
                name: 'normalize',
                summary: 'Strip devDependencies from each deployed project manifest',
                usage: 'blong-dev artifact normalize <dir> [--json]',
                description:
                    'Removes only the `devDependencies` property from every local project ' +
                    '`package.json` listed in the tree metadata, leaving the other maps and every ' +
                    'other byte as written.',
                options: [{flag: '--json', description: 'print the changed manifests as JSON'}],
                examples: ['blong-dev artifact normalize /tmp/deploy-sport'],
            },
        ],
    },
];
