-- Generated from model sql.crud (sqlCrudModel.ts); do not edit by hand.
CREATE PROCEDURE `_sql_crudMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 @_blongSqlState = RETURNED_SQLSTATE, @_blongErrno = MYSQL_ERRNO, @_blongError = MESSAGE_TEXT;
        ROLLBACK;
        SELECT
            '__error' AS resultSetName,
            JSON_OBJECT('operation', pOperation) AS details;
        SELECT
            'multiCrud.database' AS errorName,
            @_blongError AS errorMessage,
            JSON_OBJECT('sqlState', @_blongSqlState, 'mysqlErrno', @_blongErrno) AS errorDetails;
    END;
    START TRANSACTION;
    IF pOperation NOT IN ('get', 'add', 'edit') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'unsupported multi-crud operation';
    END IF;
    IF pOperation = 'add' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add requires crudId';
        END IF;
        INSERT INTO `sql_crud` (`crudId`,
            `crudName`,
            `crudNote`,
            `dueDate`,
            `active`)
        SELECT
            IF(`mainRow`.`has_crudId` = 1, FROM_BASE64(`mainRow`.`crudId`), NULL),
            IF(`mainRow`.`has_crudName` = 1, `mainRow`.`crudName`, NULL),
            IF(`mainRow`.`has_crudNote` = 1, `mainRow`.`crudNote`, NULL),
            IF(`mainRow`.`has_dueDate` = 1, `mainRow`.`dueDate`, NULL),
            IF(`mainRow`.`has_active` = 1, `mainRow`.`active`, NULL)
        FROM JSON_TABLE(pPayload, '$."crud"' COLUMNS (crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            crudName VARCHAR(100) PATH '$."crudName"' NULL ON EMPTY,
            has_crudName TINYINT EXISTS PATH '$."crudName"',
            crudNote VARCHAR(200) PATH '$."crudNote"' NULL ON EMPTY,
            has_crudNote TINYINT EXISTS PATH '$."crudNote"',
            dueDate VARCHAR(40) PATH '$."dueDate"' NULL ON EMPTY,
            has_dueDate TINYINT EXISTS PATH '$."dueDate"',
            active TINYINT PATH '$."active"' NULL ON EMPTY,
            has_active TINYINT EXISTS PATH '$."active"')) AS `mainRow`;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."crudLine"."added"[*]' COLUMNS (`crudLineId` VARCHAR(64) PATH '$."crudLineId"')) AS chk WHERE chk.`crudLineId` IS NULL
            OR chk.`crudLineId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added crudLine row needs crudLineId';
        END IF;
        INSERT INTO `sql_crudLine` (`crudLineId`,
            `crudId`,
            `lineName`,
            `lineQty`)
        SELECT
            IF(`crudLineAdded`.`has_crudLineId` = 1, FROM_BASE64(`crudLineAdded`.`crudLineId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"'))),
            IF(`crudLineAdded`.`has_lineName` = 1, `crudLineAdded`.`lineName`, NULL),
            IF(`crudLineAdded`.`has_lineQty` = 1, `crudLineAdded`.`lineQty`, NULL)
        FROM JSON_TABLE(pPayload, '$."crudLine"."added"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$."crudLineId"' NULL ON EMPTY,
            has_crudLineId TINYINT EXISTS PATH '$."crudLineId"',
            crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"',
            lineQty BIGINT PATH '$."lineQty"' NULL ON EMPTY,
            has_lineQty TINYINT EXISTS PATH '$."lineQty"')) AS `crudLineAdded`
        JOIN JSON_TABLE(pPayload, '$."crud"."crudId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."crudLine"."edited"[*]' COLUMNS (`crudLineId` VARCHAR(64) PATH '$."crudLineId"')) AS chk LEFT JOIN `sql_crudLine` AS d ON d.`crudLineId` = FROM_BASE64(chk.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"'))) WHERE chk.`crudLineId` IS NULL
                OR chk.`crudLineId` = ''
                    OR d.`crudLineId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited crudLine row needs crudLineId or does not belong to this crud';
        END IF;
        UPDATE `sql_crudLine` AS d
        JOIN JSON_TABLE(pPayload, '$."crudLine"."edited"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$."crudLineId"' NULL ON EMPTY,
            has_crudLineId TINYINT EXISTS PATH '$."crudLineId"',
            crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"',
            lineQty BIGINT PATH '$."lineQty"' NULL ON EMPTY,
            has_lineQty TINYINT EXISTS PATH '$."lineQty"')) AS `crudLineEdited`
            ON 1 = 1
        SET
            d.`lineName` = IF(`crudLineEdited`.`has_lineName` = 1, `crudLineEdited`.`lineName`, d.`lineName`),
            d.`lineQty` = IF(`crudLineEdited`.`has_lineQty` = 1, `crudLineEdited`.`lineQty`, d.`lineQty`)
        WHERE d.`crudLineId` = FROM_BASE64(crudLineEdited.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')));
        DELETE d
        FROM `sql_crudLine` AS d
        JOIN JSON_TABLE(pPayload, '$."crudLine"."deleted"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `crudLineDeleted`
            ON 1 = 1
        WHERE d.`crudLineId` = FROM_BASE64(crudLineDeleted.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')));
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires crudId';
        END IF;
        UPDATE `sql_crud` AS m
        JOIN JSON_TABLE(pPayload, '$."crud"' COLUMNS (crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            crudName VARCHAR(100) PATH '$."crudName"' NULL ON EMPTY,
            has_crudName TINYINT EXISTS PATH '$."crudName"',
            crudNote VARCHAR(200) PATH '$."crudNote"' NULL ON EMPTY,
            has_crudNote TINYINT EXISTS PATH '$."crudNote"',
            dueDate VARCHAR(40) PATH '$."dueDate"' NULL ON EMPTY,
            has_dueDate TINYINT EXISTS PATH '$."dueDate"',
            active TINYINT PATH '$."active"' NULL ON EMPTY,
            has_active TINYINT EXISTS PATH '$."active"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`crudName` = IF(`mainRow`.`has_crudName` = 1, `mainRow`.`crudName`, m.`crudName`),
            m.`crudNote` = IF(`mainRow`.`has_crudNote` = 1, `mainRow`.`crudNote`, m.`crudNote`),
            m.`dueDate` = IF(`mainRow`.`has_dueDate` = 1, `mainRow`.`dueDate`, m.`dueDate`),
            m.`active` = IF(`mainRow`.`has_active` = 1, `mainRow`.`active`, m.`active`)
        WHERE m.`crudId` = FROM_BASE64(mainRow.`crudId`);
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."crudLine"."added"[*]' COLUMNS (`crudLineId` VARCHAR(64) PATH '$."crudLineId"')) AS chk WHERE chk.`crudLineId` IS NULL
            OR chk.`crudLineId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added crudLine row needs crudLineId';
        END IF;
        INSERT INTO `sql_crudLine` (`crudLineId`,
            `crudId`,
            `lineName`,
            `lineQty`)
        SELECT
            IF(`crudLineAdded`.`has_crudLineId` = 1, FROM_BASE64(`crudLineAdded`.`crudLineId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"'))),
            IF(`crudLineAdded`.`has_lineName` = 1, `crudLineAdded`.`lineName`, NULL),
            IF(`crudLineAdded`.`has_lineQty` = 1, `crudLineAdded`.`lineQty`, NULL)
        FROM JSON_TABLE(pPayload, '$."crudLine"."added"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$."crudLineId"' NULL ON EMPTY,
            has_crudLineId TINYINT EXISTS PATH '$."crudLineId"',
            crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"',
            lineQty BIGINT PATH '$."lineQty"' NULL ON EMPTY,
            has_lineQty TINYINT EXISTS PATH '$."lineQty"')) AS `crudLineAdded`
        JOIN JSON_TABLE(pPayload, '$."crud"."crudId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."crudLine"."edited"[*]' COLUMNS (`crudLineId` VARCHAR(64) PATH '$."crudLineId"')) AS chk LEFT JOIN `sql_crudLine` AS d ON d.`crudLineId` = FROM_BASE64(chk.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"'))) WHERE chk.`crudLineId` IS NULL
                OR chk.`crudLineId` = ''
                    OR d.`crudLineId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited crudLine row needs crudLineId or does not belong to this crud';
        END IF;
        UPDATE `sql_crudLine` AS d
        JOIN JSON_TABLE(pPayload, '$."crudLine"."edited"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$."crudLineId"' NULL ON EMPTY,
            has_crudLineId TINYINT EXISTS PATH '$."crudLineId"',
            crudId VARCHAR(64) PATH '$."crudId"' NULL ON EMPTY,
            has_crudId TINYINT EXISTS PATH '$."crudId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"',
            lineQty BIGINT PATH '$."lineQty"' NULL ON EMPTY,
            has_lineQty TINYINT EXISTS PATH '$."lineQty"')) AS `crudLineEdited`
            ON 1 = 1
        SET
            d.`lineName` = IF(`crudLineEdited`.`has_lineName` = 1, `crudLineEdited`.`lineName`, d.`lineName`),
            d.`lineQty` = IF(`crudLineEdited`.`has_lineQty` = 1, `crudLineEdited`.`lineQty`, d.`lineQty`)
        WHERE d.`crudLineId` = FROM_BASE64(crudLineEdited.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')));
        DELETE d
        FROM `sql_crudLine` AS d
        JOIN JSON_TABLE(pPayload, '$."crudLine"."deleted"[*]' COLUMNS (crudLineId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `crudLineDeleted`
            ON 1 = 1
        WHERE d.`crudLineId` = FROM_BASE64(crudLineDeleted.`crudLineId`)
            AND d.`crudId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')));
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."crud"."crudId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires crudId';
        END IF;
    END IF;
    SELECT
        'crud' AS resultSetName,
        JSON_OBJECT('table', 'sql_crud', 'operation', pOperation) AS details;
    SELECT
        `m`.`crudId` AS `crudId`,
        `m`.`crudName` AS `crudName`,
        `m`.`crudNote` AS `crudNote`,
        `m`.`dueDate` AS `dueDate`,
        `m`.`active` AS `active`
    FROM `sql_crud` AS m
    JOIN JSON_TABLE(pPayload, '$."crud"."crudId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`crudId` = FROM_BASE64(`hostKey`.`keyValue`);
    SELECT
        'crudLine' AS resultSetName,
        JSON_OBJECT('table', 'sql_crudLine', 'operation', pOperation) AS details;
    SELECT
        `d`.`crudLineId` AS `crudLineId`,
        `d`.`crudId` AS `crudId`,
        `d`.`lineName` AS `lineName`,
        `d`.`lineQty` AS `lineQty`
    FROM `sql_crudLine` AS d
    JOIN JSON_TABLE(pPayload, '$."crud"."crudId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON d.`crudId` = FROM_BASE64(`hostKey`.`keyValue`)
    ORDER BY d.`crudLineId` ASC;
    COMMIT;
END