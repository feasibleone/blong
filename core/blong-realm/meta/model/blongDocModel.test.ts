import {test} from 'tap';

import modelFactory from './blongDocModel.ts';

type DocModel = {
    subject: string;
    object: string;
    objectTitle: string;
    subjectTitle: string;
    menu: {title?: string; icon?: string};
    keyField: string;
    nameField: string;
    browser: {detail?: boolean; permission?: {browse?: string}; toolbar?: unknown[]};
    schema: {
        properties: {
            doc: {
                properties: Record<string, {title?: string; filter?: boolean; sort?: boolean; widget?: unknown}>;
                widget: {type?: string; view?: string; columns?: string[]};
            };
        };
    };
};

test('the blong.doc model declares the API docs card page', async t => {
    const build = (modelFactory as unknown as () => () => Promise<DocModel>)();
    const spec = await build();
    t.equal(spec.subject, 'blong');
    t.equal(spec.object, 'doc');
    t.equal(spec.objectTitle, 'API docs');
    t.equal(spec.subjectTitle, 'Observe');
    t.equal(spec.menu?.title, 'API docs');
    t.equal(spec.menu?.icon, 'pi pi-book');
    t.equal(spec.keyField, 'docId');
    t.equal(spec.nameField, 'doc.docName');
    t.equal(spec.browser?.detail, false);
    t.equal(spec.browser?.permission?.browse, 'blong.doc.find');
    t.same(spec.browser?.toolbar, [], 'there is no CRUD toolbar');
    const doc = spec.schema.properties.doc;
    t.equal(doc.widget.view, 'grid', 'the table uses the card grid view');
    t.same(doc.widget.columns, ['docName', 'docRealm', 'docDeployment', 'docVersion', 'docUrl']);
    t.equal(doc.properties.docName?.filter, true);
    t.equal(doc.properties.docName?.sort, true);
    t.same(doc.properties.docUrl?.widget, {type: 'link', label: 'Open API docs'});
    t.end();
});
