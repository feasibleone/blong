import {handler} from '@feasibleone/blong';

/** Exercises schema sync/drop and exposes relation discovery for the int-sql suite. */
export default handler(({schema}) => ({
    async sqlSchemaProbe(
        params: {action: string},
        _$meta: Record<string, unknown>,
    ): Promise<unknown> {
        const self = this as unknown as {
            schemaTableSync: (
                table: string,
                definition: unknown,
                options?: {dropColumns?: boolean},
            ) => Promise<{created: boolean; added: string[]; dropped: string[]}>;
        };
        const qb = (this as unknown as {config?: {context?: {queryBuilder?: unknown}}}).config
            ?.context?.queryBuilder as
            | {schema: {dropTableIfExists: (name: string) => Promise<unknown>}}
            | undefined;
        if (params.action === 'sync') {
            return await self.schemaTableSync('sql_temp_probe', schema.mysql.parent, {
                dropColumns: true,
            });
        }
        if (params.action === 'drop') {
            await qb?.schema.dropTableIfExists('sql_temp_probe');
            return {dropped: true};
        }
        if (params.action === 'relations') {
            const relations = (
                this as unknown as {
                    config?: {
                        context?: {
                            relations?: {
                                incoming?: Map<string, unknown>;
                                outgoing?: Map<string, unknown>;
                            };
                        };
                    };
                }
            ).config?.context?.relations;
            const tables = [
                ...(relations?.incoming?.keys() ?? []),
                ...(relations?.outgoing?.keys() ?? []),
            ].sort();
            return {
                tables,
                hasChild:
                    relations?.outgoing?.has('sql_child') === true &&
                    relations?.incoming?.has('sql_parent') === true,
            };
        }
        return undefined;
    },
}));
