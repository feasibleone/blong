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
            `careerEndDate`,
            `primarySportId`,
            `primaryDisciplineId`,
            `currentFederationId`,
            `currentClubId`,
            `athleteNote`,
            `athleteCreatedAt`,
            `athleteCreatedBy`,
            `athleteUpdatedAt`,
            `athleteUpdatedBy`)
        SELECT
            IF(`mainRow`.`has_athleteId` = 1, FROM_BASE64(`mainRow`.`athleteId`), NULL),
            IF(`mainRow`.`has_athleteStatus` = 1, `mainRow`.`athleteStatus`, NULL),
            IF(`mainRow`.`has_careerStartDate` = 1, `mainRow`.`careerStartDate`, NULL),
            IF(`mainRow`.`has_careerEndDate` = 1, `mainRow`.`careerEndDate`, NULL),
            IF(`mainRow`.`has_primarySportId` = 1, FROM_BASE64(`mainRow`.`primarySportId`), NULL),
            IF(`mainRow`.`has_primaryDisciplineId` = 1, FROM_BASE64(`mainRow`.`primaryDisciplineId`), NULL),
            IF(`mainRow`.`has_currentFederationId` = 1, FROM_BASE64(`mainRow`.`currentFederationId`), NULL),
            IF(`mainRow`.`has_currentClubId` = 1, FROM_BASE64(`mainRow`.`currentClubId`), NULL),
            IF(`mainRow`.`has_athleteNote` = 1, `mainRow`.`athleteNote`, NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."athlete"' COLUMNS (athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            athleteStatus VARCHAR(20) PATH '$."athleteStatus"' NULL ON EMPTY,
            has_athleteStatus TINYINT EXISTS PATH '$."athleteStatus"',
            careerStartDate VARCHAR(40) PATH '$."careerStartDate"' NULL ON EMPTY,
            has_careerStartDate TINYINT EXISTS PATH '$."careerStartDate"',
            careerEndDate VARCHAR(40) PATH '$."careerEndDate"' NULL ON EMPTY,
            has_careerEndDate TINYINT EXISTS PATH '$."careerEndDate"',
            primarySportId VARCHAR(64) PATH '$."primarySportId"' NULL ON EMPTY,
            has_primarySportId TINYINT EXISTS PATH '$."primarySportId"',
            primaryDisciplineId VARCHAR(64) PATH '$."primaryDisciplineId"' NULL ON EMPTY,
            has_primaryDisciplineId TINYINT EXISTS PATH '$."primaryDisciplineId"',
            currentFederationId VARCHAR(64) PATH '$."currentFederationId"' NULL ON EMPTY,
            has_currentFederationId TINYINT EXISTS PATH '$."currentFederationId"',
            currentClubId VARCHAR(64) PATH '$."currentClubId"' NULL ON EMPTY,
            has_currentClubId TINYINT EXISTS PATH '$."currentClubId"',
            athleteNote TEXT PATH '$."athleteNote"' NULL ON EMPTY,
            has_athleteNote TINYINT EXISTS PATH '$."athleteNote"',
            athleteCreatedAt VARCHAR(40) PATH '$."athleteCreatedAt"' NULL ON EMPTY,
            has_athleteCreatedAt TINYINT EXISTS PATH '$."athleteCreatedAt"',
            athleteCreatedBy VARCHAR(64) PATH '$."athleteCreatedBy"' NULL ON EMPTY,
            has_athleteCreatedBy TINYINT EXISTS PATH '$."athleteCreatedBy"',
            athleteUpdatedAt VARCHAR(40) PATH '$."athleteUpdatedAt"' NULL ON EMPTY,
            has_athleteUpdatedAt TINYINT EXISTS PATH '$."athleteUpdatedAt"',
            athleteUpdatedBy VARCHAR(64) PATH '$."athleteUpdatedBy"' NULL ON EMPTY,
            has_athleteUpdatedBy TINYINT EXISTS PATH '$."athleteUpdatedBy"')) AS `mainRow`;
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk WHERE chk.`participationId` IS NULL
            OR chk.`participationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added participation row needs participationId';
        END IF;
        INSERT INTO `sport_participation` (`participationId`,
            `editionId`,
            `athleteId`,
            `sportId`,
            `disciplineId`,
            `participationFormat`,
            `participationStatus`,
            `teamName`,
            `partnerName`,
            `participationNote`,
            `participationCreatedAt`,
            `participationCreatedBy`,
            `participationUpdatedAt`,
            `participationUpdatedBy`)
        SELECT
            IF(`participationAdded`.`has_participationId` = 1, FROM_BASE64(`participationAdded`.`participationId`), NULL),
            IF(`participationAdded`.`has_editionId` = 1, FROM_BASE64(`participationAdded`.`editionId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`participationAdded`.`has_sportId` = 1, FROM_BASE64(`participationAdded`.`sportId`), NULL),
            IF(`participationAdded`.`has_disciplineId` = 1, FROM_BASE64(`participationAdded`.`disciplineId`), NULL),
            IF(`participationAdded`.`has_participationFormat` = 1, `participationAdded`.`participationFormat`, NULL),
            IF(`participationAdded`.`has_participationStatus` = 1, `participationAdded`.`participationStatus`, NULL),
            IF(`participationAdded`.`has_teamName` = 1, `participationAdded`.`teamName`, NULL),
            IF(`participationAdded`.`has_partnerName` = 1, `participationAdded`.`partnerName`, NULL),
            IF(`participationAdded`.`has_participationNote` = 1, `participationAdded`.`participationNote`, NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            participationFormat VARCHAR(20) PATH '$."participationFormat"' NULL ON EMPTY,
            has_participationFormat TINYINT EXISTS PATH '$."participationFormat"',
            participationStatus VARCHAR(20) PATH '$."participationStatus"' NULL ON EMPTY,
            has_participationStatus TINYINT EXISTS PATH '$."participationStatus"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"',
            partnerName VARCHAR(100) PATH '$."partnerName"' NULL ON EMPTY,
            has_partnerName TINYINT EXISTS PATH '$."partnerName"',
            participationNote TEXT PATH '$."participationNote"' NULL ON EMPTY,
            has_participationNote TINYINT EXISTS PATH '$."participationNote"',
            participationCreatedAt VARCHAR(40) PATH '$."participationCreatedAt"' NULL ON EMPTY,
            has_participationCreatedAt TINYINT EXISTS PATH '$."participationCreatedAt"',
            participationCreatedBy VARCHAR(64) PATH '$."participationCreatedBy"' NULL ON EMPTY,
            has_participationCreatedBy TINYINT EXISTS PATH '$."participationCreatedBy"',
            participationUpdatedAt VARCHAR(40) PATH '$."participationUpdatedAt"' NULL ON EMPTY,
            has_participationUpdatedAt TINYINT EXISTS PATH '$."participationUpdatedAt"',
            participationUpdatedBy VARCHAR(64) PATH '$."participationUpdatedBy"' NULL ON EMPTY,
            has_participationUpdatedBy TINYINT EXISTS PATH '$."participationUpdatedBy"')) AS `participationAdded`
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
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            participationFormat VARCHAR(20) PATH '$."participationFormat"' NULL ON EMPTY,
            has_participationFormat TINYINT EXISTS PATH '$."participationFormat"',
            participationStatus VARCHAR(20) PATH '$."participationStatus"' NULL ON EMPTY,
            has_participationStatus TINYINT EXISTS PATH '$."participationStatus"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"',
            partnerName VARCHAR(100) PATH '$."partnerName"' NULL ON EMPTY,
            has_partnerName TINYINT EXISTS PATH '$."partnerName"',
            participationNote TEXT PATH '$."participationNote"' NULL ON EMPTY,
            has_participationNote TINYINT EXISTS PATH '$."participationNote"',
            participationCreatedAt VARCHAR(40) PATH '$."participationCreatedAt"' NULL ON EMPTY,
            has_participationCreatedAt TINYINT EXISTS PATH '$."participationCreatedAt"',
            participationCreatedBy VARCHAR(64) PATH '$."participationCreatedBy"' NULL ON EMPTY,
            has_participationCreatedBy TINYINT EXISTS PATH '$."participationCreatedBy"',
            participationUpdatedAt VARCHAR(40) PATH '$."participationUpdatedAt"' NULL ON EMPTY,
            has_participationUpdatedAt TINYINT EXISTS PATH '$."participationUpdatedAt"',
            participationUpdatedBy VARCHAR(64) PATH '$."participationUpdatedBy"' NULL ON EMPTY,
            has_participationUpdatedBy TINYINT EXISTS PATH '$."participationUpdatedBy"')) AS `participationEdited`
            ON 1 = 1
        SET
            d.`editionId` = IF(`participationEdited`.`has_editionId` = 1, FROM_BASE64(`participationEdited`.`editionId`), d.`editionId`),
            d.`sportId` = IF(`participationEdited`.`has_sportId` = 1, FROM_BASE64(`participationEdited`.`sportId`), d.`sportId`),
            d.`disciplineId` = IF(`participationEdited`.`has_disciplineId` = 1, FROM_BASE64(`participationEdited`.`disciplineId`), d.`disciplineId`),
            d.`participationFormat` = IF(`participationEdited`.`has_participationFormat` = 1, `participationEdited`.`participationFormat`, d.`participationFormat`),
            d.`participationStatus` = IF(`participationEdited`.`has_participationStatus` = 1, `participationEdited`.`participationStatus`, d.`participationStatus`),
            d.`teamName` = IF(`participationEdited`.`has_teamName` = 1, `participationEdited`.`teamName`, d.`teamName`),
            d.`partnerName` = IF(`participationEdited`.`has_partnerName` = 1, `participationEdited`.`partnerName`, d.`partnerName`),
            d.`participationNote` = IF(`participationEdited`.`has_participationNote` = 1, `participationEdited`.`participationNote`, d.`participationNote`),
            d.`participationUpdatedAt` = CURRENT_TIMESTAMP,
            d.`participationUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
            `cycleId`,
            `olympicStatus`,
            `programmeParticipation`,
            `olympicRanking`,
            `olympicResult`,
            `ratingPosition`,
            `ratingOrganisationName`,
            `ratingDate`,
            `campaignNote`,
            `campaignCreatedAt`,
            `campaignCreatedBy`,
            `campaignUpdatedAt`,
            `campaignUpdatedBy`)
        SELECT
            IF(`campaignAdded`.`has_campaignId` = 1, FROM_BASE64(`campaignAdded`.`campaignId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`campaignAdded`.`has_cycleId` = 1, FROM_BASE64(`campaignAdded`.`cycleId`), NULL),
            IF(`campaignAdded`.`has_olympicStatus` = 1, `campaignAdded`.`olympicStatus`, NULL),
            IF(`campaignAdded`.`has_programmeParticipation` = 1, `campaignAdded`.`programmeParticipation`, NULL),
            IF(`campaignAdded`.`has_olympicRanking` = 1, `campaignAdded`.`olympicRanking`, NULL),
            IF(`campaignAdded`.`has_olympicResult` = 1, `campaignAdded`.`olympicResult`, NULL),
            IF(`campaignAdded`.`has_ratingPosition` = 1, `campaignAdded`.`ratingPosition`, NULL),
            IF(`campaignAdded`.`has_ratingOrganisationName` = 1, `campaignAdded`.`ratingOrganisationName`, NULL),
            IF(`campaignAdded`.`has_ratingDate` = 1, `campaignAdded`.`ratingDate`, NULL),
            IF(`campaignAdded`.`has_campaignNote` = 1, `campaignAdded`.`campaignNote`, NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            olympicRanking BIGINT PATH '$."olympicRanking"' NULL ON EMPTY,
            has_olympicRanking TINYINT EXISTS PATH '$."olympicRanking"',
            olympicResult VARCHAR(100) PATH '$."olympicResult"' NULL ON EMPTY,
            has_olympicResult TINYINT EXISTS PATH '$."olympicResult"',
            ratingPosition BIGINT PATH '$."ratingPosition"' NULL ON EMPTY,
            has_ratingPosition TINYINT EXISTS PATH '$."ratingPosition"',
            ratingOrganisationName VARCHAR(100) PATH '$."ratingOrganisationName"' NULL ON EMPTY,
            has_ratingOrganisationName TINYINT EXISTS PATH '$."ratingOrganisationName"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"',
            campaignNote TEXT PATH '$."campaignNote"' NULL ON EMPTY,
            has_campaignNote TINYINT EXISTS PATH '$."campaignNote"',
            campaignCreatedAt VARCHAR(40) PATH '$."campaignCreatedAt"' NULL ON EMPTY,
            has_campaignCreatedAt TINYINT EXISTS PATH '$."campaignCreatedAt"',
            campaignCreatedBy VARCHAR(64) PATH '$."campaignCreatedBy"' NULL ON EMPTY,
            has_campaignCreatedBy TINYINT EXISTS PATH '$."campaignCreatedBy"',
            campaignUpdatedAt VARCHAR(40) PATH '$."campaignUpdatedAt"' NULL ON EMPTY,
            has_campaignUpdatedAt TINYINT EXISTS PATH '$."campaignUpdatedAt"',
            campaignUpdatedBy VARCHAR(64) PATH '$."campaignUpdatedBy"' NULL ON EMPTY,
            has_campaignUpdatedBy TINYINT EXISTS PATH '$."campaignUpdatedBy"')) AS `campaignAdded`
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
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            olympicRanking BIGINT PATH '$."olympicRanking"' NULL ON EMPTY,
            has_olympicRanking TINYINT EXISTS PATH '$."olympicRanking"',
            olympicResult VARCHAR(100) PATH '$."olympicResult"' NULL ON EMPTY,
            has_olympicResult TINYINT EXISTS PATH '$."olympicResult"',
            ratingPosition BIGINT PATH '$."ratingPosition"' NULL ON EMPTY,
            has_ratingPosition TINYINT EXISTS PATH '$."ratingPosition"',
            ratingOrganisationName VARCHAR(100) PATH '$."ratingOrganisationName"' NULL ON EMPTY,
            has_ratingOrganisationName TINYINT EXISTS PATH '$."ratingOrganisationName"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"',
            campaignNote TEXT PATH '$."campaignNote"' NULL ON EMPTY,
            has_campaignNote TINYINT EXISTS PATH '$."campaignNote"',
            campaignCreatedAt VARCHAR(40) PATH '$."campaignCreatedAt"' NULL ON EMPTY,
            has_campaignCreatedAt TINYINT EXISTS PATH '$."campaignCreatedAt"',
            campaignCreatedBy VARCHAR(64) PATH '$."campaignCreatedBy"' NULL ON EMPTY,
            has_campaignCreatedBy TINYINT EXISTS PATH '$."campaignCreatedBy"',
            campaignUpdatedAt VARCHAR(40) PATH '$."campaignUpdatedAt"' NULL ON EMPTY,
            has_campaignUpdatedAt TINYINT EXISTS PATH '$."campaignUpdatedAt"',
            campaignUpdatedBy VARCHAR(64) PATH '$."campaignUpdatedBy"' NULL ON EMPTY,
            has_campaignUpdatedBy TINYINT EXISTS PATH '$."campaignUpdatedBy"')) AS `campaignEdited`
            ON 1 = 1
        SET
            d.`cycleId` = IF(`campaignEdited`.`has_cycleId` = 1, FROM_BASE64(`campaignEdited`.`cycleId`), d.`cycleId`),
            d.`olympicStatus` = IF(`campaignEdited`.`has_olympicStatus` = 1, `campaignEdited`.`olympicStatus`, d.`olympicStatus`),
            d.`programmeParticipation` = IF(`campaignEdited`.`has_programmeParticipation` = 1, `campaignEdited`.`programmeParticipation`, d.`programmeParticipation`),
            d.`olympicRanking` = IF(`campaignEdited`.`has_olympicRanking` = 1, `campaignEdited`.`olympicRanking`, d.`olympicRanking`),
            d.`olympicResult` = IF(`campaignEdited`.`has_olympicResult` = 1, `campaignEdited`.`olympicResult`, d.`olympicResult`),
            d.`ratingPosition` = IF(`campaignEdited`.`has_ratingPosition` = 1, `campaignEdited`.`ratingPosition`, d.`ratingPosition`),
            d.`ratingOrganisationName` = IF(`campaignEdited`.`has_ratingOrganisationName` = 1, `campaignEdited`.`ratingOrganisationName`, d.`ratingOrganisationName`),
            d.`ratingDate` = IF(`campaignEdited`.`has_ratingDate` = 1, `campaignEdited`.`ratingDate`, d.`ratingDate`),
            d.`campaignNote` = IF(`campaignEdited`.`has_campaignNote` = 1, `campaignEdited`.`campaignNote`, d.`campaignNote`),
            d.`campaignUpdatedAt` = CURRENT_TIMESTAMP,
            d.`campaignUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
            `cycleId`,
            `editionId`,
            `sportId`,
            `disciplineId`,
            `qualificationKind`,
            `qualificationStatus`,
            `acquiredDate`,
            `validUntilDate`,
            `quotaKind`,
            `quotaRecipientKind`,
            `quotaConfirmedDate`,
            `basisNote`,
            `decisionDocumentId`,
            `qualificationCreatedAt`,
            `qualificationCreatedBy`,
            `qualificationUpdatedAt`,
            `qualificationUpdatedBy`)
        SELECT
            IF(`qualificationAdded`.`has_qualificationId` = 1, FROM_BASE64(`qualificationAdded`.`qualificationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`qualificationAdded`.`has_cycleId` = 1, FROM_BASE64(`qualificationAdded`.`cycleId`), NULL),
            IF(`qualificationAdded`.`has_editionId` = 1, FROM_BASE64(`qualificationAdded`.`editionId`), NULL),
            IF(`qualificationAdded`.`has_sportId` = 1, FROM_BASE64(`qualificationAdded`.`sportId`), NULL),
            IF(`qualificationAdded`.`has_disciplineId` = 1, FROM_BASE64(`qualificationAdded`.`disciplineId`), NULL),
            IF(`qualificationAdded`.`has_qualificationKind` = 1, `qualificationAdded`.`qualificationKind`, NULL),
            IF(`qualificationAdded`.`has_qualificationStatus` = 1, `qualificationAdded`.`qualificationStatus`, NULL),
            IF(`qualificationAdded`.`has_acquiredDate` = 1, `qualificationAdded`.`acquiredDate`, NULL),
            IF(`qualificationAdded`.`has_validUntilDate` = 1, `qualificationAdded`.`validUntilDate`, NULL),
            IF(`qualificationAdded`.`has_quotaKind` = 1, `qualificationAdded`.`quotaKind`, NULL),
            IF(`qualificationAdded`.`has_quotaRecipientKind` = 1, `qualificationAdded`.`quotaRecipientKind`, NULL),
            IF(`qualificationAdded`.`has_quotaConfirmedDate` = 1, `qualificationAdded`.`quotaConfirmedDate`, NULL),
            IF(`qualificationAdded`.`has_basisNote` = 1, `qualificationAdded`.`basisNote`, NULL),
            IF(`qualificationAdded`.`has_decisionDocumentId` = 1, FROM_BASE64(`qualificationAdded`.`decisionDocumentId`), NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            qualificationKind VARCHAR(30) PATH '$."qualificationKind"' NULL ON EMPTY,
            has_qualificationKind TINYINT EXISTS PATH '$."qualificationKind"',
            qualificationStatus VARCHAR(20) PATH '$."qualificationStatus"' NULL ON EMPTY,
            has_qualificationStatus TINYINT EXISTS PATH '$."qualificationStatus"',
            acquiredDate VARCHAR(40) PATH '$."acquiredDate"' NULL ON EMPTY,
            has_acquiredDate TINYINT EXISTS PATH '$."acquiredDate"',
            validUntilDate VARCHAR(40) PATH '$."validUntilDate"' NULL ON EMPTY,
            has_validUntilDate TINYINT EXISTS PATH '$."validUntilDate"',
            quotaKind VARCHAR(20) PATH '$."quotaKind"' NULL ON EMPTY,
            has_quotaKind TINYINT EXISTS PATH '$."quotaKind"',
            quotaRecipientKind VARCHAR(20) PATH '$."quotaRecipientKind"' NULL ON EMPTY,
            has_quotaRecipientKind TINYINT EXISTS PATH '$."quotaRecipientKind"',
            quotaConfirmedDate VARCHAR(40) PATH '$."quotaConfirmedDate"' NULL ON EMPTY,
            has_quotaConfirmedDate TINYINT EXISTS PATH '$."quotaConfirmedDate"',
            basisNote TEXT PATH '$."basisNote"' NULL ON EMPTY,
            has_basisNote TINYINT EXISTS PATH '$."basisNote"',
            decisionDocumentId VARCHAR(64) PATH '$."decisionDocumentId"' NULL ON EMPTY,
            has_decisionDocumentId TINYINT EXISTS PATH '$."decisionDocumentId"',
            qualificationCreatedAt VARCHAR(40) PATH '$."qualificationCreatedAt"' NULL ON EMPTY,
            has_qualificationCreatedAt TINYINT EXISTS PATH '$."qualificationCreatedAt"',
            qualificationCreatedBy VARCHAR(64) PATH '$."qualificationCreatedBy"' NULL ON EMPTY,
            has_qualificationCreatedBy TINYINT EXISTS PATH '$."qualificationCreatedBy"',
            qualificationUpdatedAt VARCHAR(40) PATH '$."qualificationUpdatedAt"' NULL ON EMPTY,
            has_qualificationUpdatedAt TINYINT EXISTS PATH '$."qualificationUpdatedAt"',
            qualificationUpdatedBy VARCHAR(64) PATH '$."qualificationUpdatedBy"' NULL ON EMPTY,
            has_qualificationUpdatedBy TINYINT EXISTS PATH '$."qualificationUpdatedBy"')) AS `qualificationAdded`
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
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            qualificationKind VARCHAR(30) PATH '$."qualificationKind"' NULL ON EMPTY,
            has_qualificationKind TINYINT EXISTS PATH '$."qualificationKind"',
            qualificationStatus VARCHAR(20) PATH '$."qualificationStatus"' NULL ON EMPTY,
            has_qualificationStatus TINYINT EXISTS PATH '$."qualificationStatus"',
            acquiredDate VARCHAR(40) PATH '$."acquiredDate"' NULL ON EMPTY,
            has_acquiredDate TINYINT EXISTS PATH '$."acquiredDate"',
            validUntilDate VARCHAR(40) PATH '$."validUntilDate"' NULL ON EMPTY,
            has_validUntilDate TINYINT EXISTS PATH '$."validUntilDate"',
            quotaKind VARCHAR(20) PATH '$."quotaKind"' NULL ON EMPTY,
            has_quotaKind TINYINT EXISTS PATH '$."quotaKind"',
            quotaRecipientKind VARCHAR(20) PATH '$."quotaRecipientKind"' NULL ON EMPTY,
            has_quotaRecipientKind TINYINT EXISTS PATH '$."quotaRecipientKind"',
            quotaConfirmedDate VARCHAR(40) PATH '$."quotaConfirmedDate"' NULL ON EMPTY,
            has_quotaConfirmedDate TINYINT EXISTS PATH '$."quotaConfirmedDate"',
            basisNote TEXT PATH '$."basisNote"' NULL ON EMPTY,
            has_basisNote TINYINT EXISTS PATH '$."basisNote"',
            decisionDocumentId VARCHAR(64) PATH '$."decisionDocumentId"' NULL ON EMPTY,
            has_decisionDocumentId TINYINT EXISTS PATH '$."decisionDocumentId"',
            qualificationCreatedAt VARCHAR(40) PATH '$."qualificationCreatedAt"' NULL ON EMPTY,
            has_qualificationCreatedAt TINYINT EXISTS PATH '$."qualificationCreatedAt"',
            qualificationCreatedBy VARCHAR(64) PATH '$."qualificationCreatedBy"' NULL ON EMPTY,
            has_qualificationCreatedBy TINYINT EXISTS PATH '$."qualificationCreatedBy"',
            qualificationUpdatedAt VARCHAR(40) PATH '$."qualificationUpdatedAt"' NULL ON EMPTY,
            has_qualificationUpdatedAt TINYINT EXISTS PATH '$."qualificationUpdatedAt"',
            qualificationUpdatedBy VARCHAR(64) PATH '$."qualificationUpdatedBy"' NULL ON EMPTY,
            has_qualificationUpdatedBy TINYINT EXISTS PATH '$."qualificationUpdatedBy"')) AS `qualificationEdited`
            ON 1 = 1
        SET
            d.`cycleId` = IF(`qualificationEdited`.`has_cycleId` = 1, FROM_BASE64(`qualificationEdited`.`cycleId`), d.`cycleId`),
            d.`editionId` = IF(`qualificationEdited`.`has_editionId` = 1, FROM_BASE64(`qualificationEdited`.`editionId`), d.`editionId`),
            d.`sportId` = IF(`qualificationEdited`.`has_sportId` = 1, FROM_BASE64(`qualificationEdited`.`sportId`), d.`sportId`),
            d.`disciplineId` = IF(`qualificationEdited`.`has_disciplineId` = 1, FROM_BASE64(`qualificationEdited`.`disciplineId`), d.`disciplineId`),
            d.`qualificationKind` = IF(`qualificationEdited`.`has_qualificationKind` = 1, `qualificationEdited`.`qualificationKind`, d.`qualificationKind`),
            d.`qualificationStatus` = IF(`qualificationEdited`.`has_qualificationStatus` = 1, `qualificationEdited`.`qualificationStatus`, d.`qualificationStatus`),
            d.`acquiredDate` = IF(`qualificationEdited`.`has_acquiredDate` = 1, `qualificationEdited`.`acquiredDate`, d.`acquiredDate`),
            d.`validUntilDate` = IF(`qualificationEdited`.`has_validUntilDate` = 1, `qualificationEdited`.`validUntilDate`, d.`validUntilDate`),
            d.`quotaKind` = IF(`qualificationEdited`.`has_quotaKind` = 1, `qualificationEdited`.`quotaKind`, d.`quotaKind`),
            d.`quotaRecipientKind` = IF(`qualificationEdited`.`has_quotaRecipientKind` = 1, `qualificationEdited`.`quotaRecipientKind`, d.`quotaRecipientKind`),
            d.`quotaConfirmedDate` = IF(`qualificationEdited`.`has_quotaConfirmedDate` = 1, `qualificationEdited`.`quotaConfirmedDate`, d.`quotaConfirmedDate`),
            d.`basisNote` = IF(`qualificationEdited`.`has_basisNote` = 1, `qualificationEdited`.`basisNote`, d.`basisNote`),
            d.`decisionDocumentId` = IF(`qualificationEdited`.`has_decisionDocumentId` = 1, FROM_BASE64(`qualificationEdited`.`decisionDocumentId`), d.`decisionDocumentId`),
            d.`qualificationUpdatedAt` = CURRENT_TIMESTAMP,
            d.`qualificationUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
            careerEndDate VARCHAR(40) PATH '$."careerEndDate"' NULL ON EMPTY,
            has_careerEndDate TINYINT EXISTS PATH '$."careerEndDate"',
            primarySportId VARCHAR(64) PATH '$."primarySportId"' NULL ON EMPTY,
            has_primarySportId TINYINT EXISTS PATH '$."primarySportId"',
            primaryDisciplineId VARCHAR(64) PATH '$."primaryDisciplineId"' NULL ON EMPTY,
            has_primaryDisciplineId TINYINT EXISTS PATH '$."primaryDisciplineId"',
            currentFederationId VARCHAR(64) PATH '$."currentFederationId"' NULL ON EMPTY,
            has_currentFederationId TINYINT EXISTS PATH '$."currentFederationId"',
            currentClubId VARCHAR(64) PATH '$."currentClubId"' NULL ON EMPTY,
            has_currentClubId TINYINT EXISTS PATH '$."currentClubId"',
            athleteNote TEXT PATH '$."athleteNote"' NULL ON EMPTY,
            has_athleteNote TINYINT EXISTS PATH '$."athleteNote"',
            athleteCreatedAt VARCHAR(40) PATH '$."athleteCreatedAt"' NULL ON EMPTY,
            has_athleteCreatedAt TINYINT EXISTS PATH '$."athleteCreatedAt"',
            athleteCreatedBy VARCHAR(64) PATH '$."athleteCreatedBy"' NULL ON EMPTY,
            has_athleteCreatedBy TINYINT EXISTS PATH '$."athleteCreatedBy"',
            athleteUpdatedAt VARCHAR(40) PATH '$."athleteUpdatedAt"' NULL ON EMPTY,
            has_athleteUpdatedAt TINYINT EXISTS PATH '$."athleteUpdatedAt"',
            athleteUpdatedBy VARCHAR(64) PATH '$."athleteUpdatedBy"' NULL ON EMPTY,
            has_athleteUpdatedBy TINYINT EXISTS PATH '$."athleteUpdatedBy"')) AS `mainRow`
            ON 1 = 1
        SET
            m.`athleteStatus` = IF(`mainRow`.`has_athleteStatus` = 1, `mainRow`.`athleteStatus`, m.`athleteStatus`),
            m.`careerStartDate` = IF(`mainRow`.`has_careerStartDate` = 1, `mainRow`.`careerStartDate`, m.`careerStartDate`),
            m.`careerEndDate` = IF(`mainRow`.`has_careerEndDate` = 1, `mainRow`.`careerEndDate`, m.`careerEndDate`),
            m.`primarySportId` = IF(`mainRow`.`has_primarySportId` = 1, FROM_BASE64(`mainRow`.`primarySportId`), m.`primarySportId`),
            m.`primaryDisciplineId` = IF(`mainRow`.`has_primaryDisciplineId` = 1, FROM_BASE64(`mainRow`.`primaryDisciplineId`), m.`primaryDisciplineId`),
            m.`currentFederationId` = IF(`mainRow`.`has_currentFederationId` = 1, FROM_BASE64(`mainRow`.`currentFederationId`), m.`currentFederationId`),
            m.`currentClubId` = IF(`mainRow`.`has_currentClubId` = 1, FROM_BASE64(`mainRow`.`currentClubId`), m.`currentClubId`),
            m.`athleteNote` = IF(`mainRow`.`has_athleteNote` = 1, `mainRow`.`athleteNote`, m.`athleteNote`),
            m.`athleteUpdatedAt` = CURRENT_TIMESTAMP,
            m.`athleteUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        WHERE m.`athleteId` = FROM_BASE64(mainRow.`athleteId`);
        IF EXISTS (SELECT 1 FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (`participationId` VARCHAR(64) PATH '$."participationId"')) AS chk WHERE chk.`participationId` IS NULL
            OR chk.`participationId` = '') THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'added participation row needs participationId';
        END IF;
        INSERT INTO `sport_participation` (`participationId`,
            `editionId`,
            `athleteId`,
            `sportId`,
            `disciplineId`,
            `participationFormat`,
            `participationStatus`,
            `teamName`,
            `partnerName`,
            `participationNote`,
            `participationCreatedAt`,
            `participationCreatedBy`,
            `participationUpdatedAt`,
            `participationUpdatedBy`)
        SELECT
            IF(`participationAdded`.`has_participationId` = 1, FROM_BASE64(`participationAdded`.`participationId`), NULL),
            IF(`participationAdded`.`has_editionId` = 1, FROM_BASE64(`participationAdded`.`editionId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`participationAdded`.`has_sportId` = 1, FROM_BASE64(`participationAdded`.`sportId`), NULL),
            IF(`participationAdded`.`has_disciplineId` = 1, FROM_BASE64(`participationAdded`.`disciplineId`), NULL),
            IF(`participationAdded`.`has_participationFormat` = 1, `participationAdded`.`participationFormat`, NULL),
            IF(`participationAdded`.`has_participationStatus` = 1, `participationAdded`.`participationStatus`, NULL),
            IF(`participationAdded`.`has_teamName` = 1, `participationAdded`.`teamName`, NULL),
            IF(`participationAdded`.`has_partnerName` = 1, `participationAdded`.`partnerName`, NULL),
            IF(`participationAdded`.`has_participationNote` = 1, `participationAdded`.`participationNote`, NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."participation"."added"[*]' COLUMNS (participationId VARCHAR(64) PATH '$."participationId"' NULL ON EMPTY,
            has_participationId TINYINT EXISTS PATH '$."participationId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            participationFormat VARCHAR(20) PATH '$."participationFormat"' NULL ON EMPTY,
            has_participationFormat TINYINT EXISTS PATH '$."participationFormat"',
            participationStatus VARCHAR(20) PATH '$."participationStatus"' NULL ON EMPTY,
            has_participationStatus TINYINT EXISTS PATH '$."participationStatus"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"',
            partnerName VARCHAR(100) PATH '$."partnerName"' NULL ON EMPTY,
            has_partnerName TINYINT EXISTS PATH '$."partnerName"',
            participationNote TEXT PATH '$."participationNote"' NULL ON EMPTY,
            has_participationNote TINYINT EXISTS PATH '$."participationNote"',
            participationCreatedAt VARCHAR(40) PATH '$."participationCreatedAt"' NULL ON EMPTY,
            has_participationCreatedAt TINYINT EXISTS PATH '$."participationCreatedAt"',
            participationCreatedBy VARCHAR(64) PATH '$."participationCreatedBy"' NULL ON EMPTY,
            has_participationCreatedBy TINYINT EXISTS PATH '$."participationCreatedBy"',
            participationUpdatedAt VARCHAR(40) PATH '$."participationUpdatedAt"' NULL ON EMPTY,
            has_participationUpdatedAt TINYINT EXISTS PATH '$."participationUpdatedAt"',
            participationUpdatedBy VARCHAR(64) PATH '$."participationUpdatedBy"' NULL ON EMPTY,
            has_participationUpdatedBy TINYINT EXISTS PATH '$."participationUpdatedBy"')) AS `participationAdded`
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
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            participationFormat VARCHAR(20) PATH '$."participationFormat"' NULL ON EMPTY,
            has_participationFormat TINYINT EXISTS PATH '$."participationFormat"',
            participationStatus VARCHAR(20) PATH '$."participationStatus"' NULL ON EMPTY,
            has_participationStatus TINYINT EXISTS PATH '$."participationStatus"',
            teamName VARCHAR(100) PATH '$."teamName"' NULL ON EMPTY,
            has_teamName TINYINT EXISTS PATH '$."teamName"',
            partnerName VARCHAR(100) PATH '$."partnerName"' NULL ON EMPTY,
            has_partnerName TINYINT EXISTS PATH '$."partnerName"',
            participationNote TEXT PATH '$."participationNote"' NULL ON EMPTY,
            has_participationNote TINYINT EXISTS PATH '$."participationNote"',
            participationCreatedAt VARCHAR(40) PATH '$."participationCreatedAt"' NULL ON EMPTY,
            has_participationCreatedAt TINYINT EXISTS PATH '$."participationCreatedAt"',
            participationCreatedBy VARCHAR(64) PATH '$."participationCreatedBy"' NULL ON EMPTY,
            has_participationCreatedBy TINYINT EXISTS PATH '$."participationCreatedBy"',
            participationUpdatedAt VARCHAR(40) PATH '$."participationUpdatedAt"' NULL ON EMPTY,
            has_participationUpdatedAt TINYINT EXISTS PATH '$."participationUpdatedAt"',
            participationUpdatedBy VARCHAR(64) PATH '$."participationUpdatedBy"' NULL ON EMPTY,
            has_participationUpdatedBy TINYINT EXISTS PATH '$."participationUpdatedBy"')) AS `participationEdited`
            ON 1 = 1
        SET
            d.`editionId` = IF(`participationEdited`.`has_editionId` = 1, FROM_BASE64(`participationEdited`.`editionId`), d.`editionId`),
            d.`sportId` = IF(`participationEdited`.`has_sportId` = 1, FROM_BASE64(`participationEdited`.`sportId`), d.`sportId`),
            d.`disciplineId` = IF(`participationEdited`.`has_disciplineId` = 1, FROM_BASE64(`participationEdited`.`disciplineId`), d.`disciplineId`),
            d.`participationFormat` = IF(`participationEdited`.`has_participationFormat` = 1, `participationEdited`.`participationFormat`, d.`participationFormat`),
            d.`participationStatus` = IF(`participationEdited`.`has_participationStatus` = 1, `participationEdited`.`participationStatus`, d.`participationStatus`),
            d.`teamName` = IF(`participationEdited`.`has_teamName` = 1, `participationEdited`.`teamName`, d.`teamName`),
            d.`partnerName` = IF(`participationEdited`.`has_partnerName` = 1, `participationEdited`.`partnerName`, d.`partnerName`),
            d.`participationNote` = IF(`participationEdited`.`has_participationNote` = 1, `participationEdited`.`participationNote`, d.`participationNote`),
            d.`participationUpdatedAt` = CURRENT_TIMESTAMP,
            d.`participationUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
            `cycleId`,
            `olympicStatus`,
            `programmeParticipation`,
            `olympicRanking`,
            `olympicResult`,
            `ratingPosition`,
            `ratingOrganisationName`,
            `ratingDate`,
            `campaignNote`,
            `campaignCreatedAt`,
            `campaignCreatedBy`,
            `campaignUpdatedAt`,
            `campaignUpdatedBy`)
        SELECT
            IF(`campaignAdded`.`has_campaignId` = 1, FROM_BASE64(`campaignAdded`.`campaignId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`campaignAdded`.`has_cycleId` = 1, FROM_BASE64(`campaignAdded`.`cycleId`), NULL),
            IF(`campaignAdded`.`has_olympicStatus` = 1, `campaignAdded`.`olympicStatus`, NULL),
            IF(`campaignAdded`.`has_programmeParticipation` = 1, `campaignAdded`.`programmeParticipation`, NULL),
            IF(`campaignAdded`.`has_olympicRanking` = 1, `campaignAdded`.`olympicRanking`, NULL),
            IF(`campaignAdded`.`has_olympicResult` = 1, `campaignAdded`.`olympicResult`, NULL),
            IF(`campaignAdded`.`has_ratingPosition` = 1, `campaignAdded`.`ratingPosition`, NULL),
            IF(`campaignAdded`.`has_ratingOrganisationName` = 1, `campaignAdded`.`ratingOrganisationName`, NULL),
            IF(`campaignAdded`.`has_ratingDate` = 1, `campaignAdded`.`ratingDate`, NULL),
            IF(`campaignAdded`.`has_campaignNote` = 1, `campaignAdded`.`campaignNote`, NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."campaign"."added"[*]' COLUMNS (campaignId VARCHAR(64) PATH '$."campaignId"' NULL ON EMPTY,
            has_campaignId TINYINT EXISTS PATH '$."campaignId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            olympicRanking BIGINT PATH '$."olympicRanking"' NULL ON EMPTY,
            has_olympicRanking TINYINT EXISTS PATH '$."olympicRanking"',
            olympicResult VARCHAR(100) PATH '$."olympicResult"' NULL ON EMPTY,
            has_olympicResult TINYINT EXISTS PATH '$."olympicResult"',
            ratingPosition BIGINT PATH '$."ratingPosition"' NULL ON EMPTY,
            has_ratingPosition TINYINT EXISTS PATH '$."ratingPosition"',
            ratingOrganisationName VARCHAR(100) PATH '$."ratingOrganisationName"' NULL ON EMPTY,
            has_ratingOrganisationName TINYINT EXISTS PATH '$."ratingOrganisationName"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"',
            campaignNote TEXT PATH '$."campaignNote"' NULL ON EMPTY,
            has_campaignNote TINYINT EXISTS PATH '$."campaignNote"',
            campaignCreatedAt VARCHAR(40) PATH '$."campaignCreatedAt"' NULL ON EMPTY,
            has_campaignCreatedAt TINYINT EXISTS PATH '$."campaignCreatedAt"',
            campaignCreatedBy VARCHAR(64) PATH '$."campaignCreatedBy"' NULL ON EMPTY,
            has_campaignCreatedBy TINYINT EXISTS PATH '$."campaignCreatedBy"',
            campaignUpdatedAt VARCHAR(40) PATH '$."campaignUpdatedAt"' NULL ON EMPTY,
            has_campaignUpdatedAt TINYINT EXISTS PATH '$."campaignUpdatedAt"',
            campaignUpdatedBy VARCHAR(64) PATH '$."campaignUpdatedBy"' NULL ON EMPTY,
            has_campaignUpdatedBy TINYINT EXISTS PATH '$."campaignUpdatedBy"')) AS `campaignAdded`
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
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            olympicStatus VARCHAR(30) PATH '$."olympicStatus"' NULL ON EMPTY,
            has_olympicStatus TINYINT EXISTS PATH '$."olympicStatus"',
            programmeParticipation TINYINT PATH '$."programmeParticipation"' NULL ON EMPTY,
            has_programmeParticipation TINYINT EXISTS PATH '$."programmeParticipation"',
            olympicRanking BIGINT PATH '$."olympicRanking"' NULL ON EMPTY,
            has_olympicRanking TINYINT EXISTS PATH '$."olympicRanking"',
            olympicResult VARCHAR(100) PATH '$."olympicResult"' NULL ON EMPTY,
            has_olympicResult TINYINT EXISTS PATH '$."olympicResult"',
            ratingPosition BIGINT PATH '$."ratingPosition"' NULL ON EMPTY,
            has_ratingPosition TINYINT EXISTS PATH '$."ratingPosition"',
            ratingOrganisationName VARCHAR(100) PATH '$."ratingOrganisationName"' NULL ON EMPTY,
            has_ratingOrganisationName TINYINT EXISTS PATH '$."ratingOrganisationName"',
            ratingDate VARCHAR(40) PATH '$."ratingDate"' NULL ON EMPTY,
            has_ratingDate TINYINT EXISTS PATH '$."ratingDate"',
            campaignNote TEXT PATH '$."campaignNote"' NULL ON EMPTY,
            has_campaignNote TINYINT EXISTS PATH '$."campaignNote"',
            campaignCreatedAt VARCHAR(40) PATH '$."campaignCreatedAt"' NULL ON EMPTY,
            has_campaignCreatedAt TINYINT EXISTS PATH '$."campaignCreatedAt"',
            campaignCreatedBy VARCHAR(64) PATH '$."campaignCreatedBy"' NULL ON EMPTY,
            has_campaignCreatedBy TINYINT EXISTS PATH '$."campaignCreatedBy"',
            campaignUpdatedAt VARCHAR(40) PATH '$."campaignUpdatedAt"' NULL ON EMPTY,
            has_campaignUpdatedAt TINYINT EXISTS PATH '$."campaignUpdatedAt"',
            campaignUpdatedBy VARCHAR(64) PATH '$."campaignUpdatedBy"' NULL ON EMPTY,
            has_campaignUpdatedBy TINYINT EXISTS PATH '$."campaignUpdatedBy"')) AS `campaignEdited`
            ON 1 = 1
        SET
            d.`cycleId` = IF(`campaignEdited`.`has_cycleId` = 1, FROM_BASE64(`campaignEdited`.`cycleId`), d.`cycleId`),
            d.`olympicStatus` = IF(`campaignEdited`.`has_olympicStatus` = 1, `campaignEdited`.`olympicStatus`, d.`olympicStatus`),
            d.`programmeParticipation` = IF(`campaignEdited`.`has_programmeParticipation` = 1, `campaignEdited`.`programmeParticipation`, d.`programmeParticipation`),
            d.`olympicRanking` = IF(`campaignEdited`.`has_olympicRanking` = 1, `campaignEdited`.`olympicRanking`, d.`olympicRanking`),
            d.`olympicResult` = IF(`campaignEdited`.`has_olympicResult` = 1, `campaignEdited`.`olympicResult`, d.`olympicResult`),
            d.`ratingPosition` = IF(`campaignEdited`.`has_ratingPosition` = 1, `campaignEdited`.`ratingPosition`, d.`ratingPosition`),
            d.`ratingOrganisationName` = IF(`campaignEdited`.`has_ratingOrganisationName` = 1, `campaignEdited`.`ratingOrganisationName`, d.`ratingOrganisationName`),
            d.`ratingDate` = IF(`campaignEdited`.`has_ratingDate` = 1, `campaignEdited`.`ratingDate`, d.`ratingDate`),
            d.`campaignNote` = IF(`campaignEdited`.`has_campaignNote` = 1, `campaignEdited`.`campaignNote`, d.`campaignNote`),
            d.`campaignUpdatedAt` = CURRENT_TIMESTAMP,
            d.`campaignUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
            `cycleId`,
            `editionId`,
            `sportId`,
            `disciplineId`,
            `qualificationKind`,
            `qualificationStatus`,
            `acquiredDate`,
            `validUntilDate`,
            `quotaKind`,
            `quotaRecipientKind`,
            `quotaConfirmedDate`,
            `basisNote`,
            `decisionDocumentId`,
            `qualificationCreatedAt`,
            `qualificationCreatedBy`,
            `qualificationUpdatedAt`,
            `qualificationUpdatedBy`)
        SELECT
            IF(`qualificationAdded`.`has_qualificationId` = 1, FROM_BASE64(`qualificationAdded`.`qualificationId`), NULL),
            FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."athlete"."athleteId"'))),
            IF(`qualificationAdded`.`has_cycleId` = 1, FROM_BASE64(`qualificationAdded`.`cycleId`), NULL),
            IF(`qualificationAdded`.`has_editionId` = 1, FROM_BASE64(`qualificationAdded`.`editionId`), NULL),
            IF(`qualificationAdded`.`has_sportId` = 1, FROM_BASE64(`qualificationAdded`.`sportId`), NULL),
            IF(`qualificationAdded`.`has_disciplineId` = 1, FROM_BASE64(`qualificationAdded`.`disciplineId`), NULL),
            IF(`qualificationAdded`.`has_qualificationKind` = 1, `qualificationAdded`.`qualificationKind`, NULL),
            IF(`qualificationAdded`.`has_qualificationStatus` = 1, `qualificationAdded`.`qualificationStatus`, NULL),
            IF(`qualificationAdded`.`has_acquiredDate` = 1, `qualificationAdded`.`acquiredDate`, NULL),
            IF(`qualificationAdded`.`has_validUntilDate` = 1, `qualificationAdded`.`validUntilDate`, NULL),
            IF(`qualificationAdded`.`has_quotaKind` = 1, `qualificationAdded`.`quotaKind`, NULL),
            IF(`qualificationAdded`.`has_quotaRecipientKind` = 1, `qualificationAdded`.`quotaRecipientKind`, NULL),
            IF(`qualificationAdded`.`has_quotaConfirmedDate` = 1, `qualificationAdded`.`quotaConfirmedDate`, NULL),
            IF(`qualificationAdded`.`has_basisNote` = 1, `qualificationAdded`.`basisNote`, NULL),
            IF(`qualificationAdded`.`has_decisionDocumentId` = 1, FROM_BASE64(`qualificationAdded`.`decisionDocumentId`), NULL),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')))),
            CURRENT_TIMESTAMP,
            IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
        FROM JSON_TABLE(pPayload, '$."qualification"."added"[*]' COLUMNS (qualificationId VARCHAR(64) PATH '$."qualificationId"' NULL ON EMPTY,
            has_qualificationId TINYINT EXISTS PATH '$."qualificationId"',
            athleteId VARCHAR(64) PATH '$."athleteId"' NULL ON EMPTY,
            has_athleteId TINYINT EXISTS PATH '$."athleteId"',
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            qualificationKind VARCHAR(30) PATH '$."qualificationKind"' NULL ON EMPTY,
            has_qualificationKind TINYINT EXISTS PATH '$."qualificationKind"',
            qualificationStatus VARCHAR(20) PATH '$."qualificationStatus"' NULL ON EMPTY,
            has_qualificationStatus TINYINT EXISTS PATH '$."qualificationStatus"',
            acquiredDate VARCHAR(40) PATH '$."acquiredDate"' NULL ON EMPTY,
            has_acquiredDate TINYINT EXISTS PATH '$."acquiredDate"',
            validUntilDate VARCHAR(40) PATH '$."validUntilDate"' NULL ON EMPTY,
            has_validUntilDate TINYINT EXISTS PATH '$."validUntilDate"',
            quotaKind VARCHAR(20) PATH '$."quotaKind"' NULL ON EMPTY,
            has_quotaKind TINYINT EXISTS PATH '$."quotaKind"',
            quotaRecipientKind VARCHAR(20) PATH '$."quotaRecipientKind"' NULL ON EMPTY,
            has_quotaRecipientKind TINYINT EXISTS PATH '$."quotaRecipientKind"',
            quotaConfirmedDate VARCHAR(40) PATH '$."quotaConfirmedDate"' NULL ON EMPTY,
            has_quotaConfirmedDate TINYINT EXISTS PATH '$."quotaConfirmedDate"',
            basisNote TEXT PATH '$."basisNote"' NULL ON EMPTY,
            has_basisNote TINYINT EXISTS PATH '$."basisNote"',
            decisionDocumentId VARCHAR(64) PATH '$."decisionDocumentId"' NULL ON EMPTY,
            has_decisionDocumentId TINYINT EXISTS PATH '$."decisionDocumentId"',
            qualificationCreatedAt VARCHAR(40) PATH '$."qualificationCreatedAt"' NULL ON EMPTY,
            has_qualificationCreatedAt TINYINT EXISTS PATH '$."qualificationCreatedAt"',
            qualificationCreatedBy VARCHAR(64) PATH '$."qualificationCreatedBy"' NULL ON EMPTY,
            has_qualificationCreatedBy TINYINT EXISTS PATH '$."qualificationCreatedBy"',
            qualificationUpdatedAt VARCHAR(40) PATH '$."qualificationUpdatedAt"' NULL ON EMPTY,
            has_qualificationUpdatedAt TINYINT EXISTS PATH '$."qualificationUpdatedAt"',
            qualificationUpdatedBy VARCHAR(64) PATH '$."qualificationUpdatedBy"' NULL ON EMPTY,
            has_qualificationUpdatedBy TINYINT EXISTS PATH '$."qualificationUpdatedBy"')) AS `qualificationAdded`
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
            cycleId VARCHAR(64) PATH '$."cycleId"' NULL ON EMPTY,
            has_cycleId TINYINT EXISTS PATH '$."cycleId"',
            editionId VARCHAR(64) PATH '$."editionId"' NULL ON EMPTY,
            has_editionId TINYINT EXISTS PATH '$."editionId"',
            sportId VARCHAR(64) PATH '$."sportId"' NULL ON EMPTY,
            has_sportId TINYINT EXISTS PATH '$."sportId"',
            disciplineId VARCHAR(64) PATH '$."disciplineId"' NULL ON EMPTY,
            has_disciplineId TINYINT EXISTS PATH '$."disciplineId"',
            qualificationKind VARCHAR(30) PATH '$."qualificationKind"' NULL ON EMPTY,
            has_qualificationKind TINYINT EXISTS PATH '$."qualificationKind"',
            qualificationStatus VARCHAR(20) PATH '$."qualificationStatus"' NULL ON EMPTY,
            has_qualificationStatus TINYINT EXISTS PATH '$."qualificationStatus"',
            acquiredDate VARCHAR(40) PATH '$."acquiredDate"' NULL ON EMPTY,
            has_acquiredDate TINYINT EXISTS PATH '$."acquiredDate"',
            validUntilDate VARCHAR(40) PATH '$."validUntilDate"' NULL ON EMPTY,
            has_validUntilDate TINYINT EXISTS PATH '$."validUntilDate"',
            quotaKind VARCHAR(20) PATH '$."quotaKind"' NULL ON EMPTY,
            has_quotaKind TINYINT EXISTS PATH '$."quotaKind"',
            quotaRecipientKind VARCHAR(20) PATH '$."quotaRecipientKind"' NULL ON EMPTY,
            has_quotaRecipientKind TINYINT EXISTS PATH '$."quotaRecipientKind"',
            quotaConfirmedDate VARCHAR(40) PATH '$."quotaConfirmedDate"' NULL ON EMPTY,
            has_quotaConfirmedDate TINYINT EXISTS PATH '$."quotaConfirmedDate"',
            basisNote TEXT PATH '$."basisNote"' NULL ON EMPTY,
            has_basisNote TINYINT EXISTS PATH '$."basisNote"',
            decisionDocumentId VARCHAR(64) PATH '$."decisionDocumentId"' NULL ON EMPTY,
            has_decisionDocumentId TINYINT EXISTS PATH '$."decisionDocumentId"',
            qualificationCreatedAt VARCHAR(40) PATH '$."qualificationCreatedAt"' NULL ON EMPTY,
            has_qualificationCreatedAt TINYINT EXISTS PATH '$."qualificationCreatedAt"',
            qualificationCreatedBy VARCHAR(64) PATH '$."qualificationCreatedBy"' NULL ON EMPTY,
            has_qualificationCreatedBy TINYINT EXISTS PATH '$."qualificationCreatedBy"',
            qualificationUpdatedAt VARCHAR(40) PATH '$."qualificationUpdatedAt"' NULL ON EMPTY,
            has_qualificationUpdatedAt TINYINT EXISTS PATH '$."qualificationUpdatedAt"',
            qualificationUpdatedBy VARCHAR(64) PATH '$."qualificationUpdatedBy"' NULL ON EMPTY,
            has_qualificationUpdatedBy TINYINT EXISTS PATH '$."qualificationUpdatedBy"')) AS `qualificationEdited`
            ON 1 = 1
        SET
            d.`cycleId` = IF(`qualificationEdited`.`has_cycleId` = 1, FROM_BASE64(`qualificationEdited`.`cycleId`), d.`cycleId`),
            d.`editionId` = IF(`qualificationEdited`.`has_editionId` = 1, FROM_BASE64(`qualificationEdited`.`editionId`), d.`editionId`),
            d.`sportId` = IF(`qualificationEdited`.`has_sportId` = 1, FROM_BASE64(`qualificationEdited`.`sportId`), d.`sportId`),
            d.`disciplineId` = IF(`qualificationEdited`.`has_disciplineId` = 1, FROM_BASE64(`qualificationEdited`.`disciplineId`), d.`disciplineId`),
            d.`qualificationKind` = IF(`qualificationEdited`.`has_qualificationKind` = 1, `qualificationEdited`.`qualificationKind`, d.`qualificationKind`),
            d.`qualificationStatus` = IF(`qualificationEdited`.`has_qualificationStatus` = 1, `qualificationEdited`.`qualificationStatus`, d.`qualificationStatus`),
            d.`acquiredDate` = IF(`qualificationEdited`.`has_acquiredDate` = 1, `qualificationEdited`.`acquiredDate`, d.`acquiredDate`),
            d.`validUntilDate` = IF(`qualificationEdited`.`has_validUntilDate` = 1, `qualificationEdited`.`validUntilDate`, d.`validUntilDate`),
            d.`quotaKind` = IF(`qualificationEdited`.`has_quotaKind` = 1, `qualificationEdited`.`quotaKind`, d.`quotaKind`),
            d.`quotaRecipientKind` = IF(`qualificationEdited`.`has_quotaRecipientKind` = 1, `qualificationEdited`.`quotaRecipientKind`, d.`quotaRecipientKind`),
            d.`quotaConfirmedDate` = IF(`qualificationEdited`.`has_quotaConfirmedDate` = 1, `qualificationEdited`.`quotaConfirmedDate`, d.`quotaConfirmedDate`),
            d.`basisNote` = IF(`qualificationEdited`.`has_basisNote` = 1, `qualificationEdited`.`basisNote`, d.`basisNote`),
            d.`decisionDocumentId` = IF(`qualificationEdited`.`has_decisionDocumentId` = 1, FROM_BASE64(`qualificationEdited`.`decisionDocumentId`), d.`decisionDocumentId`),
            d.`qualificationUpdatedAt` = CURRENT_TIMESTAMP,
            d.`qualificationUpdatedBy` = IF(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IS NULL
                OR JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"')) IN ('', 'null'), NULL, FROM_BASE64(JSON_UNQUOTE(JSON_EXTRACT(pPayload, '$."$audit"."actorId"'))))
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
        `m`.`careerEndDate` AS `careerEndDate`,
        `m`.`primarySportId` AS `primarySportId`,
        `m`.`primaryDisciplineId` AS `primaryDisciplineId`,
        `m`.`currentFederationId` AS `currentFederationId`,
        `m`.`currentClubId` AS `currentClubId`,
        `m`.`athleteNote` AS `athleteNote`,
        `m`.`athleteCreatedAt` AS `athleteCreatedAt`,
        `m`.`athleteCreatedBy` AS `athleteCreatedBy`,
        `m`.`athleteUpdatedAt` AS `athleteUpdatedAt`,
        `m`.`athleteUpdatedBy` AS `athleteUpdatedBy`
    FROM `sport_athlete` AS m
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON m.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`);
    SELECT
        'participation' AS resultSetName,
        JSON_OBJECT('table', 'sport_participation', 'operation', pOperation) AS details;
    SELECT
        `d`.`participationId` AS `participationId`,
        `d`.`editionId` AS `editionId`,
        `d`.`athleteId` AS `athleteId`,
        `d`.`sportId` AS `sportId`,
        `d`.`disciplineId` AS `disciplineId`,
        `d`.`participationFormat` AS `participationFormat`,
        `d`.`participationStatus` AS `participationStatus`,
        `d`.`teamName` AS `teamName`,
        `d`.`partnerName` AS `partnerName`,
        `d`.`participationNote` AS `participationNote`,
        `d`.`participationCreatedAt` AS `participationCreatedAt`,
        `d`.`participationCreatedBy` AS `participationCreatedBy`,
        `d`.`participationUpdatedAt` AS `participationUpdatedAt`,
        `d`.`participationUpdatedBy` AS `participationUpdatedBy`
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
        `d`.`cycleId` AS `cycleId`,
        `d`.`olympicStatus` AS `olympicStatus`,
        `d`.`programmeParticipation` AS `programmeParticipation`,
        `d`.`olympicRanking` AS `olympicRanking`,
        `d`.`olympicResult` AS `olympicResult`,
        `d`.`ratingPosition` AS `ratingPosition`,
        `d`.`ratingOrganisationName` AS `ratingOrganisationName`,
        `d`.`ratingDate` AS `ratingDate`,
        `d`.`campaignNote` AS `campaignNote`,
        `d`.`campaignCreatedAt` AS `campaignCreatedAt`,
        `d`.`campaignCreatedBy` AS `campaignCreatedBy`,
        `d`.`campaignUpdatedAt` AS `campaignUpdatedAt`,
        `d`.`campaignUpdatedBy` AS `campaignUpdatedBy`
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
        `d`.`cycleId` AS `cycleId`,
        `d`.`editionId` AS `editionId`,
        `d`.`sportId` AS `sportId`,
        `d`.`disciplineId` AS `disciplineId`,
        `d`.`qualificationKind` AS `qualificationKind`,
        `d`.`qualificationStatus` AS `qualificationStatus`,
        `d`.`acquiredDate` AS `acquiredDate`,
        `d`.`validUntilDate` AS `validUntilDate`,
        `d`.`quotaKind` AS `quotaKind`,
        `d`.`quotaRecipientKind` AS `quotaRecipientKind`,
        `d`.`quotaConfirmedDate` AS `quotaConfirmedDate`,
        `d`.`basisNote` AS `basisNote`,
        `d`.`decisionDocumentId` AS `decisionDocumentId`,
        `d`.`qualificationCreatedAt` AS `qualificationCreatedAt`,
        `d`.`qualificationCreatedBy` AS `qualificationCreatedBy`,
        `d`.`qualificationUpdatedAt` AS `qualificationUpdatedAt`,
        `d`.`qualificationUpdatedBy` AS `qualificationUpdatedBy`
    FROM `sport_qualification` AS d
    JOIN JSON_TABLE(pPayload, '$."athlete"."athleteId"' COLUMNS (keyValue VARCHAR(64) PATH '$' NULL ON EMPTY)) AS `hostKey`
        ON d.`athleteId` = FROM_BASE64(`hostKey`.`keyValue`)
    ORDER BY d.`qualificationId` ASC;
    COMMIT;
END