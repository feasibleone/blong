import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamBroken() {
            return {
                params: type.Object({}),
                result: type.Unknown(),
                stream: {encrypt: false},
            };
        },
);
