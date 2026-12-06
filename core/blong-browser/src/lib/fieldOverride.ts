import type {IEnrichedFieldSchema, IFieldOverride, IWidgetConfig} from '@feasibleone/blong';

/**
 * `fieldOverride.ts` — one occurrence of a field, as the schema plus what this place changes.
 *
 * The schema is the property's definition and its default drawing; a card entry may name a few
 * things differently for the place it appears in — a detail panel that shows no titles, a card that
 * wants another widget — and everything it does not name has to survive. That merge is one function
 * so the two renderers (a form row and a watched detail row) cannot apply it differently, and so it
 * can be asserted without a browser.
 */
export function applyFieldOverride(
    schema: IEnrichedFieldSchema | undefined,
    override: IFieldOverride | undefined,
): IEnrichedFieldSchema | undefined {
    if (!schema || !override) return schema;
    return {
        ...schema,
        ...(override.title !== undefined && {title: override.title}),
        ...(override.readOnly !== undefined && {readOnly: override.readOnly}),
        ...(override.widget && {
            widget: {...schema.widget, ...override.widget} as IWidgetConfig,
        }),
    };
}
