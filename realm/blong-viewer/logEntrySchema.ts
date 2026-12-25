import type {BlongType} from '@feasibleone/blong';

/**
 * The log-record envelope the viewer serves (`@@D-1471`).
 *
 * Mirrors the public `LogEntry` contract in `tools/blong-log/src/types.ts` (the lukaot record
 * fields as the buffer normalises them). The record stays open at the top level and inside the
 * nested records so a newer producer can add fields without the viewer refusing the record.
 */
export function logEntrySchema(type: BlongType) {
    const open = () => type.Object({}, {additionalProperties: true});
    return type.Object(
        {
            id: type.String(),
            time: type.Optional(type.Number()),
            level: type.Optional(type.Number()),
            levelName: type.Optional(type.String()),
            msg: type.Optional(type.String()),
            service: type.Optional(type.String()),
            name: type.Optional(type.String()),
            signal: type.Optional(type.String()),
            traceId: type.Optional(type.String()),
            fields: type.Optional(open()),
            flow: type.Optional(open()),
            decision: type.Optional(open()),
            intent: type.Optional(open()),
            refs: type.Optional(open()),
            err: type.Optional(
                type.Object(
                    {
                        message: type.Optional(type.String()),
                        stack: type.Optional(type.String()),
                        type: type.Optional(type.String()),
                    },
                    {additionalProperties: true},
                ),
            ),
            req: type.Optional(
                type.Object(
                    {
                        operation: type.Optional(type.String()),
                        target: type.Optional(type.String()),
                        method: type.Optional(type.String()),
                        url: type.Optional(type.String()),
                        hostname: type.Optional(type.String()),
                        headers: type.Optional(type.Record(type.String(), type.String())),
                        body: type.Optional(open()),
                    },
                    {additionalProperties: true},
                ),
            ),
            res: type.Optional(
                type.Object(
                    {
                        status: type.Optional(type.Number()),
                        elapsedMs: type.Optional(type.Number()),
                        statusCode: type.Optional(type.Number()),
                        responseTime: type.Optional(type.Number()),
                        headers: type.Optional(type.Record(type.String(), type.String())),
                        body: type.Optional(open()),
                    },
                    {additionalProperties: true},
                ),
            ),
            $meta: type.Optional(
                type.Object(
                    {
                        mtid: type.Optional(type.String()),
                        method: type.Optional(type.String()),
                    },
                    {additionalProperties: true},
                ),
            ),
        },
        {additionalProperties: true},
    );
}
