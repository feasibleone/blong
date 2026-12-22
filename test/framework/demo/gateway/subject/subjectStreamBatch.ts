import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function subjectStreamBatch() {
            return {
                params: type.Object({}),
                result: type.Unknown(),
                stream: {encrypt: false},
            };
        },
);
