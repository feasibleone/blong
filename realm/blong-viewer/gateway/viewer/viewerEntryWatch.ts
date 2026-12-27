import {validation} from '@feasibleone/blong';
import {logEntrySchema} from '../../logEntrySchema.ts';

/**
 * `viewer.entry.watch` — the schema of the watch stream (`@@D-948` `@@D-986`).
 *
 * `stream` is what makes this route a sequence instead of one result: the
 * handler is an async iterable, each value is one server-sent event, and
 * `$meta.abort` aborts when the reader goes away.
 *
 * A frame carries the records the buffer received after `after`, and the cursor to resume from
 * (`@@D-986`): `{entries, last, size}`. `details: false` is the opt-in cursor-only mode that gets
 * `{last, size}` and no records (`@@D-1561`); `reset: true` reports that the reader's cursor left
 * the buffer and the frame carries a fresh window instead (`@@D-1560`).
 */
export default validation(
    async ({lib: {type}}) =>
        function viewerEntryWatch() {
            return {
                params: type.Object({
                    after: type.Optional(type.String()),
                    /** `false` sends the cursor and the size and no records. */
                    details: type.Optional(type.Boolean()),
                }),
                result: type.Object(
                    {
                        last: type.Optional(type.String()),
                        size: type.Number(),
                        /** What arrived since `after`; absent when the reader asked for the cursor. */
                        entries: type.Optional(type.Array(logEntrySchema(type))),
                        /** The reader's cursor left the buffer; replace the page from this window. */
                        reset: type.Optional(type.Boolean()),
                    },
                    {additionalProperties: true},
                ),
                // Sealed like every other stream (`@@D-949`): a frame says when
                // this process was busy, and a route that opted out for the sake of
                // `curl` would be the one path exercised least. The binary envelope
                // is what the page asks for.
                stream: true,
            };
        },
);
