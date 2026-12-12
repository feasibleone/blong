import {handler} from '@feasibleone/blong';

export default handler(() => ({
    config: {
        schema: {
            tables: {
                // The numbers are local to this realm: `application` and `bundle` carry two
                // foreign keys each (370), and `subscription` follows both (371), because the
                // dependency overrides the band (`@@D-1181` `@@D-1182`).
                'gateway.application': 370,
                // A bundle's core_resource has typeAlias `access.role` (a bundle
                // IS a role); the dropdown join restricts entries to real bundles.
                'gateway.bundle': {
                    order: 370,
                    dropdown: {
                        typeAlias: 'access.role',
                        joinTable: 'gateway_bundle',
                        joinColumn: 'bundleId',
                    },
                },
                'gateway.subscription': 371,
            },
        },
    },
}));
