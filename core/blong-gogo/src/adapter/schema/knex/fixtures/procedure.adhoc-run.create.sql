CREATE PROCEDURE `_adhoc_test_success`(IN pId VARCHAR(10))
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 @_blongSqlState = RETURNED_SQLSTATE, @_blongErrno = MYSQL_ERRNO, @_blongError = MESSAGE_TEXT;
        ROLLBACK;
        SELECT
            '__error' AS resultSetName,
            JSON_OBJECT('operation', 'unknown') AS details;
        SELECT
            'multiCrud.database' AS errorName,
            @_blongError AS errorMessage,
            JSON_OBJECT('sqlState', @_blongSqlState, 'mysqlErrno', @_blongErrno) AS errorDetails;
    END;
    START TRANSACTION;
    DELETE
    FROM `t`
    WHERE `id` = 'x';
    SELECT
        'r' AS resultSetName,
        JSON_OBJECT('table', 't') AS details;
    SELECT
        `id`
    FROM `t`;
    COMMIT;
END
