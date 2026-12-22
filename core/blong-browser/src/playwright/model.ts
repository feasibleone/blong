/**
 * Generic CRUD test helpers for blong model pages.
 *
 * These helpers generate Playwright tests for Browse, New/Create, Edit,
 * and navigation flows. They work with any model spec — the test data
 * and field mappings are passed as parameters.
 *
 * Widget types are auto-detected from the DOM using `blong-*` CSS classes,
 * so test code only needs to provide field names and values:
 *
 * Usage:
 * ```ts
 * import {test, expect} from '@feasibleone/blong-browser/playwright';
 * import {browseModel, createAndEditModel} from '@feasibleone/blong-browser/playwright/model';
 *
 * test.describe('Coral CRUD', () => {
 *     browseModel(test, expect, {subject: 'marine', object: 'coral'});
 *     createAndEditModel(test, expect, {
 *         subject: 'marine',
 *         object: 'coral',
 *         fields: {
 *             'coral.coralName': 'Test Coral',
 *             'coral.coralType': 'Soft Coral',
 *             'coral.familyId': 'Gorgoniidae',
 *             'coral.endangered': true,
 *             'coral.maxDepth': 25,
 *             'coral.discovered': '06/15/2024',
 *             'coral.description': 'A test coral',
 *         },
 *         editFields: {'coral.coralName': 'Test Coral Edited'},
 *     });
 * });
 * ```
 */
import type {Expect, Page} from '@playwright/test';
import {BLONG_ELEMENT_TIMEOUT, type Portal} from '../playwright.js';
import {fillBrowseSearch} from './pages.js';
import {redactPageText, type IRedactPattern, type IRedactRestore} from './redact.js';

/** Minimal test function interface — accepts any Playwright TestType that provides a `portal` fixture. */
export interface ITestFn {
    (title: string, fn: (args: {portal: Portal}) => Promise<void>): void;
    describe: (title: string, fn: () => void) => void;
    /** In-body skip: `test.skip(condition, description)` aborts the running test. */
    skip: (condition?: boolean, description?: string) => void;
}

export interface IFieldValue {
    /** Explicit widget type override (normally auto-detected from the DOM). */
    widget?:
        | 'select'
        | 'dropdown'
        | 'textarea'
        | 'number'
        | 'date'
        | 'datetime'
        | 'checkbox'
        | 'text'
        /** Click-to-cycle cell (`widget.type: 'cycle'`) — `value` is the cell's state label. */
        | 'cycle';
    /** Value to set. */
    value: string | number | boolean;
}

export type FieldMap = Record<string, string | number | boolean | IFieldValue>;

export type ScreenshotFormat = 'png' | 'webp';

/**
 * Which captures a helper takes. Every state defaults to `true`; a spec that only
 * creates a record as a prerequisite for another page turns the captures off and
 * keeps the test, so the row is still proved to save without a duplicate picture.
 */
export interface ICaptureOptions {
    browse?: boolean;
    /** The create page before anything is filled — shows the empty form. */
    empty?: boolean;
    /** The create page with the spec's values in it. */
    filled?: boolean;
    /** After the first save. */
    saved?: boolean;
    /** The saved record reopened — the edit form as loaded. */
    open?: boolean;
    /** After the edit values are typed into the reopened record. */
    editDirty?: boolean;
    /** After the edit save. */
    editSaved?: boolean;
    cleanupConfirm?: boolean;
}

export interface IScreenshotOptions {
    /**
     * Baseline image format. Playwright stores WebP losslessly, so a spec may pick
     * it by name; PNG stays the default.
     */
    format?: ScreenshotFormat;
    capture?: ICaptureOptions;
}

export interface IBrowseModelOptions {
    subject: string;
    object: string;
    /** Optional search text to type before taking the screenshot (filters table rows). */
    searchText?: string;
    /**
     * Select the first row before capturing, so the page's details panel is in the
     * picture. A browse page shows the selected record beside the table; a capture
     * of the table alone says nothing about it.
     */
    selectRow?: boolean;
    /**
     * Navigator node (its label) to select before searching, for a browse table
     * that declares `widget.master`: the table lists only the selected node's
     * rows, so a record in another branch is invisible to the filter.
     */
    navigatorNode?: string;
    /**
     * Volatile substrings to redact (`###`) in every capture this helper takes — a minted
     * id, a wall clock, the generated tail of a name. Redaction keeps the cell, its column
     * and its header in the picture, where masking the cell would hide all three.
     */
    redact?: IRedactPattern[];
    /** Image format and which states to capture. */
    screenshot?: IScreenshotOptions;
}

