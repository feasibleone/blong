/**
 * Widget type definitions.
 * Widgets are the input components used inside Form cards.
 */
import type React from 'react';

export type IAction =
    | string
    | {
          /** method name to invoke (query or mutation action). */
          method?: string;
          /** Static params merged into every invocation. */
          params?:
              | Record<string, unknown>
              | ((params: Record<string, unknown>) => Record<string, unknown>);
          title?: string;
          permission?: string;
          icon?: string;
          /** Lazy-load a page component (page action). */
          component?: () => Promise<unknown>;
          /** When true the action mutates data and should invalidate related caches. */
          mutates?: boolean;
          /** Action names whose query caches should be invalidated on success. */
          invalidates?: string[];
      };

/** All supported widget types */
export type WidgetType =
    | 'input'
    | 'mask'
    | 'text'
    | 'textArea'
    | 'password'
    | 'number'
    | 'integer'
    | 'bigint'
    | 'currency'
    | 'percent'
    | 'boolean'
    | 'checkbox'
    | 'switch'
    | 'date'
    | 'time'
    | 'dateTime'
    | 'dateRange'
    | 'display'
    | 'dropdown'
    | 'dropdownTree'
    | 'select'
    | 'selectTable'
    | 'selectTableRadio'
    | 'multiSelect'
    | 'multiSelectTree'
    | 'multiSelectPanel'
    | 'multiSelectTreeTable'
    | 'chips'
    | 'file'
    | 'image'
    | 'imageUpload'
    | 'asset'
    | 'blobImage'
    | 'autocomplete'
    | 'table'
    | 'navigator'
    | 'json'
    | 'code'
    | 'markdown'
    | 'divider'
    | 'label'
    | 'link'
    | 'component'
    | 'cycle'
    | 'custom';

/** One state of a `cycle` cell (see `IWidgetConfig.cycle`). */
export interface ICycleCellState {
    /** Value held in this state — `null` is the empty state. */
    value: unknown;
    /** PrimeIcons class rendered in the cell. */
    icon?: string;
    /** Accessible name; the cell exposes it as its `title`. */
    label?: string;
}

