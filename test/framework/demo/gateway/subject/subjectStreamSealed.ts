import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamSealed() {
            return {
                params: type.Object({count: type.Optional(type.Number())}),
                result: type.Object({
                    // Optional so the ordinary (non-Accept) reply can serialize the iterable handle.
                    secret: type.Optional(type.String()),
                }),
            };
        },
);
