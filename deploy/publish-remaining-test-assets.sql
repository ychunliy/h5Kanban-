-- Target: h5kanban-test.geeksdom.com.cn / grxplore_assets_test
-- The other 85 assets have already been published through the API.
START TRANSACTION;

UPDATE `grxplore_assets_test`.`assets`
SET `status` = 'published',
    `operatorName` = '批量发布',
    `updatedAt` = DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%s.000Z')
WHERE `status` = 'draft'
  AND `id` IN (
    '227f092b-6190-4a30-9f35-0392092280c0',
    '3a589b2e-9287-466d-a263-e07beb6beeb6',
    '59e18245-549d-41d2-bc6e-97a0ec920080'
  );

COMMIT;

SELECT COUNT(*) AS total,
       SUM(CASE WHEN `status` = 'published' THEN 1 ELSE 0 END) AS published,
       SUM(CASE WHEN `status` = 'draft' THEN 1 ELSE 0 END) AS unpublished
FROM `grxplore_assets_test`.`assets`;
