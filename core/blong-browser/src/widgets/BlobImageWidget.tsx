import type {IWidgetProps} from '@feasibleone/blong';

import {BlobImage} from '../components/BlobImage/BlobImage.js';

/** The `x-widget` config a field carries to become a photograph. */
export interface IBlobImageWidgetConfig {
    /** The namespace the consuming realm claimed; an upload is refused a namespace it does not serve. */
    namespace?: string;
    /** The scopes the blob is written with — who may read it back. */
    scopes?: string[];
    /** What the picker and the camera offer; `image/*` when omitted. */
    accept?: string;
    /** Which stored variant is shown — `thumb` when omitted. */
    variant?: string;
    /** The box, in pixels. A number is square; `120` when omitted. */
    size?: number;
    /** A circle (an avatar) or a rounded square — a circle when omitted. */
    shape?: 'circle' | 'square';
    /** Where the box sits in its field row; a card of one picture asks for `center`. */
    align?: 'start' | 'center';
}

/**
 * `BlobImageWidget` — a field that holds a picture instead of the path to one.
 *
 * The whole editing experience is the component's: the box shows the picture, hovering it says it can be
 * replaced, and the dialog behind the click uploads, links, captures or pastes (@@D-842). A widget adds
 * only the form's two questions — what the value is now, and what the form should hold next — so a page
 * that shows the same field read-only renders the same picture and no affordance.
 */
export function BlobImageWidget({
    id,
    name,
    schema,
    value,
    onChange,
    onBlur,
    readOnly,
    disabled,
}: IWidgetProps) {
    const config = (schema.widget ?? {}) as IBlobImageWidgetConfig;
    const editable = !readOnly && !disabled;

    return (
        <span
            className="blong-blob-image-field"
            style={{
                display: 'flex',
                width: '100%',
                justifyContent: config.align === 'center' ? 'center' : 'flex-start',
            }}
        >
            <BlobImage
                value={typeof value === 'string' ? value : null}
                size={config.size ?? 120}
                shape={config.shape ?? 'circle'}
                variant={config.variant}
                testId={id ?? name}
                editable={editable}
                namespace={config.namespace}
                scopes={config.scopes}
                accept={config.accept ?? 'image/*'}
                onChange={next => {
                    onChange(next);
                    onBlur();
                }}
            />
        </span>
    );
}
