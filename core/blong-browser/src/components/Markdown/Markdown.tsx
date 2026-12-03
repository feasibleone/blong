/* eslint-disable @eslint-react/no-array-index-key -- the lists below are one render of a value that
   never reorders: a message's blocks, a table's cells, a line of code's tokens. A key derived from
   the item would be the same string at every position of a table row, which is a worse key than the
   position it replaces. */
/**
 * Markdown.tsx — text a person reads, drawn without ever becoming markup (`@@T-887`).
 *
 * A ticket comment, an agent's answer and a report's note are all markdown in a column of text, and
 * each place that drew one used to carry its own reader. This is the reader, promoted from the agent
 * session page: `markdownBlocksOf` splits the text at its fences, `proseBlocksOf` reads a prose run,
 * `highlightLines` colours a fence, and `DiagramViewer` draws a mermaid block. None of them builds a
 * string of HTML — a model's answer is text a person reads, and a renderer that accepted markup would
 * let a transcript run script in the page that shows it.
 *
 * `classPrefix` is how a host keeps its own look: the agent session page passes `agent`, so its
 * stylesheet and its Playwright selectors (`pre.agent-code`) go on matching, while a ticket comment
 * takes the component's own `blong-md` classes. The classes are the hook a host themes through; the
 * parsing is not something a host can vary.
 */
import React, {useMemo} from 'react';

import {DiagramViewer} from '../../viewers/diagram/index.js';
import './markdown.css';
import {markdownBlocksOf, markdownPending} from './markdownBlocks.js';
import {highlightLines, languageLabel, type ICodeToken} from './markdownCode.js';
import {proseBlocksOf, type InlineSpan, type ProseBlock} from './markdownProse.js';

/** What a caller may set on the renderer. */
export interface IMarkdownProps {
    /** The markdown itself, as it arrived: a stream may hand over half a fence. */
    text: string;
    /** Class prefix for the elements this draws; `blong-md` unless a host themes its own. */
    classPrefix?: string;
    /** A class for the wrapper, so a host can place the block in its own layout. */
    className?: string;
}

/** The class names one render uses. */
interface IClassNames {
    message: string;
    code: string;
    inlineCode: string;
    table: string;
    diagram: string;
}

const classNamesOf = (prefix: string): IClassNames => ({
    message: `${prefix}-message`,
    code: `${prefix}-code`,
    inlineCode: `${prefix}-inline-code`,
    table: `${prefix}-table`,
    diagram: `${prefix}-diagram`,
});

/** One line of a highlighted fence. */
function CodeLine({tokens}: {tokens: ICodeToken[]}): React.ReactElement {
    return (
        <code>
            {tokens.map((token, index) => (
                <span
                    className={token.kind ? `tok-${token.kind}` : undefined}
                    key={index}
                >
                    {token.text}
                </span>
            ))}
        </code>
    );
}

/**
 * A block of code, with its language named where a reader can see it.
 *
 * The fence is highlighted in one call and then cut into lines, not highlighted a line at a time: a
 * comment or a template literal that spans lines is only a comment if the run that coloured it knew
 * the line before (`@@D-1011`).
 */
function CodeBlock({
    language,
    text,
    classes,
}: {
    language: string;
    text: string;
    classes: IClassNames;
}): React.ReactElement {
    const label = languageLabel(language);
    const lines = useMemo(() => highlightLines(label, text), [label, text]);
    return (
        <pre
            className={classes.code}
            data-language={label}
        >
            {lines.map((tokens, index) => (
                <React.Fragment key={index}>
                    {index > 0 && '\n'}
                    <CodeLine tokens={tokens} />
                </React.Fragment>
            ))}
        </pre>
    );
}

