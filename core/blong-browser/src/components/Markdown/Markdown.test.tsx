import {render, screen} from '@testing-library/react';
import {describe, expect, it} from 'vitest';

import {Markdown} from './Markdown.js';

/**
 * The renderer (`@@T-887`).
 *
 * What a component test can hold is the tree: prose becomes the elements markdown says, a fence
 * becomes a highlighted block rather than a paragraph, and the class prefix is what a host themes
 * through. The diagram is not asserted — drawing mermaid needs a browser, and a test that stubbed
 * the parser would assert the stub.
 */
describe('Markdown', () => {
    it('draws a list as a list and a fence as code', () => {
        const {container} = render(
            <Markdown
                text={[
                    'Two things:',
                    '',
                    '- first',
                    '- second',
                    '',
                    '```ts',
                    'const a = 1;',
                    '```',
                ].join('\n')}
            />,
        );
        expect(container.querySelectorAll('li')).toHaveLength(2);
        const pre = container.querySelector('pre.blong-md-code');
        expect(pre).not.toBeNull();
        expect(pre?.textContent).toContain('const a = 1;');
        expect(pre?.getAttribute('data-language')).toBe('ts');
    });

    it('reads inline code, emphasis and a link', () => {
        const {container} = render(
            <Markdown text={'A `field` that is **bold** and [docs](https://example.com).'} />,
        );
        expect(container.querySelector('code.blong-md-inline-code')?.textContent).toBe('field');
        expect(container.querySelector('strong')?.textContent).toBe('bold');
        expect(container.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
    });

    it('renders an unclosed fence as text instead of half a block', () => {
        const {container} = render(<Markdown text={'text\n```mermaid\ngraph TD; a--'} />);
        expect(container.querySelector('.blong-md-message')?.getAttribute('data-pending')).toBe(
            'yes',
        );
        expect(screen.getByText(/graph TD/)).toBeTruthy();
    });

    it('lets a host keep its own class names', () => {
        const {container} = render(
            <Markdown
                className="agent-message"
                classPrefix="agent"
                text={'```ts\nconst a = 1;\n```'}
            />,
        );
        const message = container.querySelector('div.agent-message');
        expect(message).not.toBeNull();
        expect(message?.querySelector('pre.agent-code')).not.toBeNull();
    });
});
