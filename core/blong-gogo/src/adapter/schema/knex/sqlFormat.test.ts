/**
 * Unit tests for the literal-safe SQL scanner and statement formatter
 * (`sqlFormat.ts`).
 */
import {test} from 'tap';

import {formatSqlFragment} from './sqlFormat.ts';
import {normalizeSQL} from './utils.ts';

test('formatSqlFragment leaves literals, identifiers and comments byte-identical', t => {
    const cases: Array<[string, string]> = [
        ["select 'Rock and Roll' as note", "'Rock and Roll'"],
        [
            `select json_extract(pPayload, '$."athlete"."athleteId"') as athleteId`,
            `'$."athlete"."athleteId"'`,
        ],
        ["select '' as emptyValue, 'it\\'s' as escapedValue", "'it\\'s'"],
        ["select 'a''b' as doubledQuote", "'a''b'"],
        ['select `and` from `select` where `where` = 1', '`and`'],
        ["select N'Rock' as nValue, X'abcd' as xValue", "N'Rock'"],
        ["select B'0101' as bValue, _utf8mb4'Text' as charsetValue", "B'0101'"],
        ["select _utf8mb4'Text' as charsetValue", "_utf8mb4'Text'"],
        ["select '-- not a comment' as note", "'-- not a comment'"],
        ['/* keep this comment */ select 1', '/* keep this comment */'],
    ];
    for (const [sql, literal] of cases) {
        const formatted = formatSqlFragment(sql);
        t.ok(formatted.includes(literal), `keeps ${literal}`);
        t.ok(normalizeSQL(formatted).includes(normalizeSQL(literal)), `normalizes ${literal}`);
    }
    const commented = formatSqlFragment('select 1 -- trailing note');
    t.ok(commented.includes('-- trailing note'), 'line comment text is preserved');
    t.end();
});

test('formatSqlFragment uppercases keywords and indents clauses and lists', t => {
    const formatted = formatSqlFragment(
        "select `a`, `b` from `t` where `x` = 1 and `y` = 2",
    );
    t.equal(
        formatted,
        [
            'SELECT',
            '    `a`,',
            '    `b`',
            'FROM `t`',
            'WHERE `x` = 1',
            '    AND `y` = 2',
        ].join('\n'),
    );
    t.end();
});

test('formatSqlFragment lays out control blocks and JSON_TABLE columns', t => {
    const formatted = formatSqlFragment(
        "IF pOperation = 'add' THEN INSERT INTO `t` (`id`, `name`) SELECT IF(`row`.`has_id` = 1, `row`.`id`, NULL) FROM JSON_TABLE(pPayload, '$.\"item\"' COLUMNS (id VARCHAR(64) PATH '$.\"id\"' NULL ON EMPTY, has_id TINYINT EXISTS PATH '$.\"id\"')) AS `row`; ELSEIF pOperation = 'get' THEN SET @id = 1; END IF",
    );
    t.equal(
        formatted,
        [
            "IF pOperation = 'add' THEN",
            '    INSERT INTO `t` (`id`,',
            '        `name`)',
            '    SELECT',
            '        IF(`row`.`has_id` = 1, `row`.`id`, NULL)',
            '    FROM JSON_TABLE(pPayload, \'$."item"\' COLUMNS (id VARCHAR(64) PATH \'$."id"\' NULL ON EMPTY,',
            "        has_id TINYINT EXISTS PATH '$.\"id\"')) AS `row`;",
            "ELSEIF pOperation = 'get' THEN",
            '    SET @id = 1;',
            'END IF',
        ].join('\n'),
    );
    t.end();
});

test('formatSqlFragment is idempotent and preserves normalizeSQL', t => {
    const statements = [
        "insert into `demo_item` (`itemId`, `itemName`) values (X'abcd', 'a''b');",
        "select `itemId`, `itemName` from `demo_item` where itemId = FROM_BASE64('abcd');",
        "IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$.\"item\".\"added\"[*]' COLUMNS (`id` VARCHAR(64) PATH '$.\"id\"')) AS chk WHERE chk.`id` IS NULL OR chk.`id` = '') THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added item row needs id'; END IF;",
        "update `t` set `a` = IF(`r`.`has_a` = 1, `r`.`a`, `t`.`a`), `b` = CURRENT_TIMESTAMP where `id` = 1;",
        "delete d from `t` as d join JSON_TABLE(pPayload, '$.\"item\"[*]' COLUMNS (id VARCHAR(64) PATH '$')) AS `r` on 1 = 1 where d.`id` = FROM_BASE64(r.`id`);",
    ];
    for (const sql of statements) {
        const formatted = formatSqlFragment(sql);
        t.equal(formatSqlFragment(formatted), formatted, `idempotent: ${sql.slice(0, 30)}`);
        t.equal(
            normalizeSQL(formatted),
            normalizeSQL(sql),
            `normalizeSQL preserved: ${sql.slice(0, 30)}`,
        );
    }
    t.end();
});
