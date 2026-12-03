import {expect, it} from 'vitest';

import {highlightLines, languageLabel, normaliseLanguage, type ICodeToken} from './markdownCode.ts';

/**
 * The code colouring (`@@T-799`).
 *
 * Tokens, not markup: what is asserted is that a comment, a string, a keyword and a number are told
 * apart, that the languages a session actually writes are all coloured, and that a language the
 * page does not carry is still one plain run per line — a fence of some other language renders in
 * its monospace body rather than disappearing.
 *
 * Plain text and punctuation are filtered out of every expectation: they are what everything else is
 * made of, so asserting them would make the test a transcript of the tokenizer rather than a
 * statement about what a reader sees coloured.
 */

const coloured = (language: string, source: string): string[][] =>
    highlightLines(language, source).map(line =>
        line
            .filter((token: ICodeToken) => token.kind !== 'plain' && token.kind !== 'punctuation')
            .map(token => `${token.kind}:${token.text}`),
    );

it('bash tells its parts apart', () => {
    expect(coloured('bash', 'git commit -m "add a thing" # done'), '').toEqual([
        ['builtin:git', 'keyword: -m', 'string:"add a thing"', 'comment:# done'],
    ]);
});

it('typescript knows its keywords, strings, numbers and comments', () => {
    expect(coloured('ts', ['const name = "x";', '// say it', 'return 42;'].join('\n')), '').toEqual(
        [['keyword:const', 'string:"x"'], ['comment:// say it'], ['keyword:return', 'number:42']],
    );
});

it('javascript is its own grammar, not typescript with a different name', () => {
    // The scanner this replaced read `js` as `ts`, which coloured a keyword the language does not
    // have: the two are separate grammars now, and the fence name decides which one runs.
    expect(normaliseLanguage('js'), 'js is js').toBe('js');
    expect(normaliseLanguage('mjs'), 'and so is an ES module').toBe('js');
    expect(normaliseLanguage('tsx'), 'while tsx is ts').toBe('ts');
});

it('a block comment spans lines as one comment', () => {
    const lines = coloured('css', ['/* one', '   two */ a { color: #fff; }'].join('\n'));
    expect(lines[0], 'the comment opens').toEqual(['comment:/* one']);
    expect(lines[1]?.[0], 'and closes on the next line').toEqual('comment:   two */');
    expect(lines[1]?.includes('variable:color'), '').toBeTruthy();
    expect(lines[1]?.includes('number:#fff'), '').toBeTruthy();
});

it('json tells a key from a value', () => {
    expect(coloured('json', '{"count": 2, "ok": true}'), '').toEqual([
        ['attribute:"count"', 'number:2', 'attribute:"ok"', 'keyword:true'],
    ]);
});

it('html tells a tag from its attributes', () => {
    expect(coloured('html', '<a href="/x" rel="nofollow">x</a>'), '').toEqual([
        ['tag:a', 'type:href', 'string:"/x"', 'type:rel', 'string:"nofollow"', 'tag:a'],
    ]);
});

it('the languages a session writes are all coloured', () => {
    // Each of these was a flat grey fence before: the page carried five languages and a session
    // writes a dozen.
    expect(coloured('yaml', 'name: value # note'), '').toEqual([
        ['variable:name', 'comment:# note'],
    ]);
    expect(coloured('py', 'def f(x):'), '').toEqual([['keyword:def', 'builtin:f']]);
    expect(coloured('diff', ['+ added', '- removed'].join('\n')), '').toEqual([
        ['insert:+ added'],
        ['deleted:- removed'],
    ]);
    expect(coloured('sql', 'select * from users'), 'and a query reads like a query').toEqual([
        ['keyword:select', 'keyword:from'],
    ]);
});

it('a fence is text, never markup', () => {
    // The renderer builds spans from these tokens rather than setting innerHTML, so a fence that
    // contains a tag carries the tag as its text — which is the whole reason the tokens stay data.
    const [line] = highlightLines('ts', 'const html = "<script>alert(1)</script>";');
    expect(
        line?.find(token => token.kind === 'string')?.text,
        'the tag is the string it was written as',
    ).toBe('"<script>alert(1)</script>"');
    expect(
        line?.some(token => token.kind === 'tag'),
        '',
    ).toBeFalsy();
});

it('an unknown language is one plain run per line', () => {
    expect(coloured('bislama', ['toktok', '', 'tumas'].join('\n')), 'nothing is coloured').toEqual([
        [],
        [],
        [],
    ]);
    expect(highlightLines('bislama', 'toktok')[0]?.[0]?.text, 'and the text is still there').toBe(
        'toktok',
    );
});

it('an unnamed fence and an empty one still render', () => {
    // The label is what the block shows in its corner, and the text is what it draws: a fence with
    // no language is text, not nothing.
    expect(highlightLines('', 'toktok'), 'an unknown language is one plain run per line').toEqual([
        [{kind: 'plain', text: 'toktok'}],
    ]);
    expect(highlightLines('ts', ''), 'and an empty fence is one empty line').toEqual([[]]);
});

it('a language names itself the way a reader writes it', () => {
    expect(normaliseLanguage('sh'), 'sh is bash').toBe('bash');
    expect(normaliseLanguage('yml'), 'yml is yaml').toBe('yaml');
    expect(normaliseLanguage('Dockerfile'), 'and a file name is a language').toBe('docker');
    expect(languageLabel(''), 'an unnamed fence says text').toBe('text');
    expect(languageLabel('Shell'), 'and a named one says what it is read as').toBe('bash');
    expect(languageLabel('markdown'), 'the label is the grammar').toBe('md');
});
