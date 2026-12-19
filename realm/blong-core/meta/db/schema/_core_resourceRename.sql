CREATE PROCEDURE _core_resourceRename(
    IN pResourceId VARBINARY(16),
    IN pResourceName VARCHAR(255)
)
BEGIN
    UPDATE core_resource
    SET resourceName = pResourceName
    WHERE resourceId = pResourceId;
END
