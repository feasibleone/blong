-- Backfill the prefixed audit timestamps from the legacy bare columns.
--
-- Run once per database after the release that creates the prefixed columns
-- (`@@D-1157`). Every block guards on information_schema.tables because naming a
-- table that does not exist fails at parse time; COALESCE keeps a second run from
-- overwriting a value written since the deploy. Marine's legacy actor columns
-- are integers, not resource ids, so only its timestamps are copied.

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `marine_coral` SET `coralCreatedAt` = COALESCE(`coralCreatedAt`, `createdAt`), `coralUpdatedAt` = COALESCE(`coralUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marine_coral'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `marine_family` SET `familyCreatedAt` = COALESCE(`familyCreatedAt`, `createdAt`), `familyUpdatedAt` = COALESCE(`familyUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marine_family'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `marine_habitat` SET `habitatCreatedAt` = COALESCE(`habitatCreatedAt`, `createdAt`), `habitatUpdatedAt` = COALESCE(`habitatUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marine_habitat'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `marine_species` SET `speciesCreatedAt` = COALESCE(`speciesCreatedAt`, `createdAt`), `speciesUpdatedAt` = COALESCE(`speciesUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marine_species'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `agent_persona` SET `personaCreatedAt` = COALESCE(`personaCreatedAt`, `createdAt`), `personaUpdatedAt` = COALESCE(`personaUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agent_persona'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `agent_session` SET `sessionCreatedAt` = COALESCE(`sessionCreatedAt`, `createdAt`), `sessionUpdatedAt` = COALESCE(`sessionUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agent_session'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `agent_checkpoint` SET `checkpointCreatedAt` = COALESCE(`checkpointCreatedAt`, `createdAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agent_checkpoint'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `agent_event` SET `eventCreatedAt` = COALESCE(`eventCreatedAt`, `createdAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agent_event'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `agent_sessionMetric` SET `sessionMetricUpdatedAt` = COALESCE(`sessionMetricUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'agent_sessionMetric'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `chat_workspace` SET `workspaceCreatedAt` = COALESCE(`workspaceCreatedAt`, `createdAt`), `workspaceUpdatedAt` = COALESCE(`workspaceUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_workspace'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `chat_account` SET `accountCreatedAt` = COALESCE(`accountCreatedAt`, `createdAt`), `accountUpdatedAt` = COALESCE(`accountUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_account'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `chat_channel` SET `channelCreatedAt` = COALESCE(`channelCreatedAt`, `createdAt`), `channelUpdatedAt` = COALESCE(`channelUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'chat_channel'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `feedback_item` SET `itemCreatedAt` = COALESCE(`itemCreatedAt`, `createdAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'feedback_item'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `gateway_subscription` SET `subscriptionCreatedAt` = COALESCE(`subscriptionCreatedAt`, `createdAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gateway_subscription'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `ticket_workflow` SET `workflowCreatedAt` = COALESCE(`workflowCreatedAt`, `createdAt`), `workflowUpdatedAt` = COALESCE(`workflowUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_workflow'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `ticket_mirror` SET `mirrorCreatedAt` = COALESCE(`mirrorCreatedAt`, `createdAt`), `mirrorUpdatedAt` = COALESCE(`mirrorUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_mirror'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `ticket_ticket` SET `ticketCreatedAt` = COALESCE(`ticketCreatedAt`, `createdAt`), `ticketUpdatedAt` = COALESCE(`ticketUpdatedAt`, `updatedAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_ticket'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;

SET @sql := (
    SELECT IF(
        COUNT(*) > 0,
        'UPDATE `ticket_event` SET `eventCreatedAt` = COALESCE(`eventCreatedAt`, `createdAt`)',
        'SELECT 1'
    )
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_event'
);
PREPARE audit_backfill_stmt FROM @sql;
EXECUTE audit_backfill_stmt;
DEALLOCATE PREPARE audit_backfill_stmt;
