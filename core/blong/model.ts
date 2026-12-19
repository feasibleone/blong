import type {ICardConfig, IDeletionSpec, IToolbarButton, LayoutConfig} from './widget.ts';
/**
 * Model system types.
 *
 * A ModelSpec describes one "subject.object" domain entity and drives:
 * - automatic Browse / New / Open / Report page generation
 * - schema enrichment (server OpenAPI merged with browser overlay)
 * - dropdown dependency tracking and caching
 */

/** {value, label} pair used in all dropdown and select widgets */
export interface IDropdownOption {
    value: unknown;
    label: string;
    [key: string]: unknown;
}

/** Widget metadata overlay  */
export interface IWidgetOverride {
    type?: string;
    /** Named dropdown: 'rule.country', 'marine.species', etc. */
    dropdown?: string;
    options?: Array<{value: unknown; label: string}>;
    keyValue?: boolean;
    fieldClass?: string;
    itemClassName?: string;
    label?: string;
    master?: Record<string, string>;
    parent?: string;
    autoSelect?: boolean;
    selectionMode?: 'single' | 'multiple';
    hidden?: string[];
    widgets?: string[];
    params?: Record<string, unknown>;
    [key: string]: unknown;
}

/** JSON Schema property overlay — the browser model adds/overrides field metadata */
export interface IPropertyOverride {
    title?: string;
    type?: string;
    filter?: boolean;
    sort?: boolean;
    required?: boolean;
    default?: unknown;
    widget?: IWidgetOverride;
    validation?: unknown;
    properties?: Record<string, IPropertyOverride>;
    items?: {properties?: Record<string, IPropertyOverride>};
    [key: string]: unknown;
}

/** Schema overlay — top-level properties map per subject.object */
export interface ISchemaOverlay {
    properties?: Record<string, IPropertyOverride>;
    [key: string]: unknown;
}

/** Named card layout — a group of fields rendered as one collapsible card */
export interface ICardOverride {
    className?: string;
    label?: string;
    title?: string;
    hidden?: boolean;
    widgets: Array<string | IInlineWidget>;
}

/** Inline widget descriptor (used inside card.widgets arrays) */
export interface IInlineWidget {
    name: string;
    type: string;
    page?: string;
    params?: Record<string, unknown>;
}

/** Tab in the editor layout */
export interface ILayoutTab {
    id: string;
    label?: string;
    icon?: string;
    widgets: Array<string | string[]>;
}

/** Permission names for each CRUD action */
export interface IBrowserPermissions {
    browse: string;
    add: string;
    edit: string;
    delete: string;
}

/**
 * How a browse page orders its rows before the reader touches a header.
 *
 * A paged table is read page by page, so the server has to order it: without an
 * order the database may return a row on two pages and another on none. The
 * default is therefore the record's name column — the field that names the row,
 * which for a resource-backed table is the column `core_resource.resourceName`
 * mirrors — and `false` is the explicit way to say the page is unordered.
 */
export type IModelSort =
    | string
    | {
          /** Column field name; defaults to the model's name field's last segment. */
          field?: string;
          /** `ASC` (default) or `DESC`. */
          dir?: 'ASC' | 'DESC';
      };

/** Browse page configuration */
export interface IBrowserConfig {
    title?: string;
    icon?: string;
    permission?: IBrowserPermissions;
    /** Default filter applied on page open */
    filter?: Record<string, unknown>;
    /** Result set key to use from server response */
    resultSet?: string;
    /** Extra toolbar buttons */
    toolbar?: IToolbarButton[];
    /**
     * Show the navigator panel. Derived, not declared: a model that declares a
     * `parent` (or configures a navigator widget) gets the panel, every other
     * page is a plain table. Set it to `true` only to force the panel onto a page
     * whose source the model does not declare.
     */
    navigator?: boolean;
    /**
     * Default order of the paged table. Defaults to the model's `nameField`
     * column; `false` leaves the page unordered (and warns — see
     * `modelWarnings()`).
     */
    sort?: IModelSort | false;
    /**
     * Whether the browse page carries a detail panel.
     *
     * Visible by default, with a toolbar button that folds it away — a list and one record of it
     * side by side is the master-detail view most pages are for. A page whose rows open a screen of
     * their own has nothing to show in a panel, so `false` drops the panel *and* the button rather
     * than offering a control that toggles an emptiness (`@@D-1058`).
     */
    detail?: boolean;
}

