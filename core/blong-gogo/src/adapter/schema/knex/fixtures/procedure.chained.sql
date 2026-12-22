CREATE PROCEDURE `_demo_itemMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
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
    INSERT INTO `demo_item` (`itemId`,
        `itemName`)
    VALUES (X'abcd',
        'a''b');
    SELECT
        'item' AS resultSetName,
        JSON_OBJECT('table', 'demo_item', 'operation', pOperation) AS details;
    SELECT
        `itemId`,
        `itemName`
    FROM `demo_item`
    WHERE itemId = FROM_BASE64('abcd');
    COMMIT;
END
