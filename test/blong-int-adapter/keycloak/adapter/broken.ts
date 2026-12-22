import {adapter} from '@feasibleone/blong';

export default adapter(() => ({
    extends: 'adapter.keycloak',
    activation: {
        default: {
            keycloak: {
                baseUrl: 'http://localhost:8180',
                realmName: 'master',
                username: 'blong-admin',
                password: 'wrong-password',
                grantType: 'password',
            },
            namespace: 'broken',
            imports: [],
        },
    },
}));