export interface ICreateAndEditModelOptions {
    subject: string;
    object: string;
    /** Fields to fill when creating a new record. Key is the field name attribute. */
    fields: FieldMap;
    /** Fields to change when editing (subset of fields). */
    editFields?: FieldMap;
    /**
     * Master-detail (IModelSpec.details): for each detail entity the create test
     * switches to its tab (a sibling array property, e.g. `line`), adds rows in
     * the editable table, commits them and captures tab screenshots; the edit
     * test also screenshots the detail tab showing the loaded rows and, when
     * `editFields` is set, toggles cells on the first loaded row to prove that
     * editing details works end-to-end.
     *
     * ```ts
     * details: [
     *     {object: 'line', rows: 2, fields: {
     *         lineName: 'Widget', lineQuantity: 2,
     *     }},
     *     // Pivot detail (rows come from a dropdown, no Add button):
     *     {object: 'role', pivot: true, fields: {granted: true}},
     *     // A tab whose label differs from the detail object name, narrowed to
     *     // one row so the capture does not depend on the rest of the table:
     *     {object: 'matrix', tab: 'Record Access', pivot: true,
     *      filters: {targetName: '(all records)'}, fields: {
     *         find: {widget: 'cycle', value: 'Allow'},
     *     }},
     * ]
     * ```
     */
    details?: Array<{
        /** Detail entity name, e.g. 'line' — matches `IModelSpec.details[].object`. */
        object: string;
        /**
         * Tab-menu label, when the model declares a custom one in
         * `layouts.edit.items` (e.g. the ACL detail `matrix` is labelled
         * "Record Access").  Defaults to the capitalised `object`.
         */
        tab?: string;
        /**
         * Which captures to take of this tab — each defaults to `true`.  Set one
         * to `false` to skip that screenshot (e.g. a read-only tab whose empty
         * state adds nothing).
         */
        screenshots?: {
            /** Create test: the tab as it opens, before anything is added. */
            empty?: boolean;
            /** Create test: the tab after its rows were added or toggled. */
            filled?: boolean;
            /** Edit test: the tab with the loaded record's rows. */
            open?: boolean;
            /** Edit test: the tab after `editFields` were applied to a row. */
            editDirty?: boolean;
        };
        /**
         * Pivot-table detail (the model widget declares `widget.pivot`): the
         * rows come from a named dropdown (there is no Add button) and
         * assignment happens by toggling boolean cells in row-edit mode. The
         * create test toggles `fields` on the first `rows` pivot rows.
         */
        pivot?: boolean;
        /**
         * Whether the detail table offers an Add button for creating rows.
         * Defaults to true for non-pivot tables; set false for view/toggle-only
         * tables (e.g. the model widget has `actions.allowAdd: false`).
         */
        allowAdd?: boolean;
        /** Fields for one detail row (column name → value), e.g. `{lineName, lineQuantity}`. */
        fields?: FieldMap;
        /** Number of rows to add in the create test (default 1). */
        rows?: number;
        /**
         * Fields to toggle on the first loaded row during the edit test — proves
         * that editing a detail (not just creating it) works end-to-end. The
         * change is persisted by the final form save of the edit test.
         */
        editFields?: FieldMap;
        /**
         * Column filters to type before capturing this tab (column name → text,
         * matched case-insensitively on the cell's text).  Use it to pin a table
         * whose row set is not deterministic — e.g. the ACL matrix lists every
         * role and user in the graph, so a capture without a filter drifts with
         * whatever else the run created.  The column must declare `filter: true`
         * in the model, which renders the input as `${object}-filter-${column}`.
         */
        filters?: FieldMap;
    }>;
    /**
     * Optional browse-search text to filter by before opening a row in the
     * generated edit test, so it targets a specific (e.g. test-created) row
     * instead of the first row of the unfiltered table.
     */
    search?: string;
    /**
     * Navigator node (its label) to select in the generated edit test before
     * filtering. Required whenever the browse table declares `widget.master`:
     * such a table shows only the subtree the navigator has selected, the
     * navigator auto-selects the first node it loads (`NavigatorWidget`), and a
     * text search only ever looks inside that subtree — so a row outside it is
     * unreachable until its branch is selected, which is also what a user does.
     */
    navigatorNode?: string;
    /**
     * Whether the create test should also apply `editFields` right after save
     * (in the same tab).  Defaults to `true`.  Set to `false` when the created
     * record must keep its create default so the edit test can change a
     * non-text field (e.g. a date) to a distinct value.
     */
    editInCreate?: boolean;
    /**
     * Skip the create test (it is reported as skipped) and keep only the edit
     * test, which then edits a *seeded* record found via `search`.  Use it for an
     * entity whose records cannot be created through the UI — e.g. one whose
     * record-level guard refuses the caller's own new record.
     */
    skipCreate?: boolean;
    /**
     * Volatile substrings to redact (`###`) in every capture this helper takes — a minted
     * id, a wall clock, the generated tail of a name. Redaction keeps the cell, its column
     * and its header in the picture, where masking the cell would hide all three.
     */
    redact?: IRedactPattern[];
    /**
     * Prefix for every baseline name, defaulting to `\`${subject}-${object}\``.
     * Set it when a second spec drives the same entity (e.g. one covering only a
     * detail tab), so the two do not compete for the same screenshot files.
     */
    baselinePrefix?: string;
    /** Image format and which states to capture. */
    screenshot?: IScreenshotOptions;
}

/**
 * Detect the widget type for a field by inspecting `blong-*` CSS classes in the DOM.
 * Walks up from the element with the given id / data-testid to find the widget wrapper.
 */
