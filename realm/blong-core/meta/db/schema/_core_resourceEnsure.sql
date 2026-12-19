CREATE PROCEDURE _core_resourceEnsure(
    IN pResourceId VARBINARY(16),
    IN pTypeAlias VARCHAR(255),
    IN pResourceName VARCHAR(255)
)
BEGIN
    DECLARE vTypeId BIGINT;
    IF NOT EXISTS (SELECT 1 FROM core_resource WHERE resourceId = pResourceId)
        AND NOT EXISTS (
            SELECT 1
            FROM core_resource r
                JOIN core_type t ON t.typeId = r.typeId
            WHERE t.typeAlias = pTypeAlias
              AND r.resourceName = pResourceName
        ) THEN
        CALL _core_typeEnsure(pTypeAlias, vTypeId);
        INSERT INTO core_resource (resourceId, resourceName, typeId)
        VALUES (pResourceId, pResourceName, vTypeId);
    END IF;
END
