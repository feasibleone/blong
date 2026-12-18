import type {
    FlatLayoutConfig,
    ICardConfig,
    ILayoutTabItem,
    IModelDetail,
    IModelDetailResolved,
    IModelSpec,
    IPropertyOverride,
    IResolvedModelSpec,
    ISchemaOverlay,
    ISplitLayoutConfig,
    ITabLayoutConfig,
    LayoutConfig,
    LayoutRow,
} from '@feasibleone/blong';
import {withDefaults} from '@feasibleone/blong-mock';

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

/** Whether a detail already declares a related-model reference rather than legacy inline fields. */
function hasRelatedHints(detail: IModelDetail): boolean {
    return Boolean(
        detail.foreignKey ||
            detail.keyField ||
            detail.presentation ||
            detail.tab ||
            detail.schema ||
            detail.cards ||
            detail.layouts ||
            detail.object.includes('.'),
    );
}

/** Clone a value deeply enough that resolving one host cannot mutate the loaded model. */
function cloneValue<T>(value: T): T {
    return structuredClone(value);
}

/** Remove the FK field from a property's field map and required list. */
function withoutForeignKey(
    property: IPropertyOverride | undefined,
    foreignKey: string,
): IPropertyOverride {
    const out = cloneValue(property ?? {});
    if (out.properties) delete out.properties[foreignKey];
    if (Array.isArray((out as {required?: unknown}).required)) {
        (out as {required?: string[]}).required = (
            (out as {required?: string[]}).required ?? []
        ).filter(field => field !== foreignKey);
    }
    return out;
}

/** A generated card placed inside an existing tab without duplicating it. */
function ensureCardInTab(
    layout: ITabLayoutConfig,
    tabId: string,
    cardId: string,
): ITabLayoutConfig {
    const items = layout.items.map(item => ({
        ...item,
        widgets: item.widgets.map(entry => (Array.isArray(entry) ? [...entry] : entry)),
    }));
    const hasCard = items.some(item =>
        item.widgets.some(entry =>
            Array.isArray(entry) ? entry.includes(cardId) : entry === cardId,
        ),
    );
    if (hasCard) return {...layout, items};
    const target = items.find(item => item.id === tabId);
    if (target) {
        target.widgets = [...target.widgets, cardId];
    } else if (items[0]) {
        items[0].widgets = [...items[0].widgets, cardId];
    } else {
        items.push({id: tabId, label: capital(tabId), widgets: [cardId]});
    }
    return {...layout, items};
}

function tabsHaveCard(layout: ITabLayoutConfig, cardId: string): boolean {
    return layout.items.some(item =>
        item.widgets.some(entry =>
            Array.isArray(entry) ? entry.includes(cardId) : entry === cardId,
        ),
    );
}

interface IDetailResolutionState {
    raw: IModelSpec;
    resolved: IResolvedModelSpec;
    models: ModelsByKey;
    properties: Record<string, IPropertyOverride>;
    cards: Record<string, ICardConfig>;
    layouts: Record<string, LayoutConfig>;
    warnings: string[];
}

