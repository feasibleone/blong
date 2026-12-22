import {modelWarnings, withDefaults} from '@feasibleone/blong-fn/model';
import type {IModelSpec, IResolvedModelSpec} from '@feasibleone/blong';
import {renderHook} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import {useLayout} from '../hooks/useLayout.js';
import {useAppStore} from '../state/appStore.js';
import component from './component/subjectObjectComponent.js';
import {resolveModelReferences} from './compose.js';

function sportPart(): IModelSpec {
    return {
        subject: 'sport',
        object: 'config',
        pages: 'none',
        schema: {
            properties: {
                sport: {
                    title: 'Sport',
                    properties: {
                        competition: {
                            type: 'object',
                            title: 'Competition',
                            properties: {
                                defaultRoundCount: {title: 'Default rounds', type: 'integer'},
                            },
                        },
                        club: {
                            type: 'object',
                            title: 'Club',
                            properties: {
                                renewalNoticeDays: {title: 'Renewal notice', type: 'integer'},
                            },
                        },
                    },
                },
            },
        },
        cards: {
            competition: {
                label: 'Sport',
                widgets: ['sport.competition.defaultRoundCount', 'sport.club.renewalNoticeDays'],
            },
        },
    };
}

function partyPart(): IModelSpec {
    return {
        subject: 'party',
        object: 'config',
        pages: 'none',
        schema: {
            properties: {
                party: {
                    title: 'Party',
                    properties: {
                        person: {
                            type: 'object',
                            title: 'Person',
                            properties: {displayFormat: {title: 'Display format', type: 'string'}},
                        },
                    },
                },
            },
        },
        cards: {
            person: {label: 'Person', widgets: ['party.person.displayFormat']},
        },
    };
}

function editorModel(): IModelSpec {
    return {
        subject: 'core',
        object: 'config',
        objectTitle: 'Configuration',
        pages: 'single',
        schema: {
            properties: {
                core: {title: 'Core', properties: {}},
            },
        },
        cards: {},
        layouts: {
            edit: {
                orientation: 'left',
                items: [{id: 'core', label: 'Core', widgets: []}],
            },
        },
    };
}

function resolvingModel(): IModelSpec {
    return {
        subject: 'core',
        object: 'dashboard',
        pages: 'single',
        schema: {
            properties: {
                dashboard: {
                    title: 'Dashboard',
                    properties: {label: {title: 'Label', type: 'string'}},
                },
            },
        },
        cards: {
            main: {label: 'Main', widgets: ['dashboard.label']},
        },
        layouts: {
            editThumbIndex: {
                orientation: 'left',
                items: [
                    {id: 'core', label: 'Core', widgets: ['main', 'sport.config.competition']},
                ],
            },
        },
    };
}

function resolve(raw: IModelSpec, models: IModelSpec[]): IResolvedModelSpec {
    const byKey = Object.fromEntries(models.map(model => [`${model.subject}.${model.object}`, model]));
    return resolveModelReferences(raw, withDefaults(raw), byKey, withDefaults);
}

