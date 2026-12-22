import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.vault',
    activation: {
        default: {
            vault: {
                endpoint: 'http://localhost:8200',
                token: 'wrong-token',
                apiVersion: 'v1',
            },
            namespace: 'broken',
            imports: [],
        },
    },
}));
