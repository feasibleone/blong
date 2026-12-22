-- Generated from model sql.doc (sqlDocModel.ts); do not edit by hand.
CREATE PROCEDURE `_sql_docMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add requires docId';
        END IF;
        CALL _core_resourceEnsure(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"'))), 'sql.doc', COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docName"')), ''), 'sql.doc.docId'));
        INSERT INTO `sql_doc` (`docId`,
            `docName`,
            `docNote`)
        SELECT
            IF(`mainRow`.`has_docId` = 1, FROM_BASE64(`mainRow`.`docId`), NULL),
            IF(`mainRow`.`has_docName` = 1, `mainRow`.`docName`, NULL),
            IF(`mainRow`.`has_docNote` = 1, `mainRow`.`docNote`, NULL)
        FROM JSON_TABLE(pPayload, '$."doc"' COLUMNS (docId VARCHAR(64) PATH '$."docId"' NULL ON EMPTY,
            has_docId TINYINT EXISTS PATH '$."docId"',
            docName VARCHAR(100) PATH '$."docName"' NULL ON EMPTY,
            has_docName TINYINT EXISTS PATH '$."docName"',
            docNote VARCHAR(200) PATH '$."docNote"' NULL ON EMPTY,
            has_docNote TINYINT EXISTS PATH '$."docNote"')) AS `mainRow`;
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires docId';
        END IF;
        UPDATE `sql_doc` AS m
        JOIN JSON_TABLE(pPayload, '$."doc"' COLUMNS (docId VARCHAR(64) PATH '$."docId"' NULL ON EMPTY,
            has_docId TINYINT EXISTS PATH '$."docId"',
            docName VARCHAR(100) PATH '$."docName"' NULL ON EMPTY,
            has_docName TINYINT EXISTS PATH '$."docName"',
            docNote VARCHAR(200) PATH '$."docNote"' NULL ON EMPTY,
            has_docNote TINYINT EXISTS PATH '$."docNote"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`docName` = IF(`mainRow`.`has_docName` = 1, `mainRow`.`docName`, m.`docName`),
            m.`docNote` = IF(`mainRow`.`has_docNote` = 1, `mainRow`.`docNote`, m.`docNote`)
        WHERE m.`docId` = FROM_BASE64(mainRow.`docId`);
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."doc"."docName"')
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docName"')), '') <> '' THEN
            CALL _core_resourceRename(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"'))), JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docName"')));
        END IF;
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."doc"."docId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires docId';
        END IF;
    END IF;
    SELECT
        'doc' AS resultSetName,
        JSON_OBJECT('table', 'sql_doc', 'operation', pOperation) AS details;
    SELECT
        `m`.`docId` AS `docId`,
        `m`.`docName` AS `docName`,
        `m`.`docNote` AS `docNote`
    FROM `sql_doc` AS m
    JOIN JSON_TABLE(pPayload, '$."doc"."docId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`docId` = FROM_BASE64(`hostKey`.`keyValue`);
    COMMIT;
END