async function detectWidgetType(page: Page, fieldId: string): Promise<string> {
    return page.evaluate(id => {
        const el = document.getElementById(id) ?? document.querySelector(`[data-testid="${id}"]`);
        if (!el) return 'text';
        let current: Element | null = el;
        while (current) {
            for (const cls of current.classList) {
                if (cls === 'blong-dropdown') return 'dropdown';
                // The chips widget writes a list as one space-separated string, so a helper that
                // filled it like a text box would type the words and leave them uncommitted: a
                // PrimeReact chip is made by pressing a separator (`@@T-892`).
                if (cls === 'blong-chips') return 'chips';
                if (cls === 'blong-boolean') return 'checkbox';
                if (cls === 'blong-date') return 'date';
                if (cls === 'blong-datetime') return 'datetime';
                if (cls === 'blong-textarea') return 'textarea';
                // The markdown widget draws rendered prose and swaps in a textarea when it is
                // activated, so it is neither a text box nor a textarea until it is clicked.
                if (cls === 'blong-markdown') return 'markdown';
                if (cls === 'blong-number' || cls === 'blong-integer' || cls === 'blong-bigint')
                    return 'number';
                if (cls === 'blong-select-wrapper') return 'select';
                if (cls === 'blong-input') return 'text';
            }
            current = current.parentElement;
        }
        return 'text';
    }, fieldId);
}

/**
 * Bring a field into the DOM before it is looked for.
 *
 * A tabbed editor (the thumb index) renders only the active panel, so a field on
 * another tab is absent rather than hidden: `getElementById` finds nothing and the
 * widget detection would call it a text input. Clicking each tab in turn until the
 * field appears is what lets one `fields` map span several tabs.
 */
async function revealField(page: Page, fieldId: string): Promise<void> {
    const present = () =>
        page.evaluate(
            id =>
                !!(document.getElementById(id) ?? document.querySelector(`[data-testid="${id}"]`)),
            fieldId,
        );
    if (await present()) return;

    const tabs = page.locator('.blong-thumbindex .p-panelmenu-header-content, .p-panelmenu-header');
    const tabCount = await tabs.count();
    for (let index = 0; index < tabCount; index += 1) {
        await tabs.nth(index).click();
        if (await present()) return;
    }
}

/** Fill form fields, auto-detecting widget types from the DOM. */
export async function fillFields(page: Page, fields: FieldMap): Promise<void> {
    for (const [name, raw] of Object.entries(fields)) {
        const spec: IFieldValue =
            typeof raw === 'object' && raw !== null ? (raw as IFieldValue) : {value: raw};
        // Widget IDs use hyphens (coral-familyId) while name attrs use dots (coral.familyId)
        const fieldId = name.replace(/\./g, '-');
        await revealField(page, fieldId);
        const widget = spec.widget ?? (await detectWidgetType(page, fieldId));

        switch (widget) {
            case 'textarea':
                await page.fill(`textarea[name="${name}"]`, String(spec.value));
                break;
            case 'markdown': {
                // The value is markdown: the field shows it rendered until a click, and the
                // textarea that holds the source replaces it. Filling and blurring leaves the
                // page showing the rendered text, which is what a capture is of.
                const editor = page.locator(`textarea[name="${name}"]`);
                if ((await editor.count()) === 0) {
                    await page.locator(`[data-testid="${fieldId}"]`).click();
                    await editor.waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                }
                await page.fill(`textarea[name="${name}"]`, String(spec.value));
                await page.locator(`textarea[name="${name}"]`).blur();
                break;
            }
            case 'select': {
                // PrimeReact SelectButton uses div[role="button"], not <button>
                await page
                    .locator(`.p-selectbutton [role="button"]:has-text("${String(spec.value)}")`)
                    .first()
                    .click();
                break;
            }
            case 'dropdown': {
                // DropdownWidget sets data-testid={id ?? name} on the wrapper
                const dropdown = page.locator(`[data-testid="${fieldId}"]`);
                await dropdown.click();
                await page
                    .locator('.p-dropdown-item')
                    .first()
                    .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                // `.first()` on purpose: a retried create leaves a second row of the
                // same name, so the list can hold two identical labels and a strict
                // click would fail on a list that is merely redundant.
                await page
                    .locator(`.p-dropdown-item:has-text("${String(spec.value)}")`)
                    .first()
                    .click();
                break;
            }
            case 'chips': {
                // One chip per word, each committed with Enter — the widget joins them with a
                // space when it reports the value, which is what the field stores.
                const input = page.locator(`input[name="${name}"]`).first();
                for (const word of String(spec.value).split(/\s+/).filter(Boolean)) {
                    await input.fill(word);
                    await input.press('Enter');
                }
                break;
            }
            case 'number':
                await page.fill(`input[name="${name}"]`, String(spec.value));
                break;
            case 'checkbox': {
                // BooleanWidget sets inputId={id ?? name} on the checkbox input
                const cb = page.locator(`input[type="checkbox"][id="${fieldId}"]`);
                if (spec.value) {
                    await cb.check();
                } else {
                    await cb.uncheck();
                }
                break;
            }
            case 'datetime':
            case 'date': {
                // DateWidget sets inputId={id ?? name} on the Calendar input
                const input = page.locator(`input[id="${fieldId}"]`);
                await input.fill(String(spec.value));
                // Press Escape to close the date picker if it opened
                await input.press('Escape');
                break;
            }
            default:
                // text, password, etc.
                await page.fill(`input[name="${name}"]`, String(spec.value));
                break;
        }
    }
}

/**
 * Append a random suffix to text/textarea field values.
 * Used for the dirty cycle in the edit test to handle stateful mock servers.
 */
