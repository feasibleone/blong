import {handler} from '@feasibleone/blong';

export default handler(() => ({
    config: {
        schema: {
            // No `dbTest` here: the adapter's `dev` and `ci` activations turn it on, and an
            // `upgrade` or `release` process must not dispatch the test seeds — their handler
            // groups are not loaded there, and the generic merge read an undefined object.
            tables: {
                // The numbers are local to this realm: every table carries exactly one foreign key
                // (its id points at `core.resource`) and none relates to another, so all seven share
                // 360. The suite's children decide the order between realms (`@@D-1181`).
                //
                // Party tables are resource-backed with a REAL display-name column
                // (`resource: {nameColumn}`), not the virtual `${object}Name`:
                // `core_resource.resourceName` mirrors that column — which is what
                // dropdown labels and ACL target names read — while the column
                // itself stays a normal, editable table column.
                //
                // The hierarchy lives in `core_triple` and is declared here as
                // `edges`, so the models can manage it as pivot arrays and the
                // generic CRUD keeps it in sync (`core.path` refresh included).
                // `core_resource.resourceName` mirrors the full name, so every
                // dropdown label and every ACL target reads as a person rather
                // than a surname. `personName` is filled by the form and the
                // seeds. `@@D-602`
                'party.person': {
                    order: 360,
                    resource: {nameColumn: 'personName'},
                    edges: [
                        {
                            // Membership: person → unit.
                            predicate: 'belongsTo',
                            table: 'party_unit',
                            object: 'unit',
                            objectKey: 'unitId',
                            nameField: 'unitName',
                        },
                    ],
                    // Record-level ACL: a person is acted on within the unit it
                    // belongs to.  `add` reads the unit from the submitted
                    // `belongsTo` edge (a person has no unit column).
                    acl: {
                        mode: 'scoped',
                        scopes: ['belongsTo'],
                        addScope: {predicate: 'belongsTo'},
                    },
                },
                'party.organization': {
                    order: 360,
                    resource: {nameColumn: 'legalName'},
                    // An organization is scoped at *itself*: the hierarchy points
                    // the other way (`unit --belongsTo--> organization`), so the
                    // record has no scope edge to follow and a grant naming the
                    // organization (or a parent organization) is what admits it.
                    acl: {mode: 'scoped', selfScope: true},
                },
                'party.unit': {
                    order: 360,
                    resource: {nameColumn: 'unitName'},
                    edges: [
                        {
                            // The unit's owning organization.
                            predicate: 'belongsTo',
                            table: 'party_organization',
                            object: 'organization',
                            objectKey: 'organizationId',
                            nameField: 'organizationName',
                        },
                        {
                            // Self-referencing tree: child unit → parent unit.  The
                            // materialized `access.effectiveScope` path turns this
                            // into "a grant on a parent covers its descendants".
                            predicate: 'isPartOf',
                            table: 'party_unit',
                            object: 'parentUnit',
                            objectKey: 'unitId',
                            nameField: 'unitName',
                            reverse: true,
                        },
                    ],
                    acl: {
                        mode: 'scoped',
                        scopes: ['belongsTo'],
                        addScope: {predicate: 'belongsTo'},
                    },
                },
                'party.contact': 360,
                'party.address': 360,
                'party.identifier': 360,
                // The explicit-mode table of the ACL matrix.  `mode: 'explicit'`
                // means a rule is the only way in: no `hasScope` grant is
                // consulted, so the fixture can show — side by side — a record
                // rule that admits exactly one row, a scope rule that admits
                // nothing at all and a wildcard rule that admits every row.  The
                // `belongsTo` edge is still declared: the models manage it as a
                // pivot, and the fixture asserts the ownership.
                'party.consent': {
                    order: 360,
                    resource: {nameColumn: 'consentName'},
                    edges: [
                        {
                            predicate: 'belongsTo',
                            table: 'party_person',
                            object: 'person',
                            objectKey: 'personId',
                            nameField: 'lastName',
                        },
                    ],
                    acl: {mode: 'explicit'},
                },
            },
        },
        // No mock entries — all models use real DB tables (like marineCoralModel).
    },
}));
