import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamBatch() {
            return {
                params: type.Object({}),
                result: type.Object({
                    // Optional so the ordinary (non-Accept) reply can serialize the iterable handle.
                    id: type.Optional(type.String()),
                }),
                stream: {encrypt: false},
            };
        },
);
