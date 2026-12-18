import {validation} from '@feasibleone/blong';

/**
 * `blong.doc.find` — the namespaces whose Swagger UI the deployment publishes.
 *
 * Answered locally by the `blong.doc` handler group rather than by the observer service; the
 * standard find result carries one card per namespace (`@@D-1313`).
 */
export default validation(
    async ({lib: {type}}) =>
        function blongDocFind() {
            return {
                params: type.Object({
                    search: type.Optional(type.String()),
                    filterBy: type.Optional(type.Record(type.String(), type.String())),
                    orderBy: type.Optional(type.Unknown()),
                    paging: type.Optional(type.Unknown()),
                }),
                result: type.Object({
                    items: type.Array(
                        type.Object({
                            docId: type.String(),
                            docName: type.String(),
                            docRealm: type.Optional(type.String()),
                            docDeployment: type.Optional(type.String()),
                            docVersion: type.Optional(type.String()),
                            docUrl: type.String(),
                        }),
                    ),
                    total: type.Number(),
                }),
            };
        },
);