/** Base widget configuration (stored in schema x-widget) */
export interface IWidgetConfig {
    type: WidgetType;
    /**
     * The namespace an `asset` field writes to — the one the owning realm claimed (@@D-845).
     *
     * A blob store is addressed per namespace, and the realm that owns the record is the one that knows
     * which: a photograph of a person belongs to `party`, a document of a club to `sport`. The widget
     * never guesses, because a wrong namespace is a file served under somebody else's route.
     */
    namespace?: string;
    /** The scopes an `asset` is written with — what a reader must hold to fetch it (@@D-836). */
    scopes?: string[];
    /** The variant an `asset` shows — `thumb` unless the field asks for the original. */
    variant?: string;
    /**
     * Sibling fields an `asset` fills from the record it stored, keyed by the field's own name.
     *
     * A stored file arrives with a type, a size and a digest, and a model often has columns for
     * exactly those — a document's format and checksum, a picture's dimensions. Asking a reader to
     * type them is asking for a copy of what the store already knows, so the field publishes them
     * when the upload commits: the value is the piece of the record (`contentType`, `size`, `digest`,
     * `extension`, `filename`) and the key is the field that receives it, as the model names it
     * (`document.documentFormat`) (@@D-852).
     */
    fill?: Record<string, 'contentType' | 'size' | 'digest' | 'extension' | 'filename'>;
    /** For dropdown/multiSelect — action name to fetch options */
    fetch?: string;
    /** Named dropdown key — loads options via portalDropdownList */
    dropdown?: string;
    /**
     * Name of the sibling field that holds the display text of this one.
     *
     * A foreign-key column stores a key, and a key is not what a reader wants. The
     * backend projects the label beside it (a join, not a lookup per cell), and the
     * column renders that field instead of the key, while the key stays what the
     * table reports — in the filter, in the editor and in the form value. Editing
     * the cell writes both, so the label never lags behind the key. @@D-614
     */
    body?: string;
    /**
     * Fields copied from the chosen option into the row, as `{optionProperty:
     * rowField}`. For the case `body` does not cover: a pick that also fixes a
     * second value of the row (a code, a unit, a partner name).
     */
    lookup?: Record<string, string>;
    /**
     * Narrow a pick-list's options to those whose property equals the row's value
     * of another field, as `{optionProperty: rowField}` — a discipline list limited
     * to the chosen sport, for example. The list is unfiltered while the row field
     * is empty, so the first pick is never blocked. `parent` remains the shorthand
     * for the case where the option carries the key under the field's own name.
     */
    optionsFilter?: Record<string, string>;
    /**
     * Render a text cell through the translation dictionary. A column holding
     * vocabulary the UI translates (a status, a kind) sets it; a column holding a
     * name or a free note does not, so a person's surname is never looked up.
     */
    translation?: boolean;
    /**
     * Formatting overrides for a date, time, number, currency or percent cell, as
     * `Intl` options per type — the same formatter the rest of the UI uses, so a
     * table and a form show one value alike. @@D-615
     */
    formatOptions?: {
        date?: Intl.DateTimeFormatOptions;
        time?: Intl.DateTimeFormatOptions;
        dateTime?: Intl.DateTimeFormatOptions;
        number?: Intl.NumberFormatOptions;
        currency?: Intl.NumberFormatOptions & {currency?: string};
        percent?: Intl.NumberFormatOptions;
    };
    /**
     * Field holding the value this cell had before the change (an audit or an import
     * preview pairs the two). When it differs from the current value the cell shows
     * both — the new one first — so a reader sees what moved. @@D-615
     */
    compare?: string;
    /**
     * Render a `file` cell as a link that downloads the file — and, for an `asset`, whether its link
     * downloads rather than opens (@@D-842). The url is the item's own (`objectURL` / `url`) or,
     * failing that, `basePath` + the row's `pathField`. Without it the cell lists the file names,
     * which is all a reader can act on.
     */
    download?: boolean;
    /** Row field holding the stored path of a file (default `hash`). */
    pathField?: string;
    /** Options list for static select/multiSelect/select/tree widgets.
     * Flat options use `{value, label}`. TreeNode-style options use `{key, label, children}`. */
    options?: Array<{
        value?: unknown;
        label?: string;
        icon?: string;
        key?: string | number;
        children?: unknown[];
        [extra: string]: unknown;
    }>;
    /**
     * What narrows a cascaded dropdown or table: the field the value is read from
     * (a table also takes `$.selected.<field>`). A form field is named by the path
     * the form stores it under (`competition.sportId`), while the option it narrows
     * on is matched under the field's own name (`sportId`). `optionsFilter` is the
     * explicit form when an option carries another key. @@D-875
     */
    parent?: string;
    /** Key mapping for cascaded table filtering: {ownKey: parentKey} */
    master?: Record<string, string>;
    /** Auto-select first filtered row when parent selection changes */
    autoSelect?: boolean;
    /** Copy-to-clipboard icon (input widget) */
    copy?: boolean;
    /**
     * Thousands separator in a numeric input. The `number` widget groups by
     * default and takes `false` to switch it off; the `integer` widget does not
     * group and takes `true` to switch it on, because an integer here is a year, a
     * rank or a count far more often than an amount. @@D-613
     */
    useGrouping?: boolean;
    /** Mask pattern (mask widget) */
    mask?: string;
    /**
     * The text that joins a `chips` field's items into one string value — and
     * splits it back on the next read. A space is the default, which is right
     * for single words; a tag that reads `autorelease: pending` needs one that
     * cannot appear inside an item, so `'\n'` is the usual choice (`@@T-892`).
     */
    separator?: string;
    /** Column definitions for table widget */
    columns?: string[] | Record<string, IFieldConfig>;
    /** Pivot config for static or dynamic pivots */
    pivot?: IPivotConfig;
    /**
     * Cycle-cell mode for a value column: the cell shows the current state and
     * each click advances to the next one, so the column needs no row-edit mode.
     * Named presets cover the boolean cases — `tri-state` (check, cross, empty),
     * `check-empty` and `check-cross`; `states` defines a custom set (e.g. the
     * ACL matrix's allow / deny / blank).
     */
    cycle?: 'tri-state' | 'check-empty' | 'check-cross';
    /** Explicit states of a `cycle` cell, overriding the `cycle` preset. */
    states?: ICycleCellState[];
    /** Field names to hide in table (used as implicit keys) */
    hidden?: string[];
    /** Selection mode for table widget */
    selectionMode?: 'single' | 'multiple';
    /** Label shown inside the widget (e.g. as table toolbar title instead of field label) */
    label?: string;
    /** Label field name in fetched options */
    labelField?: string;
    /** Value field name in fetched options */
    valueField?: string;
    /** Render this widget in read-only display mode regardless of card/form edit-ability */
    readOnly?: boolean;
    /**
     * Drop the field from a master-detail card when the selected row has no value
     * for it.
     *
     * A detail panel lists what a record *is*; a label beside nothing is a row that
     * tells the reader only that the field exists. A mirror link that no local
     * ticket carries is absent rather than empty (`@@D-1099`).
     */
    hideWhenEmpty?: boolean;
    /**
     * Suppress the field's own label, where the layout already says what it is.
     *
     * A card of one photograph and one name needs neither heading repeated beside it; the browser
     * hides a lone widget's label already, and this is the per-field form of the same decision.
     */
    hideLabel?: boolean;
    /**
     * Whether the field is shown: `false` hides it, and a *form-value path* hides it while that value
     * is empty (`visible: 'athlete.personName'`) — a derived name has nothing to show until it exists.
     */
    visible?: boolean | string;
    /** Whether the field takes input: `false` disables it, and a form-value path follows that value. */
    enabled?: boolean | string;
    /**
     * Where the widget sits in its field row. A card holding one picture and the name under it reads
     * as a block, so both ask for `center`; every other field stays where the row puts it.
     */
    align?: 'start' | 'center';
    /**
     * Portal component key dispatched via `component/xxx` (for `type: 'component'`).
     * The framework resolves this key to a React component at runtime.
     */
    component?: string;
    /** Extra params merged into the `component/xxx` dispatch call (for `type: 'component'`) */
    params?: Record<string, unknown>;
    /** Table action permissions */
    actions?: {
        allowAdd?: boolean;
        allowDelete?: boolean;
        allowEdit?: boolean;
        allowSelect?: boolean;
    };
    /** Whether to show the inline editor directly inside the cell (boolean/dropdown) */
    inlineEdit?: boolean;
    /** Accepted file types (file/imageUpload/asset widgets) */
    accept?: string;
    /** Maximum file size in bytes (file/image/asset widgets; the serving route enforces its own too) */
    maxSize?: number;
    /** Base URL prefix for image display (image/imageUpload widgets) */
    basePath?: string;
    /** Exclude boundary times (dateRange widget: end = 23:59:59 instead of 00:00:00 next day) */
    exclusive?: boolean;
    /** Show time-only pickers (dateRange/time widget) */
    timeOnly?: boolean;

