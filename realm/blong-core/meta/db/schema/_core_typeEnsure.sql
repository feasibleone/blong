CREATE PROCEDURE _core_typeEnsure(
    IN pTypeAlias VARCHAR(255),
    OUT pTypeId BIGINT
)
BEGIN
    INSERT INTO core_type (typeAlias)
    VALUES (pTypeAlias)
    ON DUPLICATE KEY UPDATE typeId = LAST_INSERT_ID(typeId);
    SET pTypeId = LAST_INSERT_ID();
END
