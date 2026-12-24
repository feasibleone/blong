/**
 * Tests for the plan overview parser and renderer: the two labelled paragraphs, the rationale
 * link that replaces them, and the same operations on a ticket description.
 */

import {test} from 'tap';

import {
    parseOverview,
    rationaleBlockLines,
    replaceOverviewRationale,
} from './planOverview.ts';

const DRAFT = `# A plan

## 1. Overview

**The problem.** The store is slow.

**What we are building.** A cached store.

**Done means.**

- It is fast.
`;

test('the overview parser reads the two labelled paragraphs', async t => {
    const overview = parseOverview(DRAFT);
    t.equal(overview.present, true);
    t.same(overview.problems, [], 'a complete draft is clean');
    t.equal(overview.problem?.join('\n'), '**The problem.** The store is slow.');
    t.equal(overview.building?.join('\n'), '**What we are building.** A cached store.');
    t.equal(overview.rationale, undefined, 'no rationale link yet');
    t.end();
});

test('a draft with only one paragraph is reported', async t => {
    const overview = parseOverview(`# A plan

## Overview

**The problem.** Only this one.
`);
    t.ok(
        overview.problems.some(problem => problem.includes('**What we are building.**')),
        'the missing label is named',
    );
    t.end();
});

test('the renderer replaces both paragraphs and preserves the rest of the overview', async t => {
    const block = rationaleBlockLines(
        'R-001',
        'A rationale',
        '../../core/x/.github/memory/rationale.md#r-001--a-rationale',
    );
    const rendered = replaceOverviewRationale(DRAFT, block);
    t.match(rendered, /\*\*Rationale\.\*\*\n\[@@R-001 A rationale\]\(/);
    t.notMatch(rendered, /\*\*The problem\.\*\*/);
    t.notMatch(rendered, /\*\*What we are building\.\*\*/);
    t.match(rendered, /\*\*Done means\.\*\*/);
    t.match(rendered, /- It is fast\./);

    const parsed = parseOverview(rendered);
    t.equal(parsed.rationale?.id, 'R-001');
    t.equal(parsed.rationale?.title, 'A rationale');
    t.equal(
        parsed.rationale?.link,
        '../../core/x/.github/memory/rationale.md#r-001--a-rationale',
    );
    t.same(parsed.problems, [], 'the rendered link is valid');
    t.end();
});

test('the renderer works on a plain ticket description and reports a malformed link', async t => {
    const description = `Planned in #42.\n\n## Overview\n\n**The problem.** Old.\n\n**What we are building.** New.\n`;
    const rendered = replaceOverviewRationale(
        description,
        rationaleBlockLines('R-002', 'Second', 'https://github.com/o/r/blob/HEAD/r.md#r-002'),
    );
    t.match(rendered, /Planned in #42\./, 'text outside the overview is kept');
    t.match(rendered, /\[@@R-002 Second\]\(https:\/\/github\.com/);

    const malformed = parseOverview(`## Overview\n\n**Rationale.** @@not-an-id\n`);
    t.ok(
        malformed.problems.some(problem => problem.includes('malformed')),
        'malformed rationale link is reported',
    );
    t.end();
});