export interface IBrowserConfigOptional {
    /** Column transformation applied to server fetch params */
    fetch?: (params: Record<string, unknown>) => Record<string, unknown>;
    /** Whether to show "Create" button */
    create?: Array<{title?: string; type?: string; permission?: string}>;
}

/** Editor page configuration */
export interface IEditorConfig {
    resultSet?: string;
}

/** Report page configuration */
export interface IReportConfig {
    title?: string;
    permission?: string;
}

/**
 * Named report definition — describes one named report variant for a model.
 * A report with id `${subject}${Capital(object)}List` is auto-generated from the
 * model spec; other ids require explicit definition in `IModelSpec.reports`.
 */
export interface IReportDefinition {
    /** Report title shown in the tab */
    title?: string;
    /** Permission required. Falls back to model's report permission */
    permission?: string;
    /**
     * Backend action to call when "Run Report" is submitted.
     * Defaults to `methods.find` for the auto-generated list report.
     */
    action?: string;
    /**
     * Field names to include in the params card (flat, from the object's properties).
     * Defaults to all fields with `filter: true` in the model schema.
     */
    params?: string[];
    /**
     * Column field names to show in the result table.
     * Defaults to the browse columns defined in the model.
     */
    columns?: string[];
    /**
     * Key in the action response that holds the rows array.
     * Defaults to `'items'` (consistent with `find` response shape).
     */
    resultSet?: string;
}

/** Method name overrides — defaults to semantic triple naming */
export interface IMethodsConfig {
    find?: string;
    get?: string;
    add?: string;
    edit?: string;
    remove?: string;
    report?: string;
}

/**
 * Master-detail detail entity. A master model (e.g. `invoice`) declares its
 * detail entities (e.g. `line`, `payment`) here. Each detail is an **array
 * property at the SAME level as the master record** — the model schema has a
 * dedicated key for the master object (`schema.properties[object]`) and one
 * sibling array key per detail (`schema.properties[detail.object]`), whose
 * `items` hold the detail-row schema (declared right there by the realm).
 * Each detail produces:
 * - a sibling array in the auto `add`/`edit` validation schemas, so a public
 *   invoice `add` accepts `{invoice: {...}, line: [...], payment: [...]}`,
 * - an editable table + a tab in the browser New/Open forms (one per detail).
 */
export type ModelDetailPresentation = 'page' | 'card';

/**
 * Shared row shape carried in an aggregate response or change envelope.
 */
export type IModelAggregateRow = Record<string, unknown>;

/**
 * Per-table write envelope: new rows, changed rows and deleted primary keys.
 * An omitted table in a save request means unchanged (`@@D-1320`).
 */
export interface IModelChangeSet {
    added: IModelAggregateRow[];
    edited: IModelAggregateRow[];
    deleted: unknown[];
}

/** Write payload keyed by related table/object name, plus the main object. */
export type IModelChangeEnvelope = Record<string, IModelChangeSet>;

/** Aggregate response keyed by main object name and related table names. */
export type IModelAggregate = Record<string, IModelAggregateRow | IModelAggregateRow[]>;

/**
 * Master-detail detail entity. A master model (e.g. `invoice`) declares its
 * detail entities (e.g. `line`, `payment`) here. Each detail is an **array
 * property at the SAME level as the master record** — the model schema has a
 * dedicated key for the master object (`schema.properties[object]`) and one
 * sibling array key per detail (`schema.properties[detail.object]`), whose
 * `items` hold the detail-row schema (declared right there by the realm).
 *
 * A detail may also reference another loaded model — a bare same-subject
 * `object` (`participation`) or a qualified `realm.table` one
 * (`document.attachment`). Its schema, cards and layouts are reused and merged
 * under the detail key, with host overrides winning (`@@D-1322`).
 */
