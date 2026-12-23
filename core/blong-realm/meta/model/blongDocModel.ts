import {model} from '@feasibleone/blong';

/**
 * `blongDocModel` — the API docs page generated from the deployment's inventory (`@@D-1314`).
 *
 * Each namespace of the deployment is a card showing the realm it is served from, its Deployment,
 * that realm's package version and a link opening its Swagger UI in a new tab. The table uses the
 * card grid view (`@@D-1316`) and the link cell renderer (`@@D-1315`); there are no CRUD actions.
 */
export default model(
    () =>
        async function blongDocModel() {
            return {
                subject: 'blong',
                object: 'doc',
                objectTitle: 'API docs',
                subjectTitle: 'Observe',
                menu: {title: 'API docs', icon: 'pi pi-book'},
                keyField: 'docId',
                nameField: 'doc.docName',
                browser: {
                    title: 'API docs',
                    icon: 'pi pi-book',
                    detail: false,
                    permission: {
                        browse: 'blong.doc.find',
                        add: 'blong.doc.find',
                        edit: 'blong.doc.find',
                        delete: 'blong.doc.find',
                    },
                    toolbar: [],
                },
                schema: {
                    properties: {
                        doc: {
                            properties: {
                                docName: {
                                    title: 'Namespace',
                                    filter: true,
                                    sort: true,
                                    widget: {type: 'text'},
                                },
                                docRealm: {title: 'Realm'},
                                docDeployment: {title: 'Deployment'},
                                docVersion: {title: 'Realm version'},
                                docUrl: {
                                    title: 'API docs',
                                    widget: {type: 'link', label: 'Open API docs'},
                                },
                            },
                            widget: {
                                type: 'table',
                                view: 'grid',
                                columns: [
                                    'docName',
                                    'docRealm',
                                    'docDeployment',
                                    'docVersion',
                                    'docUrl',
                                ],
                            },
                        },
                    },
                },
            };
        },
);
