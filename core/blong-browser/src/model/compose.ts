import type {
    FlatLayoutConfig,
    ICardConfig,
    ILayoutTabItem,
    IModelSpec,
    IPropertyOverride,
    IResolvedModelSpec,
    ISchemaOverlay,
    ISplitLayoutConfig,
    ITabLayoutConfig,
    LayoutConfig,
    LayoutRow,
} from '@feasibleone/blong';

type ModelsByKey = Record<string, IModelSpec | undefined>;

/** A layout entry naming a card in another loaded model as `<subject>.<object>.<card>`. */
interface ICardReference {
    modelKey: string;
    cardName: string;
    target: IModelSpec;
    card: ICardConfig;
    key: string;
}

/** Capitalize the first letter, skipping a leading `$` placeholder. */
function capital(s: string): string {
    return s.replace(/^(\$*)([a-z])/, (_m, pre: string, c: string) => pre + c.toUpperCase());
}

/** Whether a layout config is a tab or steps layout. */
function isTabLayout(config: LayoutConfig): config is ITabLayoutConfig {
    return !Array.isArray(config) && 'items' in config;
}

/** Whether a layout config is a split layout. */
function isSplitLayout(config: LayoutConfig): config is ISplitLayoutConfig {
    return (
        !Array.isArray(config) &&
        (config as ISplitLayoutConfig).type === 'split' &&
        'panels' in config
    );
}

/** Match the longest loaded model key that prefixes a qualified card reference. */
function matchReference(value: string, models: ModelsByKey): ICardReference | undefined {
    let matchedKey = '';
    for (const key of Object.keys(models)) {
        if (!value.startsWith(`${key}.`)) continue;
        if (key.length <= matchedKey.length) continue;
        const cardName = value.slice(key.length + 1);
        if (!cardName) continue;
        matchedKey = key;
    }
    if (!matchedKey) return undefined;
    const target = models[matchedKey];
    const cardName = value.slice(matchedKey.length + 1);
    const card = target?.cards?.[cardName];
    if (!target || !card) return undefined;
    return {modelKey: matchedKey, cardName, target, card, key: value};
}

/** Whether a string looks like a qualified card reference (`subject.object.card`). */
function looksQualified(value: string): boolean {
    return value.split('.').length >= 3;
}

interface IResolutionState {
    models: ModelsByKey;
    cards: Record<string, ICardConfig>;
    properties: Record<string, IPropertyOverride>;
    missing: string[];
}

/** Add the referenced model's schema properties, leaving existing declarations first. */
function mergeTargetSchema(state: IResolutionState, target: IModelSpec): void {
    for (const [name, property] of Object.entries(target.schema?.properties ?? {})) {
        if (!(name in state.properties)) state.properties[name] = property;
    }
}

/**
 * Resolve one layout card name: keep a local card, import a referenced model's card, or drop an
 * unknown qualified reference so an unloaded realm contributes no card.
 */
function resolveCardName(value: string, state: IResolutionState): string | undefined {
    if (state.cards[value]) return value;
    const reference = matchReference(value, state.models);
    if (reference) {
        mergeTargetSchema(state, reference.target);
        state.cards[reference.key] = reference.card;
        return reference.key;
    }
    if (looksQualified(value)) {
        state.missing.push(value);
        return undefined;
    }
    return value;
}

function resolveFlatRow(row: LayoutRow, state: IResolutionState): LayoutRow | undefined {
    if (typeof row === 'string') return resolveCardName(row, state);
    if (!Array.isArray(row)) return row;
    const kept: Array<string | string[]> = [];
    for (const item of row) {
        if (typeof item === 'string') {
            const name = resolveCardName(item, state);
            if (name) kept.push(name);
        } else if (Array.isArray(item)) {
            const group = item
                .map(name => resolveCardName(name, state))
                .filter((name): name is string => name !== undefined);
            if (group.length) kept.push(group);
        }
    }
    return kept.length ? kept : undefined;
}

function resolveTabItem(item: ILayoutTabItem, state: IResolutionState): ILayoutTabItem | undefined {
    if (item.component) return item;
    const widgets: Array<string | string[]> = [];
    for (const entry of item.widgets) {
        if (typeof entry === 'string') {
            const name = resolveCardName(entry, state);
            if (name) widgets.push(name);
        } else if (Array.isArray(entry)) {
            const group = entry
                .map(name => resolveCardName(name, state))
                .filter((name): name is string => name !== undefined);
            if (group.length) widgets.push(group);
        }
    }
    if (!widgets.length) return undefined;
    return {...item, widgets};
}

function resolveLayouts(
    layouts: Record<string, LayoutConfig>,
    state: IResolutionState,
): Record<string, LayoutConfig> {
    const result: Record<string, LayoutConfig> = {};
    for (const [key, layout] of Object.entries(layouts ?? {})) {
        if (Array.isArray(layout)) {
            result[key] = layout
                .map(row => resolveFlatRow(row, state))
                .filter((row): row is LayoutRow => row !== undefined) as FlatLayoutConfig;
        } else if (isSplitLayout(layout)) {
            result[key] = {
                ...layout,
                panels: layout.panels
                    .map(panel => ({
                        ...panel,
                        cards: panel.cards
                            .map(name => resolveCardName(name, state))
                            .filter((name): name is string => name !== undefined),
                    }))
                    .filter(panel => panel.cards.length > 0),
            };
        } else if (isTabLayout(layout)) {
            result[key] = {
                ...layout,
                items: layout.items
                    .map(item => resolveTabItem(item, state))
                    .filter((item): item is ILayoutTabItem => item !== undefined),
            };
        } else {
            result[key] = layout;
        }
    }
    return result;
}

