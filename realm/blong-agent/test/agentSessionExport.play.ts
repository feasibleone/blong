/**
 * `agent.session.export` from the Agent sessions browse toolbar (`@@D-1268`).
 *
 * The browse table selects a row and enables the toolbar's `Download markdown` button; clicking
 * it calls `agent.session.export` and downloads the returned Markdown. The call is answered here
 * at the gateway boundary with an MLE-sealed response — the browser's own transport encrypts its
 * requests, so a plain JSON reply would never be read — which keeps the spec independent of a
 * Copilot runtime while asserting the real click, download and filename path.
 */
import {readFileSync} from 'node:fs';

import {createMleCrypto} from '@feasibleone/blong-mle';
import {expect, test} from '@feasibleone/blong-browser/playwright';

import {devEncryptKey, devSignKey} from '../../../core/blong-gogo/src/devKeys.ts';

test.use({blongPermissions: true});

const EXPORT = {
    filename: 'copilot-session-0339fd3b.md',
    content: [
        '# Render the session',
        '',
        '> 0339fd3b-4cc6-4d46-8b91-02254cd4496a · deepseek-flash',
        '',
        '## Conversation',
        '',
        '### 1 · User · 2026-12-14 19:29:15',
        '',
        'Make the transcript.',
        '',
    ].join('\n'),
    contentType: 'text/markdown; charset=utf-8',
    sessionId: '0339fd3b-4cc6-4d46-8b91-02254cd4496a',
};

test('a selected session downloads its markdown transcript', async ({portal}) => {
    const crypto = await createMleCrypto({sign: devSignKey, encrypt: devEncryptKey});

    await portal.page.route('**/rpc/agent/session/export', async route => {
        const request = route.request();
        const body = (request.postDataJSON() ?? {}) as {id?: unknown};
        let result: unknown = EXPORT;
        const clientEncrypt = await portal.page.evaluate(() => {
            const stored = window.localStorage.getItem('mle-jose');
            if (!stored) return undefined;
            return (
                JSON.parse(stored) as {
                    clientKey?: {encrypt?: Record<string, unknown>};
                }
            ).clientKey?.encrypt;
        });
        if (clientEncrypt) {
            const {d: _d, ...publicKey} = clientEncrypt;
            result = await crypto.signEncrypt(
                Buffer.from(JSON.stringify(EXPORT)),
                publicKey as Parameters<typeof crypto.signEncrypt>[1],
            );
        }
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: body.id ?? null,
                result,
            }),
        });
    });

    await portal.menuClick('agent.session.browse');
    const browse = portal.page.locator('.blong-subject-object-browse').last();
    await expect(browse).toBeVisible();

    const button = portal.page.getByRole('button', {name: 'Download markdown'});
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();

    const row = browse.locator('tbody tr', {hasText: 'Render the session'}).first();
    await expect(row).toBeVisible({timeout: 30_000});
    // Select the row on a non-action cell: the title cell opens the session's own page.
    await row.locator('td').nth(1).click();
    await expect(button).toBeEnabled();

    const downloadPromise = portal.page.waitForEvent('download');
    await button.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe(EXPORT.filename);
    const path = await download.path();
    expect(path).toBeTruthy();
    expect(readFileSync(String(path), 'utf8')).toBe(EXPORT.content);
});
