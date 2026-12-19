import {expect, it} from 'vitest';

import {markdownBlocksOf, markdownPending} from './markdownBlocks.ts';

/**
 * The fence splitter (`@@T-799`).
 *
 * The one behaviour worth pinning is the incomplete case: the page receives a delta at a time, and a
 * fence that has opened but not closed must be drawn as text rather than half-rendered as a diagram.
 */

it('prose, a diagram and code are three blocks, in order', () => {
    const blocks = markdownBlocksOf(
        [
            '# Result',
            '',
            '```mermaid',
            'graph TD; a-->b',
            '```',
            '',
            '```ts',
            'const a = 1;',
            '```',
        ].join('\n'),
    );
    expect(
        blocks.map(block => block.kind),
        'the message splits where its fences are',
    ).toEqual(['markdown', 'mermaid', 'code']);
    expect((blocks[0] as {text: string}).text, 'the prose keeps what came before the fence').toBe(
        '# Result\n',
    );
    expect((blocks[1] as {text: string}).text, 'the diagram keeps its lines').toBe(
        'graph TD; a-->b',
    );
    expect((blocks[2] as {language: string}).language, 'and the code keeps its language').toBe(
        'ts',
    );
});

it('an unterminated fence is pending, not a diagram', () => {
    const blocks = markdownBlocksOf(['text', '```mermaid', 'graph TD; a--'].join('\n'));
    expect(blocks.length, 'the prose and the open fence').toBe(2);
    expect(blocks[1]?.kind, 'the fence is held rather than rendered').toBe('pending');
    expect((blocks[1] as {language: string}).language, 'and still knows what it will be').toBe(
        'mermaid',
    );
    expect(markdownPending(['```mermaid', 'graph TD; a--'].join('\n')), 'the page is told').toBe(
        true,
    );
});

it('a fence is closed only by its own marker', () => {
    const blocks = markdownBlocksOf(['~~~ts', 'const a = 1;', '```'].join('\n'));
    expect(blocks[0]?.kind, 'a different marker does not close it').toBe('pending');
});

it('a fence without a language is plain code', () => {
    const blocks = markdownBlocksOf(['```', 'plain', '```'].join('\n'));
    expect(blocks[0]?.kind, 'it is still code').toBe('code');
    expect((blocks[0] as {language: string}).language, 'a fence with no language is text').toBe(
        'text',
    );
});

it('a message with no fences is one prose block', () => {
    const blocks = markdownBlocksOf('| a | b |\n| - | - |\n| 1 | 2 |');
    expect(blocks.length, 'nothing to split').toBe(1);
    expect(blocks[0]?.kind, 'and it is prose').toBe('markdown');
    expect(markdownPending('| a |'), 'with nothing pending').toBe(false);
});

it('pathological tab runs in fence lines stay linear', () => {
    const fence = `${'\t'.repeat(2000)}\`\`\`ts\nconst x = 1;\n\`\`\``;
    const blocks = markdownBlocksOf(fence);
    expect(blocks.length, 'one fenced block').toBe(1);
    expect(blocks[0]?.kind, 'recognised as code').toBe('code');
    expect(markdownPending(`${'\t'.repeat(2000)}\`\`\`ts\nunclosed`), 'unclosed stays pending').toBe(true);
});
