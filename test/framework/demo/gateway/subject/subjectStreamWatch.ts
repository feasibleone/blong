import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamWatch() {
            return {
                params: type.Object({
                    count: type.Optional(type.Number()),
                    hang: type.Optional(type.Boolean()),
                }),
                result: type.Unknown(),
                stream: {encrypt: false},
            };
        },
);