describe('resolveModelReferences', () => {
    it('imports a card referenced in editThumbIndex.items.widgets from another realm', () => {
        const resolved = resolve(resolvingModel(), [sportPart()]);

        expect(resolved.schema.properties?.sport).toBeDefined();
        expect(resolved.schema.properties?.dashboard).toBeDefined();
        expect(resolved.cards['sport.config.competition']).toEqual(
            sportPart().cards?.competition,
        );
        const layout = resolved.layouts.editThumbIndex as {
            orientation?: string;
            items: Array<{id: string; widgets: string[]}>;
        };
        expect(layout.orientation).toBe('left');
        expect(layout.items[0].widgets).toEqual([
            'main',
            'sport.config.competition',
        ]);
    });

    it('resolves the referenced card fields through the merged schema', () => {
        const resolved = resolve(resolvingModel(), [sportPart()]);
        const {result} = renderHook(() =>
            useLayout(resolved.schema as never, resolved.cards, 'editThumbIndex', resolved.layouts),
        );

        expect(result.current.cards['sport.config.competition'].fields).toEqual([
            'sport.competition.defaultRoundCount',
            'sport.club.renewalNoticeDays',
        ]);
        expect(result.current.allFields).toContain('sport.competition.defaultRoundCount');
        expect(result.current.allFields).toContain('dashboard.label');
    });

    it('drops a card reference whose model is not loaded without throwing', () => {
        const raw = resolvingModel();
        raw.layouts = {
            editThumbIndex: {
                orientation: 'left',
                items: [
                    {id: 'core', label: 'Core', widgets: ['main', 'missing.config.competition']},
                    {id: 'missing', label: 'Missing', widgets: ['missing.config.competition']},
                ],
            },
        };
        const resolved = resolve(raw, [sportPart()]);
        const layout = resolved.layouts.editThumbIndex as {
            items: Array<{id: string; widgets: string[]}>;
        };

        expect(layout.items.map(item => item.id)).toEqual(['core']);
        expect(layout.items[0].widgets).toEqual(['main']);
        expect(resolved.schema.properties?.missing).toBeUndefined();
        expect(resolved.cards['missing.config.competition']).toBeUndefined();
    });

    it('auto-discovers config models without the editor naming a realm', () => {
        const editor = editorModel();
        expect(JSON.stringify(editor)).not.toContain('sport');

        const resolved = resolve(editor, [sportPart(), partyPart()]);
        const layout = resolved.layouts.edit as {
            orientation?: string;
            items: Array<{id: string; label: string; widgets: string[]}>;
        };

        expect(resolved.schema.properties).toHaveProperty('core');
        expect(resolved.schema.properties).toHaveProperty('sport');
        expect(resolved.schema.properties).toHaveProperty('party');
        expect(resolved.cards['sport.config.competition']).toBeDefined();
        expect(resolved.cards['party.config.person']).toBeDefined();
        expect(layout.orientation).toBe('left');
        expect(layout.items.map(tab => tab.id)).toEqual(['core', 'sport', 'party']);
        expect(layout.items.map(tab => tab.label)).toEqual(['Core', 'Sport', 'Party']);
        expect(layout.items[1].widgets).toEqual(['sport.config.competition']);
        expect(layout.items[2].widgets).toEqual(['party.config.person']);
    });

    it('adds no tab for a config model that is not loaded', () => {
        const resolved = resolve(editorModel(), []);
        const layout = resolved.layouts.edit as {
            items: Array<{id: string; widgets: string[]}>;
        };

        expect(layout.items.map(tab => tab.id)).toEqual(['core']);
        expect(resolved.schema.properties?.sport).toBeUndefined();
    });

    it('leaves a field the referenced part does not declare out of the resolved card', () => {
        const part = sportPart();
        part.cards = {
            competition: {
                label: 'Sport',
                widgets: ['sport.competition.defaultRoundCount', 'sport.competition.inventedField'],
            },
        };
        const resolved = resolve(editorModel(), [part]);
        const {result} = renderHook(() =>
            useLayout(resolved.schema as never, resolved.cards, 'edit', resolved.layouts),
        );

        expect(result.current.cards['sport.config.competition'].fields).toEqual([
            'sport.competition.defaultRoundCount',
        ]);
        expect(result.current.allFields).toEqual(['sport.competition.defaultRoundCount']);
    });

    it('does not warn about a paged sort on a model with no browse page', () => {
        expect(modelWarnings(withDefaults(sportPart()))).toEqual([]);
    });
});

