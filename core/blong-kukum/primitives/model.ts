import {capitalize, checkObject, checkSubject, type PrimitiveDescriptor} from '../engine.ts';
import {isDefaultExport, isGroupSource, layerFiles} from './groupFiles.ts';
import {seedRowName} from './shared.ts';

/** `model` — the IModelSpec that drives the generated CRUD pages. */

const model: PrimitiveDescriptor = {
    id: 'model',
    title: 'Model spec / fixture',
    skill: 'blong-model',
    summary:
        'IModelSpec driving Browse/New/Open/Report pages (meta/model) and mock fixtures (meta/fixture).',
    kinds: ['model', 'fixture'],
    defaultKind: 'model',
    roots: ['meta/model', 'meta/fixture'],
    check(ctx) {
        return [...checkSubject(ctx.subject), ...checkObject(ctx.object)];
    },
    async audit({host, root}) {
        const messages: string[] = [];
        const modelDir = host.join(root, 'meta/model');
        if (host.existsSync(modelDir)) {
            for (const entry of await host.scan(modelDir)) {
                if (!entry.isFile() || !isGroupSource(entry.name)) continue;
                const path = `meta/model/${entry.name}`;
                const source = String(host.readFileSync(host.join(modelDir, entry.name), {encoding: 'utf-8'}));
                if (!isDefaultExport(source) || !/\bmodel\s*\(/.test(source)) {
                    messages.push(`${path} must default-export model()`);
                    continue;
                }
                if (!/\bsubject\s*:/.test(source) || !/\bobject\s*:/.test(source)) {
                    messages.push(`${path} must declare subject and object`);
                }
            }
        }
        for (const file of await layerFiles(host, root)) {
            if (file.path.startsWith('meta/model/')) continue;
            if (/\bexport\s+default\s+model\s*\(/.test(file.source)) {
                const name = file.path.split('/').pop();
                messages.push(
                    `${file.path} defines model() outside meta/model; move it to meta/model/${name}`,
                );
            }
        }
        return messages;
    },
    files(ctx) {
        const Entity = capitalize(ctx.object);
        /**
         * Matches the `blong-kopi` template naming (`$subject$ObjectModel.ts`), so
         * regenerating a model replaces the scaffolded one instead of leaving two
         * models claiming the same entity.
         */
        const Name = `${ctx.subject}${Entity}`;
        /**
         * The model system resolves `${...}` placeholders in toolbar params.
         * They are assembled here rather than written literally so the
generated
         * spec keeps them verbatim without template-literal escaping.
         */
        const current = '$' + '{current}';
        const idPlaceholder = '$' + '{' + ctx.object + 'Id}';
        // The scaffolding template ships this file too (`blong-kopi/meta/fixture/$subjectFixture.ts`),
        // and a scaffolded realm receives that copy verbatim. `engine.test.ts` compares the two
        // structurally — handler name, the keyed object, and the row fields this descriptor
        // declares — because the template's rows are its own sample data (they mirror its test
        // seed, and its Open story opens record 101); the comments differ on purpose.
        //
        // The rows carry the same ids and names as the seed template, plus a `(fixture)`
        // marker: the Storybook toolbar serves the same stories from either source, so the
        // Open story has to find its record in both, and the marker is what makes the
        // Backend item's effect visible.
        if (ctx.kind === 'fixture') {
            return [
                {
                    path: `meta/fixture/${ctx.subject}Fixture.ts`,
                    content: `import {handler} from '@feasibleone/blong';

/**
 * meta/fixture/${ctx.subject}Fixture.ts — sample rows for Storybook.
 *
 * A plain \`handler()\`, named ${ctx.subject}Fixture: the mock adapter matches
 * this folder's group (${ctx.subject}.fixture) and reads the data by calling
 * \`blong.handler['${ctx.subject}Fixture']\`. It must NOT use the \`fixture()\`
 * factory — that one describes mock OpenAPI subjects/dropdowns, a different
 * shape entirely.
 *
 * \`browser.ts\` has to glob \`meta/fixture/**/*.ts\`, or the handler never
 * reaches the adapter and every story renders empty.
 *
 * The rows mirror \`meta/dbTest/${ctx.subject}${Entity}Merge.yaml\` — same ids, same
 * names plus a \`(fixture)\` marker — because a story must load in both modes: this
 * file feeds the Storybook mock path and the seed feeds the database path, and the
 * marker is what makes the toolbar's Backend item visibly do something.
 */
export default handler(
    () =>
        async function ${ctx.subject}Fixture() {
            return {
                '${ctx.subject}.${ctx.object}': [
                    {
                        ${ctx.object}Id: 101,
                        ${ctx.object}Name: '${seedRowName(ctx.object)} (fixture)',
                        ${ctx.object}Status: 'draft',
                    },
                    {
                        ${ctx.object}Id: 102,
                        ${ctx.object}Name: 'Sample ${Entity} Two (fixture)',
                        ${ctx.object}Status: 'sent',
                    },
                ],
            };
        },
);
`,
                },
            ];
        }
        return [
            {
                path: `meta/model/${Name}Model.ts`,
                content: `import {model} from '@feasibleone/blong';

/**
 * meta/model/${Name}Model.ts — model spec for the \`${ctx.object}\` entity.
 *
 * Drives the auto-generated Browse/New/Open pages. \`public: true\` exposes the
 * standard CRUD operations on the gateway, validated by blong-server's
 * subject.validation — no manual gateway override is needed.
 *
 * The field names here must match meta/type/${ctx.subject}.ts: the Playwright
 * helpers drive this page by name, so a rename has to happen in both places.
 */
export default model(
    () =>
        async function ${Name}Model() {
            return {
                subject: '${ctx.subject}',
                object: '${ctx.object}',
                objectTitle: '${Entity}',
                public: true,
                // Persist get/add/edit through the generated multi-crud stored procedure.
                storedProcedure: true,
                nameField: '${ctx.object}.${ctx.object}Name',
                schema: {
                    properties: {
                        ${ctx.object}: {
                            properties: {
                                ${ctx.object}Name: {title: 'Name', filter: true, sort: true},
                                ${ctx.object}Status: {
                                    title: 'Status',
                                    widget: {
                                        options: [
                                            {value: 'draft', label: 'Draft'},
                                            {value: 'sent', label: 'Sent'},
                                            {value: 'paid', label: 'Paid'},
                                            {value: 'void', label: 'Void'},
                                        ],
                                    },
                                },
                            },
                            widget: {columns: ['${ctx.object}Name', '${ctx.object}Status']},
                        },
                    },
                },
                cards: {
                    browse: {label: '${Entity}s', widgets: ['${ctx.object}']},
                    edit: {
                        label: '${Entity} Details',
                        widgets: ['${ctx.object}.${ctx.object}Name', '${ctx.object}.${ctx.object}Status'],
                    },
                },
                browser: {
                    title: '${Entity}s',
                    icon: 'pi pi-file',
                    toolbar: [
                        {
                            label: 'Create',
                            icon: 'pi pi-plus',
                            action: 'component/${ctx.subject}.${ctx.object}.new',
                            permission: '${ctx.subject}${Entity}Add',
                        },
                        {
                            label: 'Edit',
                            icon: 'pi pi-pencil',
                            enabled: 'current',
                            method: 'component/${ctx.subject}.${ctx.object}.open',
                            params: '${current}',
                        },
                        {
                            label: 'Delete',
                            icon: 'pi pi-trash',
                            enabled: 'selected',
                            confirm: 'Delete selected ${ctx.object}?',
                            method: '${ctx.subject}.${ctx.object}.remove',
                            refresh: true,
                            params: {${ctx.object}Id: '${idPlaceholder}'},
                        },
                    ],
                },
            };
        },
);
`,
            },
        ];
    },
};

export default model;
