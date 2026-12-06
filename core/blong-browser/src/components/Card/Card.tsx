/**
 * Card — container component grouping related fields with a label.
 * Extends PrimeReact Card; design-mode-aware.
 *
 * Two modes:
 *
 * 1. **Context-driven** (`cardName` prop): resolves its title, fields, and read-only
 *    state from the nearest Form's FormContext and renders the fields directly.
 *    This is the normal mode inside a Form/Deck hierarchy.
 *
 * 2. **Passthrough** (no `cardName`): behaves as a plain titled container and
 *    renders `children` as-is. Used for standalone layout and stories.
 */
import {useDndContext, useDraggable, useDroppable} from '@dnd-kit/core';
import label from '../../lib/label.js';
import {Card as PrimeCard, Skeleton} from '../../primereact/index.js';
import './Card.css';

import type {
    IEnrichedFieldSchema,
    IEnrichedSchema,
    IFieldOverride,
    ILogger,
} from '@feasibleone/blong';
import React, {useCallback, useMemo, useState, type ReactNode} from 'react';
import {
    Controller,
    useFormState,
    useWatch,
    type ControllerFieldState,
    type ControllerRenderProps,
    type UseFormStateReturn,
} from 'react-hook-form';
import {DropZone} from '../../design/DropZone.js';
import {SelectionIndicator} from '../../design/SelectionIndicator.js';
import {useDesignable} from '../../design/useDesignable.js';
import {useDesignMode} from '../../design/useDesignMode.js';
import {FeedbackPath, useFeedbackNode} from '../../feedback/useFeedbackTarget.js';
import {useText} from '../../hooks/useText.js';
import {useBlong} from '../../index.js';
import {applyFieldOverride} from '../../lib/fieldOverride.js';
import {buildValidationRules} from '../../schema/validate.js';
import {widgetRegistry} from '../../widgets/index.js';
import {useBlongForm, useBlongFormState, type ITableSelection} from '../Form/FormContext.js';
import {Text} from '../Text/Text.js';

export interface ICardProps {
    /** Card title shown in the header */
    title?: string | ReactNode;
    children?: ReactNode;
    readOnly?: boolean;
    loading?: boolean;
    collapsible?: boolean;
    /** Additional CSS class */
    className?: string;
    /** Unique element ID for design-mode anchoring */
    id?: string;
    /**
     * When provided, the card resolves its title, fields, and read-only state
     * from the nearest Form context and renders its own fields.
     * The `children` prop is ignored when cardName is active.
     */
    cardName?: string;
    /** Column index within the form grid — supplied by Deck for design-mode DnD. */
    colIdx?: number;
    /**
     * Suppress the card title. Used when a tab contains a single card whose
     * title would duplicate the tab's label. Titles still show in design mode.
     */
    hideTitle?: boolean;
}

// ---------------------------------------------------------------------------
// DraggableFieldRow — wraps a single field row with drag + selection in design mode
// ---------------------------------------------------------------------------

