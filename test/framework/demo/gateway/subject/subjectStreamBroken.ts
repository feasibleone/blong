import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamBroken() {
            return {
                params: type.Object({}),
                result: type.Object({
                    not: type.String(),
                }),
                stream: {encrypt: false},
            };
        },
);
