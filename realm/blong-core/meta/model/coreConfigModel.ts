import {model} from '@feasibleone/blong';

/**
 * `coreConfigModel` — the configuration editor.
 *
 * Every loaded model with `object: 'config'` and `pages: 'none'` contributes its cards and a tab
 * automatically, so the editor names no realm. Its own settings live under `schema.properties.core`
 * because the stored document is keyed by realm name. The edit layout is the left tabbed shell the
 * discovered realms are appended to.
 */
export default model(
    () =>
        async function coreConfigModel() {
            return {
                subject: 'core',
                object: 'config',
                objectTitle: 'Configuration',
                pages: 'single',
                menu: {group: 'Setup', title: 'Configuration', icon: 'pi pi-cog'},
                browser: {
                    title: 'Configuration',
                    icon: 'pi pi-cog',
                    permission: {
                        browse: 'core.config.get',
                        add: 'core.config.edit',
                        edit: 'core.config.edit',
                        delete: 'core.config.edit',
                    },
                },
                schema: {
                    properties: {
                        core: {
                            title: 'Core',
                            properties: {},
                        },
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
        },
);