export interface IModelDetail {
    /**
     * Detail entity name, e.g. 'line' or a qualified `realm.table` model
     * reference. The framework looks it up as a sibling array property of the
     * master object schema (`schema.properties[detail.object]`) whose `items`
     * hold the detail-row schema; it fills in `type: 'array'`, the editable
     * table widget, a `details-<object>` card and an edit-layout tab.
     */
    object: string;
    /** Primary key field of the detail rows, e.g. 'lineId'. Defaults to `${object}Id`. */
    keyField?: string;
    /**
     * Foreign-key column on the detail table pointing at the host record.
     * Defaults to `${hostObject}Id` (`@@D-1325`).
     */
    foreignKey?: string;
    /**
     * How the generated New/Open page presents the detail. `'page'` (default)
     * auto-generates a page/tab; `'card'` places the generated
     * `details-<object>` card inside an existing tab (`@@D-1323`).
     */
    presentation?: ModelDetailPresentation;
    /** Existing tab id to receive the generated card when `presentation: 'card'`. */
    tab?: string;
    /** Schema overrides merged over the related model's schema. */
    schema?: ISchemaOverlay;
    /** Card overrides merged over the related model's cards. */
    cards?: Record<string, ICardConfig>;
    /** Layout overrides merged over the related model's layouts. */
    layouts?: Record<string, LayoutConfig>;
}

/**
 * A detail after defaults and related-model resolution. The related model is
 * named by `subject` + `relatedObject`; `modelKey` is its loaded-model key.
 */
export interface IModelDetailResolved extends IModelDetail {
    subject: string;
    relatedObject: string;
    modelKey: string;
    keyField: string;
    foreignKey: string;
    presentation: ModelDetailPresentation;
    /** Whether the referenced model was found among the loaded models. */
    modelFound: boolean;
    /** False for a legacy inline detail declaration; true for a related-model reference. */
    modelReference: boolean;
    /** Warning produced while resolving the detail (e.g. missing model). */
    warning?: string;
}

/**
 * Where one generated page appears in the portal menu.
 *
 * Defaults keep a realm's pages in one group titled after its subject (`Sport`),
 * which is fine until a realm has twenty of them: a menubar that long cannot fit
 * a laptop screen. A model therefore says where it belongs instead of the realm
 * rewriting the whole menu:
 *
 * - `classifier: true` on the model is shorthand for the common reference-data
 *   root — every realm's classifiers live under one `Classifiers` menu, one
 *   submenu per realm, so the pickers a form needs are found in one place.
 * - `group` moves the page into another flat group (`Registry`).
 * - `root` + `group` nests it two levels deep.
 * - `hidden` keeps it out of the menu; the page is still reachable by method.
 * - `order` is its position inside the group; the entries without one follow,
 *   alphabetically by label, so a group a realm never ordered is simply sorted.
 *
 * Group titles are matched by title when several realms contribute (they merge),
 * so a title shared between realms is one group with the entries of both.
 */
export interface IModelMenu {
    /** Keep the page out of the generated menu (it stays reachable by method). */
    hidden?: boolean;
    /** Parent group. Defaults to the subject title (`Sport`), or `Classifiers`. */
    root?: string;
    /** Sub-group inside `root`; a classifier defaults to its subject title. */
    group?: string;
    /** Leaf label. Defaults to the page's own title. */
    title?: string;
    /** PrimeIcons class for the leaf, e.g. `pi pi-sitemap`. */
    icon?: string;
    /**
     * Position inside the group: lowest first. Entries that name no order come
     * after the ordered ones, alphabetically; a group where nothing is ordered is
     * sorted alphabetically end to end. The comparison uses the English label,
     * because that is what the model declares — a translation may sort differently.
     */
    order?: number;
}

