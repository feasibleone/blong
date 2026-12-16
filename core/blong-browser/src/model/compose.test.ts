import type {IModelSpec, IResolvedModelSpec} from '@feasibleone/blong';
import {modelWarnings, withDefaults} from '@feasibleone/blong-mock';
import {renderHook} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';
import {useLayout} from '../hooks/useLayout.js';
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
    return resolveModelReferences(raw, withDefaults(raw), byKey);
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
            lib: {merge: (_: unknown, ...parts: object[]) => Object.assign({}, ...parts)},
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
});
