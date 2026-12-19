CREATE PROCEDURE `_demo_itemMultiCrud`(IN pOperation VARCHAR(16), IN pPayload JSON)
BEGIN
DECLARE EXIT HANDLER FOR SQLEXCEPTION
BEGIN
    GET DIAGNOSTICS CONDITION 1 @_blongSqlState = RETURNED_SQLSTATE, @_blongErrno = MYSQL_ERRNO, @_blongError = MESSAGE_TEXT;
    ROLLBACK;
    SELECT '__error' AS resultSetName, JSON_OBJECT('operation', pOperation) AS details;
    SELECT 'multiCrud.database' AS errorName, @_blongError AS errorMessage, JSON_OBJECT('sqlState', @_blongSqlState, 'mysqlErrno', @_blongErrno) AS errorDetails;
END;
START TRANSACTION;
insert into `demo_item` (`itemId`, `itemName`) values (X'abcd', 'a''b');
SELECT 'item' AS resultSetName, JSON_OBJECT('table', 'demo_item', 'operation', pOperation) AS details;
select `itemId`, `itemName` from `demo_item` where itemId = FROM_BASE64('abcd');
COMMIT;
END
