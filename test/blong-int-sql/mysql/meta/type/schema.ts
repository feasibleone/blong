import {schema} from '@feasibleone/blong';

export default schema(async ({lib: {type}}) => ({
    parent: type.Object(
        {
            parentId: type.uidNotNull(),
            parentName: type.stringNotNull(),
        },
        {
            constraints: {
                primaryKey: 'parentId',
            },
        },
    ),
    child: type.Object(
        {
            childId: type.uidNotNull(),
            parentId: type.uidNotNull(),
            childDate: type.dateNull(),
            childPayloadJSON: type.stringNull(),
        },
        {
            constraints: {
                primaryKey: 'childId',
                foreign: {parentId: 'sql.parent.parentId'},
            },
        },
    ),
}));
