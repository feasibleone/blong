import {adapter} from '@feasibleone/blong';

export default adapter<{
    knex: {
        connection: {
            database: string;
            user: string;
            password: string;
        };
    };
}>(({schema}) => ({
    extends: 'adapter.knex',
    activation: {
        default: {
            knex: {
                connection: {
                    database: 'blong-integration',
                    user: 'blong-test',
                    password: 'password',
                },
            },
            namespace: 'sql',
            imports: ['mysql.sql'],
            schema: {
                sync: true,
                dropColumns: true,
                tables: {
                    'sql.parent': {
                        definition: schema.mysql.parent,
                        order: 1,
                    },
                    'sql.child': {
                        definition: schema.mysql.child,
                        order: 2,
                    },
                },
            },
        },
    },
}));