function addSuffix(fields: FieldMap, suffix: string): FieldMap {
    const result: FieldMap = {};
    for (const [name, raw] of Object.entries(fields)) {
        if (typeof raw === 'string') {
            result[name] = raw + suffix;
        } else if (typeof raw === 'number' || typeof raw === 'boolean') {
            result[name] = raw;
        } else {
            const spec = raw as IFieldValue;
            if (!spec.widget || spec.widget === 'text' || spec.widget === 'textarea') {
                result[name] = {...spec, value: String(spec.value) + suffix};
            } else {
                result[name] = raw;
            }
        }
    }
    return result;
}

/** Unwrap a FieldMap value to its plain value (for dirty-change detection). */
function unwrapValue(raw: FieldMap[string]): string | number | boolean {
    return typeof raw === 'object' && raw !== null ? (raw as IFieldValue).value : raw;
}

/** Capitalize the first letter — matches the tab label `withDefaults` uses (`$object` → `$Object`). */
function capital(s: string): string {
    return s.replace(/^(\$*)([a-z])/, (_m, pre: string, c: string) => pre + c.toUpperCase());
}

/**
 * Switch the editor to a master-detail tab (TabMenu item) by its label — the
 * detail's `tab` when given, otherwise the capitalised object name.
 */
async function switchToDetailTab(page: Page, label: string): Promise<void> {
    const tab = page.locator('.p-tabmenu-nav .p-tabmenuitem').filter({hasText: label}).first();
    // A card-presented detail lives on an existing tab rather than a tab of its
    // own, so there is nothing to switch to — stay on the current tab.
    if ((await tab.count()) === 0) return;
    await tab.click();
}

/**
 * Set a single detail-table cell value while its row is in row-edit mode.
 *
 * Cell editors carry `id`/`data-testid` = `${object}-${rowIndex}-${field}`. The
 * editor widget is auto-detected from the value (boolean → checkbox) or taken
 * from the explicit `widget` hint in the field spec: boolean cells are toggled
 * via the PrimeReact Checkbox box, select cells via the SelectButton option
 * button, date/datetime cells via the Calendar input, everything else via the
 * input/textarea.
 */
async function setCellValue(
    page: Page,
    object: string,
    rowIndex: number,
    field: string,
    raw: FieldMap[string],
): Promise<void> {
    const cellId = `${object}-${rowIndex}-${field}`;
    const spec: IFieldValue =
        typeof raw === 'object' && raw !== null ? (raw as IFieldValue) : {value: raw};
    const value = spec.value;
    const widget = spec.widget ?? (typeof value === 'boolean' ? 'checkbox' : 'text');

    switch (widget) {
        case 'cycle': {
            // Click-to-cycle cell: the cell's `title` names the current state, so
            // click until it shows the wanted one (bounded by the state count).
            const cell = page.getByTestId(cellId);
            const wanted = String(value);
            for (let attempt = 0; attempt < 4; attempt++) {
                if (((await cell.getAttribute('title')) ?? '') === wanted) break;
                await cell.click();
            }
            break;
        }
        case 'dropdown': {
            // trigger (the widget carries the cell id), and the options render in
            // an overlay appended to the body.  Some widgets wrap an inner
            // `.p-dropdown`, so fall back to it when the wrapper is not clickable.
            const cell = page.getByTestId(cellId);
            const inner = cell.locator('.p-dropdown');
            await ((await inner.count()) ? inner.first() : cell.first()).click();
            const option = page
                .locator('.p-dropdown-item')
                .filter({hasText: String(value)})
                .first();
            await option.waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
            await option.click();
            break;
        }
        case 'checkbox': {
            // PrimeReact Checkbox renders a hidden `<input id={cellId}>` that
            // overlays (and intercepts pointer events on) the `.p-checkbox-box`,
            // so toggle the input directly with a forced click.
            const input = page.locator(`input[id="${cellId}"]`);
            if ((await input.isChecked()) !== Boolean(value)) {
                await input.click({force: true});
            }
            break;
        }
        case 'select': {
            // PrimeReact SelectButton — click the option button with the label.
            await page
                .getByTestId(cellId)
                .locator(`.p-button:has-text("${String(value)}")`)
                .first()
                .click();
            break;
        }
        case 'date':
        case 'datetime': {
            const input = page.locator(`input[id="${cellId}"]`);
            await input.fill(String(value));
            await input.press('Escape');
            break;
        }
        case 'textarea':
            await page.locator(`textarea[id="${cellId}"]`).fill(String(value));
            break;
        default:
            await page.locator(`input[id="${cellId}"]`).fill(String(value));
            break;
    }
}

/**
 * Enter row-edit mode for a detail-table row (unless it is already editing,
 * e.g. a freshly added row), set the given cell values and commit the row
 * (PrimeReact row editor), waiting for the row to leave edit mode before
 * returning.
 */
