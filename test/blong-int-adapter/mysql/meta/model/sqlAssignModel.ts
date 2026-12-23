import {model} from '@feasibleone/blong';

/** Edge-bearing stored-procedure integration model. */
export default model(
    () =>
        async function sqlAssignModel() {
            return {
                subject: 'sql',
                object: 'assign',
                objectTitle: 'Assign',
                public: true,
                keyField: 'assignId',
                nameField: 'assign.assignName',
                storedProcedure: true,
                schema: {
                    properties: {
                        assign: {
                            properties: {
                                assignName: {title: 'Name', filter: true},
                            },
                        },
                    },
                },
            };
        },
);
