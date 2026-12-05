import {Chips} from '../primereact/index.js';

import type {IWidgetProps} from '@feasibleone/blong';

export function ChipsWidget({
    id,
    name,
    schema,
    value,
    onChange,
    onBlur,
    error,
    readOnly,
    disabled,
}: IWidgetProps) {
    /**
     * The string that joins the chips into the field's one value.
     *
     * A space is the default, and it is only right while no item holds one. A
     * tag such as GitHub's `autorelease: pending` does, and splitting it on a
     * space turned one tag into two pills (`@@T-892`), so a field may name a
     * separator no item can contain.
     */
    const separator = typeof schema.widget?.separator === 'string' ? schema.widget.separator : ' ';
    const chipsValue: string[] =
        typeof value === 'string' ? value.split(separator).filter(item => item.trim() !== '') : [];

    return (
        <Chips
            inputId={id ?? name}
            // `name` is what a form library and a Playwright helper address the field by;
            // `inputId` alone leaves the input findable only by an id the caller had to know
            // (`@@T-892`).
            name={name}
            value={chipsValue}
            separator={separator === ' ' ? undefined : separator}
            onChange={e =>
                onChange(Array.isArray(e.value) && e.value.length ? e.value.join(separator) : null)
            }
            onBlur={onBlur}
            disabled={disabled || readOnly}
            className={`blong-chips w-full ${error ? 'p-invalid' : ''}`}
        />
    );
}