/** One inline run: code, emphasis, a link whose target the renderer may follow. */
function Inline({spans, classes}: {spans: InlineSpan[]; classes: IClassNames}): React.ReactElement {
    return (
        <>
            {spans.map((span, index) => {
                if (span.kind === 'code')
                    return (
                        <code
                            className={classes.inlineCode}
                            key={index}
                        >
                            {span.text}
                        </code>
                    );
                if (span.kind === 'strong') return <strong key={index}>{span.text}</strong>;
                if (span.kind === 'em') return <em key={index}>{span.text}</em>;
                if (span.kind === 'link')
                    return (
                        <a
                            href={span.href}
                            key={index}
                            rel="noreferrer noopener"
                            target="_blank"
                        >
                            {span.text}
                        </a>
                    );
                return <React.Fragment key={index}>{span.text}</React.Fragment>;
            })}
        </>
    );
}

/** One prose block: a heading, a list, a table, a quote, a rule or a paragraph. */
function Prose({block, classes}: {block: ProseBlock; classes: IClassNames}): React.ReactElement {
    if (block.kind === 'heading') {
        const level = Math.min(6, Math.max(3, block.level + 2));
        const Heading = `h${level}` as keyof React.JSX.IntrinsicElements;
        return (
            <Heading>
                <Inline
                    spans={block.spans}
                    classes={classes}
                />
            </Heading>
        );
    }
    if (block.kind === 'list')
        return block.ordered ? (
            <ol>
                {block.items.map((item, index) => (
                    <li key={index}>
                        <Inline
                            spans={item}
                            classes={classes}
                        />
                    </li>
                ))}
            </ol>
        ) : (
            <ul>
                {block.items.map((item, index) => (
                    <li key={index}>
                        <Inline
                            spans={item}
                            classes={classes}
                        />
                    </li>
                ))}
            </ul>
        );
    if (block.kind === 'table')
        return (
            <table className={classes.table}>
                <thead>
                    <tr>
                        {block.header.map((cell, index) => (
                            <th key={index}>
                                <Inline
                                    spans={cell}
                                    classes={classes}
                                />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {block.rows.map((row, rowIndex) => (
                        <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                                <td key={cellIndex}>
                                    <Inline
                                        spans={cell}
                                        classes={classes}
                                    />
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    if (block.kind === 'quote')
        return (
            <blockquote>
                <Inline
                    spans={block.spans}
                    classes={classes}
                />
            </blockquote>
        );
    if (block.kind === 'rule') return <hr />;
    return (
        <p>
            <Inline
                spans={block.spans}
                classes={classes}
            />
        </p>
    );
}

/**
 * Markdown, with its fences read as what they are.
 *
 * A fence that has not closed yet is shown as its own text: a stream hands over a delta at a time,
 * and a diagram re-parsed on every partial line flickers between "invalid" and drawn (`@@T-799`).
 */
export function Markdown({
    text,
    classPrefix = 'blong-md',
    className,
}: IMarkdownProps): React.ReactElement {
    const classes = useMemo(() => classNamesOf(classPrefix), [classPrefix]);
    const blocks = useMemo(() => markdownBlocksOf(text), [text]);
    const pending = useMemo(() => markdownPending(text), [text]);
    return (
        <div
            className={[classes.message, className].filter(Boolean).join(' ')}
            data-pending={pending ? 'yes' : 'no'}
        >
            {blocks.map((block, index) => {
                if (block.kind === 'mermaid')
                    return (
                        <DiagramViewer
                            className={classes.diagram}
                            diagram={block.text}
                            key={index}
                        />
                    );
                if (block.kind === 'code')
                    return (
                        <CodeBlock
                            classes={classes}
                            key={index}
                            language={block.language}
                            text={block.text}
                        />
                    );
                if (block.kind === 'pending')
                    return (
                        <CodeBlock
                            classes={classes}
                            key={index}
                            language={block.language}
                            text={block.text}
                        />
                    );
                return (
                    <React.Fragment key={index}>
                        {proseBlocksOf(block.text).map((prose, proseIndex) => (
                            <Prose
                                block={prose}
                                classes={classes}
                                key={proseIndex}
                            />
                        ))}
                    </React.Fragment>
                );
            })}
        </div>
    );
}
