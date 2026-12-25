import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function payshieldEcho() {
            return {
                params: type.Object({
                    data: type.String(),
                    length: type.Number(),
                }),
                result: type.Object({
                    data: type.String(),
                }),
            };
        },
);
