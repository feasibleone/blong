import type {
    ICardConfig,
    IEnrichedSchema,
    IHandlerProxy,
    IResolvedModelSpec,
} from '@feasibleone/blong';
import type {LayoutConfig} from '../../hooks/useLayout.js';

export async function subjectObjectOpen(model: IResolvedModelSpec, blong: IHandlerProxy<unknown>) {
    const {objectTitle, keyField, browser, methods, subject, object} = model;

    return async () => ({
        title: `Edit ${objectTitle}`,
        permission: browser.permission.edit,
        icon: 'pi pi-pencil',
        component: async (params?: Record<string, unknown>) => {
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
            const loadParams =
                model.pages === 'single' || !params
                    ? undefined
                    : params[keyField] !== undefined
                      ? {[keyField]: params[keyField]}
                      : undefined;
            function OpenPage(props: Record<string, unknown>) {
                return Editor({
                    schema,
                    cards: model.cards as Record<string, ICardConfig>,
                    layout: model.openLayout,
                    layouts: model.layouts as Record<string, LayoutConfig>,
                    loadAction: methods.get,
                    loadParams,
                    saveAction: methods.edit,
                    mode: 'edit',
                    editable: true,
                    title: `Edit ${objectTitle}`,
                    feedbackContext: {subject, object, page: 'open'},
                    modelObject: object,
                    details: model.details,
                    ...props,
                });
            }

            return OpenPage;
        },
    });
}
