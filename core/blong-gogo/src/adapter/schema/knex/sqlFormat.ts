/**
 * Literal-safe SQL scanner and statement formatter for generated procedure
 * text (`@@D-1483` `@@D-1484` `@@D-1485`).
 *
 * The scanner keeps strings, prefixed literals, backtick identifiers and
 * comments opaque. Only code tokens are uppercased or rewrapped, and each token
 * remembers whether whitespace preceded it, so formatting replaces whitespace
 * runs and keyword case without ever creating or removing a separator. That
 * invariant keeps `normalizeSQL(formatSqlFragment(sql))` equal to
 * `normalizeSQL(sql)` for generated statements.
 */

export type TSqlTokenKind =
    | 'word'
    | 'number'
    | 'string'
    | 'identifier'
    | 'comment'
    | 'lineComment'
    | 'symbol';

export interface ISqlToken {
    kind: TSqlTokenKind;
    text: string;
    /** Whether the original SQL had whitespace before this token. */
    spaced: boolean;
}

const SQL_KEYWORDS = new Set([
    'SELECT',
    'FROM',
    'WHERE',
    'INSERT',
    'INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE',
    'JOIN',
    'LEFT',
    'RIGHT',
    'INNER',
    'OUTER',
    'CROSS',
    'ON',
    'AS',
    'AND',
    'OR',
    'NOT',
    'NULL',
    'IS',
    'IN',
    'LIKE',
    'BETWEEN',
    'EXISTS',
    'ORDER',
    'BY',
    'GROUP',
    'HAVING',
    'LIMIT',
    'OFFSET',
    'ASC',
    'DESC',
    'DISTINCT',
    'UNION',
    'ALL',
    'CREATE',
    'PROCEDURE',
    'BEGIN',
    'END',
    'DECLARE',
    'EXIT',
    'HANDLER',
    'FOR',
    'SQLEXCEPTION',
    'CONTINUE',
    'GET',
    'DIAGNOSTICS',
    'CONDITION',
    'ROLLBACK',
    'COMMIT',
    'START',
    'TRANSACTION',
    'CALL',
    'IF',
    'THEN',
    'ELSEIF',
    'ELSE',
    'SIGNAL',
    'SQLSTATE',
    'MESSAGE_TEXT',
    'RETURNED_SQLSTATE',
    'MYSQL_ERRNO',
    'RETURNED_SQLSTATE',
    'IGNORE',
    'REPLACE',
    'DEFAULT',
    'DUPLICATE',
    'KEY',
    'DROP',
    'ALTER',
    'CASE',
    'WHEN',
    'JSON_TABLE',
    'COLUMNS',
    'PATH',
    'EMPTY',
    'ERROR',
    'TRUE',
    'FALSE',
    'CAST',
    'SIGNED',
    'UNSIGNED',
    'DECIMAL',
    'CHAR',
    'DATE',
    'DATETIME',
    'TIME',
    'CURRENT_TIMESTAMP',
    'CURRENT_DATE',
    'CURRENT_TIME',
    'FROM_BASE64',
    'TO_BASE64',
    'JSON_UNQUOTE',
    'JSON_EXTRACT',
    'JSON_OBJECT',
    'JSON_ARRAY',
    'JSON_ARRAYAGG',
    'JSON_CONTAINS_PATH',
    'JSON_VALUE',
    'COALESCE',
    'NULLIF',
    'LOWER',
    'UPPER',
    'LAST_INSERT_ID',
    'INT',
    'INTEGER',
    'BIGINT',
    'SMALLINT',
    'TINYINT',
    'VARCHAR',
    'VARBINARY',
    'DOUBLE',
    'FLOAT',
    'BOOLEAN',
    'BOOL',
    'BINARY',
]);

function scanQuotedEnd(sql: string, start: number): number {
    const quote = sql[start]!;
    let i = start + 1;
    while (i < sql.length) {
        const ch = sql[i]!;
        if (ch === '\\' && quote !== '`') {
            i += 2;
            continue;
        }
        if (ch === quote) {
            if (sql[i + 1] === quote) {
                i += 2;
                continue;
            }
            return i + 1;
        }
        i += 1;
    }
    return i;
}