async function editDetailRow(
    page: Page,
    object: string,
    rowIndex: number,
    fields: FieldMap,
    alreadyEditing = false,
): Promise<void> {
    // Scope to the detail's own table: several details can share one tab now
    // (cards on the first edit tab), and each table's rows are only `:visible`
    // while its tab panel is active.
    const row = page
        .locator(`[data-testid="${object}"] .p-datatable-tbody tr:visible`)
        .nth(rowIndex);
    if (!alreadyEditing) {
        // The row-editor column's edit button (PrimeReact RowEditor — accessible
        // name "Edit Row" in the current version).  A toggle-only pivot (every
        // editable column is a `cycle` cell) has no row editor at all, so its
        // cells are set directly and nothing needs committing.
        const editButton = row.getByRole('button', {name: /edit/i}).first();
        if (await editButton.count()) await editButton.click();
    }
    for (const [field, raw] of Object.entries(fields)) {
        await setCellValue(page, object, rowIndex, field, raw);
    }
    const save = page.locator('.p-row-editor-save:visible');
    if (await save.count()) {
        await save.last().click();
        await page
            .locator('.p-row-editor-save:visible')
            .last()
            .waitFor({state: 'hidden', timeout: BLONG_ELEMENT_TIMEOUT});
    }
}

/**
 * Apply a detail table's column filters (column name → text) so the visible
 * rows — and therefore the capture — are the ones the spec means to show.
 *
 * The filter input is rendered by `TableWidget` for every column whose model
 * property declares `filter: true`, with `data-testid` `${object}-filter-${column}`.
 * Filtering only affects rendering (the form value keeps every row), and the
 * input commits after a short debounce, hence the settle wait.
 */
async function applyDetailFilters(page: Page, object: string, filters?: FieldMap): Promise<void> {
    if (!filters) return;
    for (const [field, raw] of Object.entries(filters)) {
        const spec: IFieldValue =
            typeof raw === 'object' && raw !== null ? (raw as IFieldValue) : {value: raw};
        const input = page.getByTestId(`${object}-filter-${field}`);
        await input.waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
        await input.fill(String(spec.value));
    }
    // `TableWidget` debounces the filter by 350 ms before it re-renders the rows.
    await page.waitForTimeout(500);
}

/**
 * Add `rows` detail rows in the given detail tab's editable table (using the
 * table's "+ Add" button) and set each row's cells, so the form value carries
 * the detail arrays on save. For pivot tables (`pivot: true`) there is no Add
 * button — the rows come from the dropdown, so only the cells are toggled.
 */
async function fillDetailRows(
    page: Page,
    object: string,
    fields: FieldMap,
    rows = 1,
    pivot = false,
): Promise<void> {
    for (let rowIndex = 0; rowIndex < rows; rowIndex++) {
        if (pivot) {
            await editDetailRow(page, object, rowIndex, fields);
        } else {
            // The "+ Add" button on the detail TableWidget (form-value mode)
            // creates a row that is already in edit mode.
            await page.getByTestId(`${object}-addButton`).click();
            await editDetailRow(page, object, rowIndex, fields, true);
        }
    }
}

/**
 * Select a node in a browse page's navigator tree by its label.
 *
 * A table that declares `widget.master` renders only the subtree the navigator
 * has selected, and the navigator selects its first loaded node — the record the
 * page was built around. A spec that means to reach a row outside that branch (a
 * record another spec of the same run created, say) has to select the branch
 * first, exactly as a user would: a text search narrows a table, it never widens
 * one, so the row is unreachable until its branch is the selected one.
 */
export async function selectNavigatorNode(page: Page, label: string): Promise<void> {
    const node = page.locator('.blong-navigator .p-treenode-content', {hasText: label}).first();
    await node.waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
    await node.click({timeout: BLONG_ELEMENT_TIMEOUT});
}

/**
 * Wait until the page has stopped changing, before anything rewrites or photographs it.
 *
 * A redaction is a picture of the DOM at the instant it runs, and a page that loads a detail widget
 * *after* the save it just answered draws that widget's text behind the redaction. The ticket's
 * history card is exactly that: `save()` returns on the check mark, the events arrive a moment
 * later, and the actor and the moment landed in the baseline unmasked (`@@F-909`). Quiet means no
 * mutation for `quietMs`, and `maxMs` bounds a page that animates forever.
 */
const pageHasSettled = async (page: Page, quietMs = 250, maxMs = 3000): Promise<void> => {
    await page.waitForFunction(
        ([quiet, cap]) =>
            new Promise<boolean>(resolve => {
                const started = Date.now();
                let timer: ReturnType<typeof setTimeout> | undefined;
                function finish(): void {
                    observer.disconnect();
                    clearTimeout(timer);
                    resolve(true);
                }
                const observer = new MutationObserver(() => {
                    if (Date.now() - started > cap) return finish();
                    clearTimeout(timer);
                    timer = setTimeout(finish, quiet);
                });
                observer.observe(document.body, {
                    childList: true,
                    subtree: true,
                    characterData: true,
                });
                timer = setTimeout(finish, quiet);
            }),
        [quietMs, maxMs] as const,
        {timeout: maxMs + 2_000},
    );
};

/**
 * A capture that redacts the spec's volatile text first.
 *
 * Redacting immediately before each capture — rather than once at the start of the test —
 * is what lets a spec name text the page rendered since the previous one: a value the save
 * returned, a row the detail tab loaded, a breadcrumb a drill wrote. A spec that names
 * nothing pays nothing, which is why the empty list is not even walked.
 *
 * The settle before the redaction is what makes "immediately before" true for a page that is still
 * loading: a widget that arrives after the redaction is drawn unmasked (`@@F-909`).
 *
 * Exported because it is the whole of this module's redaction behaviour: the file it writes
 * and the DOM it walks are elsewhere, so a unit test with a fake `expect` and a fake `page`
 * can pin that the two are called in that order, and that neither is called for nothing.
 */
