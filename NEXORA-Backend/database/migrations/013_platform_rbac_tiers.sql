-- Platform role tiers:
-- OWNER: full platform control
-- ADMIN: operational company/platform administration
-- SUPPORT: read and limited support operations

INSERT INTO nexora_super_admin.super_admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM nexora_super_admin.super_admin_roles r
CROSS JOIN nexora_super_admin.super_admin_permissions p
WHERE r.role_code = 'PLATFORM_OWNER'
ON CONFLICT DO NOTHING;

DELETE FROM nexora_super_admin.super_admin_role_permissions rp
USING nexora_super_admin.super_admin_roles r
WHERE rp.role_id = r.id
  AND r.role_code IN ('PLATFORM_ADMIN', 'SUPPORT_ADMIN');

INSERT INTO nexora_super_admin.super_admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM nexora_super_admin.super_admin_roles r
JOIN nexora_super_admin.super_admin_permissions p
  ON p.permission_code IN (
    'audit.view',
    'company.activate','company.manage','company.read','company.register','company.suspend','company.update',
    'password.reset','platform.settings','platform.settings.read',
    'session.manage','session.read','session.revoke',
    'subscription.manage','subscription.read',
    'verification_code.read','verification_code.regenerate','verification_code.revoke'
  )
WHERE r.role_code = 'PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO nexora_super_admin.super_admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM nexora_super_admin.super_admin_roles r
JOIN nexora_super_admin.super_admin_permissions p
  ON p.permission_code IN (
    'audit.view','company.read','session.read','subscription.read','verification_code.read'
  )
WHERE r.role_code = 'SUPPORT_ADMIN'
ON CONFLICT DO NOTHING;
