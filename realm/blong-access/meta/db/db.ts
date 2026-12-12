import {handler} from '@feasibleone/blong';
import {dirname, join} from 'path';
import {fileURLToPath} from 'url';

const _schemaDir = join(dirname(fileURLToPath(import.meta.url)), 'schema');

export default handler(() => ({
    config: {
        schema: {
            tables: {
                // Resource-backed tables use the generic CRUD's resource +
                // graph-edge handling (`ISchemaTable.resource` / `edges`):
                //   - `access.role` — full generic CRUD (name join, hasCapability
                //     pivot edges, reverse hasRole cleanup on remove).
                //   - browse-only entities — generic find joins resourceName as
                //     `${object}Name` (`resource: true`).
                // `access.user` / `access.capability` keep their custom handlers
                // (credentials, session cleanup, and the CRUD-action pivot).
                // The numbers are local to this realm: 360 is one foreign key (to
                // `core.resource`) and the tables that carry one do not relate, so they share it;
                // 370 is more than one. The suite's children decide the order between realms
                // (`@@D-1181`).
                'access.user': 360,
                'access.credential': 360,
                'access.action': {order: 360, resource: true},
                'access.capability': {order: 360, resource: true},
                'access.role': {
                    order: 360,
                    resource: true,
                    edges: [
                        {
                            predicate: 'hasCapability',
                            table: 'access_capability',
                            object: 'capability',
                            objectKey: 'capabilityId',
                            nameField: 'capabilityName',
                            granted: true,
                        },
                        {
                            // Reverse edge cleaned up on remove (users → role).
                            predicate: 'hasRole',
                            reverse: true,
                        },
                    ],
                },
                'access.access': {order: 360, resource: true},
                'access.policy': {order: 360, resource: true},
                'access.flow': {order: 360, resource: true},
                'access.session': 370,
                'access.audit': 350,
                // Record-level ACL rules (explicit allow/deny per principal,
                // action and target).  Not resource-backed: a rule is identified
                // by its ULID and displayed through read-time name joins.
                'access.acl': 370,
            },
            procedurePaths: [_schemaDir],
            accessPathRefresh: true,
        },
    },
}));