export function captureWith(
    expect: Expect,
    redact?: readonly IRedactPattern[],
    screenshot?: IScreenshotOptions,
) {
    const format: ScreenshotFormat = screenshot?.format ?? 'png';
    const capture = screenshot?.capture ?? {};
    return async (page: Page, name: string, state?: keyof ICaptureOptions): Promise<void> => {
        if (state && capture[state] === false) return;
        let restore: IRedactRestore | undefined;
        if (redact?.length) {
            await pageHasSettled(page);
            // A field's text is its value, and a value a pattern names is as volatile as the text
            // beside it — the search box holding the run's marker, the title the run typed. The
            // values come back once the picture is taken, so the save that follows writes what the
            // test meant (`@@D-1088`).
            restore = await redactPageText(page, redact, {values: 'input, textarea'});
        }
        try {
            await expect(page).toHaveScreenshot(withFormat(name, format));
        } finally {
            await restore?.();
        }
    };
}

/**
 * The snapshot name in the requested format.
 *
 * Playwright picks the encoder from the file extension, so the format is carried
 * by the name: a `.webp` baseline is written and compared as WebP.
 */
function withFormat(name: string, format: ScreenshotFormat): string {
    return format === 'webp' ? name.replace(/\.png$/, '.webp') : name;
}

/**
 * Generate a browse-page test for a model.
 * Opens the browse page via the menu and takes a screenshot.
 */
export function browseModel(test: ITestFn, expect: Expect, options: IBrowseModelOptions): void {
    const {subject, object} = options;
    const method = `${subject}.${object}.browse`;
    const capture = captureWith(expect, options.redact, options.screenshot);

    test(`browse ${subject} ${object}`, async ({portal}) => {
        await portal.menuClick(method);
        await portal.waitForTableData();
        // A cascaded table lists the navigator's branch, and the navigator
        // auto-selects its first node — not necessarily the one the picture is
        // about, so the branch is chosen before the search narrows inside it.
        if (options.navigatorNode !== undefined) {
            await selectNavigatorNode(portal.page, options.navigatorNode);
            await portal.waitForTableData();
        }
        if (options.searchText) {
            // The fill only starts the widget's debounce: until the narrowed answer arrives the table
            // is still the page the browse opened on, so the wait is for that read and not a sleep
            // (`@@F-908`).
            await fillBrowseSearch(
                portal.page,
                options.searchText,
                `/rpc/${subject}/${object}/find`,
            );
            await portal.waitForTableData();
        }
        if (options.selectRow) {
            // The details panel is rendered from the selected row, so the capture is of a page
            // somebody is reading rather than of a table nobody has touched.
            await portal.page
                .locator('.p-datatable-tbody tr')
                .filter({hasNotText: 'No available options'})
                .first()
                .click();
            await portal.page.waitForTimeout(200);
        }
        await capture(portal.page, `${subject}-${object}-browse.png`, 'browse');
    });
}

/**
 * Generate create + edit tests for a model.
 * Creates a new record, verifies it appears, then edits it.
 */