/** Resolve one related-model detail and merge its schema/UI under the detail key. */
function resolveDetail(state: IDetailResolutionState, detail: IModelDetailResolved): void {
    const detailKey = detail.relatedObject;
    const hostKey = `${state.raw.subject}.${state.raw.object}`;
    const hostProperty = state.properties[detailKey];
    const hostInlineFields = Boolean(
        hostProperty?.items?.properties && Object.keys(hostProperty.items.properties).length > 0,
    );
    const rawDetail = (state.raw.details ?? []).find(entry => entry.object === detail.object);
    const legacyInline = hostInlineFields && !(rawDetail && hasRelatedHints(rawDetail));
    if (legacyInline) {
        detail.related = false;
        return;
    }
    detail.related = true;

    if (detail.modelKey === hostKey) {
        const warning = `[${hostKey}] detail ${detail.object} references its own model — ignored`;
        detail.warning = warning;
        detail.modelFound = false;
        state.warnings.push(warning);
        return;
    }

    const rawRelated = state.models[detail.modelKey];
    if (!rawRelated) {
        const warning = `[${hostKey}] related model ${detail.modelKey} is not loaded — detail ${detail.object} keeps its inline schema`;
        detail.warning = warning;
        detail.modelFound = false;
        state.warnings.push(warning);
        return;
    }
    detail.modelFound = true;

    const related = withDefaults(rawRelated);
    const relatedProperty = related.schema?.properties?.[detail.relatedObject];
    const relatedFields = relatedProperty?.properties ?? {};
    const detailOverrideProperty =
        detail.schema?.properties?.[detail.relatedObject] ??
        detail.schema?.properties?.[detailKey];
    const overrideFields = detailOverrideProperty?.properties ?? {};
    const hostFields = {
        ...(hostProperty?.properties ?? {}),
        ...(hostProperty?.items?.properties ?? {}),
    };

    const mergedFields: Record<string, IPropertyOverride> = {
        ...cloneValue(relatedFields),
        ...cloneValue(overrideFields),
        ...cloneValue(hostFields),
    };
    delete mergedFields[detail.foreignKey];

    // Host columns win; otherwise the related model's browse columns are reused, without the FK.
    const hostColumns = hostProperty?.widget?.columns as string[] | undefined;
    const relatedColumns = relatedProperty?.widget?.columns as string[] | undefined;
    const columns = (hostColumns ?? relatedColumns ?? Object.keys(mergedFields)).filter(
        column => column !== detail.foreignKey && column in mergedFields,
    );
    const actions =
        (hostProperty?.widget?.actions as Record<string, unknown> | undefined) ?? {
            allowAdd: true,
            allowEdit: true,
            allowDelete: true,
        };

    // The related model's declared cards/layouts back its row editor when it has any.
    const rawRelatedCards = rawRelated.cards ?? {};
    const relatedCardNames = Object.keys(rawRelatedCards);
    const cardsForEditor: Record<string, ICardConfig> = {};
    for (const name of relatedCardNames) {
        const card = related.cards?.[name] ?? rawRelatedCards[name];
        if (card) cardsForEditor[name] = cloneValue(card);
    }
    for (const [name, card] of Object.entries(detail.cards ?? {})) {
        cardsForEditor[name] = cloneValue(card);
    }
    const hasRelatedCards = Object.keys(cardsForEditor).length > 0;
    const detailEditor = hasRelatedCards
        ? (() => {
              const relatedSchema = cloneValue(related.schema ?? {});
              const editorProperties = {...(relatedSchema.properties ?? {})} as Record<
                  string,
                  IPropertyOverride
              >;
              editorProperties[detail.relatedObject] = withoutForeignKey(
                  {
                      ...(relatedProperty ?? {}),
                      properties: mergedFields,
                  },
                  detail.foreignKey,
              );
              const editorCards = {...cardsForEditor};
              const declaredLayouts = {
                  ...(related.layouts ?? {}),
                  ...(detail.layouts ?? {}),
              };
              const layoutKey = rawRelated.openLayout ?? 'edit';
              const editorLayouts: Record<string, LayoutConfig> = {};
              for (const [key, value] of Object.entries(declaredLayouts)) {
                  editorLayouts[key] = cloneValue(value);
              }
              let editorLayout = layoutKey;
              if (!(layoutKey in editorLayouts)) {
                  const cardNames = Object.keys(editorCards);
                  editorLayout = 'cards';
                  editorLayouts.cards = cardNames;
              }
              return {
                  schema: {...relatedSchema, properties: editorProperties},
                  cards: editorCards,
                  layouts: editorLayouts,
                  layout: editorLayout,
                  object: detail.relatedObject,
              };
          })()
        : undefined;

    state.properties[detailKey] = {
        ...(hostProperty ?? {}),
        title:
            hostProperty?.title && hostProperty.title !== capital(detailKey)
                ? hostProperty.title
                : (relatedProperty?.title ?? hostProperty?.title ?? capital(detailKey)),
        type: 'array',
        widget: {
            ...(hostProperty?.widget ?? {}),
            type: 'table',
            keyField: detail.keyField,
            actions,
            columns,
            foreignKey: detail.foreignKey,
            ...(detailEditor ? {detailEditor} : {}),
        },
        items: {
            type: 'object',
            properties: mergedFields,
        },
    } as IPropertyOverride;

    // Card: host override wins; otherwise make sure the generated card exists.
    const cardId = `details-${detailKey}`;
    if (!(cardId in state.cards)) {
        state.cards[cardId] = {
            label: capital(detailKey),
            widgets: [detailKey],
        };
    }

    // Placement: default auto page/tab; card presentation wires the generated card into an
    // existing tab instead of adding a duplicate tab.
    const layoutKeys = new Set<string>([state.resolved.openLayout ?? 'edit']);
    if ('edit' in state.layouts) layoutKeys.add('edit');
    for (const layoutKey of layoutKeys) {
        const layout = state.layouts[layoutKey];
        if (detail.presentation === 'card') {
            if (layout && isTabLayout(layout) && detail.tab) {
                state.layouts[layoutKey] = ensureCardInTab(layout, detail.tab, cardId);
            }
            continue;
        }
        if (layout && isTabLayout(layout)) {
            if (tabsHaveCard(layout, cardId)) continue;
            state.layouts[layoutKey] = {
                ...layout,
                items: [
                    ...layout.items,
                    {
                        id: cardId,
                        label: capital(detailKey),
                        widgets: [cardId],
                    },
                ],
            };
        }
    }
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

    const detailWarnings: string[] = [];
    if (resolved.details?.length) {
        const detailState: IDetailResolutionState = {
            raw,
            resolved,
            models,
            properties: state.properties,
            cards: state.cards,
            layouts,
            warnings: detailWarnings,
        };
        for (const detail of resolved.details) resolveDetail(detailState, detail);
    }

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
        ...(detailWarnings.length ? {detailWarnings} : {}),
    };
}

function ownRawCardNames(raw: IModelSpec): string[] {
    return Object.keys(raw.cards ?? {});
}

function tabsHaveOwnTab(layout: ITabLayoutConfig, raw: IModelSpec): boolean {
    return layout.items.some(item => item.id === raw.subject);
}