/** Split SQL into opaque literal/comment/identifier spans and code tokens. */
export function scanSqlTokens(sql: string): ISqlToken[] {
    const tokens: ISqlToken[] = [];
    let i = 0;
    let spaced = false;
    const push = (kind: TSqlTokenKind, text: string): void => {
        tokens.push({kind, text, spaced});
        spaced = false;
    };
    while (i < sql.length) {
        const ch = sql[i]!;
        if (/\s/.test(ch)) {
            spaced = true;
            i += 1;
            continue;
        }
        if (ch === '-' && sql[i + 1] === '-') {
            const start = i;
            i += 2;
            while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i += 1;
            push('lineComment', sql.slice(start, i));
            continue;
        }
        if (ch === '#') {
            const start = i;
            i += 1;
            while (i < sql.length && sql[i] !== '\n' && sql[i] !== '\r') i += 1;
            push('lineComment', sql.slice(start, i));
            continue;
        }
        if (ch === '/' && sql[i + 1] === '*') {
            const start = i;
            i += 2;
            while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i += 1;
            if (i < sql.length) i += 2;
            push('comment', sql.slice(start, i));
            continue;
        }
        if (ch === '`' || ch === "'" || ch === '"') {
            const end = scanQuotedEnd(sql, i);
            push(ch === '`' ? 'identifier' : 'string', sql.slice(i, end));
            i = end;
            continue;
        }
        if (/[NnXxBb]/.test(ch) && sql[i + 1] === "'") {
            const start = i;
            const end = scanQuotedEnd(sql, i + 1);
            push('string', sql.slice(start, end));
            i = end;
            continue;
        }
        if (ch === '_') {
            let j = i + 1;
            while (j < sql.length && /[A-Za-z0-9]/.test(sql[j]!)) j += 1;
            if (j > i + 1 && sql[j] === "'") {
                const end = scanQuotedEnd(sql, j);
                push('string', sql.slice(i, end));
                i = end;
                continue;
            }
        }
        if (/[A-Za-z_@$]/.test(ch)) {
            let j = i + 1;
            while (j < sql.length && /[A-Za-z0-9_@$]/.test(sql[j]!)) j += 1;
            push('word', sql.slice(i, j));
            i = j;
            continue;
        }
        if (/[0-9]/.test(ch)) {
            let j = i + 1;
            while (j < sql.length && /[0-9.]/.test(sql[j]!)) j += 1;
            push('number', sql.slice(i, j));
            i = j;
            continue;
        }
        const three = sql.slice(i, i + 3);
        if (three === '<=>' || three === '->>') {
            push('symbol', three);
            i += 3;
            continue;
        }
        const two = sql.slice(i, i + 2);
        if (['<=', '>=', '<>', '!=', ':=', '||', '&&', '->', '<<', '>>'].includes(two)) {
            push('symbol', two);
            i += 2;
            continue;
        }
        push('symbol', ch);
        i += 1;
    }
    return tokens;
}

type TParenKind = 'plain' | 'columns' | 'columnList' | 'valuesList';

interface IParenContext {
    kind: TParenKind;
    indent: number;
}

function statementKindOf(word: string): string {
    switch (word) {
        case 'SELECT':
            return 'select';
        case 'INSERT':
            return 'insert';
        case 'UPDATE':
            return 'update';
        case 'DELETE':
            return 'delete';
        case 'SIGNAL':
            return 'signal';
        case 'CALL':
            return 'call';
        case 'SET':
            return 'set';
        case 'DECLARE':
            return 'declare';
        case 'GET':
            return 'get';
        case 'IF':
        case 'ELSEIF':
        case 'ELSE':
            return 'if';
        case 'END':
            return 'end';
        case 'BEGIN':
            return 'block';
        default:
            return 'other';
    }
}

