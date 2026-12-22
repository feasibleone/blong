/**
 * `access.user` CRUD — Browse, Create, Edit full-stack tests.
 *
 * `cleanupModel` removes test-created rows (`ACC-PLAY-*`) left from previous
 * runs; `browseModel` filters to the seeded `testAdmin` marker so created rows
 * never leak into the baseline screenshot.
 */
import {expect, test} from '@feasibleone/blong-browser/playwright';
import {
    browseModel,
    cleanupModel,
    createAndEditModel,
} from '@feasibleone/blong-browser/playwright/model';

test.use({blongPermissions: true});

test.describe('Access User', () => {
    cleanupModel(test, expect, {
        subject: 'access',
        object: 'user',
        search: 'ACC-PLAY',
        removeMethod: 'access.user.remove',
    });

    browseModel(test, expect, {
        subject: 'access',
        object: 'user',
        searchText: 'testAdmin',
    });

    createAndEditModel(test, expect, {
        subject: 'access',
        object: 'user',
        fields: {
            'user.emailAddress': 'ACC-PLAY-001@example.com',
            'user.isActive': true,
        },
        editFields: {
            'user.emailAddress': 'ACC-PLAY-001-edited@example.com',
        },
        search: 'ACC-PLAY-001',
        // Credential (editable detail table) + role (pivot over the access.role
        // dropdown — assignment via the `granted` boolean cell).
        details: [
            {
                object: 'credential',
                tab: 'User',
                fields: {
                    credentialType: {widget: 'select', value: 'Password'},
                    isActive: {widget: 'checkbox', value: true},
                },
                // Edit-on-detail: toggle the loaded credential's active flag.
                editFields: {isActive: {widget: 'checkbox', value: false}},
            },
            {
                object: 'role',
                tab: 'User',
                pivot: true,
                // Name the role this spec means to grant. The pivot lists every
                // role in the graph — the order is the order the rows were
                // created, which the concurrent seed merges decide — so toggling
                // the first row would grant a different role from run to run,
                // and the effective panel below would show *that* role's rules
                // (17437 pixels of a 2% budget, in the run that caught it). The
                // Manager role is the one this spec's baseline and its deny rule
                // are about.
                filters: {roleName: 'Manager'},
                fields: {granted: true},
            },
            // Effective-ACL panel (view-only).  The Record Access matrix has its
            // own spec (`matrix.play.ts`) — its rows are the graph's roles and
            // users, so capturing it here would drift as other specs mutate them.
            {object: 'effective', tab: 'Access', allowAdd: false, screenshots: {empty: false}},
        ],
    });

    test('a seeded user shows its granted role ticked in the Role card', async ({portal}) => {
        test.setTimeout(120_000);
        await portal.menuClick('access.user.browse');
        await portal.waitForTableData();
        await portal.page.getByTestId('browse-search').fill('testAdmin');
        await portal.page.waitForTimeout(600);
        await portal.waitForTableData();
        await portal.page
            .locator('.p-datatable-tbody tr')
            .filter({hasNotText: 'No available options'})
            .first()
            .click();
        await portal.page.getByTestId('action-component-access-user-open').first().click();
        await portal.waitForFormLoad();
        await portal.waitForFormData();

        // The Role card lives on the first tab, so no tab switch is needed.
        const filter = portal.page.getByTestId('role-filter-roleName');
        await filter.waitFor({state: 'visible'});
        await filter.fill('Admin');
        await portal.page.waitForTimeout(500);
        const adminRow = portal.page
            .locator('[data-testid="role"] .p-datatable-tbody tr')
            .filter({has: portal.page.locator('td:first-child', {hasText: /^Admin$/})});
        await expect(adminRow.locator('td').nth(1).locator('i.pi-check')).toBeVisible();
    });
});