describe('subjectObjectComponent references', () => {
    function proxy() {
        return {
            handler: {
                subjectObjectSchema: vi.fn(async () => ({})),
            },
            lib: {
                merge: (_: unknown, ...parts: object[]) => Object.assign({}, ...parts),
                withDefaults,
                modelWarnings,
            },
        };
    }

    async function aggregate(models: IModelSpec[]) {
        const signals: unknown[] = [];
        const blong = proxy();
        const context: {
            portal?: object;
            menus: Record<string, Array<{title?: string; method?: string; items?: unknown[]}>>;
        } = {portal: {}, menus: {}};
        const components = await component.call(
            {
                config: {context},
                signal: {
                    browserModelIncomplete: (value: unknown) => signals.push(value),
                },
            } as never,
            models,
            blong as never,
        );
        return {components, context, blong, signals};
    }

    it('registers no page for a part model and one open page for a single model', async () => {
        const {components, context} = await aggregate([
            sportPart(),
            editorModel(),
            {
                subject: 'sport',
                object: 'club',
                nameField: 'club.clubName',
                schema: {properties: {club: {properties: {clubName: {title: 'Name'}}}}},
            },
        ]);

        expect(components['sport.config.browse']).toBeUndefined();
        expect(components['sport.config.open']).toBeUndefined();
        expect(components['sport.config.new']).toBeUndefined();

        expect(components['core.config.open']).toBeTypeOf('function');
        expect(components['core.config.browse']).toBeUndefined();
        expect(components['core.config.new']).toBeUndefined();

        expect(components['sport.club.browse']).toBeTypeOf('function');
        expect(components['sport.club.open']).toBeTypeOf('function');

        const menu = Object.values(context.menus).flat();
        expect(menu.some(entry => entry.method === 'sport.config.browse')).toBe(false);
        expect(menu.some(entry => entry.method === 'core.config.open')).toBe(true);
        expect(menu.some(entry => entry.method === 'core.config.browse')).toBe(false);
    });

    it('builds the single open page from the model schema without a server schema read', async () => {
        const {components, blong} = await aggregate([sportPart(), editorModel()]);
        const page = (await components['core.config.open']()) as {
            component: () => Promise<unknown>;
        };
        const PageComponent = await page.component();

        expect(PageComponent).toBeTypeOf('function');
        expect(blong.handler.subjectObjectSchema).not.toHaveBeenCalled();
    });

    it('prompts login when a deferred schema read fails with an auth error', async () => {
        useAppStore.setState(s => ({...s, loginPrompt: false, error: null}));
        const authError = Object.assign(new Error('Session expired'), {
            type: 'login.sessionExpired',
        });
        const {components, blong} = await aggregate([
            {
                subject: 'sport',
                object: 'club',
                nameField: 'club.clubName',
                schema: {properties: {club: {properties: {clubName: {title: 'Name'}}}}},
            },
        ]);
        (blong.handler.subjectObjectSchema as ReturnType<typeof vi.fn>).mockRejectedValue(
            authError,
        );
        const page = (await components['sport.club.open']()) as {
            component: () => Promise<unknown>;
        };
        await expect(page.component()).rejects.toBe(authError);
        expect(useAppStore.getState().loginPrompt).toBe(true);
        expect(useAppStore.getState().error).toBeNull();
    });
});

