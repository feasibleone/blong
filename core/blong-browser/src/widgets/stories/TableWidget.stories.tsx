import type {Meta, StoryObj} from '@storybook/react-vite';

import type {IWidgetProps} from '@feasibleone/blong';

import {TableWidget} from '../TableWidget.js';

/**
 * `TableWidget` stories — the card grid view (`@@D-1316`).
 *
 * The API docs page is the first consumer: one card per namespace from the generated inventory,
 * with the link opening that namespace's Swagger UI in a new tab. The columns here mirror what the
 * `blong.doc` model declares, so the story shows the label/value pairs and the link cell together.
 */
const meta: Meta<typeof TableWidget> = {
    title: 'Widgets/TableWidget',
    component: TableWidget,
    parameters: {layout: 'padded'},
    tags: ['autodocs'],
};
export default meta;

type Story = StoryObj<typeof meta>;

const docSchema = {
    title: '',
    type: 'array',
    widget: {
        type: 'table',
        view: 'grid',
        keyField: 'docName',
        columns: ['docName', 'docRealm', 'docDeployment', 'docVersion', 'docUrl'],
    },
    items: {
        properties: {
            docName: {title: 'Namespace', filter: true, sort: true},
            docRealm: {title: 'Realm'},
            docDeployment: {title: 'Deployment'},
            docVersion: {title: 'Realm version'},
            docUrl: {
                title: 'API docs',
                widget: {type: 'link', label: 'Open API docs'},
            },
        },
    },
} as unknown as NonNullable<IWidgetProps['schema']>;

const noop = () => undefined;

export const Grid: Story = {
    args: {
        name: 'doc',
        schema: docSchema,
        value: [
            {
                docName: 'access',
                docRealm: 'access',
                docDeployment: 'core',
                docVersion: '1.2.0',
                docUrl: '/documentation/access',
            },
            {
                docName: 'marine',
                docRealm: 'marine',
                docDeployment: 'marine',
                docVersion: '1.4.0',
                docUrl: '/documentation/marine',
            },
            {
                docName: 'blong',
                docRealm: 'blong',
                docDeployment: 'core',
                docVersion: '1.0.0',
                docUrl: '/documentation/blong',
            },
        ],
        onChange: noop,
        onBlur: noop,
        readOnly: true,
    },
};
