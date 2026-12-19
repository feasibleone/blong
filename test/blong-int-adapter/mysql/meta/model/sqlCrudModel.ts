import {model} from '@feasibleone/blong';

/** Stored-procedure multi-crud integration model with a related detail table. */
export default model(
    () =>
        async function sqlCrudModel() {
            return {
                subject: 'sql',
                object: 'crud',
                objectTitle: 'Crud',
                public: true,
                keyField: 'crudId',
                nameField: 'crud.crudName',
                storedProcedure: true,
                details: [{object: 'crudLine', keyField: 'crudLineId', foreignKey: 'crudId'}],
                schema: {
                    properties: {
                        crud: {
                            properties: {
                                crudName: {title: 'Name', filter: true},
                                crudNote: {title: 'Note'},
                                dueDate: {title: 'Due Date', widget: {type: 'date'}},
                                active: {title: 'Active'},
                            },
                        },
                        crudLine: {
                            items: {
                                properties: {
                                    lineName: {title: 'Line Name'},
                                    lineQty: {title: 'Quantity'},
                                },
                            },
                        },
                    },
                },
            };
        },
);
