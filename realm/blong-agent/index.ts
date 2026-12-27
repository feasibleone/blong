import {server} from '@feasibleone/blong';
import {simBase, TEST_PORTS} from '@feasibleone/blong-chat/testPorts.ts';

/**
 * index.ts — standalone server bootstrap for the `agent` realm.
 *
 * The realm is the only child that serves an API; the framework realms it reuses — blong-server
 * (`srv`) for the database, login for the token, core and access for the resource graph and RBAC —
 * are configured in the `dev` block, and `testRealm` is the server-hosted test runner the test
 * intents drive.
 *
 * Under `integration` every listener asks the kernel for a port and no worker tick is started until
 * a test calls one, so a run never collides with a developer's own process and never claims a ticket
 * behind their back (`@@D-704`).
 */
export default server(() => ({
    url: import.meta.url,
    children: [
        /**
         * The realm that owns tickets, tags, workflows and their events.
         *
         * It is a child before `agent` because the worker claims through it: the `ticket` namespace
         * has to answer when the loop asks for the next free ticket (`@@D-704`). It rides this
         * suite's monolith profile, so it needs no Service of its own.
         */
        async function ticket() {
            return import('@feasibleone/blong-ticket/server.ts');
        },
        /** `agent` realm */
        async function agent() {
            return import('./server.ts');
        },
        /**
         * The public JSON-RPC surface the portal and a caller address.
         *
         * It is a child rather than left to `srv` because a component loads only when its config
         * block exists, and this is the gateway that authorizes every route: the account page is an
         * administrator's, so the caller is checked against the access realm before a handler runs.
         */
        async function gateway() {
            return import('@feasibleone/blong-gateway/server.ts');
        },
        /**
         * The records this deployment's own processes wrote: the `viewer` realm's UDP receiver and
         * the gateway routes the page reads through (`@@D-946`). A deployable realm, so a profile
         * that splits gives it a process of its own and a Service named after it; in this suite's
         * `monolith` profile it rides the one process, and its Service is what the log destination
         * names all the same (`@@D-950`).
         */
        async function viewer() {
            return import('@feasibleone/blong-viewer/server.ts');
        },
        // The server-hosted test runner, so the integration intent can drive the realm's groups.
        async function testRealm() {
            return import('@feasibleone/blong-test/server.ts');
        },
        // The realm that answers a question. It loads only where its config block exists, which is the
        // `chat` intent alone: every other run answers through a test method. Its Slack simulator is a
        // layer of that realm, not a child here — `slackSim: {}` gates it.
        async function chat() {
            return import('@feasibleone/blong-chat/server.ts');
        },
    ],
    config: {
        default: {
            agent: {
                agentDispatch: {
                    // The personas this deployment offers, in the one block every intent merges. An
                    // intent decides where a message comes from and which account answers it; the cast
                    // of characters is not a property of a platform (`@@D-726`).
                    personaPresets: {
                        agent: {
                            title: 'Coding agent',
                            description: 'Uses tools to plan and write code.',
                            workspaceMode: 'none',
                            tools: [],
                            instructions: 'You write and analyze code in an existing workspace.',
                            sortOrder: 0,
                        },
                        reviewer: {
                            title: 'Code reviewer',
                            description: 'Reads a change and says what is wrong with it.',
                            workspaceMode: 'none',
                            tools: [],
                            instructions: 'You review code and say what to change.',
                            sortOrder: 10,
                        },
                    },
                    // What the pool hands a worker: a plan ticket. The pool tag narrows it to plans,
                    // and host eligibility leaves unassigned tickets open to any idle worker while a
                    // ticket another host was given is never offered here (`@@D-1236`).
                    ticket: {tagName: 'plan'},
                },
            },
            // The suite definition the `k8s` generator and the operator read. The profile is a monolith
            // because the worker and the methods it calls have to answer on one namespace and share one
            // workspace volume — a split tree would give the ticket's files to a pod that never sees the
            // session that owns them (`@@D-704`).
            kustomize: {
                deploy: {
                    suite: {
                        name: 'blong-agent',
                        namespace: 'blong-agent',
                        entry: '/opt/deploy/suite/realm/blong-agent/index.ts',
                        frameworkImage: 'docker.io/library/blong-gogo',
                        minFrameworkVersion: '1',
                    },
                    profile: 'monolith',
                    node: {watch: true},
                    // The database is the chat deployment's, restored under this deployment's name
                    // before the first converge: its rows are the Slack accounts nobody wants to set
                    // up again, and the migration Job adds the `agent` schema beside them rather than
                    // replacing them (`@@D-857`).
                    externalServices: {
                        db: {
                            externalName: 'mysql.blong-integration.svc.cluster.local',
                            ports: [{name: 'mysql', port: 3306}],
                        },
                        /**
                         * The broker the telemetry topic lives on, under the name it advertises.
                         *
                         * The integration broker publishes `INTERNAL://kafka:29092`, and a client
                         * that connects through any other address is told to come back to that one —
                         * so the name has to resolve inside this namespace, which is what an
                         * ExternalName Service beside the suite buys (`@@D-988`).
                         */
                        kafka: {
                            externalName: 'kafka.blong-integration.svc.cluster.local',
                            ports: [{name: 'kafka', port: 29092}],
                        },
                    },
                    // The host is the deployment's, not the suite's: it comes from
                    // `kustomize.deploy.portal.web` in the rc file of the `k8s` intent and from the
                    // CR, so the source names only the Secret its certificate lands in. The Secret
                    // name stays the chat one for the same reason the host does: a DNS record and a
                    // Slack app's request URL are what a tenant already has (`@@D-796`).
                    portal: {
                        web: {
                            tls: {secretName: 'chat-tls'},
                            annotations: {
                                'cert-manager.io/cluster-issuer': 'letsencrypt-prod',
                            },
                        },
                    },
                    suiteVolume: {
                        backend: 'nodeLocal',
                        artifact: {
                            source: 'url',
                            url: 'http://blong-artifact.default.svc.cluster.local/agent.zip',
                        },
                    },
                    crd: true,
                },
            },
        },
        // The deployment: how a served process reaches another realm, where its records go, and which
        // database it owns.
        release: {
            // How a deployed process finds another realm's process: the Service of that name.
            resolution: {impl: 'kubernetes'},
            // Every process of this deployment sends its records to the `viewer` realm, at the name its
            // port is published under (`@@D-950`).
            //
            // The lukaot service runs in that same process, which is what gives the Observe pages a
            // ledger to read: a `release` process starts none by default, because a *split*
            // deployment would start one service per replica, while this suite is a monolith whose
            // records are its own pod's (`@@D-1184`). A split deployment points `cluster.url` at a
            // deployed service instead — the observer adapter already prefers the address the
            // manifest publishes, and falls back to the conventional port.
            log: {
                destination: {host: 'viewer', port: 9999},
                cluster: {enabled: true, port: 9455},
            },
            // The gateway a deployment serves through: the account page is an administrator's, so
            // the caller is checked against the access realm before a handler runs. It lives here
            // rather than in `default` because a test run must serve without RBAC, and a child
            // loads only where its block exists.
            gateway: {
                authorize: 'access.authorization.list',
                port: 8080,
                static: {root: '/opt/deploy/suite/realm/blong-agent/dist'},
            },
            srv: {
                db: {
                    knex: {
                        connection: {
                            host: 'db',
                            port: 3306,
                            // The pair comes from the tenant's own file, not from a source tree
                            // (`@@D-857`): Secret `blong-releaserc-etc`, mounted at
                            // `/etc/blong_releaserc` and merged by `rc`.
                            database: 'blong-agent',
                        },
                    },
                },
            },
            /**
             * The broker the session feed reads and the telemetry producer writes.
             *
             * The address is the name the broker advertises rather than the Service's own, because a
             * Kafka client follows the advertisement: `kafka:29092` is the INTERNAL listener the
             * integration broker publishes, and the tree puts a Service of that name in the suite's
             * namespace (`externalServices.kafka`). Naming it here rather than in the tenant's rc
             * keeps a deployment of this suite working with no line to remember (`@@D-988`).
             */
            agent: {
                kafka: {
                    connection: {'metadata.broker.list': 'kafka:29092'},
                },
            },
            // The ticket realm ships in this suite because the worker and its tickets are one
            // deployment (`@@D-704`). What a deployment decides is here — and the two values that are
            // the run's own, `github.auth` and `githubWebhook.secret`, are sealed in the rc file it
            // mounts rather than read from the environment (`@@D-1086`).
            ticket: {
                github: {baseUrl: 'https://api.github.com'},
                // No `selfLogin`: a delivery caused by this realm's own push is recognised by the
                // revision it reports, so suppressing an account would only hide that account's
                // edits from the pull.
                // Ten minutes: a delivery is the fast path, and this is what catches a webhook the
                // cluster never delivered — a dropped packet must not leave a ticket stale forever.
                schedule: {intervalMs: 600_000},
            },
            // The account store the deployment keeps: the portal adds an account, the next maintenance
            // pass serves it. It lives here rather than in `default` because a test or simulator run
            // must answer from its configuration and never from a database (`@@D-797`, `@@F-641`).
            chat: {
                chatDispatch: {
                    // A channel remembers which persona it talks to, which is what makes a
                    // conversation outlive one message (`@@D-727`).
                    channelStore: 'db',
                    // And a message that arrives is a turn for this realm: keyed by `*` because the
                    // realm asks for the account that received it, so a `slack` key would never
                    // match and every message would take the fallback and be dropped.
                    forward: {'*': 'agent.chat.receive'},
                },
                slack: {
                    accountsMethod: 'chat.credential.list',
                    accountsSaveMethod: 'chat.credential.provision',
                },
            },
        },
        // A planning run and the migration Job each need every realm the suite can deploy. The webhook
        // hosts are declared here rather than in `default` because only a tree reads them: a test or
        // simulator run must not load the chat realm for an Ingress it will never write (`@@D-800`).
        k8s: {
            agent: {},
            chat: {
                slack: {
                    // A generation run writes a tree and exits, but every adapter still starts: a
                    // webhook that declares `listen: true` binds its port while the tree is written,
                    // and a machine where that port is forwarded or held fails the run after the work
                    // is done — which reads as a generation error (`@@F-902`). The ports and the
                    // ingresses stay, because they are what the tree publishes; only the listener
                    // goes.
                    listen: false,
                    k8sIngresses: {
                        chatSlack: {
                            tls: {secretName: 'chat-hook-tls'},
                            // The host's annotations, so the Viber path beside this one inherits them
                            // (`@@D-799`). An Ingress with a TLS secret nothing issues answers no
                            // handshake, and Slack cannot reach a request URL it cannot open.
                            annotations: {'cert-manager.io/cluster-issuer': 'letsencrypt-prod'},
                        },
                    },
                },
                viber: {
                    listen: false,
                    k8sIngresses: {
                        chatViber: {
                            tls: {secretName: 'chat-hook-tls'},
                        },
                    },
                },
            },
            // The mirror's webhook, which is the one path a tree has to publish besides the chat
            // hooks: the host and its certificate are the deployment's, the path is the adapter's.
            ticket: {
                githubWebhook: {
                    listen: false,
                    k8sIngresses: {
                        ticketGithub: {
                            tls: {secretName: 'ticket-hook-tls'},
                            annotations: {'cert-manager.io/cluster-issuer': 'letsencrypt-prod'},
                        },
                    },
                },
            },
            login: {},
            core: {},
            access: {},
            gateway: {},
            viewer: {},
        },
        upgrade: {
            agent: {},
            ticket: {},
            chat: {},
            login: {},
            core: {},
            access: {},
            gateway: {},
            viewer: {},
        },
        dev: {
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {},
            ticket: {
                // The mirror's driver, pointed where the run says: a test entry names its fake through
                // the rc env convention, and a deployment seals the token in its rc file
                // (`@@doc:patterns/ticket#plan-tickets`).
                github: {baseUrl: 'https://api.github.com'},
            },
        },
        // Carried beside `integration` when a real model is being exercised: a 14B model on a 32k
        // context wanders if the loop is left open, so the run caps the steps and the calls it may make
        // and gives a question longer than five seconds to be answered (`@@T-591`).
        ollama: {
            agent: {
                agentDispatch: {
                    maxSteps: 8,
                    maxToolCalls: 4,
                },
            },
            // The real-model group is listed here and nowhere else: it is a development aid that talks
            // to a model on the LAN, so a plain integration run — which is what CI makes — never
            // schedules it at all, rather than scheduling it and skipping every step.
            watch: {
                test: [
                    'test.agent.ticket',
                    'test.agent.session',
                    'test.agent.workspace',
                    'test.agent.recovery',
                    'test.agent.model',
                ],
            },
        },
        // The cross-realm seam, which needs the realm that asks and a platform that answers: run
        // `blong ./index.ts integration chat`. Only the seam group is scheduled, because
        // `questionMethod` is one setting for the whole process and every other group answers its
        // questions through `test.agent.question.echo` (`@@T-574`).
        chat: {
            rpcServer: {port: 0},
            gateway: {port: 0},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {
                agentDispatch: {
                    questionMethod: 'chat.prompt.ask',
                    questionTimeoutMs: 15_000,
                    // The fallback channel is never a ticket session's channel target (`@@D-1546`).
                    questionFallback: {platform: 'slack', conversationId: 'C-blong-ask'},
                    // The account the personas inherit. The simulator's is `chat`; a deployment points
                    // this at its own account in its rc file, because a persona names an account and a
                    // machine is what has one (`@@D-724`).
                    engineAccount: 'chat',
                },
            },
            chat: {
                // The intent that makes a channel remember which persona it talks to (`@@D-727`).
                //
                // `forward` is keyed by the account alias, not by the platform: the realm asks it for
                // the account that received the message, so a `slack` key would never match and every
                // message would take the `*` entry — which is how a real workspace ends up talking to
                // this realm and getting silence.
                chatDispatch: {
                    channelStore: 'db',
                    forward: {'*': 'agent.chat.receive'},
                },
                slack: {
                    server: {port: TEST_PORTS.slack},
                    accounts: {
                        demo: {
                            appId: 'A1',
                            clientId: 'T1',
                            botToken: 'xoxb-test',
                            signingSecret: 'slack-signing-secret',
                            url: simBase('slack'),
                        },
                    },
                },
                slackSim: {server: {port: TEST_PORTS.slackSim}},
            },
            // The empty block is what loads the simulator child.
            slackSim: {},
            testRealm: {},
            watch: {test: ['test.agent.chat', 'test.agent.persona']},
        },
        // The isolated lifecycle run: the real copilot runtime pointed at a scripted BYOK provider,
        // a temporary repository and a throwaway database. The chat realm and its Slack simulator
        // carry the channel workflow, and every dynamic address comes from the test's env overrides
        // under this trailing intent (`@@D-1365`, `@@D-1370`, `@@D-1371`).
        byok: {
            rpcServer: {port: 0},
            gateway: {port: 0, authorize: 'access.authorization.list'},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {
                agentDispatch: {
                    engineAccount: 'byok',
                    questionMethod: 'chat.prompt.ask',
                    // The integration block answers both through the test stub, which would swallow
                    // the run's final words instead of posting them to the plan channel.
                    replyMethod: 'chat.out.message.send',
                    questionTimeoutMs: 60_000,
                    questionCloseMethod: 'chat.prompt.close',
                    workerStart: false,
                    shellEnabled: true,
                    personaPresets: {
                        plan: {
                            title: 'Plan agent',
                            description: 'Drafts and executes a plan in its channel.',
                            workspaceMode: 'none',
                            tools: ['askHuman', 'finish'],
                            sortOrder: 20,
                        },
                    },
                },
            },
            ticket: {},
            chat: {
                chatDispatch: {
                    channelStore: 'db',
                    forward: {'*': 'agent.chat.receive'},
                },
                slack: {
                    server: {port: TEST_PORTS.slack},
                    accounts: {
                        demo: {
                            appId: 'A1',
                            clientId: 'T1',
                            botToken: 'xoxb-test',
                            signingSecret: 'slack-signing-secret',
                            url: simBase('slack'),
                        },
                    },
                },
                slackSim: {server: {port: TEST_PORTS.slackSim}},
            },
            slackSim: {},
            testRealm: {},
            watch: {test: ['test.agent.byok']},
        },
        // The real thing: a platform's own workspace, no simulator and no scripted account. It exists so
        // a machine's account can live in `.blong_slackrc` — the rc file is named after the last intent,
        // and a suffix of its own is what keeps a laptop's bot token out of every `integration chat` run
        // (`@@F-667`). Run `blong ./index.ts dev slack`, or `b slack`.
        slack: {
            rpcServer: {port: 0},
            gateway: {port: 0},
            // Every namespace this deployment serves is in this one process, so a dispatch to itself
            // must not leave it: without in-process resolution the webhook's hop to `chat.in.receive`
            // goes out over a socket to a name only a cluster has, hangs, and — because the platform is
            // answered before the realm runs — drops the message with nothing to show for it (`@@F-669`).
            remote: {canSkipSocket: true},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {
                agentDispatch: {
                    // A conversation is answered by the consumer the chat realm forwards to, and a
                    // person reading a channel gets longer than a test's fifteen seconds to answer the
                    // persona question.
                    questionMethod: 'chat.prompt.ask',
                    questionTimeoutMs: 120_000,
                    continuationMinutes: 1440,
                    // A chat deployment claims no tickets: the pool's tickets name accounts it does not
                    // have, and a tick that asks about one takes the process down with it (`@@F-670`).
                    // The recovery scan is off for the same reason — its sessions are a test's.
                    workerStart: false,
                },
            },
            chat: {
                chatDispatch: {
                    channelStore: 'db',
                    forward: {'*': 'agent.chat.receive'},
                },
                // The account itself is the machine's: `chat.slack.accounts` is merged from the rc,
                // because a bot token and a signing secret are not a source tree's to hold.
                slack: {server: {port: 8095}},
            },
        },
        // The wake-up channel, when a broker is configured: run `blong ./index.ts integration notify`.
        // Only the notify group is scheduled, because a wake changes *when* a resume happens rather
        // than what it does, and the connection is the point of the run (`@@T-560`).
        notify: {
            rpcServer: {port: 0},
            gateway: {port: 0},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {},
            testRealm: {},
            watch: {test: ['test.agent.notify']},
        },
        integration: {
            rpcServer: {port: 0},
            // The authorization hook is on here as well as in `release`: the tap
            // authorization test calls the shared counter through the gateway and proves
            // the two-role grant, so a test run without it would assert nothing.
            gateway: {port: 0, authorize: 'access.authorization.list'},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {
                // A test answers the human question through its own method: the chat realm is not a
                // child of this one, and a question with nowhere to go would park for thirty minutes.
                agentDispatch: {
                    questionMethod: 'test.agent.question.echo',
                    // The chat realm is not a child in this run, so replies use the same test stub.
                    replyMethod: 'test.agent.question.echo',
                    // Channel title updates are recorded by a stub so tests can assert them.
                    channelTitleMethod: 'test.agent.channel.title',
                    questionTimeoutMs: 5_000,
                    // The tag a test's tickets carry: an integration run must never claim a real plan
                    // ticket, and a ticket left by an earlier run is not this run's to take.
                    ticket: {tagName: 'agent-test'},
                    // The room a question with no plan channel falls back to (`@@D-1546`).
                    questionFallback: {platform: 'slack', conversationId: 'C-blong-ask'},
                },
            },
            ticket: {},
            testRealm: {},
            // Every group the realm runs is listed here, or the watch runner never executes it.
            watch: {
                test: [
                    'test.agent.ticket',
                    'test.agent.session',
                    'test.agent.workspace',
                    'test.agent.recovery',
                    'test.agent.native',
                    // A runtime account answers one turn where one is reachable, and says nothing
                    // where it is not (`@@T-777`).
                    'test.agent.copilot',
                    // The list and the tail a session page reads (`@@T-792` `@@T-793`).
                    'test.agent.feed',
                ],
            },
        },
        // The browser run: `blong-dev playwright` starts this suite beside the Vite dev server and
        // drives the session page (`@@T-801`). Telemetry comes from the ring rather than a topic,
        // because a Playwright machine has no broker and the page must not be the thing that
        // notices (`@@D-988`, `@@D-1008`). The group below is the only one a browser may start, and
        // it exists to give the page a conversation to draw.
        playwright: {
            rpcServer: {port: 0},
            gateway: {port: 0},
            srv: {},
            core: {},
            access: {},
            login: {},
            agent: {
                agentDispatch: {
                    questionMethod: 'test.agent.question.echo',
                    questionTimeoutMs: 5_000,
                    telemetry: {source: 'memory'},
                },
                engine: {
                    // The scripted account the liveness spec prompts a settled session with: it
                    // pauses long enough for the running controls to be asserted, then finishes
                    // without a model key (`@@D-1550`).
                    accounts: {
                        sim: {
                            kind: 'sim',
                            mode: 'step',
                            script: [
                                {
                                    toolCall: {
                                        toolName: 'runCommand',
                                        args: {
                                            command: process.execPath,
                                            args: ['-e', 'setTimeout(() => {}, 2500)'],
                                        },
                                    },
                                },
                                {text: 'Finished the scripted turn.'},
                            ],
                        },
                    },
                },
            },
            testRealm: {testRun: {serverGroups: ['test.agent.ui']}},
            // The conversation the page is opened on. It is written at boot, through the same two
            // handlers an engine uses, so the spec needs no seeding surface of its own: it opens the
            // page and reads what this run published (`@@T-801`).
            watch: {test: ['test.agent.ui']},
        },
    },
}));