    // ── table / navigator: external data loading ─────────────────────────────
    /**
     * Action name to load list data from the server (table + navigator widgets).
     * When set, the widget manages its own data loading, pagination, search, and
     * sort independently of the react-hook-form value.
     */
    listAction?: string;
    /** Static params merged into every `listAction` call */
    listParams?: Record<string, unknown>;
    /**
     * Property name in the `listAction` response that contains the rows array.
     * Defaults to `'items'`. Set to `''` to use the response directly as an array.
     */
    resultSet?: string;
    /** Initial rows per page for listAction mode (default 25) */
    pageSize?: number;
    /**
     * How the table presents its rows: `'table'` (default) or `'grid'` cards (`@@D-1316`).
     *
     * The grid view renders each row as a card built from the declared columns and the shared
     * cell renderer, preserving toolbar, search, pagination and selection. A table that can
     * edit a row stays in table view — a card has no row editor — so `grid` applies to read-only
     * and list tables only.
     */
    view?: 'table' | 'grid';
    /**
     * Scroll the rows inside a bounded height instead of growing the table.
     *
     * `'flex'` takes whatever height the card leaves it, which needs the page
     * to be a column that hands the table the space below its toolbar and the
     * card title (the generated Browse page is). Any other CSS length caps the
     * rows at that height. Unset, the table grows with its rows — what a detail
     * array inside a form wants, where the form itself scrolls.
     */
    scrollHeight?: string;
    /**
     * Primary key field name in row data — used for template resolution (`${id}`)
     * and for the DataTable `dataKey`. Defaults to `'id'`.
     */
    keyField?: string;
    /** Parent key field for navigator tree building (default 'parentId') */
    parentField?: string;

