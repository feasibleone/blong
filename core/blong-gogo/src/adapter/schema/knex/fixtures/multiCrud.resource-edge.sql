-- Generated from model sport.team; do not edit by hand.
CREATE PROCEDURE `_sport_teamMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add requires teamId';
        END IF;
        CALL _core_resourceEnsure(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"'))), 'sport.team', COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamName"')), ''), 'sport.team.teamId'));
        INSERT INTO `sport_team` (`teamId`,
            `teamName`)
        SELECT
            IF(`mainRow`.`has_teamId` = 1, FROM_BASE64(`mainRow`.`teamId`), NULL),
            IF(`mainRow`.`has_teamName` = 1, `mainRow`.`teamName`, NULL)
        FROM JSON_TABLE(pPayload, '$."team"' COLUMNS (teamId VARCHAR(64) PATH '$."teamId"' NULL ON EMPTY,
            has_teamId TINYINT EXISTS PATH '$."teamId"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"')) AS `mainRow`;
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."member"') THEN
            SET @_coreTripleIds_0 = (SELECT COALESCE(JSON_ARRAYAGG(JSON_UNQUOTE(j.`idValue`)), JSON_ARRAY()) FROM JSON_TABLE(pPayload, '$."member"[*]' COLUMNS (idValue VARCHAR(64) PATH '$."memberId"',
                grantedValue VARCHAR(16) PATH '$."granted"')) AS j WHERE LOWER(COALESCE(j.`grantedValue`, 'true')) NOT IN ('false', '0'));
            CALL _core_tripleSync(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"'))), 'hasMember', @_coreTripleIds_0);
        END IF;
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires teamId';
        END IF;
        UPDATE `sport_team` AS m
        JOIN JSON_TABLE(pPayload, '$."team"' COLUMNS (teamId VARCHAR(64) PATH '$."teamId"' NULL ON EMPTY,
            has_teamId TINYINT EXISTS PATH '$."teamId"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`teamName` = IF(`mainRow`.`has_teamName` = 1, `mainRow`.`teamName`, m.`teamName`)
        WHERE m.`teamId` = FROM_BASE64(mainRow.`teamId`);
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."team"."teamName"')
            AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamName"')), '') <> '' THEN
            CALL _core_resourceRename(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"'))), JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamName"')));
        END IF;
        IF JSON_CONTAINS_PATH(pPayload, 'one', '$."member"') THEN
            SET @_coreTripleIds_0 = (SELECT COALESCE(JSON_ARRAYAGG(JSON_UNQUOTE(j.`idValue`)), JSON_ARRAY()) FROM JSON_TABLE(pPayload, '$."member"[*]' COLUMNS (idValue VARCHAR(64) PATH '$."memberId"',
                grantedValue VARCHAR(16) PATH '$."granted"')) AS j WHERE LOWER(COALESCE(j.`grantedValue`, 'true')) NOT IN ('false', '0'));
            CALL _core_tripleSync(FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"'))), 'hasMember', @_coreTripleIds_0);
        END IF;
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."team"."teamId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires teamId';
        END IF;
    END IF;
    SELECT
        'team' AS resultSetName,
        JSON_OBJECT('table', 'sport_team', 'operation', pOperation) AS details;
    SELECT
        `m`.`teamId` AS `teamId`,
        `m`.`teamName` AS `teamName`
    FROM `sport_team` AS m
    JOIN JSON_TABLE(pPayload, '$."team"."teamId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`teamId` = FROM_BASE64(`hostKey`.`keyValue`);
    COMMIT;
END
