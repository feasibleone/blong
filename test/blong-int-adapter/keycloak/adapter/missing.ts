import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.keycloak',
    activation: {
        default: {
            keycloak: {
                baseUrl: 'http://localhost:8180',
                realmName: 'master',
                grantType: 'password',
            },
            namespace: 'missing',
            imports: [],
        },
    },
}));