describe('resolveModelReferences related details', () => {
    function sportParticipation(): IModelSpec {
        return {
            subject: 'sport',
            object: 'participation',
            keyField: 'participationId',
            nameField: 'participation.participationFormat',
            schema: {
                properties: {
                    participation: {
                        title: 'Participation',
                        properties: {
                            editionId: {title: 'Edition', widget: {dropdown: 'sport.edition'}},
                            athleteId: {title: 'Athlete'},
                            participationFormat: {title: 'Format'},
                            participationStatus: {title: 'Status'},
                        },
                        widget: {
                            columns: ['editionId', 'athleteId', 'participationFormat'],
                        },
                    },
                },
            },
            cards: {
                identity: {
                    label: 'Participation',
                    widgets: [
                        'participation.editionId',
                        'participation.athleteId',
                        'participation.participationFormat',
                    ],
                },
            },
            layouts: {
                edit: [['identity']],
            },
        };
    }

    function sportAthlete(detail: {object: string; [key: string]: unknown}) {
        return {
            subject: 'sport',
            object: 'athlete',
            nameField: 'athlete.personName',
            schema: {
                properties: {
                    athlete: {
                        properties: {
                            athleteId: {},
                            firstName: {title: 'First Name'},
                            personName: {title: 'Full Name'},
                        },
                    },
                },
            },
            cards: {
                identity: {label: 'Identification', widgets: ['athlete.firstName']},
            },
            layouts: {
                edit: {
                    orientation: 'left',
                    items: [
                        {id: 'edit', label: 'Athlete', widgets: ['identity']},
                        ...(detail.presentation === 'card'
                            ? []
                            : [
                                  {
                                      id: 'results',
                                      label: 'Results',
                                      widgets: ['details-participation'],
                                  },
                              ]),
                    ],
                },
            },
            details: [detail],
        } as IModelSpec;
    }

    it('resolves same-subject related model schema, cards, layouts and hides the FK', () => {
        const raw = sportAthlete({object: 'participation', foreignKey: 'athleteId'});
        const resolved = resolve(raw, [raw, sportParticipation()]);
        const property = resolved.schema.properties?.participation as {
            type?: string;
            widget?: {
                keyField?: string;
                columns?: string[];
                foreignKey?: string;
                detailEditor?: {
                    schema: {properties?: Record<string, {properties?: Record<string, unknown>}>};
                    cards?: Record<string, unknown>;
                };
            };
            items?: {properties?: Record<string, unknown>};
        };
        expect(property.type).toBe('array');
        expect(property.widget?.keyField).toBe('participationId');
        expect(property.widget?.columns).toEqual(['editionId', 'participationFormat']);
        expect(property.items?.properties?.athleteId).toBeUndefined();
        expect(property.items?.properties?.participationStatus).toBeDefined();
        expect(property.widget?.detailEditor?.cards?.identity).toBeDefined();
        expect(
            property.widget?.detailEditor?.schema?.properties?.participation?.properties
                ?.athleteId,
        ).toBeUndefined();
        expect(resolved.cards['details-participation']).toBeDefined();
        const layout = resolved.layouts.edit as {items: Array<{id: string; widgets: unknown[]}>};
        expect(layout.items.some(item => item.id === 'results')).toBe(true);
    });

    it('resolves a qualified realm.table reference', () => {
        const attachment: IModelSpec = {
            subject: 'document',
            object: 'attachment',
            schema: {
                properties: {
                    attachment: {
                        properties: {
                            attachmentId: {},
                            fileName: {title: 'File'},
                            athleteId: {title: 'Athlete'},
                        },
                        widget: {columns: ['fileName', 'athleteId']},
                    },
                },
            },
        };
        const raw = sportAthlete({object: 'document.attachment', foreignKey: 'athleteId'});
        const resolved = resolve(raw, [raw, attachment]);
        const property = resolved.schema.properties?.attachment as {
            items?: {properties?: Record<string, unknown>};
            widget?: {columns?: string[]};
        };
        expect(property.items?.properties?.fileName).toBeDefined();
        expect(property.items?.properties?.athleteId).toBeUndefined();
        expect(property.widget?.columns).toEqual(['fileName']);
        expect(resolved.details[0].modelKey).toBe('document.attachment');
        expect(resolved.details[0].subject).toBe('document');
    });

    it('lets host schema, columns and card overrides win over the related model', () => {
        const raw = sportAthlete({
            object: 'participation',
            foreignKey: 'athleteId',
            schema: {
                properties: {
                    participation: {
                        properties: {
                            participationStatus: {title: 'Host Status'},
                        },
                    },
                },
            },
            cards: {
                identity: {label: 'Host card', widgets: ['participation.participationStatus']},
            },
        });
        raw.schema = {
            properties: {
                ...(raw.schema?.properties ?? {}),
                participation: {
                    widget: {columns: ['participationStatus', 'athleteId']},
                },
            },
        };
        const resolved = resolve(raw, [raw, sportParticipation()]);
        const property = resolved.schema.properties?.participation as {
            widget?: {columns?: string[]; detailEditor?: {cards?: Record<string, {label?: string}>}};
            items?: {properties?: Record<string, {title?: string}>};
        };
        expect(property.items?.properties?.participationStatus?.title).toBe('Host Status');
        expect(property.widget?.columns).toEqual(['participationStatus']);
        expect(property.widget?.detailEditor?.cards?.identity?.label).toBe('Host card');
    });

    it('uses page placement by default and card placement inside a named tab without a duplicate tab', () => {
        const pageRaw = sportAthlete({object: 'participation', foreignKey: 'athleteId'});
        (pageRaw.layouts as {edit: {items: unknown[]}}).edit.items = [
            {id: 'edit', label: 'Athlete', widgets: ['identity']},
        ];
        const page = resolve(pageRaw, [pageRaw, sportParticipation()]);
        const pageLayout = page.layouts.edit as {items: Array<{id: string}>};
        expect(pageLayout.items.map(item => item.id)).toContain('details-participation');

        const cardRaw = sportAthlete({
            object: 'participation',
            foreignKey: 'athleteId',
            presentation: 'card',
            tab: 'edit',
        });
        const card = resolve(cardRaw, [cardRaw, sportParticipation()]);
        const cardLayout = card.layouts.edit as {
            items: Array<{id: string; widgets: unknown[]}>;
        };
        expect(cardLayout.items.map(item => item.id)).not.toContain('details-participation');
        expect(cardLayout.items[0].widgets).toContain('details-participation');
        expect(card.cards['details-participation']).toBeDefined();
    });

    it('warns when a referenced related model is not loaded', () => {
        const raw = sportAthlete({object: 'missing.participation', foreignKey: 'athleteId'});
        const resolved = resolve(raw, [raw]);
        expect(resolved.details[0].modelFound).toBe(false);
        expect(resolved.detailWarnings?.join('\n')).toContain('missing.participation');
        expect(modelWarnings(resolved).join('\n')).toContain('not loaded');
    });

    it('keeps a legacy inline detail declaration untouched', () => {
        const raw: IModelSpec = {
            subject: 'sport',
            object: 'athlete',
            nameField: 'athlete.personName',
            schema: {
                properties: {
                    athlete: {properties: {athleteId: {}, personName: {title: 'Name'}}},
                    capability: {
                        items: {
                            properties: {
                                capabilityId: {},
                                capabilityName: {title: 'Capability'},
                                granted: {title: 'Granted', type: 'boolean'},
                            },
                        },
                        widget: {type: 'table', columns: ['capabilityName', 'granted']},
                    },
                },
            },
            details: [{object: 'capability'}],
        };
        const related: IModelSpec = {
            subject: 'sport',
            object: 'capability',
            schema: {
                properties: {
                    capability: {
                        properties: {
                            capabilityName: {title: 'Capability'},
                            description: {title: 'Description'},
                        },
                    },
                },
            },
        };
        const resolved = resolve(raw, [raw, related]);
        const property = resolved.schema.properties?.capability as {
            widget?: {detailEditor?: unknown; columns?: string[]};
            items?: {properties?: Record<string, unknown>};
        };
        expect(property.widget?.detailEditor).toBeUndefined();
        expect(Object.keys(property.items?.properties ?? {})).toEqual([
            'capabilityId',
            'capabilityName',
            'granted',
        ]);
    });

    it('refuses a self-reference without recursing', () => {
        const raw = sportAthlete({object: 'athlete'});
        const resolved = resolve(raw, [raw]);
        expect(resolved.details[0].modelFound).toBe(false);
        expect(resolved.detailWarnings?.join('\n')).toContain('references its own model');
    });
});
