import {type OpenAPIV2} from 'openapi-types';
import {test} from 'tap';

import request from './request.ts';

type Build = (options: {
    url: string;
    method: string;
    schemas: OpenAPIV2.ParameterObject[];
    path: string;
    responseType: string;
}) => (msg?: {params?: Record<string, unknown>}) => {url: string};

const build = (request as unknown as () => Build)();

const call = (
    url: string,
    schemas: {name: string; in: string; default?: unknown}[],
    params: Record<string, unknown>,
) =>
    build({
        url,
        method: 'get',
        schemas,
        path: '',
        responseType: 'json',
    })({params});

test('path parameters replace their placeholders', async t => {
    t.equal(
        call('https://api/pets/{petId}', [{name: 'petId', in: 'path'}], {petId: '42'}).url,
        'https://api/pets/42',
    );
    t.equal(
        call(
            'https://api/pets/{petId}/owners/{ownerId}',
            [
                {name: 'petId', in: 'path'},
                {name: 'ownerId', in: 'path'},
            ],
            {petId: '42', ownerId: '7'},
        ).url,
        'https://api/pets/42/owners/7',
    );
});

test('a path parameter without a value keeps its placeholder', async t => {
    t.equal(
        call('https://api/pets/{petId}', [{name: 'petId', in: 'path'}], {}).url,
        'https://api/pets/{petId}',
    );
});

test('a path parameter falls back to its schema default', async t => {
    t.equal(
        call('https://api/pets/{petId}', [{name: 'petId', in: 'path', default: 'dflt'}], {}).url,
        'https://api/pets/dflt',
    );
});

test('a value keeps its own $ patterns and braces', async t => {
    t.equal(
        call('https://api/pets/{petId}', [{name: 'petId', in: 'path'}], {
            petId: '$& ${other} `tick`',
        }).url,
        'https://api/pets/$& ${other} `tick`',
    );
});
