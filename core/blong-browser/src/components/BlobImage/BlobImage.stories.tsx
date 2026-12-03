import type {Meta, StoryObj} from '@storybook/react-vite';
import React from 'react';

import {withDispatch} from '../../../.storybook/dispatch.js';
import {BlobImage, type IBlobImageProps} from './BlobImage.js';

/**
 * `BlobImage` stories — a stored picture, the name it stands for, and the dialog that replaces it.
 *
 * The picture is a `data:` URI rather than a `blob://` reference: a storybook has no store behind it,
 * and the resolver leaves such a value alone — which is what a page shows when somebody pastes a link
 * (`@@D-842`).
 *
 * `Editable` is the box as a form draws it: the overlay is invisible until the pointer is over it, which
 * is the whole affordance. `ChangeDialog` opens it, so the four ways a photograph arrives — upload, link,
 * capture, paste — and the metadata beside the preview are visible without a click.
 */
const meta: Meta<typeof BlobImage> = {
    title: 'Components/BlobImage',
    component: BlobImage,
    parameters: {layout: 'padded'},
    tags: ['autodocs'],
};
export default meta;

type Story = StoryObj<typeof meta>;

/** A portrait, small enough to read in a story and in a snapshot. */
const PICTURE =
    'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmci' +
    'IHdpZHRoPSI5NiIgaGVpZ2h0PSI5NiIgdmlld0JveD0iMCAwIDk2IDk2Ij48cmVjdCB3aWR0aD0i' +
    'OTYiIGhlaWdodD0iOTYiIGZpbGw9IiMzZjZkOGMiLz48Y2lyY2xlIGN4PSI0OCIgY3k9IjM2IiBy' +
    'PSIxOCIgZmlsbD0iI2Q5ZTZlZiIvPjxwYXRoIGQ9Ik0xMiA5NmMwLTIyIDE2LTM0IDM2LTM0czM2' +
    'IDEyIDM2IDM0eiIgZmlsbD0iI2Q5ZTZlZiIvPjwvc3ZnPg==';

/**
 * The box holding the value it chose — what a form does.
 *
 * The story needs it because the mock store answers a `data:` URI for an upload, and a box that did not
 * keep the answer would go back to the picture it started with the moment the dialog closed.
 */
function Live(props: IBlobImageProps) {
    const [value, setValue] = React.useState(props.value ?? null);
    return (
        <BlobImage
            {...props}
            value={value}
            onChange={next => setValue(next)}
        />
    );
}

export const Initials: Story = {
    args: {value: null, name: 'Jane Doe', size: 96},
};

export const Picture: Story = {
    args: {value: PICTURE, name: 'Jane Doe', size: 96},
};

/** The box in a form: the edit affordance appears on hover, and a click opens the dialog. */
export const Editable: Story = {
    args: {value: PICTURE, name: 'Jane Doe', size: 140, editable: true, namespace: 'party'},
    render: args => <Live {...args} />,
};

/** Nothing chosen yet — the same box and the same affordance, over the placeholder. */
export const EditableEmpty: Story = {
    args: {value: null, name: 'Jane Doe', size: 140, editable: true, namespace: 'party'},
    render: args => <Live {...args} />,
};

/** The dialog a click opens, for a picture the page holds as a `data:` URI. */
export const ChangeDialog: Story = {
    args: {
        value: PICTURE,
        name: 'Jane Doe',
        size: 140,
        editable: true,
        namespace: 'party',
    },
    render: args => <Live {...args} />,
    play: async ({canvas, userEvent}) => {
        // The decorator's `App` mounts the story a tick after the canvas exists, and a `getBy` read
        // then finds an empty wrapper — the button is awaited instead of read, with room for a
        // runner whose first mount is slower than a dev server's (`@@F-912`).
        const change = await canvas.findByRole(
            'button',
            {name: 'Change photograph'},
            {timeout: 5000},
        );
        await userEvent.click(change);
    },
};

/**
 * The same dialog for a stored photograph — the metadata is the store's record.
 *
 * A storybook has no store to serve the bytes, so the preview falls back to the person's initials; the
 * record still says what the file is called, how big it is and when it arrived.
 */
export const ChangeStored: Story = {
    args: {
        value: 'blob://party/jane-doe',
        name: 'Jane Doe',
        size: 140,
        editable: true,
        namespace: 'party',
    },
    render: args => <Live {...args} />,
    decorators: [
        withDispatch({
            blobBlobGet: () =>
                Promise.resolve({
                    key: 'jane-doe',
                    namespace: 'party',
                    uri: 'blob://party/jane-doe',
                    contentType: 'image/png',
                    size: 184_320,
                    createdAt: new Date(0).toISOString(),
                    originalFilename: 'jane-doe.png',
                    scopes: ['anonymous'],
                    scopeMode: 'any',
                    state: 'stored',
                    temporary: false,
                }),
        }),
    ],
    play: async ({canvas, userEvent}) => {
        // The affordance arrives with the decorator's mount, exactly as the story above (`@@F-912`).
        const change = await canvas.findByRole(
            'button',
            {name: 'Change photograph'},
            {timeout: 5000},
        );
        await userEvent.click(change);
    },
};