    // ── table: custom toolbar buttons ─────────────────────────────────────────
    /**
     * Custom toolbar buttons (left side). Support `${id}`, `${current}`, `${selected}`,
     * and `${current.field}` template resolution and `enabled: 'current' | 'selected'`.
     */
    toolbar?: IWidgetToolbarButton[];
    /** Custom toolbar buttons (right side) */
    toolbarRight?: IWidgetToolbarButton[];
}

/**
 * Toolbar button for widget-level toolbars (table, navigator).
 * Similar to IToolbarButton but scoped to widget-level row context.
 */
export interface IWidgetToolbarButton {
    label?: string;
    icon?: string;
    /** Direct RPC method name called via dispatch */
    method?: string;
    permission?: string;
    /** Confirmation dialog message before invoking */
    confirm?: string;
    /** Enabled condition based on current row selection */
    enabled?: boolean | 'current' | 'selected';
    /**
     * Params passed to the method. Supports template strings:
     * `${id}` → keyField value, `${current}` → current row,
     * `${selected}` → selected rows array, `${current.field}` → field of current row.
     */
    params?: Record<string, unknown> | string;
    /** Success hint text shown as overlay near the button after the action completes */
    successHint?: string;
}

/** Pivot config for table widget */
export interface IPivotConfig {
    /** Static pivot: fixed row examples */
    examples?: Record<string, unknown>[];
    /** Dynamic pivot: field name of the dropdown whose options feed the rows */
    dropdown?: string;
    /**
     * Key mapping from the pivot row to the data row, e.g.
     * `{value: 'capabilityId', label: 'capabilityName'}`.  The mapped columns are
     * the row identity and are therefore not editable.
     */
    join?: Record<string, string>;
    /**
     * Values seeded into the non-join fields of a pivot row that has no stored
     * data yet (e.g. a tri-state column that should start as `inherit`).  Stored
     * data wins over the default; a row the user never edits is still not
     * submitted.
     */
    defaults?: Record<string, unknown>;
}

/** Object entry in a card's widget list — renders the named array field as a table, showing only the specified columns */
/**
 * How one **occurrence** of a field differs from its schema default.
 *
 * The schema says what a property is and how it draws by default; the same property appears in
 * several places — a card, a detail panel, a table column — and each may want something else: no
 * title here, a different widget there, a smaller set of columns. A reference is therefore either a
 * plain name (the default) or an `ICardWidgetEntry`-shaped object that names the property and the
 * few things this occurrence changes. It is an override, never a second definition: whatever it does
 * not name comes from the schema.
 */
export interface IFieldOverride {
    /** The label this occurrence draws; `''` means none. */
    title?: string;
    /** Widget settings for this occurrence, merged over the schema's (e.g. `{hideLabel: true}`). */
    widget?: Partial<IWidgetConfig>;
    readOnly?: boolean;
}

export interface ICardWidgetEntry extends IFieldOverride {
    /** Field name from the schema (must be a table/array field) */
    name: string;
    /** Unique render key (allows showing the same field multiple times with different overrides) */
    id: string;
    /** Column names from the field's items.properties to display (a table's case of an override) */
    widgets?: string[];
}

/** Field configuration within a card */
export interface IFieldConfig {
    title?: string;
    widget?: Partial<IWidgetConfig>;
    readOnly?: boolean;
    hidden?: boolean;
    required?: boolean;
}

/** Card configuration */
export interface ICardConfig {
    label?: string;
    /** Field list for this card (preferred alias: widgets) */
    fields?: Record<string, IFieldConfig> | string[];
    /** Alias for fields — supports plain field names or ICardWidgetEntry objects for column-subset table views */
    widgets?: (string | ICardWidgetEntry)[];
    className?: string;
    fieldClass?: string;
    readOnly?: boolean;
    collapsible?: boolean;
    loading?: boolean;
    /** When true: card is not shown visually; fields render as hidden inputs */
    hidden?: boolean;
    /** Permission key required to display this card. If set and no checkPermission
     *  callback is provided (or it returns false), the card is not rendered. */
    permission?: string;
    /** Watch path for reactive cards (e.g. '$.selected.personTable') */
    watch?: string;
    /** Match condition to show polymorphic detail cards */
    match?: Record<string, unknown>;
    /** Parent table path for master-detail */
    parent?: string;
    /** Master-detail key mapping */
    master?: Record<string, string>;
    autoSelect?: boolean;
}

