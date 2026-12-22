-- Generated from model sql.assign (sqlAssignModel.ts); do not edit by hand.
CREATE PROCEDURE `_sql_assignMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add requires assignId';
        END IF;
        CALL _core_resourceEnsure(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"'))), 'sql.assign', COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignName"')), ''), 'sql.assign.assignId'));
        INSERT INTO `sql_assign` (`assignId`,
            `assignName`)
        SELECT
            IF(`mainRow`.`has_assignId` = 1, FROM_BASE64(`mainRow`.`assignId`), NULL),
            IF(`mainRow`.`has_assignName` = 1, `mainRow`.`assignName`, NULL)
        FROM JSON_TABLE(pPayload, '$."assign"' COLUMNS (assignId VARCHAR(64) PATH '$."assignId"' NULL ON EMPTY,
            has_assignId TINYINT EXISTS PATH '$."assignId"',
            assignName VARCHAR(100) PATH '$."assignName"' NULL ON EMPTY,
            has_assignName TINYINT EXISTS PATH '$."assignName"')) AS `mainRow`;
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."target"') THEN
            SET @_coreTripleIds_0 = (SELECT COALESCE(JSON_ARRAYAGG(JSON_UNQUOTE(j.`idValue`)), JSON_ARRAY()) FROM JSON_TABLE(pPayload, '$."target"[*]' COLUMNS (idValue VARCHAR(64) PATH '$."docId"')) AS j );
            CALL _core_tripleSync(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"'))), 'hasTarget', @_coreTripleIds_0);
        END IF;
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires assignId';
        END IF;
        UPDATE `sql_assign` AS m
        JOIN JSON_TABLE(pPayload, '$."assign"' COLUMNS (assignId VARCHAR(64) PATH '$."assignId"' NULL ON EMPTY,
            has_assignId TINYINT EXISTS PATH '$."assignId"',
            assignName VARCHAR(100) PATH '$."assignName"' NULL ON EMPTY,
            has_assignName TINYINT EXISTS PATH '$."assignName"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`assignName` = IF(`mainRow`.`has_assignName` = 1, `mainRow`.`assignName`, m.`assignName`)
        WHERE m.`assignId` = FROM_BASE64(mainRow.`assignId`);
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."assign"."assignName"')
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignName"')), '') <> '' THEN
            CALL _core_resourceRename(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"'))), JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignName"')));
        END IF;
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."target"') THEN
            SET @_coreTripleIds_0 = (SELECT COALESCE(JSON_ARRAYAGG(JSON_UNQUOTE(j.`idValue`)), JSON_ARRAY()) FROM JSON_TABLE(pPayload, '$."target"[*]' COLUMNS (idValue VARCHAR(64) PATH '$."docId"')) AS j );
            CALL _core_tripleSync(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"'))), 'hasTarget', @_coreTripleIds_0);
        END IF;
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."assign"."assignId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires assignId';
        END IF;
    END IF;
    SELECT
        'assign' AS resultSetName,
        JSON_OBJECT('table', 'sql_assign', 'operation', pOperation) AS details;
    SELECT
        `m`.`assignId` AS `assignId`,
        `m`.`assignName` AS `assignName`
    FROM `sql_assign` AS m
    JOIN JSON_TABLE(pPayload, '$."assign"."assignId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`assignId` = FROM_BASE64(`hostKey`.`keyValue`);
    COMMIT;
END