export function createAndEditModel(
    test: ITestFn,
    expect: Expect,
    options: ICreateAndEditModelOptions,
): void {
    const {
        subject,
        object,
        fields,
        editFields,
        search,
        navigatorNode,
        details,
        editInCreate = true,
        skipCreate = false,
        redact,
        baselinePrefix,
        screenshot,
    } = options;
    const browseMethod = `${subject}.${object}.browse`;
    const base = baselinePrefix ?? `${subject}-${object}`;
    const capture = captureWith(expect, redact, screenshot);

    test(`create ${subject} ${object}`, async ({portal}) => {
        // An entity whose guard refuses the caller's own new record cannot be
        // created through the UI — report the create test as skipped instead of
        // failing, and cover the entity through the edit test (see `skipCreate`).
        if (skipCreate) test.skip(true, 'create is not supported for this entity');
        await portal.menuClick(browseMethod);
        await portal.waitForTableData();

        // Click the Create action button (data-testid from ActionButton)
        const createTestId = `action-component-${subject}-${object}-new`;
        const addBtn = portal.page.getByTestId(createTestId).first();
        try {
            await addBtn.waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
            await addBtn.click();
        } catch {
            // Fallback: look for an add button by legacy testid
            await portal.page
                .getByTestId(`${object}-addButton`)
                .click({timeout: BLONG_ELEMENT_TIMEOUT});
        }

        await portal.waitForFormLoad();
        await capture(portal.page, `${base}-new-empty.png`, 'empty');

        // Fill form fields
        await fillFields(portal.page, fields);
        await capture(portal.page, `${base}-new-filled.png`, 'filled');

        // Master-detail: switch to each detail tab, add + fill rows (pivot rows
        // are toggled in place — there is no Add button), screenshot the empty
        // and filled tabs so the detail tables are visually covered.
        if (details && details.length > 0) {
            for (const detail of details) {
                await switchToDetailTab(portal.page, detail.tab ?? capital(detail.object));
                await applyDetailFilters(portal.page, detail.object, detail.filters);
                if (detail.pivot) {
                    // Pivot rows come from the dropdown — wait for a real row in
                    // the visible tab panel (`:visible` excludes hidden siblings).
                    await portal.page
                        .locator(`[data-testid="${detail.object}"] .p-datatable-tbody tr`)
                        .filter({hasNotText: 'No available options'})
                        .first()
                        .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                } else if (detail.allowAdd !== false) {
                    // Editable table — wait for the "+ Add" button.
                    await portal.page
                        .locator(`[data-testid="${detail.object}-addButton"]`)
                        .first()
                        .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                } else {
                    // View/toggle-only table (e.g. allowAdd: false) — wait for
                    // the visible table body to render (may be the empty state).
                    await portal.page
                        .locator(`[data-testid="${detail.object}"] .p-datatable-tbody`)
                        .first()
                        .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                }
                if (detail.screenshots?.empty !== false) {
                    await capture(portal.page, `${base}-tab-${detail.object}-empty.png`);
                }
                if (detail.fields && (detail.pivot || detail.allowAdd !== false)) {
                    await fillDetailRows(
                        portal.page,
                        detail.object,
                        detail.fields,
                        detail.rows ?? 1,
                        detail.pivot,
                    );
                }
                if (detail.screenshots?.filled !== false) {
                    await capture(portal.page, `${base}-tab-${detail.object}-filled.png`);
                }
            }
        }

        // Save
        await portal.save();
        await capture(portal.page, `${base}-new-saved.png`, 'saved');

        // After a successful create the editor switches to edit mode but keeps
        // the last-visited detail tab active (master-detail layout), which hides
        // the master fields. Return to the master tab (first TabMenu item) so
        // the `editFields` (master fields) are visible again.
        if (details && details.length > 0)
            await portal.page.locator('.p-tabmenu-nav .p-tabmenuitem').first().click();

        // Edit the same record in the same tab — verifies edit does not create a duplicate
        if (editInCreate && editFields && Object.keys(editFields).length > 0) {
            await fillFields(portal.page, editFields);
            await capture(portal.page, `${base}-new-edit-dirty.png`, 'editDirty');

            await portal.save();
            await capture(portal.page, `${base}-new-edit-saved.png`, 'editSaved');
        }
    });

    if (editFields && Object.keys(editFields).length > 0) {
        test(`edit ${subject} ${object}`, async ({portal}) => {
            await portal.menuClick(browseMethod);
            await portal.waitForTableData();

            // Reach the branch the row lives in before filtering it by text: a
            // master-filtered table shows the navigator's selected subtree only.
            if (navigatorNode !== undefined) {
                await selectNavigatorNode(portal.page, navigatorNode);
                await portal.waitForTableData();
            }

            // Optionally filter the browse table to the row we want to edit so
            // the edit test targets the right record (e.g. a test-created row)
            // instead of the first row of the unfiltered table.
            if (search) {
                await fillBrowseSearch(portal.page, search, `/rpc/${subject}/${object}/find`);
                await portal.waitForTableData();
            }

            // Select the first data row (exclude the "No available options"
            // empty-state row), then open it via the Edit toolbar button.
            const dataRows = portal.page
                .locator('.p-datatable-tbody tr')
                .filter({hasNotText: 'No available options'}); // TODO this is brittle and can break if translated
            await dataRows.first().click();
            const editTestId = `action-component-${subject}-${object}-open`;
            await portal.page.getByTestId(editTestId).first().click();
            await portal.waitForFormLoad();
            // Wait for the API response to populate form inputs
            await portal.waitForFormData();
            await capture(portal.page, `${base}-open.png`, 'open');

            // Master-detail: screenshot each detail tab showing the loaded rows,
            // operate on the first detail that declares editFields (proving that
            // editing details works end-to-end), then return to the master tab
            // before the edit dirty cycle.
            if (details && details.length > 0) {
                for (const detail of details) {
                    await switchToDetailTab(portal.page, detail.tab ?? capital(detail.object));
                    await applyDetailFilters(portal.page, detail.object, detail.filters);
                    await portal.page
                        .locator(`[data-testid="${detail.object}"] .p-datatable-tbody`)
                        .first()
                        .waitFor({state: 'visible', timeout: BLONG_ELEMENT_TIMEOUT});
                    if (detail.screenshots?.open !== false) {
                        await capture(portal.page, `${base}-tab-${detail.object}-open.png`);
                    }
                }
                const detailToEdit = details.find(
                    d => d.editFields && Object.keys(d.editFields).length > 0,
                );
                if (detailToEdit?.editFields) {
                    await switchToDetailTab(
                        portal.page,
                        detailToEdit.tab ?? capital(detailToEdit.object),
                    );
                    await applyDetailFilters(
                        portal.page,
                        detailToEdit.object,
                        detailToEdit.filters,
                    );
                    await editDetailRow(
                        portal.page,
                        detailToEdit.object,
                        0,
                        detailToEdit.editFields,
                    );
                    if (detailToEdit.screenshots?.editDirty !== false) {
                        await capture(
                            portal.page,
                            `${base}-tab-${detailToEdit.object}-edit-dirty.png`,
                        );
                    }
                }
                // Back to the master tab (first TabMenu item).
                await portal.page.locator('.p-tabmenu-nav .p-tabmenuitem').first().click();
            }

            // Dirty cycle: text/textarea fields get a random suffix so the
            // first save writes a distinct value even when a stateful mock
            // server already holds the editFields values; other widgets
            // (date/select/dropdown/number) keep their value because the
            // editFields themselves differ from the loaded record — a single
            // save then suffices.
            const suffix = ` ${Math.random().toString(36).slice(2, 8)}`;
            const suffixed = addSuffix(editFields, suffix);
            const suffixedChanges = Object.keys(suffixed).some(
                name => unwrapValue(suffixed[name]) !== unwrapValue(editFields[name]),
            );
            if (suffixedChanges) {
                await fillFields(portal.page, suffixed);
                await portal.save();
            }

            // Fill the actual editFields (different from suffixed → form dirty)
            await fillFields(portal.page, editFields);
            await capture(portal.page, `${base}-edit-dirty.png`, 'editDirty');

            // Save
            await portal.save();
            await capture(portal.page, `${base}-edit-saved.png`, 'editSaved');
        });
    }
}