/** Props that every widget component receives */
export interface IWidgetProps {
    /** Field id — forwarded to the inner control for label/id association (same value as name) */
    id?: string;
    name: string;
    schema: IEnrichedFieldSchema;
    value: unknown;
    onChange: (value: unknown) => void;
    onBlur: () => void;
    error?: {message?: string};
    readOnly?: boolean;
    loading?: boolean;
    disabled?: boolean;
    /**
     * Called by table widgets when a row is selected (selectionMode: 'single').
     * Passes null when the selection is cleared.
     */
    onSelect?: (
        name: string,
        selection: {row: Record<string, unknown>; index: number} | null,
    ) => void;
    /** Dropdown option maps — keyed by dropdown name, each value is the options array.
     *  Passed to TableWidget so column-level dropdown schemas can resolve their options. */
    dropdowns?: Record<string, unknown[]>;
    /**
     * Writes a sibling field a widget derives from its own value.
     *
     * Passed only to a widget whose configuration declares `fill`, and only by a form that can write
     * another field — the widget never reaches for the form itself, so a widget rendered outside one
     * keeps working and simply fills nothing (@@D-852).
     */
    onFill?: (field: string, value: unknown) => void;
}

/** Widget registry interface */
export interface IWidgetRegistry {
    register(type: string, component: React.ComponentType<IWidgetProps>): void;
    get(type: string): React.ComponentType<IWidgetProps> | undefined;
    list(): string[];
}

/** Enriched field schema — normalized JSON Schema with widget config */
export interface IEnrichedFieldSchema {
    title?: string;
    type?: string;
    /** JSON Schema format (e.g. 'date', 'date-time', 'email') */
    format?: string;
    description?: string;
    /** Placeholder text for input widgets */
    placeholder?: string;
    minLength?: number;
    maxLength?: number;
    minimum?: number;
    maximum?: number;
    pattern?: string;
    enum?: unknown[];
    anyOf?: IEnrichedFieldSchema[];
    readOnly?: boolean;
    fieldRequired?: boolean;
    required?: string[];
    /** Normalized widget config */
    widget?: IWidgetConfig;
    /** Nested object properties — for composite/grouped fields accessed via dot-notation paths */
    properties?: Record<string, IEnrichedFieldSchema>;
    /** JSON Schema items — describes the shape of array-field rows (used by TableWidget) */
    items?: {
        properties?: Record<string, IEnrichedFieldSchema | Record<string, unknown>>;
    };
    /** Include field in filter panel */
    'x-filter'?: boolean;
    /** Enable inline column filtering (shows filter row in DataTable) */
    'x-filterable'?: boolean;
    /** Enable column sorting */
    'x-sort'?: boolean;
    /** Action method name — renders the field cell as a clickable link */
    action?: string;
    /** Card names to show this field in */
    'x-cards'?: string[];
    /** Raw x-widget extension from OpenAPI */
    'x-widget'?: Partial<IWidgetConfig>;
    /** Field name */
    name?: string;
}

/** Enriched object schema — normalized JSON Schema for an entity */
export interface IEnrichedSchema {
    title?: string;
    description?: string;
    properties?: Record<string, IEnrichedFieldSchema>;
    required?: string[];
    /** Schema name (e.g. 'model.tree') */
    name?: string;
}

/**
 * How a delete request resolves.
 *
 * - `prompt` — ask the operator before taking the referring records with it
 *   (the default).
 * - `cascade` — take them, without asking.
 * - `block` — refuse, naming how many of what still refer to the record.
 * - `deactivate` — hide the record instead of deleting it.
 */
export type TDeletionMode = 'prompt' | 'cascade' | 'block' | 'deactivate';

/** One table that still refers to the record, as the server counted it. */
export interface IDependantKind {
    table: string;
    column: string;
    /** The kind in the operator's terms — `conferral`, `participation`. */
    label: string;
    count: number;
}

