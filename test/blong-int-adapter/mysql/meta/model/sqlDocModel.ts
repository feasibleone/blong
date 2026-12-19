import {model} from '@feasibleone/blong';

/** Resource-backed stored-procedure integration model. */
export default model(
    () =>
        async function sqlDocModel() {
            return {
                subject: 'sql',
                object: 'doc',
                objectTitle: 'Doc',
                public: true,
                keyField: 'docId',
                nameField: 'doc.docName',
                storedProcedure: true,
            };
        },
);