export interface ICleanupModelOptions {
    subject: string;
    object: string;
    /**
     * Search text that isolates this suite's test-created rows in the browse
     * table (e.g. a description marker like "Playwright" or a status like
     * "suspended").  Must NOT match the seeded rows used by the browse
     * screenshots.
     */
    search: string;
    /** Remove method (semantic triple) whose browse-toolbar button deletes the selected row. */
    removeMethod: string;
    /**
     * Navigator node (its label) to select before filtering, for a browse table
     * that declares `widget.master`: the table shows only the selected node's
     * subtree, so search alone cannot reach a row another branch holds — and the
     * leftover row would survive the cleanup.
     */
    navigatorNode?: string;
    /**
     * Test title. Defaults to `cleanup <subject> <object>`. A spec that sweeps up
     * after its own create/edit tests adds a second cleanup for the same entity,
     * and Playwright refuses two tests of one title.
     */
    title?: string;
    /** Volatile substrings to redact (`###`) in the confirmation capture, as in `browseModel`. */
    redact?: IRedactPattern[];
    /** Image format; the confirmation capture is the only one this helper takes. */
    screenshot?: IScreenshotOptions;
}

/**
 * Generate a cleanup test that deletes test-created rows left over from
 * previous runs, via the browse page filter, so the DB does not need to be
 * dropped/recreated between runs.
 *
 * Registers a `cleanup {subject} {object}` test that runs first (tests execute
 * in declaration order), so a suite's leftover data is removed before the
 * browse/create/edit tests.  For each matching row it selects it, clicks the
 * Delete toolbar button, captures a screenshot of the confirmation dialog
 * (first delete only — the filtered table is deterministic), and confirms the
 * deletion.
 */
export function cleanupModel(test: ITestFn, expect: Expect, options: ICleanupModelOptions): void {
    const {subject, object, search, removeMethod, navigatorNode, title, redact, screenshot} =
        options;
    const removeTestId = `action-${removeMethod.replace(/[/.]/g, '-')}`;
    const capture = captureWith(expect, redact, screenshot);

    test(title ?? `cleanup ${subject} ${object}`, async ({portal}) => {
        await portal.menuClick(`${subject}.${object}.browse`);
        await portal.waitForTableData();

        // A cascaded table only lists the selected branch, so the branch comes
        // first and the search narrows inside it.
        if (navigatorNode !== undefined) {
            await selectNavigatorNode(portal.page, navigatorNode);
            await portal.waitForTableData();
        }

        // Filter to the rows we want to remove.
        await fillBrowseSearch(portal.page, search, `/rpc/${subject}/${object}/find`);
        await portal.waitForTableData();

        // Delete every matching row, one at a time (the browse uses single
        // selection, and each Delete refreshes the filtered table).  The empty-state
        // row lives in the same tbody, so it is excluded by its own class rather than
        // by its text — the message is localised and configurable.
        const dataRows = portal.page.locator(
            '.p-datatable-tbody tr:not(.p-datatable-emptymessage)',
        );
        let deleted = 0;
        for (;;) {
            const count = await dataRows.count();
            if (count === 0) break;
            await dataRows.first().click();
            const del = portal.page.getByTestId(removeTestId);
            if ((await del.count()) === 0) break;
            await del.first().click();
            // The confirmation step depends on the model's deletion mode: `prompt` and
            // `block` open the PrimeReact ConfirmDialog, while `cascade` deletes
            // straight away. Wait briefly for the dialog, accept it when it is there,
            // and carry on when the deletion already happened (`@@D-784`).
            const confirm = portal.page.locator('.p-confirm-dialog-accept');
            const dialogOpen = await confirm
                .waitFor({state: 'visible', timeout: 2_000})
                .then(() => true)
                .catch(() => false);
            if (dialogOpen) {
                if (deleted === 0) {
                    await capture(
                        portal.page,
                        `${subject}-${object}-cleanup-confirm.png`,
                        'cleanupConfirm',
                    );
                }
                await confirm.click();
            }
            deleted++;
            // Wait for the delete to take effect and the table to refresh: the
            // visible data-row count must drop below the count before the delete.
            // A refused delete (a `block` model with dependants left behind) leaves
            // the count where it was, so the loop stops instead of spinning.
            const dropped = await portal.page
                .waitForFunction(
                    expected => {
                        const rows = Array.from(
                            document.querySelectorAll('.p-datatable-tbody tr'),
                        ).filter(tr => !tr.classList.contains('p-datatable-emptymessage'));
                        return rows.length < expected;
                    },
                    count,
                    {timeout: 10_000},
                )
                .then(() => true)
                .catch(() => false);
            if (!dropped) break;
        }
    });
}
