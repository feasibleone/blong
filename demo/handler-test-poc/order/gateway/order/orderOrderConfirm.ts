import {validation} from '@feasibleone/blong';

export default validation(
    async ({lib: {type}}) =>
        function orderOrderConfirm() {
            return {
                params: type.Object({
                    orderId: type.String(),
                    paymentMethod: type.String(),
                }),
                result: type.Object({
                    orderId: type.String(),
                    status: type.String(),
                    confirmedAt: type.String(),
                }),
            };
        },
);
