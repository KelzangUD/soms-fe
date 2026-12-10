-- Test DB only. Run after registering the Warranty Management module and approval page.
-- Grants View and Update to RM and GM. Safe to rerun.
USE tashicell_soms_test_db;

START TRANSACTION;

UPDATE dbo_mst_role_permission rp
JOIN dbo_mst_role r ON r.role_id = rp.role_id AND r.status = 'Active'
JOIN dbo_mst_page pg ON pg.page_id = rp.page AND pg.status = 'Active'
JOIN dbo_mst_module m ON m.module_id = pg.module AND m.status = 'Active'
JOIN dbo_mst_permission p ON p.permission_id = rp.permission_id AND p.status = 'Active'
SET rp.status = 'Active',
    rp.last_updated_by = 'migration',
    rp.last_update_date = CURRENT_TIMESTAMP
WHERE DATABASE() = 'tashicell_soms_test_db'
  AND r.role_name IN ('Regional Manager', 'General Manager')
  AND m.module_name = 'Warranty Management'
  AND pg.page_name = 'Warranty Replacement Approval'
  AND p.permission_name IN ('View', 'Update')
  AND NOT (rp.status <=> 'Active');

-- Role_Permission uses an identity column, so the database allocates the ID.
INSERT INTO dbo_mst_role_permission
    (role_id, permission_id, page, status, created_by, creation_date)
SELECT r.role_id, p.permission_id, pg.page_id, 'Active', 'migration', CURRENT_TIMESTAMP
FROM dbo_mst_role r
JOIN dbo_mst_module m ON m.module_name = 'Warranty Management' AND m.status = 'Active'
JOIN dbo_mst_page pg ON pg.module = m.module_id
    AND pg.page_name = 'Warranty Replacement Approval' AND pg.status = 'Active'
JOIN dbo_mst_permission p ON p.permission_name IN ('View', 'Update') AND p.status = 'Active'
WHERE DATABASE() = 'tashicell_soms_test_db'
  AND r.role_name IN ('Regional Manager', 'General Manager') AND r.status = 'Active'
  AND NOT EXISTS (
      SELECT 1 FROM dbo_mst_role_permission rp
      WHERE rp.role_id = r.role_id AND rp.page = pg.page_id AND rp.permission_id = p.permission_id
  );

-- Expect four rows with grant_status = Active. NULL IDs identify missing prerequisites.
SELECT wanted.role_name, wanted_permission.permission_name, r.role_id,
       m.module_id, pg.page_id, p.permission_id, rp.status AS grant_status
FROM (SELECT 'Regional Manager' AS role_name UNION ALL SELECT 'General Manager') wanted
CROSS JOIN (SELECT 'View' AS permission_name UNION ALL SELECT 'Update') wanted_permission
LEFT JOIN dbo_mst_role r ON r.role_name = wanted.role_name AND r.status = 'Active'
LEFT JOIN dbo_mst_module m ON m.module_name = 'Warranty Management' AND m.status = 'Active'
LEFT JOIN dbo_mst_page pg ON pg.module = m.module_id
    AND pg.page_name = 'Warranty Replacement Approval' AND pg.status = 'Active'
LEFT JOIN dbo_mst_permission p ON p.permission_name = wanted_permission.permission_name AND p.status = 'Active'
LEFT JOIN dbo_mst_role_permission rp ON rp.role_id = r.role_id
    AND rp.page = pg.page_id AND rp.permission_id = p.permission_id
ORDER BY wanted.role_name, wanted_permission.permission_name;

-- In the same SQL connection, run COMMIT only if all four grants are Active.
-- Otherwise run ROLLBACK and check the missing or inactive master records.
