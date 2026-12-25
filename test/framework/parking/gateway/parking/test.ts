import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function parkingTest() {
            return {
                params: type.Object({
                    zone: type.String(),
                }),
                result: type.Object({
                    zone: type.String(),
                    price: type.Number(),
                }),
            };
        },
);