/**
 * The object a model's records hang beneath — the browse page's navigator.
 *
 * Declaring the parent is what makes a browse page a navigator page. One
 * declaration produces all of it: the navigator lists the parent records, the
 * table narrows to the selected node's children, and the panel only appears
 * because there is a relation to show. A model with no parent is a plain table,
 * which is the right default — an empty navigator beside a full-width table
 * spends a fifth of the page on nothing.
 *
 * The shorthand is the parent object's name (`parent: 'sport'`), for the common
 * case where the field that names the parent is `<object>Id`.
 *
 * A hierarchy is declared with `parentField`: the navigator then builds a tree
 * from the parent rows, so an organisational chart or a nested classifier reads
 * as the tree it is. A model whose *own* rows form the tree names itself
 * (`parent: {object: 'unit', field: 'parentUnitId'}`): the navigator lists units
 * and the table shows the selected unit's children.
 */
export interface IModelParent {
    /** Parent object. Defaults to the model's own object — a self-tree. */
    object?: string;
    /** Parent subject, when the parent lives in another realm. Defaults to the model's subject. */
    subject?: string;
    /**
     * Field on *this* model's rows that names the parent record. Defaults to
     * `<parentObject>Id`, or `parent<Object>Id` for a self-tree.
     */
    field?: string;
    /** Parent's primary key. Defaults to `<parentObject>Id`. */
    keyField?: string;
    /**
     * Field on the *parent* rows that names the parent of a parent. Setting it
     * makes the navigator a tree; without it the parent list is flat.
     */
    parentField?: string;
    /** Parent field shown as a node label. Defaults to `<parentObject>.<parentObject>Name`. */
    labelField?: string;
    /** Action that lists the parent rows. Defaults to `<subject>.<parentObject>.find`. */
    listAction?: string;
    /** Params the navigator sends with `listAction` (e.g. a page size that holds the whole tree). */
    listParams?: Record<string, unknown>;
    /**
     * How the browse table narrows to the selected node, as `{ownField: parentKey}`.
     * Defaults to `{[field]: keyField}`.
     */
    master?: Record<string, string>;
}

/** A parent declaration after defaults are filled in. */
export interface IModelParentResolved {
    subject: string;
    object: string;
    field: string;
    keyField: string;
    parentField?: string;
    labelField: string;
    listAction: string;
    listParams?: Record<string, unknown>;
    master: Record<string, string>;
}

/**
 * ModelSpec — the browser-side description of one "subject.object" domain entity.
 *
 * Used by modelFactory() to auto-generate Browse/New/Open/Report pages.
 */
