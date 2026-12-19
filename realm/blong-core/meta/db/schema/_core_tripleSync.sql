CREATE PROCEDURE _core_tripleSync(
    IN pSubjectId VARBINARY(16),
    IN pPredicateName VARCHAR(255),
    IN pObjectIdsJSON JSON
)
BEGIN
    DELETE t
    FROM core_triple t
    WHERE t.subjectId = pSubjectId
      AND t.predicateName = pPredicateName
      AND NOT EXISTS (
          SELECT 1
          FROM JSON_TABLE(
              pObjectIdsJSON,
              '$[*]' COLUMNS (objectId VARCHAR(64) PATH '$')
          ) AS j
          WHERE FROM_BASE64(JSON_UNQUOTE(j.objectId)) = t.objectId
      );
    INSERT INTO core_triple (subjectId, predicateName, objectId)
    SELECT pSubjectId,
        pPredicateName,
        FROM_BASE64(JSON_UNQUOTE(j.objectId))
    FROM JSON_TABLE(
        pObjectIdsJSON,
        '$[*]' COLUMNS (objectId VARCHAR(64) PATH '$')
    ) AS j
    WHERE NOT EXISTS (
        SELECT 1
        FROM core_triple t
        WHERE t.subjectId = pSubjectId
          AND t.predicateName = pPredicateName
          AND t.objectId = FROM_BASE64(JSON_UNQUOTE(j.objectId))
    );
    INSERT INTO core_counter (counterName, counterValue)
    VALUES ('access_pathRefresh.generation', 1)
    ON DUPLICATE KEY UPDATE counterValue = counterValue + 1;
END
