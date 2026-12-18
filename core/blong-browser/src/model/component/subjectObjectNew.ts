import type {
    ICardConfig,
    IEnrichedSchema,
    IHandlerProxy,
    IResolvedModelSpec,
} from '@feasibleone/blong';
import type {LayoutConfig} from '../../hooks/useLayout.js';

export async function subjectObjectNew(model: IResolvedModelSpec, blong: IHandlerProxy<unknown>) {
    const {objectTitle, browser, methods, subject, object} = model;

    return async () => ({
        title: `Create ${objectTitle}`,
        permission: browser.permission.add,
        icon: 'pi pi-plus',
        component: async () => {
            const [schemaOverride, {Editor}] = await Promise.all([
                model.pages === 'single'
                    ? Promise.resolve(undefined)
                    : blong.handler.subjectObjectSchema<IEnrichedSchema>(
                          {subject, object},
                          {},
                      ),
                import('../../components/Editor/Editor.js'),
            ]);

            const schema = schemaOverride
                ? blong.lib.merge({}, model.schema, schemaOverride)
                : (model.schema as IEnrichedSchema);
            // Hoisted outside NewPage so the object reference is stable across renders —
            // an inline object literal would create a new identity on every render and
            // trigger the Form's value-sync effect (useEffect([value, reset])) on every
            // dirty-state transition, calling reset({}) and wiping the user's input.
            const defaultValue: Record<string, unknown> = {};
            // Hoisted outside NewPage so the object reference is stable across renders —
            // an inline object literal would create a new identity on every render and
            // trigger the Editor's tab-title effect every time, causing an infinite loop.
            const title = {new: `Create ${objectTitle}`, edit: `Edit ${objectTitle}`};
            function NewPage(props: Record<string, unknown>) {
                return Editor({
                    schema,
                    cards: model.cards as Record<string, ICardConfig>,
                    layout: 'edit',
                    layouts: model.layouts as Record<string, LayoutConfig>,
                    loadAction: methods.get,
                    createAction: methods.add,
                    saveAction: methods.edit,
                    value: defaultValue,
                    mode: 'new',
                    editable: false,
                    title,
                    feedbackContext: {subject, object, page: 'new'},
                    modelObject: object,
                    details: model.details,
                    ...props,
                });
            }

            return NewPage as unknown as React.ComponentType;
        },
    });
}