/** Collect every leaf field path under one schema property, used when a part declares no cards. */
function leafPaths(
    properties: Record<string, IPropertyOverride> | undefined,
    prefix: string,
): string[] {
    const paths: string[] = [];
    for (const [name, property] of Object.entries(properties ?? {})) {
        const path = `${prefix}.${name}`;
        const nested = (property as {properties?: Record<string, IPropertyOverride>} | undefined)
            ?.properties;
        if (nested && typeof nested === 'object' && Object.keys(nested).length) {
            paths.push(...leafPaths(nested, path));
        } else {
            paths.push(path);
        }
    }
    return paths;
}

function tabWidgetNames(item: ILayoutTabItem): string[] {
    return item.widgets.flatMap(entry => (Array.isArray(entry) ? entry : [entry]));
}

/**
 * Resolve references from a model's layouts: a card named `<subject>.<object>.<card>` is imported
 * from the loaded model with that key, including its schema properties. A config model with a page
 * (`object: 'config'`) also auto-discovers every loaded `object: 'config'`, `pages: 'none'` model
 * and adds a tab per realm, so no realm names another in the editor.
 */
export function resolveModelReferences(
    raw: IModelSpec,
    resolved: IResolvedModelSpec,
    models: ModelsByKey,
): IResolvedModelSpec {
    const state: IResolutionState = {
        models,
        cards: {...resolved.cards},
        properties: {...(resolved.schema?.properties ?? {})},
        missing: [],
    };
    const layouts = resolveLayouts(resolved.layouts ?? {}, state);

    const openLayout = resolved.openLayout;
    const isConfigEditor = raw.object === 'config' && (raw.pages ?? 'all') !== 'none';
    if (isConfigEditor) {
        const ownKey = `${raw.subject}.${raw.object}`;
        const parts: IModelSpec[] = [];
        for (const [key, model] of Object.entries(models)) {
            if (!model || key === ownKey) continue;
            if (model.object !== 'config' || (model.pages ?? 'all') !== 'none') continue;
            parts.push(model);
        }

        const existing = layouts[openLayout];
        const tabLayout: ITabLayoutConfig =
            existing && isTabLayout(existing)
                ? {...existing, items: [...existing.items]}
                : {orientation: 'left', items: []};
        if (!tabsHaveOwnTab(tabLayout, raw)) {
            tabLayout.items = [
                {
                    id: raw.subject,
                    label: raw.subjectTitle ?? capital(raw.subject),
                    widgets: ownRawCardNames(raw),
                },
                ...tabLayout.items,
            ];
        }
        layouts[openLayout] = tabLayout;

        for (const part of parts) {
            mergeTargetSchema(state, part);
            const rootKey = part.schema?.properties?.[part.subject]
                ? part.subject
                : part.object;
            const rootProperty = part.schema?.properties?.[rootKey] as
                | (IPropertyOverride & {properties?: Record<string, IPropertyOverride>})
                | undefined;
            const cardKeys: string[] = [];
            for (const [cardName, card] of Object.entries(part.cards ?? {})) {
                const key = `${part.subject}.${part.object}.${cardName}`;
                state.cards[key] = card;
                cardKeys.push(key);
            }
            if (!cardKeys.length) {
                const fields = leafPaths(rootProperty?.properties, rootKey);
                if (fields.length) {
                    const key = `${part.subject}.${part.object}.general`;
                    state.cards[key] = {
                        label: rootProperty?.title ?? part.objectTitle ?? capital(part.subject),
                        widgets: fields,
                    };
                    cardKeys.push(key);
                }
            }
            if (!cardKeys.length) continue;
            const alreadyPresent = tabLayout.items.some(
                item =>
                    item.id === part.subject ||
                    tabWidgetNames(item).some(name => cardKeys.includes(name)),
            );
            if (alreadyPresent) continue;
            const rootTitle = rootProperty?.title ?? part.objectTitle ?? capital(part.subject);
            const icon = part.menu?.icon ?? part.browser?.icon;
            tabLayout.items = [
                ...tabLayout.items,
                {
                    id: part.subject,
                    label: rootTitle,
                    ...(icon ? {icon} : {}),
                    widgets: cardKeys,
                },
            ];
        }
    }

    return {
        ...resolved,
        openLayout,
        schema: {...resolved.schema, properties: state.properties} as ISchemaOverlay,
        cards: state.cards,
        layouts,
    };
}

function ownRawCardNames(raw: IModelSpec): string[] {
    return Object.keys(raw.cards ?? {});
}

function tabsHaveOwnTab(layout: ITabLayoutConfig, raw: IModelSpec): boolean {
    return layout.items.some(item => item.id === raw.subject);
}