export interface IModelSpec {
    /** Namespace / subject, e.g. 'marine', 'rule' */
    subject: string;
    /** Entity name, e.g. 'coral', 'condition' */
    object: string;
    /** Human-readable title, e.g. 'Coral'. Defaults to capitalized object. */
    objectTitle?: string;
    /** Menu group title for the subject's pages. Defaults to capitalized subject. */
    subjectTitle?: string;
    /**
     * This object is reference data a form picks from — a classifier (sport,
     * discipline, area, …). Its page joins the shared `Classifiers` menu under
     * this realm's submenu instead of padding the realm's own group.
     */
    classifier?: boolean;
    /** Menu placement override for the generated browse page. */
    menu?: IModelMenu;
    /**
     * The object this model's records hang beneath — a parent classifier, an
     * organisational unit, a self-tree. Declaring it is what gives the browse
     * page its navigator and cascades the table; leaving it out keeps the page a
     * plain table. Shorthand: the parent object's name.
     */
    parent?: IModelParent | string;
    /** Primary key field path, e.g. 'coralId'. Defaults to `${object}Id`. */
    keyField?: string;
    /** Name field path (dotted), e.g. 'coral.coralName'. Defaults to `${object}.${object}Name`. */
    nameField?: string;
    /** JSON Schema overlay merged on top of server OpenAPI schema */
    schema?: ISchemaOverlay;
    /**
     * Optional master-detail entities. When present, the auto `add`/`edit`
     * validations include a sibling array per detail and the New/Open forms render
     * one editable table/page per detail (or a card with `presentation: 'card'`).
     */
    details?: IModelDetail[];
    /**
     * Persist this model's `get`/`add`/`edit` through its generated MySQL stored
     * procedure `_<subject>_<object>MultiCrud` instead of the generic inline
     * path. Migration writes the deterministic `.sql` artifact beside the model
     * (`@@D-1350` `@@D-1352`).
     */
    storedProcedure?: boolean;
    /** Named card layout definitions */
    cards?: Record<string, ICardConfig>;
    /** Browse page configuration */
    browser?: IBrowserConfig & IBrowserConfigOptional;
    /** Editor page configuration */
    editor?: IEditorConfig;
    /** Report page configuration */
    report?: IReportConfig;
    /**
     * Named report definitions keyed by report id.
     * The id `${subject}${Capital(object)}List` is auto-generated from the model;
     * all other ids require an explicit entry here.
     */
    reports?: Record<string, IReportDefinition>;
    /** Tab layouts for editor */
    layouts?: Record<string, LayoutConfig>;
    /**
     * Layout the generated Open page asks the editor for. Defaults to `edit`.
     *
     * The Open page renders one layout, so a model that wants tabs there names its
     * tab layout (e.g. `editThumbIndex`) and keeps `edit` flat for the create test
     * helpers, which fill every field in one pass and cannot walk tabs.
     */
    openLayout?: string;
    /**
     * Which pages the model registers. Default `all`; `single` is one open page; `none` is a part
     * consumed by another model's layout card reference (`<subject>.<object>.<card>`), or a realm's
     * configuration contribution.
     */
    pages?: 'all' | 'single' | 'none';
    /** Method name overrides */
    methods?: IMethodsConfig;
    /**
     * How a delete of one of this model's records resolves: `prompt` (the default),
     * `cascade`, `block` or `deactivate`. The browse page's delete button carries it,
     * so the four behaviours are configured once per model instead of per toolbar. `@@D-784`
     */
    deletion?: IDeletionSpec;
    /**
     * Mark this model as part of the "public API" — its standard CRUD operations
     * get gateway validations by default (via the `subject.validation`
     * orchestrator).  Declarative marker: no suite config is needed; a suite can
     * opt out only in rare cases (`validations: false`, or per model).
     */
    public?: boolean;
}

/** Model spec as accepted by modelFactory — objectTitle/keyField/nameField are optional */
export type IPartialModelSpec = IModelSpec;

/** Fully resolved model spec — all defaults filled in */
export interface IResolvedModelSpec extends Required<Omit<IModelSpec, 'parent'>> {
    subjectTitle: string;
    objectTitle: string;
    keyField: string;
    nameField: string;
    /** Details after defaults and related-model resolution. */
    details: IModelDetailResolved[];
    /** Warnings collected while resolving related models. */
    detailWarnings?: string[];
    /** Filled in when the spec declares a `parent`; absent on a plain table. */
    parent?: IModelParentResolved;
    browser: Required<IBrowserConfig> & IBrowserConfigOptional;
    editor: Required<IEditorConfig>;
    report: Required<IReportConfig>;
    reports: Record<string, IReportDefinition>;
    methods: Required<IMethodsConfig>;
}

/** Mock OpenAPI document (minimal shape used by schemaFetcher) */
export interface IMockOpenApiDoc {
    paths?: Record<
        string,
        Record<
            string,
            {
                operationId?: string;
                requestBody?: {content?: {'application/json'?: {schema?: Record<string, unknown>}}};
                responses?: {
                    '200'?: {content?: {'application/json'?: {schema?: Record<string, unknown>}}};
                };
            }
        >
    >;
    'x-ui-customizations'?: Record<string, Record<string, unknown>>;
}

export interface IMock {
    /** Mock OpenAPI documents keyed by subject name */
    subjects?: Record<string, object[]>;
    /** Pre-populated dropdown data keyed by dropdown name */
    dropdowns?: Record<string, IDropdownOption[]>;
}