/** What a delete does, per model. `@@D-784` */
export interface IDeletionSpec {
    /** Resolution mode. Defaults to `prompt`. */
    mode?: TDeletionMode;
    /**
     * Action that reports what still refers to the record. Defaults to the object's
     * own `<subject>.<object>.scan`, which every public model has a route for; a
     * realm that answers differently names its action here. `@@D-784`
     */
    scan?: string;
    /** `deactivate`: the column that hides the record, and the value it takes. */
    flag?: {field: string; value?: unknown};
    /** The removal param that takes dependants with it. Defaults to `cascade`. */
    cascadeParam?: string;
    /** Filled by the model aggregator: the entity, its key column, its edit method. */
    entity?: string;
    keyField?: string;
    edit?: string;
    /** Read before an edit, so a mode that changes one column sends a whole record. */
    get?: string;
}

/** Toolbar button configuration */
export interface IToolbarButton {
    label?: string;
    icon?: string;
    /** Tooltip / aria title for icon-only buttons */
    title?: string; /** Action name (string) or extended ref */
    action?: IAction;
    /** Direct RPC method name (bypass action registry) */
    method?: string;
    permission?: string;
    /** Trigger form submit before invoking */
    submit?: boolean;
    /** Confirmation dialog message before invoking */
    confirm?: string;
    /** Enabled condition */
    enabled?: boolean | 'dirty' | 'clean' | 'current' | 'selected';
    visible?: boolean;
    align?: 'left' | 'right';
    /** Split-button sub-items */
    menu?: IToolbarButton[];
    /** Extra params passed to the action/method on invocation.
     * May be a plain object or a string template using `${field}`, `${current}`,
     * `${selected}` and `${current.field}` syntax for row-context interpolation. */
    params?: Record<string, unknown> | string;
    /** Success hint text shown in an overlay near the button after the action completes */
    successHint?: string;
    /**
     * When true, invalidates the list/detail queries for the method's namespace after a
     * successful call. Derives the namespace from the `method` name by dropping the last
     * segment (e.g. `marine.coral.remove` → invalidates `marine.coral.find` and
     * `marine.coral.get`). Useful for delete/remove toolbar actions on browse pages.
     */
    refresh?: boolean;
    /**
     * How this button deletes. A button whose method is the model's `remove` gets the
     * model's `deletion` spec attached by the model aggregator, so the mode is
     * configured once on the model. `@@D-784`
     */
    deletion?: IDeletionSpec;
    /**
     * Download the handler result as a file instead of only calling it. The result carries
     * `{filename, content, contentType}`; a missing content fails visibly beside the button.
     * `@@D-1267`
     */
    download?: boolean;
}

export type LayoutRow = string | (string | string[])[];
export type FlatLayoutConfig = LayoutRow[];

/** A single tab/step item in a tab or steps layout */
export interface ILayoutTabItem {
    id: string;
    label?: string;
    icon?: string;
    /** Card names shown in this tab/step. A string is a single-card deck; a string[] is a
     *  multi-card deck where all cards are stacked vertically in the same grid column. A card may
     *  be qualified `<subject>.<object>.<card>` to reuse another loaded model's card. */
    widgets: (string | string[])[];
    /** Optional React component rendered in place of cards (e.g. Explorer) */
    component?: React.ComponentType;
}

/** Tab or steps layout (object form) */
export interface ITabLayoutConfig {
    orientation?: 'top' | 'left' | 'bottom' | 'right';
    type?: 'steps';
    items: ILayoutTabItem[];
}

/** A single panel in a split layout */
export interface ISplitLayoutPanel {
    /** Panel size as percentage (default auto-distributed) */
    size?: number;
    /** Minimum size in pixels */
    minSize?: number;
    /** Card names rendered in this panel (stacked vertically) */
    cards: string[];
}

/**
 * Split layout — renders cards in resizable side-by-side panels using a Splitter.
 * Ideal for navigator + table + details explorer-style layouts.
 */
export interface ISplitLayoutConfig {
    type: 'split';
    /** Panel orientation: 'horizontal' (default) = side by side, 'vertical' = top/bottom */
    orientation?: 'horizontal' | 'vertical';
    panels: ISplitLayoutPanel[];
}

export type LayoutConfig = FlatLayoutConfig | ITabLayoutConfig | ISplitLayoutConfig;
