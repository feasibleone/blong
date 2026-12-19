import {expect, it} from 'vitest';

import {inlineSpansOf, proseBlocksOf} from './markdownProse.ts';

/**
 * The prose reader (`@@T-799`).
 *
 * The page renders what this returns, so the cases pinned here are the ones a transcript actually
 * carries: a heading, a list, a table, a quote, inline code and emphasis — and a link whose target
 * the page refuses to follow.
 */

it('a heading, a paragraph and a list are three blocks', () => {
    const blocks = proseBlocksOf(
        ['## Result', '', 'Two files changed.', '', '- one', '- two'].join('\n'),
    );
    expect(
        blocks.map(block => block.kind),
        'each block is what it says',
    ).toEqual(['heading', 'paragraph', 'list']);
    expect((blocks[0] as {level: number}).level, 'the heading keeps its level').toBe(2);
    const list = blocks[2] as {ordered: boolean; items: unknown[]};
    expect(list.ordered, 'a bullet list is unordered').toBe(false);
    expect(list.items.length, 'and keeps both items').toBe(2);
});

it('a numbered list is ordered', () => {
    const blocks = proseBlocksOf(['1. first', '2. second'].join('\n'));
    expect((blocks[0] as {ordered: boolean}).ordered, 'numbers are an ordered list').toBe(true);
});

it('a table is a header and its rows', () => {
    const blocks = proseBlocksOf(
        ['| file | lines |', '| ---- | ----- |', '| a.ts | 10    |', '| b.ts | 4     |'].join('\n'),
    );
    const table = blocks[0] as {kind: string; header: unknown[]; rows: unknown[][]};
    expect(table.kind, 'the divider makes it a table').toBe('table');
    expect(table.header.length, 'two columns').toBe(2);
    expect(table.rows.length, 'and two rows').toBe(2);
});

it('a table without a divider is prose', () => {
    const blocks = proseBlocksOf('| just | text |');
    expect(blocks[0]?.kind, 'nothing claims a table that is not one').toBe('paragraph');
});

it('inline code keeps its markers literal', () => {
    const spans = inlineSpansOf('write `_not italic_` here');
    expect(
        spans.map(span => span.kind),
        'the code span is one span',
    ).toEqual(['text', 'code', 'text']);
    expect(spans[1]?.text, 'and its text is what was written').toBe('_not italic_');
});

it('bold and italic are their own spans', () => {
    const spans = inlineSpansOf('**bold** and _italic_');
    expect(
        spans.map(span => span.kind),
        'both are recognised',
    ).toEqual(['strong', 'text', 'em']);
});

it('a link to the web is kept, and anything else is not offered', () => {
    const web = inlineSpansOf('[docs](https://example.test/x)');
    expect(web[0]?.kind, 'an https target is a link').toBe('link');
    const script = inlineSpansOf('[click](javascript:alert(1))');
    expect(script[0]?.kind, 'a javascript target keeps its label and loses the link').toBe('text');
    expect(script[0]?.text, 'and the reader still sees the words').toBe('click');
});

it('a quote is its own block', () => {
    const blocks = proseBlocksOf(['> the build is red', '> on main'].join('\n'));
    expect(blocks[0]?.kind, 'two quoted lines are one quote').toBe('quote');
    expect(
        (blocks[0] as {spans: Array<{text: string}>}).spans.map(span => span.text),
        'joined into one line',
    ).toEqual(['the build is red on main']);
});

it('pathological tabs and brackets in prose stay linear', () => {
    const heading = proseBlocksOf(`##${'\t'.repeat(2000)}Title`);
    expect(heading[0]?.kind, 'a heading after tabs').toBe('heading');
    expect((heading[0] as {spans: Array<{text: string}>}).spans[0]?.text, 'text').toBe('Title');
    const list = proseBlocksOf(`-${'\t'.repeat(2000)}item`);
    expect(list[0]?.kind, 'a list item after tabs').toBe('list');
    expect(
        (list[0] as {items: Array<Array<{text: string}>>}).items[0]?.[0]?.text,
        'item text',
    ).toBe('item');
    expect(inlineSpansOf(`${'['.repeat(2000)}`), 'bracket-only text').toEqual([
        {kind: 'text', text: '['.repeat(2000)},
    ]);
    expect(inlineSpansOf(`${'['.repeat(2000)}](https://example.test)`), 'long link scan').toEqual([
        {kind: 'link', text: '['.repeat(1999), href: 'https://example.test'},
    ]);
});
