-- Generated from model sport.entry (sportEntryModel.ts); do not edit by hand.
CREATE PROCEDURE `_sport_entryMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
        INSERT INTO `sport_entry` (`entryId`,
            `entryName`)
        SELECT
            IF(`mainRow`.`has_entryId` = 1, `mainRow`.`entryId`, NULL),
            IF(`mainRow`.`has_entryName` = 1, `mainRow`.`entryName`, NULL)
        FROM JSON_TABLE(pPayload, '$."entry"' COLUMNS (entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            entryName VARCHAR(100) PATH '$."entryName"' NULL ON EMPTY,
            has_entryName TINYINT EXISTS PATH '$."entryName"')) AS `mainRow`;
        SET @_blongHostKey = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) = '', LAST_INSERT_ID(), CAST(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) AS SIGNED));
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."entryLine"."added"[*]' COLUMNS (`entryLineId` VARCHAR(64) PATH '$."entryLineId"')) AS chk WHERE chk.`entryLineId` IS NULL
            OR chk.`entryLineId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added entryLine row needs entryLineId';
        END IF;
        INSERT INTO `sport_entryLine` (`entryLineId`,
            `entryId`,
            `lineName`)
        SELECT
            IF(`entryLineAdded`.`has_entryLineId` = 1, FROM_BASE64(`entryLineAdded`.`entryLineId`), NULL),
            @_blongHostKey,
            IF(`entryLineAdded`.`has_lineName` = 1, `entryLineAdded`.`lineName`, NULL)
        FROM JSON_TABLE(pPayload, '$."entryLine"."added"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$."entryLineId"' NULL ON EMPTY,
            has_entryLineId TINYINT EXISTS PATH '$."entryLineId"',
            entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"')) AS `entryLineAdded`;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."entryLine"."edited"[*]' COLUMNS (`entryLineId` VARCHAR(64) PATH '$."entryLineId"')) AS chk LEFT JOIN `sport_entryLine` AS d ON d.`entryLineId` = FROM_BASE64(chk.`entryLineId`)
            AND d.`entryId` = @_blongHostKey WHERE chk.`entryLineId` IS NULL
                OR chk.`entryLineId` = ''
                    OR d.`entryLineId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited entryLine row needs entryLineId or does not belong to this entry';
        END IF;
        UPDATE `sport_entryLine` AS d
        JOIN JSON_TABLE(pPayload, '$."entryLine"."edited"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$."entryLineId"' NULL ON EMPTY,
            has_entryLineId TINYINT EXISTS PATH '$."entryLineId"',
            entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"')) AS `entryLineEdited`
            ON 1 = 1
        SET
            d.`lineName` = IF(`entryLineEdited`.`has_lineName` = 1, `entryLineEdited`.`lineName`, d.`lineName`)
        WHERE d.`entryLineId` = FROM_BASE64(entryLineEdited.`entryLineId`)
            AND d.`entryId` = @_blongHostKey;
        DELETE d
        FROM `sport_entryLine` AS d
        JOIN JSON_TABLE(pPayload, '$."entryLine"."deleted"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `entryLineDeleted`
            ON 1 = 1
        WHERE d.`entryLineId` = FROM_BASE64(entryLineDeleted.`entryLineId`)
            AND d.`entryId` = @_blongHostKey;
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires entryId';
        END IF;
        SET @_blongHostKey = CAST(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) AS SIGNED);
        UPDATE `sport_entry` AS m
        JOIN JSON_TABLE(pPayload, '$."entry"' COLUMNS (entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            entryName VARCHAR(100) PATH '$."entryName"' NULL ON EMPTY,
            has_entryName TINYINT EXISTS PATH '$."entryName"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`entryName` = IF(`mainRow`.`has_entryName` = 1, `mainRow`.`entryName`, m.`entryName`)
        WHERE m.`entryId` = CAST(mainRow.`entryId` AS SIGNED);
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."entryLine"."added"[*]' COLUMNS (`entryLineId` VARCHAR(64) PATH '$."entryLineId"')) AS chk WHERE chk.`entryLineId` IS NULL
            OR chk.`entryLineId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added entryLine row needs entryLineId';
        END IF;
        INSERT INTO `sport_entryLine` (`entryLineId`,
            `entryId`,
            `lineName`)
        SELECT
            IF(`entryLineAdded`.`has_entryLineId` = 1, FROM_BASE64(`entryLineAdded`.`entryLineId`), NULL),
            @_blongHostKey,
            IF(`entryLineAdded`.`has_lineName` = 1, `entryLineAdded`.`lineName`, NULL)
        FROM JSON_TABLE(pPayload, '$."entryLine"."added"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$."entryLineId"' NULL ON EMPTY,
            has_entryLineId TINYINT EXISTS PATH '$."entryLineId"',
            entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"')) AS `entryLineAdded`;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."entryLine"."edited"[*]' COLUMNS (`entryLineId` VARCHAR(64) PATH '$."entryLineId"')) AS chk LEFT JOIN `sport_entryLine` AS d ON d.`entryLineId` = FROM_BASE64(chk.`entryLineId`)
            AND d.`entryId` = @_blongHostKey WHERE chk.`entryLineId` IS NULL
                OR chk.`entryLineId` = ''
                    OR d.`entryLineId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited entryLine row needs entryLineId or does not belong to this entry';
        END IF;
        UPDATE `sport_entryLine` AS d
        JOIN JSON_TABLE(pPayload, '$."entryLine"."edited"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$."entryLineId"' NULL ON EMPTY,
            has_entryLineId TINYINT EXISTS PATH '$."entryLineId"',
            entryId BIGINT PATH '$."entryId"' NULL ON EMPTY,
            has_entryId TINYINT EXISTS PATH '$."entryId"',
            lineName VARCHAR(100) PATH '$."lineName"' NULL ON EMPTY,
            has_lineName TINYINT EXISTS PATH '$."lineName"')) AS `entryLineEdited`
            ON 1 = 1
        SET
            d.`lineName` = IF(`entryLineEdited`.`has_lineName` = 1, `entryLineEdited`.`lineName`, d.`lineName`)
        WHERE d.`entryLineId` = FROM_BASE64(entryLineEdited.`entryLineId`)
            AND d.`entryId` = @_blongHostKey;
        DELETE d
        FROM `sport_entryLine` AS d
        JOIN JSON_TABLE(pPayload, '$."entryLine"."deleted"[*]' COLUMNS (entryLineId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `entryLineDeleted`
            ON 1 = 1
        WHERE d.`entryLineId` = FROM_BASE64(entryLineDeleted.`entryLineId`)
            AND d.`entryId` = @_blongHostKey;
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires entryId';
        END IF;
        SET @_blongHostKey = CAST(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."entry"."entryId"')) AS SIGNED);
    END IF;
    SELECT
        'entry' AS resultSetName,
        JSON_OBJECT('table', 'sport_entry', 'operation', pOperation) AS details;
    SELECT
        `m`.`entryId` AS `entryId`,
        `m`.`entryName` AS `entryName`
    FROM `sport_entry` AS m
    WHERE m.`entryId` = @_blongHostKey;
    SELECT
        'entryLine' AS resultSetName,
        JSON_OBJECT('table', 'sport_entryLine', 'operation', pOperation) AS details;
    SELECT
        `d`.`entryLineId` AS `entryLineId`,
        `d`.`entryId` AS `entryId`,
        `d`.`lineName` AS `lineName`
    FROM `sport_entryLine` AS d
    WHERE d.`entryId` = @_blongHostKey
    ORDER BY d.`entryLineId` ASC;
    COMMIT;
END