/**
 * Format one statement or fragment with uppercase keywords and 4-space
 * indented clauses, block bodies and comma lists. Literals, identifiers,
 * comments and token separators are preserved byte-for-byte.
 */
export function formatSqlFragment(sql: string): string {
    const tokens = scanSqlTokens(sql);
    if (!tokens.length) return '';

    const lines: string[] = [];
    let line = '';
    let currentIndent = 0;
    let blockDepth = 0;
    const parens: IParenContext[] = [];
    let pendingBreak: number | null = null;
    let startStatement = true;
    let statementKind = '';
    let selectList = false;
    let selectListIndent = 0;
    let setList = false;
    let inIfHeader = false;
    let insertColumnListSeen = false;
    let insertClauseSeen = false;
    let sawJoin = false;

    const indentText = (level: number): string => '    '.repeat(Math.max(0, level));
    const lineHasContent = (): boolean => line.trim().length > 0;
    const flush = (): void => {
        if (lineHasContent()) lines.push(line.replace(/\s+$/, ''));
        line = '';
    };
    const beginLine = (level: number): void => {
        flush();
        currentIndent = Math.max(0, level);
        line = indentText(currentIndent);
    };
    const resetStatementFlags = (): void => {
        selectList = false;
        setList = false;
        insertColumnListSeen = false;
        insertClauseSeen = false;
        sawJoin = false;
        inIfHeader = false;
    };

    for (let i = 0; i < tokens.length; i += 1) {
        const tok = tokens[i]!;
        const prev = i > 0 ? tokens[i - 1] : undefined;
        const next = tokens[i + 1];
        const upper = tok.kind === 'word' ? tok.text.toUpperCase() : undefined;
        const isKeyword = upper !== undefined && SQL_KEYWORDS.has(upper);
        const word = isKeyword ? upper : undefined;
        const text = word ?? tok.text;
        const topLevel = parens.length === 0;

        if (word === 'ELSEIF' || word === 'ELSE' || word === 'END') {
            if (blockDepth > 0) blockDepth -= 1;
        }

        const isIfFunction =
            word === 'IF' &&
            next !== undefined &&
            next.kind === 'symbol' &&
            next.text === '(' &&
            !next.spaced;
        const prevUpper =
            prev && prev.kind === 'word' ? prev.text.toUpperCase() : '';
        const isEndIfPart = word === 'IF' && prevUpper === 'END' && tok.spaced;
        const isControlIf = word === 'IF' && !isIfFunction && !isEndIfPart;

        const isFirstToken =
            startStatement && tok.kind !== 'comment' && tok.kind !== 'lineComment';
        if (isFirstToken) {
            startStatement = false;
            resetStatementFlags();
            if (word) {
                statementKind = statementKindOf(word);
                if (isControlIf || word === 'ELSEIF') inIfHeader = true;
            } else {
                statementKind = 'other';
            }
        }

        let explicitBreak: number | null = null;
        if (word === 'ELSEIF' || word === 'ELSE' || word === 'END' || word === 'BEGIN') {
            explicitBreak = blockDepth;
        } else if (isControlIf) {
            explicitBreak = blockDepth;
        } else if (word === 'SELECT' && topLevel) {
            explicitBreak = blockDepth;
        } else if (
            topLevel &&
            (word === 'FROM' ||
                word === 'WHERE' ||
                word === 'GROUP' ||
                word === 'HAVING' ||
                word === 'ORDER' ||
                word === 'LIMIT' ||
                word === 'UNION')
        ) {
            explicitBreak = blockDepth;
        } else if (word === 'JOIN' && topLevel) {
            if (!['LEFT', 'RIGHT', 'INNER', 'OUTER', 'CROSS'].includes(prevUpper)) {
                explicitBreak = blockDepth;
            }
        } else if (
            topLevel &&
            (word === 'LEFT' ||
                word === 'RIGHT' ||
                word === 'INNER' ||
                word === 'OUTER' ||
                word === 'CROSS')
        ) {
            const nextWord =
                next && next.kind === 'word' ? next.text.toUpperCase() : '';
            if (nextWord === 'JOIN') explicitBreak = blockDepth;
        } else if (word === 'ON' && topLevel && sawJoin) {
            explicitBreak = blockDepth + 1;
        } else if (word === 'SET' && topLevel && statementKind === 'update') {
            explicitBreak = blockDepth;
        } else if (word === 'VALUES' && topLevel && statementKind === 'insert') {
            explicitBreak = blockDepth;
        } else if (word === 'AND' || word === 'OR') {
            explicitBreak = currentIndent + 1;
        }

        let target: number | null = null;
        if (explicitBreak !== null && (tok.spaced || !lineHasContent())) {
            target = explicitBreak;
        } else if (pendingBreak !== null && tok.spaced) {
            target = pendingBreak;
        }
        pendingBreak = null;

        if (target !== null) {
            beginLine(target);
        } else if (lineHasContent() && tok.spaced) {
            line += ' ';
        } else if (!lineHasContent() && line === '') {
            line = indentText(currentIndent);
        }
        line += text;

        if (tok.kind === 'lineComment') {
            pendingBreak = currentIndent;
            continue;
        }

        if (tok.kind === 'symbol') {
            if (tok.text === '(') {
                let kind: TParenKind = 'plain';
                if (prevUpper === 'COLUMNS') kind = 'columns';
                else if (
                    statementKind === 'insert' &&
                    parens.length === 0 &&
                    !insertColumnListSeen &&
                    !insertClauseSeen
                ) {
                    kind = 'columnList';
                    insertColumnListSeen = true;
                } else if (prevUpper === 'VALUES' && statementKind === 'insert') {
                    kind = 'valuesList';
                }
                parens.push({kind, indent: currentIndent + 1});
            } else if (tok.text === ')') {
                if (parens.length > 0) parens.pop();
            } else if (tok.text === ',') {
                if (parens.length > 0) {
                    const top = parens[parens.length - 1]!;
                    if (top.kind === 'columns' || top.kind === 'columnList' || top.kind === 'valuesList') {
                        pendingBreak = top.indent;
                    }
                } else if (selectList) {
                    pendingBreak = selectListIndent;
                } else if (setList) {
                    pendingBreak = blockDepth + 1;
                }
            } else if (tok.text === ';') {
                statementKind = '';
                startStatement = true;
                resetStatementFlags();
                pendingBreak = blockDepth;
            }
            continue;
        }

        if (!word) continue;

        if (word === 'SELECT' && topLevel) {
            selectList = true;
            selectListIndent = blockDepth + 1;
            pendingBreak = selectListIndent;
            setList = false;
            if (statementKind === 'insert') insertClauseSeen = true;
        } else if (word === 'FROM' || word === 'WHERE' || word === 'GROUP' || word === 'HAVING' || word === 'ORDER' || word === 'LIMIT' || word === 'UNION') {
            selectList = false;
            setList = false;
        } else if (word === 'SET' && topLevel && statementKind === 'update') {
            setList = true;
            pendingBreak = blockDepth + 1;
        } else if (word === 'VALUES' && topLevel && statementKind === 'insert') {
            insertClauseSeen = true;
            selectList = false;
            setList = false;
        } else if (word === 'JOIN') {
            sawJoin = true;
        } else if (word === 'THEN' && inIfHeader) {
            inIfHeader = false;
            blockDepth += 1;
            pendingBreak = blockDepth;
            startStatement = true;
            statementKind = '';
            resetStatementFlags();
        } else if (word === 'ELSE') {
            blockDepth += 1;
            pendingBreak = blockDepth;
            startStatement = true;
            statementKind = '';
            resetStatementFlags();
        } else if (word === 'BEGIN') {
            blockDepth += 1;
            pendingBreak = blockDepth;
            startStatement = true;
            statementKind = '';
            resetStatementFlags();
        }
    }
    flush();
    return lines.join('\n');
}
