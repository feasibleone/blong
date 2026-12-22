-- Generated from model sport.athlete (sportAthleteModel.ts); do not edit by hand.
CREATE PROCEDURE `_sport_athleteMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add requires athleteId';
        END IF;
        INSERT INTO `sport_athlete` (`athleteId`,
            `athleteStatus`,
            `careerStartDate`,
            `athleteNote`)
        SELECT
            IF(`mainRow`.`has_athleteId` = 1, FROM_BASE64(`mainRow`.`athleteId`), NULL),
            IF(`mainRow`.`has_athleteStatus` = 1, `mainRow`.`athleteStatus`, NULL),
            IF(`mainRow`.`has_careerStartDate` = 1, `mainRow`.`careerStartDate`, NULL),
            IF(`mainRow`.`has_athleteNote` = 1, `mainRow`.`athleteNote`, NULL)
        FROM JSON_TABLE(pPayload, '$."athlete"' COLUMNS (athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            athleteStatus VARCHAR(20) PATH '$."athleteStatus"' NULL ON EMPTY,
            has_athleteStatus TINYINT EXISTS PATH '$."athleteStatus"',
            careerStartDate VARCHAR(40) PATH '$."careerStartDate"' NULL ON EMPTY,
            has_careerStartDate TINYINT EXISTS PATH '$."careerStartDate"',
            athleteNote TEXT PATH '$."athleteNote"' NULL ON EMPTY,
            has_athleteNote TINYINT EXISTS PATH '$."athleteNote"')) AS `mainRow`;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk WHERE chk.`participationId` IS NULL
            OR chk.`participationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added participation row needs participationId';
        END IF;
        INSERT INTO `sport_participation` (`participationId`,
            `athleteId`,
            `note`)
        SELECT
            IF(`participationAdded`.`has_participationId` = 1, FROM_BASE64(`participationAdded`.`participationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`participationAdded`.`has_note` = 1, `participationAdded`.`note`, NULL)
        FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `participationAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."edited"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk LEFT JOIN `sport_participation` AS d ON d.`participationId` = FROM_BASE64(chk.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`participationId` IS NULL
                OR chk.`participationId` = ''
                    OR d.`participationId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited participation row needs participationId or does not belong to this athlete';
        END IF;
        UPDATE `sport_participation` AS d
        JOIN JSON_TABLE(pPayload, '$."participation"."edited"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `participationEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`participationEdited`.`has_note` = 1, `participationEdited`.`note`, d.`note`)
        WHERE d.`participationId` = FROM_BASE64(participationEdited.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_participation` AS d
        JOIN JSON_TABLE(pPayload, '$."participation"."deleted"[*]' COLUMNS (participationId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `participationDeleted`
            ON 1 = 1
        WHERE d.`participationId` = FROM_BASE64(participationDeleted.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (`campaignId` VARCHAR(64) PATH '$."campaignId"')) AS chk WHERE chk.`campaignId` IS NULL
            OR chk.`campaignId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added campaign row needs campaignId';
        END IF;
        INSERT INTO `sport_campaign` (`campaignId`,
            `athleteId`,
            `note`,
            `olympicStatus`,
            `programmeParticipation`,
            `ratingDate`)
        SELECT
            IF(`campaignAdded`.`has_campaignId` = 1, FROM_BASE64(`campaignAdded`.`campaignId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`campaignAdded`.`has_note` = 1, `campaignAdded`.`note`, NULL),
            IF(`campaignAdded`.`has_olympicStatus` = 1, `campaignAdded`.`olympicStatus`, NULL),
            IF(`campaignAdded`.`has_programmeParticipation` = 1, `campaignAdded`.`programmeParticipation`, NULL),
            IF(`campaignAdded`.`has_ratingDate` = 1, `campaignAdded`.`ratingDate`, NULL)
        FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"')) AS `campaignAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."campaign"."edited"[*]' COLUMNS (`campaignId` VARCHAR(64) PATH '$."campaignId"')) AS chk LEFT JOIN `sport_campaign` AS d ON d.`campaignId` = FROM_BASE64(chk.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`campaignId` IS NULL
                OR chk.`campaignId` = ''
                    OR d.`campaignId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited campaign row needs campaignId or does not belong to this athlete';
        END IF;
        UPDATE `sport_campaign` AS d
        JOIN JSON_TABLE(pPayload, '$."campaign"."edited"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"')) AS `campaignEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`campaignEdited`.`has_note` = 1, `campaignEdited`.`note`, d.`note`),
            d.`olympicStatus` = IF(`campaignEdited`.`has_olympicStatus` = 1, `campaignEdited`.`olympicStatus`, d.`olympicStatus`),
            d.`programmeParticipation` = IF(`campaignEdited`.`has_programmeParticipation` = 1, `campaignEdited`.`programmeParticipation`, d.`programmeParticipation`),
            d.`ratingDate` = IF(`campaignEdited`.`has_ratingDate` = 1, `campaignEdited`.`ratingDate`, d.`ratingDate`)
        WHERE d.`campaignId` = FROM_BASE64(campaignEdited.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_campaign` AS d
        JOIN JSON_TABLE(pPayload, '$."campaign"."deleted"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `campaignDeleted`
            ON 1 = 1
        WHERE d.`campaignId` = FROM_BASE64(campaignDeleted.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (`qualificationId` VARCHAR(64) PATH '$."qualificationId"')) AS chk WHERE chk.`qualificationId` IS NULL
            OR chk.`qualificationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added qualification row needs qualificationId';
        END IF;
        INSERT INTO `sport_qualification` (`qualificationId`,
            `athleteId`,
            `note`)
        SELECT
            IF(`qualificationAdded`.`has_qualificationId` = 1, FROM_BASE64(`qualificationAdded`.`qualificationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`qualificationAdded`.`has_note` = 1, `qualificationAdded`.`note`, NULL)
        FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `qualificationAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."qualification"."edited"[*]' COLUMNS (`qualificationId` VARCHAR(64) PATH '$."qualificationId"')) AS chk LEFT JOIN `sport_qualification` AS d ON d.`qualificationId` = FROM_BASE64(chk.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`qualificationId` IS NULL
                OR chk.`qualificationId` = ''
                    OR d.`qualificationId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited qualification row needs qualificationId or does not belong to this athlete';
        END IF;
        UPDATE `sport_qualification` AS d
        JOIN JSON_TABLE(pPayload, '$."qualification"."edited"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `qualificationEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`qualificationEdited`.`has_note` = 1, `qualificationEdited`.`note`, d.`note`)
        WHERE d.`qualificationId` = FROM_BASE64(qualificationEdited.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_qualification` AS d
        JOIN JSON_TABLE(pPayload, '$."qualification"."deleted"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `qualificationDeleted`
            ON 1 = 1
        WHERE d.`qualificationId` = FROM_BASE64(qualificationDeleted.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
    ELSEIF pOperation = 'edit' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edit requires athleteId';
        END IF;
        UPDATE `sport_athlete` AS m
        JOIN JSON_TABLE(pPayload, '$."athlete"' COLUMNS (athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            athleteStatus VARCHAR(20) PATH '$."athleteStatus"' NULL ON EMPTY,
            has_athleteStatus TINYINT EXISTS PATH '$."athleteStatus"',
            careerStartDate VARCHAR(40) PATH '$."careerStartDate"' NULL ON EMPTY,
            has_careerStartDate TINYINT EXISTS PATH '$."careerStartDate"',
            athleteNote TEXT PATH '$."athleteNote"' NULL ON EMPTY,
            has_athleteNote TINYINT EXISTS PATH '$."athleteNote"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`athleteStatus` = IF(`mainRow`.`has_athleteStatus` = 1, `mainRow`.`athleteStatus`, m.`athleteStatus`),
            m.`careerStartDate` = IF(`mainRow`.`has_careerStartDate` = 1, `mainRow`.`careerStartDate`, m.`careerStartDate`),
            m.`athleteNote` = IF(`mainRow`.`has_athleteNote` = 1, `mainRow`.`athleteNote`, m.`athleteNote`)
        WHERE m.`athleteId` = FROM_BASE64(mainRow.`athleteId`);
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk WHERE chk.`participationId` IS NULL
            OR chk.`participationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added participation row needs participationId';
        END IF;
        INSERT INTO `sport_participation` (`participationId`,
            `athleteId`,
            `note`)
        SELECT
            IF(`participationAdded`.`has_participationId` = 1, FROM_BASE64(`participationAdded`.`participationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`participationAdded`.`has_note` = 1, `participationAdded`.`note`, NULL)
        FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `participationAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."edited"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk LEFT JOIN `sport_participation` AS d ON d.`participationId` = FROM_BASE64(chk.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`participationId` IS NULL
                OR chk.`participationId` = ''
                    OR d.`participationId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited participation row needs participationId or does not belong to this athlete';
        END IF;
        UPDATE `sport_participation` AS d
        JOIN JSON_TABLE(pPayload, '$."participation"."edited"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `participationEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`participationEdited`.`has_note` = 1, `participationEdited`.`note`, d.`note`)
        WHERE d.`participationId` = FROM_BASE64(participationEdited.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_participation` AS d
        JOIN JSON_TABLE(pPayload, '$."participation"."deleted"[*]' COLUMNS (participationId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `participationDeleted`
            ON 1 = 1
        WHERE d.`participationId` = FROM_BASE64(participationDeleted.`participationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (`campaignId` VARCHAR(64) PATH '$."campaignId"')) AS chk WHERE chk.`campaignId` IS NULL
            OR chk.`campaignId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added campaign row needs campaignId';
        END IF;
        INSERT INTO `sport_campaign` (`campaignId`,
            `athleteId`,
            `note`,
            `olympicStatus`,
            `programmeParticipation`,
            `ratingDate`)
        SELECT
            IF(`campaignAdded`.`has_campaignId` = 1, FROM_BASE64(`campaignAdded`.`campaignId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`campaignAdded`.`has_note` = 1, `campaignAdded`.`note`, NULL),
            IF(`campaignAdded`.`has_olympicStatus` = 1, `campaignAdded`.`olympicStatus`, NULL),
            IF(`campaignAdded`.`has_programmeParticipation` = 1, `campaignAdded`.`programmeParticipation`, NULL),
            IF(`campaignAdded`.`has_ratingDate` = 1, `campaignAdded`.`ratingDate`, NULL)
        FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"')) AS `campaignAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."campaign"."edited"[*]' COLUMNS (`campaignId` VARCHAR(64) PATH '$."campaignId"')) AS chk LEFT JOIN `sport_campaign` AS d ON d.`campaignId` = FROM_BASE64(chk.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`campaignId` IS NULL
                OR chk.`campaignId` = ''
                    OR d.`campaignId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited campaign row needs campaignId or does not belong to this athlete';
        END IF;
        UPDATE `sport_campaign` AS d
        JOIN JSON_TABLE(pPayload, '$."campaign"."edited"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"')) AS `campaignEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`campaignEdited`.`has_note` = 1, `campaignEdited`.`note`, d.`note`),
            d.`olympicStatus` = IF(`campaignEdited`.`has_olympicStatus` = 1, `campaignEdited`.`olympicStatus`, d.`olympicStatus`),
            d.`programmeParticipation` = IF(`campaignEdited`.`has_programmeParticipation` = 1, `campaignEdited`.`programmeParticipation`, d.`programmeParticipation`),
            d.`ratingDate` = IF(`campaignEdited`.`has_ratingDate` = 1, `campaignEdited`.`ratingDate`, d.`ratingDate`)
        WHERE d.`campaignId` = FROM_BASE64(campaignEdited.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_campaign` AS d
        JOIN JSON_TABLE(pPayload, '$."campaign"."deleted"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `campaignDeleted`
            ON 1 = 1
        WHERE d.`campaignId` = FROM_BASE64(campaignDeleted.`campaignId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (`qualificationId` VARCHAR(64) PATH '$."qualificationId"')) AS chk WHERE chk.`qualificationId` IS NULL
            OR chk.`qualificationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added qualification row needs qualificationId';
        END IF;
        INSERT INTO `sport_qualification` (`qualificationId`,
            `athleteId`,
            `note`)
        SELECT
            IF(`qualificationAdded`.`has_qualificationId` = 1, FROM_BASE64(`qualificationAdded`.`qualificationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`qualificationAdded`.`has_note` = 1, `qualificationAdded`.`note`, NULL)
        FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `qualificationAdded`
        JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
            ON 1 = 1;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."qualification"."edited"[*]' COLUMNS (`qualificationId` VARCHAR(64) PATH '$."qualificationId"')) AS chk LEFT JOIN `sport_qualification` AS d ON d.`qualificationId` = FROM_BASE64(chk.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))) WHERE chk.`qualificationId` IS NULL
                OR chk.`qualificationId` = ''
                    OR d.`qualificationId` IS NULL) THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'edited qualification row needs qualificationId or does not belong to this athlete';
        END IF;
        UPDATE `sport_qualification` AS d
        JOIN JSON_TABLE(pPayload, '$."qualification"."edited"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            note VARCHAR(100) PATH '$."note"' NULL ON EMPTY,
            has_note TINYINT EXISTS PATH '$."note"')) AS `qualificationEdited`
            ON 1 = 1
        SET
            d.`note` = IF(`qualificationEdited`.`has_note` = 1, `qualificationEdited`.`note`, d.`note`)
        WHERE d.`qualificationId` = FROM_BASE64(qualificationEdited.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
        DELETE d
        FROM `sport_qualification` AS d
        JOIN JSON_TABLE(pPayload, '$."qualification"."deleted"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `qualificationDeleted`
            ON 1 = 1
        WHERE d.`qualificationId` = FROM_BASE64(qualificationDeleted.`qualificationId`)
            AND d.`athleteId` = FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')));
    ELSEIF pOperation = 'get' THEN
        IF JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) IS NULL
            OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"')) = '' THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'get requires athleteId';
        END IF;
    END IF;
    SELECT
        'athlete' AS resultSetName,
        JSON_OBJECT('table', 'sport_athlete', 'operation', pOperation) AS details;
    SELECT
        `m`.`athleteId` AS `athleteId`,
        `m`.`athleteStatus` AS `athleteStatus`,
        `m`.`careerStartDate` AS `careerStartDate`,
        `m`.`athleteNote` AS `athleteNote`
    FROM `sport_athlete` AS m
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`);
    SELECT
        'participation' AS resultSetName,
        JSON_OBJECT('table', 'sport_participation', 'operation', pOperation) AS details;
    SELECT
        `d`.`participationId` AS `participationId`,
        `d`.`athleteId` AS `athleteId`,
        `d`.`note` AS `note`
    FROM `sport_participation` AS d
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON d.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`)
    ORDER BY d.`participationId` ASC;
    SELECT
        'campaign' AS resultSetName,
        JSON_OBJECT('table', 'sport_campaign', 'operation', pOperation) AS details;
    SELECT
        `d`.`campaignId` AS `campaignId`,
        `d`.`athleteId` AS `athleteId`,
        `d`.`note` AS `note`,
        `d`.`olympicStatus` AS `olympicStatus`,
        `d`.`programmeParticipation` AS `programmeParticipation`,
        `d`.`ratingDate` AS `ratingDate`
    FROM `sport_campaign` AS d
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON d.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`)
    ORDER BY d.`campaignId` ASC;
    SELECT
        'qualification' AS resultSetName,
        JSON_OBJECT('table', 'sport_qualification', 'operation', pOperation) AS details;
    SELECT
        `d`.`qualificationId` AS `qualificationId`,
        `d`.`athleteId` AS `athleteId`,
        `d`.`note` AS `note`
    FROM `sport_qualification` AS d
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON d.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`)
    ORDER BY d.`qualificationId` ASC;
    COMMIT;
END
