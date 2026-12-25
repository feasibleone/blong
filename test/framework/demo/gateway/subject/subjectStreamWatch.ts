import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamWatch() {
            return {
                params: type.Object({
                    count: type.Optional(type.Number()),
                    hang: type.Optional(type.Boolean()),
                }),
                result: type.Object({
                    // Optional so the ordinary (non-Accept) reply can serialize the iterable handle.
                    n: type.Optional(type.Number()),
                }),
                stream: {encrypt: false},
            };
        },
);