function DraggableFieldRow({
    fieldName,
    cardName,
    isLast,
    cardReadOnly,
}: {
    fieldName: string;
    cardName: string;
    isLast: boolean;
    cardReadOnly: boolean | undefined;
}) {
    const {active: isDesignMode, selected, select} = useDesignMode();
    // fieldLabel only needs schema (stable context) — no volatile context required.
    const stableCtx = useBlongForm();
    const fieldId = `field:${fieldName}:${cardName}`;
    const fieldSchema = stableCtx?.schema?.properties?.[fieldName];
    const fieldLabel = label(fieldSchema?.title, fieldName);
    const isSelected = selected?.id === fieldId;

    // Read active drag type so we only show insert indicator when dragging another field
    const {active: dragCtx} = useDndContext();
    const activeDragType = dragCtx?.data?.current?.type as string | undefined;

    const {
        attributes,
        listeners,
        setNodeRef: setDragRef,
        isDragging,
    } = useDraggable({
        id: fieldId,
        data: {type: 'field', fieldName, cardName, label: fieldLabel, sourceId: cardName},
        disabled: !isDesignMode,
    });

    // Same element is also a drop target: dropping a field onto it inserts the dragged field before it.
    const {setNodeRef: setDropRef, isOver: isDropOver} = useDroppable({
        id: fieldId,
        disabled: !isDesignMode,
    });

    const fieldRef = useCallback(
        (node: Element | null) => {
            setDragRef(node as HTMLElement | null);
            setDropRef(node as HTMLElement | null);
        },
        [setDragRef, setDropRef],
    );

    const handleClick = useCallback(
        (e: React.MouseEvent) => {
            if (!isDesignMode) return;
            e.stopPropagation();
            select({id: fieldId, type: 'field', label: fieldLabel});
        },
        [isDesignMode, fieldId, fieldLabel, select],
    );

    // FieldRow handles its own context subscriptions (stable + state + values)
    const fieldContent = (
        <FieldRow
            fieldName={fieldName}
            cardReadOnly={cardReadOnly}
            isLast={isLast}
        />
    );

    if (!isDesignMode) return fieldContent;

    return (
        <div
            ref={fieldRef}
            style={{opacity: isDragging ? 0.4 : 1}}
            className={[
                'blong-field-row--design',
                isSelected ? 'blong-field-row--design--selected' : '',
                isDragging ? 'blong-field-row--design--dragging' : '',
                isDropOver && !isDragging && activeDragType === 'field'
                    ? 'blong-field-row--design--over'
                    : '',
            ]
                .filter(Boolean)
                .join(' ')}
            onClick={handleClick}
            {...attributes}
            {...listeners}
        >
            {fieldContent}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Field rendering — lives here because only Card renders fields
// ---------------------------------------------------------------------------

function resolveWidgetType(fieldSchema: IEnrichedFieldSchema, fieldName: string): string {
    if (fieldSchema.widget?.type) return fieldSchema.widget.type;
    const fmt = fieldSchema.format;
    if (fmt === 'date') return 'date';
    if (fmt === 'date-time' || fmt === 'dateTime') return 'dateTime';
    if (fmt === 'time') return 'time';
    if (fieldSchema.type === 'boolean') return 'boolean';
    if (fieldSchema.widget?.dropdown) return 'dropdown';
    if (fieldSchema.widget?.options) return 'select';
    if (fieldName.endsWith('Description')) return 'textArea';
    if (fieldSchema.type === 'integer') return 'integer';
    if (fieldSchema.type === 'number') return 'number';
    if (fieldSchema.type === 'bigint') return 'bigint';
    if (fieldSchema.anyOf instanceof Array)
        return resolveWidgetType(
            fieldSchema.anyOf.find(schema => schema.type !== 'null') || fieldSchema.anyOf[0],
            fieldName,
        );
    return 'input';
}

/**
 * Resolve a dot-notation field path to its leaf IEnrichedFieldSchema.
 * E.g. 'input.input' → schema.properties.input.properties.input.
 * '#id' suffixes (column-override keys like 'table#table1') are stripped before resolution.
 */
function resolveFieldSchema(
    schema: IEnrichedSchema | undefined,
    fieldPath: string,
): IEnrichedFieldSchema | undefined {
    if (!schema?.properties) return undefined;
    // Strip '#id' suffix from ICardWidgetEntry column-override keys
    const hashIdx = fieldPath.indexOf('#');
    const basePath = hashIdx >= 0 ? fieldPath.slice(0, hashIdx) : fieldPath;
    const dot = basePath.indexOf('.');
    if (dot === -1)
        return {
            fieldRequired: schema?.required?.includes(basePath),
            ...schema.properties[basePath],
        };
    const head = basePath.slice(0, dot);
    const tail = basePath.slice(dot + 1);
    return resolveFieldSchema(
        {
            properties: schema.properties[head]?.properties,
            required: schema.properties[head]?.required,
        },
        tail,
    );
}

/**
 * Deep-set a value at a dot-notation path within a plain object.
 * E.g. setFieldValue({}, 'input.input', 'v') → {input: {input: 'v'}}.
 */
function setFieldValue(
    obj: Record<string, unknown>,
    path: string,
    value: unknown,
): Record<string, unknown> {
    const dot = path.indexOf('.');
    if (dot === -1) return {...obj, [path]: value};
    const head = path.slice(0, dot);
    const tail = path.slice(dot + 1);
    return {
        ...obj,
        [head]: setFieldValue((obj[head] as Record<string, unknown>) ?? {}, tail, value),
    };
}

/**
 * FieldRow — renders a single field row controlled by react-hook-form.
 *
 * Subscribes to FormStateContext (slow) directly so that Card itself does not
 * rerender every time a field value changes.  Only FieldRow instances rerender
 * when their subscribed context changes.
 *
 * Error markup is rendered inside the Controller render callback using
 * `fieldState.error`, so errors are always up-to-date without requiring a
 * separate context subscription.
 *
 * All hooks are called unconditionally (before any early returns) to satisfy
 * React's rules of hooks. `validationRules` and `renderController` are memoised
 * so that Controller — which is React.memo'd internally by react-hook-form —
 * can skip rerenders when neither the schema nor the field/form state has changed.
 */
function FieldRow({
    fieldName,
    fieldClass,
    cardReadOnly,
    isLast,
    columnOverride,
    override,
    log,
    hideLabel,
}: {
    fieldName: string;
    fieldClass?: string;
    cardReadOnly: boolean | undefined;
    isLast: boolean;
    columnOverride?: string[];
    /** What this card entry changes about the field, over the schema's default. */
    override?: IFieldOverride;
    log?: ILogger;
    /** Suppress the widget label (single-widget card duplicates its title) */
    hideLabel?: boolean;
}) {
    // ── Context subscriptions (all unconditional) ──────────────────────────────
    const stableCtx = useBlongForm();
    const stateCtx = useBlongFormState();
    // Safe-extract with defaults so hook deps below never see undefined
    const schema = stableCtx?.schema;
    const control = stableCtx?.control;
    const dropdowns = stableCtx?.dropdowns;
    const onChange = stableCtx?.onChange;
    const handleTableSelect = stableCtx?.handleTableSelect;
    const getValues = stableCtx?.getValues;
    const setValue = stableCtx?.setValue;
    const methods = stableCtx?.methods;
    const onFieldChange = stableCtx?.onFieldChange;
    const {readOnly: fieldDisabled = false, loading = false} = stateCtx ?? {};

    // ── Pure derivations (no hooks) ────────────────────────────────────────────

    // Strip '#id' suffix (ICardWidgetEntry key) to get the real form field name
    const hashIdx = fieldName.indexOf('#');
    const baseName = hashIdx >= 0 ? fieldName.slice(0, hashIdx) : fieldName; // Derive id/data-testid:
    //   - ICardWidgetEntry (e.g. 'table#table1') → 'table1'
    //   - nested field (e.g. 'input.password')  → 'input-password'
    const instanceId = hashIdx >= 0 ? fieldName.slice(hashIdx + 1) : baseName.replace(/\./g, '-');

    const rawSchema: IEnrichedFieldSchema | undefined = applyFieldOverride(
        resolveFieldSchema(schema, fieldName),
        override,
    );
    const dropdownKey = rawSchema?.widget?.dropdown;
    const fieldSchema = useMemo<IEnrichedFieldSchema | undefined>(
        () =>
            dropdowns && dropdownKey && dropdowns[dropdownKey] && rawSchema
                ? ({
                      ...rawSchema,
                      widget: {
                          ...rawSchema.widget!,
                          required: rawSchema.fieldRequired,
                          options: dropdowns[dropdownKey],
                          dropdown: undefined,
                      },
                  } as IEnrichedFieldSchema)
                : rawSchema,
        [dropdowns, dropdownKey, rawSchema],
    );
    // Apply column override from ICardWidgetEntry (e.g. show only certain columns in a table)
    const effectiveSchema = useMemo<IEnrichedFieldSchema | undefined>(
        () =>
            fieldSchema && columnOverride
                ? ({
                      ...fieldSchema,
                      widget: {...fieldSchema.widget, columns: columnOverride},
                  } as IEnrichedFieldSchema)
                : fieldSchema,
        [fieldSchema, columnOverride],
    );

    // Through `useText`, not the raw store: the collector then sees the title
    // exactly as it is rendered (`D-625`).
    const cardTitle = useText(effectiveSchema?.title ?? baseName);

    /** The field asks for no label of its own — the layout already says what it is. */
    const widgetHideLabel = Boolean(
        (effectiveSchema?.widget as unknown as Record<string, unknown> | undefined)?.hideLabel,
    );

    // A field is addressable by the path its schema uses, not by the row's DOM
    // position: `coral.coralName` survives a layout change (`@@T-487`). It is
    // also a step, so its label reads as `clubShortName.label` rather than as a
    // sibling of the field.
    const field = useFeedbackNode('field', baseName);

    const WidgetComponent = effectiveSchema
        ? widgetRegistry.get(resolveWidgetType(effectiveSchema, fieldName))
        : undefined;

    const schemaReadOnly =
        cardReadOnly || effectiveSchema?.readOnly || effectiveSchema?.widget?.readOnly;

    // Whether this field's widget reports table row selections (for onSelect wiring)
    const needsOnSelect =
        effectiveSchema?.widget?.selectionMode === 'single' ||
        effectiveSchema?.widget?.type === 'navigator';

    // Whether this field's widget derives sibling values (an asset that fills a format and a
    // checksum from the record it stored) — it gets the form's setter and nothing else (@@D-852).
    const needsFill = Boolean(
        effectiveSchema?.widget?.fill && Object.keys(effectiveSchema.widget.fill).length,
    );

    // Paths for visibility and enabled state, driven by form values at those paths
    const widgetExtra = effectiveSchema?.widget as unknown as Record<string, unknown> | undefined;
    const visiblePath =
        typeof widgetExtra?.visible === 'string' ? (widgetExtra.visible as string) : undefined;
    const enabledPath =
        typeof widgetExtra?.enabled === 'string' ? (widgetExtra.enabled as string) : undefined;
    // Method name to call on change (per-widget override or form-level default)
    const onChangeName =
        typeof widgetExtra?.onChange === 'string'
            ? (widgetExtra.onChange as string)
            : onFieldChange;

    // ── Hooks that depend on derived values (still unconditional) ──────────────

    // Watch form values at visibility/enabled paths so this field re-renders when they change.
    // disabled: true when there is no path or no control, so no subscription is created.
    const watchedVisible = useWatch({
        control: stableCtx?.control,
        name: visiblePath ?? '__never__',
        disabled: !visiblePath || !stableCtx?.control,
    });
    const watchedEnabled = useWatch({
        control: stableCtx?.control,
        name: enabledPath ?? '__never__',
        disabled: !enabledPath || !stableCtx?.control,
    });

    // Memoize validation rules — effectiveSchema is derived from the stable context
    // and fieldName, so it almost never changes during a user's editing session.
    // Keeping it stable prevents Controller from seeing a new `rules` object on
    // every FieldRow render.
    const validationRules = useMemo(
        () => (effectiveSchema ? buildValidationRules(effectiveSchema) : {}),
        [effectiveSchema],
    );

    // Memoize the Controller render callback.
    //
    // Deps explanation:
    //  - getValues is intentionally excluded — it is a stable function ref from
    //    react-hook-form (same identity for the lifetime of the form) so including
    //    it would only add noise without value.
    //  - cardTitle changes identity only on language switch (very rare) and is
    //    included so the error message params reflect the current language.
    //  - All other deps are derived from the stable context or slow state and
    //    therefore change rarely.
    //
    // Because react-hook-form's Controller is wrapped with React.memo, a stable
    // render reference allows Controller to skip its own rerender when the field's
    // value hasn't changed (e.g. when another field is selected in a table).
    //
    // The render callback returns a fragment whose children become direct siblings
    // inside the parent `div.field.grid`.  This allows the error <small> tags to
    // participate in the grid layout (col-12 md:col-4 / col-12 md:col-8) exactly
    // as they would if they were written inline in FieldRow's JSX, while still
    // being driven by fieldState.error — which Controller keeps fresh automatically.
    // Derived enabled state: disabled if form-level readOnly OR widget.enabled path is false
    const isWidgetDisabled =
        enabledPath != null
            ? !watchedEnabled
            : (effectiveSchema?.widget as unknown as Record<string, unknown> | undefined)
                  ?.enabled === false;
    const widgetDisabled = fieldDisabled || isWidgetDisabled;

    const renderController = useCallback(
        ({
            field,
            fieldState,
        }: {
            field: ControllerRenderProps<Record<string, unknown>, string>;
            fieldState: ControllerFieldState;
            formState: UseFormStateReturn<Record<string, unknown>>;
        }) => {
            // Both are non-null here: FieldRow returns null before the <Controller>
            // JSX if either is undefined (see early returns further below).
            const Widget = WidgetComponent!;
            const hasLabel = !hideLabel && effectiveSchema?.title !== '' && !widgetHideLabel;
            const error = fieldState.error;
            return (
                <>
                    <div
                        className={`flex align-items-center relative col-12${hasLabel ? ' md:col-8' : ''}`}
                    >
                        <Widget
                            id={instanceId}
                            name={baseName}
                            schema={effectiveSchema!}
                            value={field.value}
                            onChange={async (val: unknown) => {
                                // Call the field-change method (widget.onChange or onFieldChange)
                                // before updating the form. Returning false aborts the change.
                                if (onChangeName && methods?.[onChangeName]) {
                                    try {
                                        const result = await methods[onChangeName]({
                                            field: {name: baseName},
                                            value: val,
                                            form: {
                                                getValues: getValues!,
                                                setValue: setValue!,
                                            },
                                        });
                                        if (result === false) return;
                                    } catch (err: unknown) {
                                        log?.error?.(err, '[blong] Field onChange method error:');
                                        return;
                                    }
                                }
                                field.onChange(val);
                                // getValues() reads the current RHF store at call time — no
                                // stale closure, no context subscription required.
                                onChange?.(
                                    setFieldValue(
                                        getValues!() as Record<string, unknown>,
                                        baseName,
                                        val,
                                    ),
                                );
                            }}
                            onBlur={field.onBlur}
                            error={error}
                            readOnly={schemaReadOnly}
                            loading={loading}
                            disabled={widgetDisabled}
                            dropdowns={dropdowns}
                            onSelect={needsOnSelect ? handleTableSelect : undefined}
                            onFill={
                                needsFill && setValue
                                    ? (fieldName: string, filled: unknown) =>
                                          setValue(fieldName, filled)
                                    : undefined
                            }
                        />
                        {effectiveSchema?.description && (
                            <small className="blong-field-hint">
                                {effectiveSchema.description}
                            </small>
                        )}
                    </div>
                    {error && (
                        <>
                            <small className="col-12 md:col-4" />
                            <small className="p-error blong-field-error col-12 md:col-8">
                                <Text
                                    params={{
                                        field: cardTitle,
                                        minLength: effectiveSchema?.minLength ?? 0,
                                        maxLength: effectiveSchema?.maxLength ?? 0,
                                        minimum: effectiveSchema?.minimum ?? 0,
                                        maximum: effectiveSchema?.maximum ?? 0,
                                    }}
                                >
                                    {error.message ?? '{field} is invalid'}
                                </Text>
                            </small>
                        </>
                    )}
                </>
            );
        },
        [
            WidgetComponent,
            instanceId,
            baseName,
            effectiveSchema,
            hideLabel,
            widgetHideLabel,
            onChange,
            onChangeName,
            needsFill,
            methods,
            schemaReadOnly,
            loading,
            widgetDisabled,
            dropdowns,
            needsOnSelect,
            handleTableSelect,
            cardTitle,
            log,
            getValues,
            setValue,
        ],
    );

    // ── Conditional returns — must be after all hooks (React rules-of-hooks) ────
    // All hooks above are called unconditionally.  The hook computations are cheap
    // (context reads, ref updates, useMemo with stable deps) so the cost of running
    // them before bailing out is negligible compared to the benefit of keeping the
    // hook call order stable across renders.
    if (!stableCtx || !stateCtx) return null;
    if (!effectiveSchema || !WidgetComponent) return null;

    // Hide the field when widget.visible is explicitly false or a watched path resolves falsy
    const isHidden =
        visiblePath != null
            ? !watchedVisible
            : (effectiveSchema.widget as unknown as Record<string, unknown> | undefined)
                  ?.visible === false;
    if (isHidden) return null;

    const hasLabel = !hideLabel && effectiveSchema.title !== '' && !widgetHideLabel;

    if (loading) {
        const skeleton = (
            <>
                {hasLabel && (
                    <label className="col-12 md:col-4">
                        <Text>{label(effectiveSchema.title, baseName)}</Text>
                    </label>
                )}
                <div className={`flex align-items-center col-12${hasLabel ? ' md:col-8' : ''}`}>
                    <Skeleton className="p-inputtext w-full" />
                </div>
            </>
        );
        return (
            <div
                className={`field grid${isLast ? ' mb-0' : ''}`}
                {...field?.attributes}
            >
                <FeedbackPath path={field?.path}>{skeleton}</FeedbackPath>
            </div>
        );
    }

    const row = (
        <>
            {hasLabel && (
                <label
                    htmlFor={instanceId}
                    className={`col-12 md:col-4${
                        effectiveSchema.fieldRequired ? ' blong-required' : ''
                    }`}
                >
                    <Text>{label(effectiveSchema.title, baseName)}</Text>
                </label>
            )}
            <Controller
                name={baseName}
                control={control!}
                rules={validationRules}
                render={renderController}
            />
        </>
    );

    return (
        <div
            className={`field grid${isLast ? ' mb-0' : ''}${fieldClass ? ' ' + fieldClass : ''}`}
            {...field?.attributes}
        >
            <FeedbackPath path={field?.path}>{row}</FeedbackPath>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Custom editor building blocks (Input / Label / ErrorLabel)
// These are module-level stable components so they never cause unmount/remount
// when passed as props to custom editor components.
// ---------------------------------------------------------------------------

/**
 * `Input` factory for custom editors.
 * Renders the widget for a named schema field using react-hook-form Controller.
 * Accepts `name` (required) and an optional `className`/`fieldClass` for the wrapper div.
 */
function CustomInput({
    name,
    className,
    fieldClass,
}: {
    name: string;
    className?: string;
    fieldClass?: string;
}) {
    const stableCtx = useBlongForm();
    const stateCtx = useBlongFormState();

    if (!stableCtx || !stateCtx) return null;

    const {schema, control, dropdowns, onChange, getValues} = stableCtx;
    const {readOnly: fieldDisabled, loading} = stateCtx;

    const fieldSchema = resolveFieldSchema(schema, name);
    if (!fieldSchema) return null;

    const WidgetComponent = widgetRegistry.get(resolveWidgetType(fieldSchema, name));
    if (!WidgetComponent) return null;

    const dropdownKey = fieldSchema.widget?.dropdown;
    const effectiveSchema: IEnrichedFieldSchema =
        dropdowns && dropdownKey && dropdowns[dropdownKey]
            ? {
                  ...fieldSchema,
                  widget: {
                      ...fieldSchema.widget!,
                      options: dropdowns[dropdownKey],
                      dropdown: undefined,
                  },
              }
            : fieldSchema;

    const containerClass = className ?? fieldClass ?? '';

    if (loading) {
        return (
            <div className={`flex align-items-center ${containerClass}`}>
                <Skeleton className="p-inputtext w-full" />
            </div>
        );
    }

    return (
        <Controller
            name={name}
            control={control!}
            render={({field, fieldState}) => (
                <div className={`flex align-items-center ${containerClass}`}>
                    <WidgetComponent
                        id={name.replace(/\./g, '-')}
                        name={name}
                        schema={effectiveSchema}
                        value={field.value}
                        onChange={(val: unknown) => {
                            field.onChange(val);
                            onChange?.(
                                setFieldValue(getValues!() as Record<string, unknown>, name, val),
                            );
                        }}
                        onBlur={field.onBlur}
                        error={fieldState.error}
                        readOnly={
                            fieldDisabled ||
                            effectiveSchema.readOnly ||
                            effectiveSchema.widget?.readOnly
                        }
                        dropdowns={dropdowns}
                    />
                </div>
            )}
        />
    );
}

/**
 * `Label` factory for custom editors.
 * Renders the label for a named schema field.
 */
function CustomLabel({
    name,
    className = 'col-12 md:col-4',
    label: labelOverride,
}: {
    name?: string;
    className?: string;
    label?: string;
}) {
    const stableCtx = useBlongForm();
    const fieldSchema = name ? resolveFieldSchema(stableCtx?.schema, name) : undefined;
    const title = label(labelOverride ?? fieldSchema?.title, name);
    if (!title) return null;
    return (
        <label
            htmlFor={name?.replace(/\./g, '-')}
            className={className}
        >
            <Text>{title}</Text>
        </label>
    );
}

/**
 * `ErrorLabel` factory for custom editors.
 * Renders the validation error message for a named field.
 * When called without a `name`, renders nothing.
 */
function CustomErrorLabel({name, className}: {name?: string; className?: string}) {
    const stableCtx = useBlongForm();
    const {errors} = useFormState({control: stableCtx?.control});
    if (!name || !errors[name]) return null;
    const error = errors[name];
    return (
        <small className={`p-error blong-field-error ${className ?? ''}`}>
            {error?.message as string}
        </small>
    );
}

/**
 * CustomEditorRow — renders a custom editor component registered via the `editors` prop.
 * The editor receives stable `Input`, `Label`, `ErrorLabel` factory components.
 */
function CustomEditorRow({
    fieldName,
    isLast,
}: {
    fieldName: string;
    isLast: boolean;
    cardReadOnly?: boolean;
}) {
    const stableCtx = useBlongForm();
    if (!stableCtx) return null;

    const CustomEditorComponent = stableCtx.editors?.[fieldName];
    if (!CustomEditorComponent) return null;

    return (
        <div className={`blong-custom-editor${isLast ? '' : ' mb-3'}`}>
            <CustomEditorComponent
                Input={CustomInput}
                Label={CustomLabel}
                ErrorLabel={CustomErrorLabel}
            />
        </div>
    );
}

/**
 * The widgets a read-only card draws as text.
 *
 * A widget missing from this set is one whose *appearance is the value* — the
 * markdown renderer, the chips of tags, a link, a table — and draws itself.
 */
const PLAIN_VALUE = new Set([
    'input',
    'textArea',
    'number',
    'integer',
    'bigint',
    'select',
    'dropdown',
    'date',
    'dateTime',
    'time',
    'boolean',
]);

/** What a read-only card shows for a control: the option's label, or the value itself. */
function plainValueOf(schema: IEnrichedFieldSchema, value: unknown): string {
    if (value === undefined || value === null || value === '') return '';
    if (schema.type === 'boolean') return value ? 'Yes' : 'No';
    const options = schema.widget?.options;
    if (Array.isArray(options)) {
        const chosen = options.find(option => String(option.value) === String(value));
        if (chosen?.label !== undefined) return String(chosen.label);
    }
    return String(value);
}

/**
 * WatchFieldRow — renders a single field from a master-detail (watch) card.
 *
 * Reads from the selected table row and writes back via setValue.
 * Subscribes to FormStateContext (slow) directly
 * so that the parent Card component does not rerender when values change.
 */
function WatchFieldRow({
    rawFieldName,
    isLast,
    selection,
    watchField,
    cardReadOnly,
    override,
    hideLabel,
}: {
    rawFieldName: string;
    isLast: boolean;
    selection: ITableSelection;
    watchField: string;
    cardReadOnly: boolean | undefined;
    /** What this card entry changes about the watched field, over the schema's default. */
    override?: IFieldOverride;
    hideLabel?: boolean;
}) {
    const stableCtx = useBlongForm();
    const stateCtx = useBlongFormState();

    // Subscribe only to the specific watched table field so this component
    // rerenders only when that array changes — not on every keystroke in
    // any other field.  disabled: !stableCtx?.control ensures we don't crash
    // when the component is rendered outside a Form (defensive guard).
    const watchedArray = useWatch({
        control: stableCtx?.control,
        name: watchField,
        disabled: !stableCtx?.control,
    }) as Record<string, unknown>[] | undefined;

    if (!stableCtx || !stateCtx) return null;

    const {schema, setValue, onChange, handleTableSelect, getValues} = stableCtx;

    // An entry may carry an id (`property#id`) so the same field can appear twice with different
    // overrides; the id is the render key, not part of the property's name.
    const hashIdx = rawFieldName.indexOf('#');
    const fieldRef = hashIdx >= 0 ? rawFieldName.slice(0, hashIdx) : rawFieldName;
    const fieldName = fieldRef.startsWith('$.edit.') ? fieldRef.split('.').pop()! : fieldRef;

    const itemsProps =
        schema?.properties?.[watchField]?.items?.properties ??
        (schema?.properties?.[watchField]?.properties as
            | Record<string, IEnrichedFieldSchema>
            | undefined);
    const fieldSchema: IEnrichedFieldSchema | undefined = applyFieldOverride(
        itemsProps?.[fieldName] ?? schema?.properties?.[fieldName],
        override,
    );
    if (!fieldSchema) return null;

    const widgetType = resolveWidgetType(fieldSchema, fieldName);
    const WidgetComponent = widgetRegistry.get(widgetType);
    if (!WidgetComponent) return null;

    const hasLabel =
        !hideLabel &&
        fieldSchema.title !== '' &&
        !(fieldSchema.widget as unknown as Record<string, unknown> | undefined)?.hideLabel;
    // For listAction tables the form array is empty; fall back to the selection row directly
    const hasFormData = Array.isArray(watchedArray) && watchedArray.length > selection.index;
    const currentVal = hasFormData
        ? (watchedArray as Record<string, unknown>[])[selection.index]?.[fieldName]
        : selection.row?.[fieldName];
    // A field the model says to hide when there is nothing to show: the panel lists what the
    // record is, not which fields it could have had. A `display` field is that by nature — it is
    // a fact the server owns, and a label beside nothing is only a promise that it might exist.
    const displayOnly = fieldSchema.widget?.type === 'display';
    if (
        (fieldSchema.widget?.hideWhenEmpty || displayOnly) &&
        (currentVal === undefined || currentVal === null || currentVal === '')
    )
        return null;
    const widgetKey = `${fieldName}-${selection.index}-${String(currentVal)}`;

    /**
     * A read-only card shows values, not controls.
     *
     * The detail panel of a browse page is the place a person reads a record; a
     * disabled input around the title and a select whose chosen state is drawn
     * bold both read as a form nobody can save. A plain value control is
     * therefore the value as text — the option's label where the model declared
     * one, `Yes`/`No` for a boolean — while a widget that *is* the value (the
     * rendered markdown, the chips of tags, the link) still draws itself
     * (`@@D-1103`).
     */
    if (cardReadOnly && PLAIN_VALUE.has(widgetType)) {
        return (
            <div className={`field grid${isLast ? ' mb-0' : ''}`}>
                {hasLabel && (
                    <label className="col-12 md:col-4">
                        <Text>{fieldSchema.title ?? fieldName}</Text>
                    </label>
                )}
                <div
                    className={`flex align-items-center relative col-12${hasLabel ? ' md:col-8' : ''}`}
                >
                    <span
                        className="blong-watch-value"
                        data-testid={fieldName}
                    >
                        {plainValueOf(fieldSchema, currentVal)}
                    </span>
                </div>
            </div>
        );
    }

    return (
        <div className={`field grid${isLast ? ' mb-0' : ''}`}>
            {hasLabel && (
                <label
                    htmlFor={fieldName}
                    className="col-12 md:col-4"
                >
                    <Text>{fieldSchema.title ?? fieldName}</Text>
                </label>
            )}
            <div
                className={`flex align-items-center relative col-12${hasLabel ? ' md:col-8' : ''}`}
            >
                <WidgetComponent
                    key={widgetKey}
                    name={fieldName}
                    schema={fieldSchema}
                    value={currentVal}
                    onChange={newVal => {
                        if (hasFormData) {
                            // Form-owned mode: update react-hook-form value
                            const current = [...(watchedArray as Record<string, unknown>[])];
                            current[selection.index] = {
                                ...(current[selection.index] ?? {}),
                                [fieldName]: newVal,
                            };
                            setValue(watchField, current);
                            // getValues() includes the just-set value because setValue
                            // updates the internal RHF store synchronously.
                            onChange?.({...getValues(), [watchField]: current});
                        } else {
                            // listAction mode: update tableSelections.row so detail re-renders
                            const updatedRow = {...selection.row, [fieldName]: newVal};
                            handleTableSelect(watchField, {
                                row: updatedRow,
                                index: selection.index,
                            });
                        }
                    }}
                    onBlur={() => {}}
                    readOnly={cardReadOnly || fieldSchema.readOnly || fieldSchema.widget?.readOnly}
                />
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Card component
// ---------------------------------------------------------------------------

export function Card({
    title,
    children,
    readOnly,
    loading,
    collapsible,
    className,
    id,
    cardName,
    colIdx,
    hideTitle,
}: ICardProps) {
    const [collapsed, setCollapsed] = useState(false);
    const {active: isDesignMode} = useDesignMode();
    const elementId = id ?? (cardName ? `card-${cardName}` : 'card');

    // Subscribe to stable context (schema, cards) and slow-changing state (tableSelections, loading).
    const formCtx = useBlongForm();
    const formState = useBlongFormState();
    const resolved = cardName && formCtx ? formCtx.cards[cardName] : undefined;

    // When cardName is active, prefer resolved values over explicit props
    const resolvedTitle: string | ReactNode | undefined = label(resolved?.label, title);
    const titleLabel = typeof resolvedTitle === 'string' ? resolvedTitle : (cardName ?? elementId);
    // Whether the card shows a title — used to decide if a lone widget's label
    // would duplicate it (see the hideLabel logic in the content build below).
    const hasCardTitle = resolvedTitle != null && resolvedTitle !== '';

    const {log} = useBlong();
    // The card is addressable by its `cardName`, the model's own name for it, and
    // it is a step in the path its fields extend (`@@T-487`).
    const card = useFeedbackNode('card', cardName ?? elementId, titleLabel);
    const {isSelected, select, dragProps, setRef, designClass, style} = useDesignable(
        elementId,
        'card',
        {
            colIdx,
            cardName,
            label: titleLabel,
            sourceId: colIdx,
        },
    );
    const resolvedCollapsible = resolved ? resolved.config.collapsible : collapsible;
    // loading and readOnly come from FormStateContext (slow).
    const resolvedLoading = resolved ? (formState?.loading ?? false) : loading;
    const cardReadOnly = resolved ? resolved.config.readOnly : readOnly;

    // Build content
    let content: React.ReactNode;
    if (cardName && formCtx) {
        if (!resolved) {
            // Unknown card name — render a visible error stub
            content = (
                <span className="p-error text-sm">❌ Card &quot;{cardName}&quot; not found</span>
            );
        } else {
            const rawWatch = resolved.config.watch;
            if (rawWatch) {
                const watchField = rawWatch.startsWith('$.selected.')
                    ? rawWatch.slice('$.selected.'.length)
                    : rawWatch;
                // tableSelections comes from FormStateContext (slow) — Card rerenders only on
                // row selection events, not on every field-value change.
                const selection = (formState?.tableSelections ?? {})[watchField] ?? null;
                const singleWatchWidget = resolved.fields.length === 1;
                content = selection ? (
                    resolved.fields.map((rawFieldName, idx) => (
                        <WatchFieldRow
                            key={rawFieldName}
                            rawFieldName={rawFieldName}
                            isLast={idx === resolved.fields.length - 1}
                            selection={selection}
                            watchField={watchField}
                            cardReadOnly={cardReadOnly}
                            override={resolved.fieldOverrides?.[rawFieldName]}
                            hideLabel={singleWatchWidget && hasCardTitle}
                        />
                    ))
                ) : (
                    <span className="p-text-secondary text-sm">
                        <Text>Select a row to see details</Text>
                    </span>
                );
            } else if (isDesignMode) {
                content = resolved.fields.map((fieldName, idx) => (
                    <DraggableFieldRow
                        key={fieldName}
                        fieldName={fieldName}
                        cardName={cardName!}
                        isLast={idx === resolved.fields.length - 1}
                        cardReadOnly={cardReadOnly}
                    />
                ));
            } else {
                // FieldRow handles its own context subscriptions (stable + state).
                // Card itself does NOT rerender when values change.
                // Custom editor widget names (matching `editors` keys) are rendered via
                // CustomEditorRow instead of the standard FieldRow.
                // When a card holds exactly one widget, its label would duplicate the
                // card title — hide it (unless the card itself is untitled, in which
                // case the field label is all that identifies the widget).
                const hideWidgetLabel = resolved.fields.length === 1 && hasCardTitle;
                content = resolved.fields.map((fieldName, idx) => {
                    const isLast = idx === resolved.fields.length - 1;
                    if (formCtx?.editors?.[fieldName]) {
                        return (
                            <CustomEditorRow
                                key={fieldName}
                                fieldName={fieldName}
                                isLast={isLast}
                                cardReadOnly={cardReadOnly}
                            />
                        );
                    }
                    return (
                        <FieldRow
                            key={fieldName}
                            fieldName={fieldName}
                            fieldClass={resolved.config.fieldClass}
                            cardReadOnly={cardReadOnly}
                            isLast={isLast}
                            columnOverride={resolved.columnOverrides?.[fieldName]}
                            override={resolved.fieldOverrides?.[fieldName]}
                            log={log}
                            hideLabel={hideWidgetLabel}
                        />
                    );
                });
            }
        }
    } else {
        content = children;
    }

    // Title node — collapse toggle (whole card is draggable via wrapper div in design mode).
    // When hideTitle is set (single-card tab), suppress the label outside design mode so it
    // doesn't duplicate the tab's title.
    const titleNode =
        !(hideTitle && !isDesignMode) && (resolvedTitle || resolvedCollapsible) ? (
            <span
                className="blong-card__label"
                onClick={
                    resolvedCollapsible
                        ? e => {
                              e.stopPropagation();
                              setCollapsed(c => !c);
                          }
                        : undefined
                }
                style={resolvedCollapsible ? {cursor: 'pointer'} : undefined}
            >
                {resolvedCollapsible && (
                    <i
                        className={`pi ${
                            collapsed ? 'pi-chevron-right' : 'pi-chevron-down'
                        } blong-card__collapse-icon`}
                    />
                )}
                {typeof resolvedTitle === 'string' ? <Text>{resolvedTitle}</Text> : resolvedTitle}
            </span>
        ) : undefined;

    const cardClassName =
        [
            collapsed ? 'blong-card--collapsed' : '',
            resolvedLoading ? 'blong-card--loading' : '',
            designClass,
            !isDesignMode ? (className ?? '') : '',
        ]
            .filter(Boolean)
            .join(' ') || undefined;

    // The body's children are built once and wrapped only while the mode is on, so
    // an inactive card adds neither a provider nor an attribute (`@@D-667`).
    const cardContent = (
        <>
            {resolvedLoading && !(cardName && formCtx) ? (
                <div className="blong-card__skeleton">
                    {[1, 2, 3].map(i => (
                        <div
                            key={i}
                            className="blong-skeleton-row"
                        />
                    ))}
                </div>
            ) : (
                content
            )}
            {isDesignMode && cardName && (
                <DropZone
                    id={`card-end:${cardName}`}
                    accept="field"
                    sourceId={cardName}
                />
            )}
        </>
    );

    const cardBody = (
        <>
            {!collapsed && (
                <div
                    className="blong-card__body"
                    {...card?.attributes}
                >
                    <FeedbackPath path={card?.path}>{cardContent}</FeedbackPath>
                </div>
            )}
            {isSelected && (
                <SelectionIndicator
                    id={elementId}
                    label={typeof resolvedTitle === 'string' ? resolvedTitle : elementId}
                />
            )}
        </>
    );

    // In design mode: wrap PrimeCard with a div so dnd-kit refs attach to a real DOM element
    // (PrimeReact 8 Card is a class component that does not forward refs).
    if (isDesignMode && setRef) {
        return (
            <div
                ref={setRef}
                className={[className ?? '', 'blong-design-card-wrapper'].filter(Boolean).join(' ')}
                style={style}
                onClick={select}
                {...(dragProps as React.HTMLAttributes<HTMLDivElement>)}
            >
                <PrimeCard
                    id={elementId}
                    title={titleNode}
                    className={cardClassName}
                >
                    {cardBody}
                </PrimeCard>
            </div>
        );
    }

    return (
        <PrimeCard
            id={elementId}
            title={titleNode}
            className={
                [
                    collapsed ? 'blong-card--collapsed' : '',
                    resolvedLoading ? 'blong-card--loading' : '',
                    className ?? '',
                ]
                    .filter(Boolean)
                    .join(' ') || undefined
            }
        >
            {!collapsed && (
                <div
                    className="blong-card__body"
                    {...card?.attributes}
                >
                    <FeedbackPath path={card?.path}>{cardContent}</FeedbackPath>
                </div>
            )}
        </PrimeCard>
    );
}
