ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS verification_code_hash TEXT,
  ADD COLUMN IF NOT EXISTS verification_code_ciphertext TEXT,
  ADD COLUMN IF NOT EXISTS verification_code_iv TEXT,
  ADD COLUMN IF NOT EXISTS verification_code_auth_tag TEXT,
  ADD COLUMN IF NOT EXISTS verification_code_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_code_status VARCHAR(20),
  ADD COLUMN IF NOT EXISTS verification_code_generated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_code_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verification_code_attempts INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'companies_verification_code_status_check'
  ) THEN
    ALTER TABLE public.companies
      ADD CONSTRAINT companies_verification_code_status_check
      CHECK (verification_code_status IS NULL OR verification_code_status IN ('ACTIVE','VERIFIED','EXPIRED','REVOKED'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS companies_verification_code_hash_uk
  ON public.companies (verification_code_hash)
  WHERE verification_code_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS companies_verification_code_status_idx
  ON public.companies (verification_code_status);

INSERT INTO nexora_super_admin.super_admin_permissions
  (permission_code,permission_name,module,description)
VALUES
  ('verification_code.read','Read Company Verification Codes','verification_code','View company verification codes.'),
  ('verification_code.regenerate','Regenerate Company Verification Codes','verification_code','Regenerate company verification codes.'),
  ('verification_code.revoke','Revoke Company Verification Codes','verification_code','Revoke company verification codes.')
ON CONFLICT DO NOTHING;

INSERT INTO nexora_super_admin.super_admin_role_permissions (role_id,permission_id)
SELECT r.id,p.id
FROM nexora_super_admin.super_admin_roles r
JOIN nexora_super_admin.super_admin_permissions p ON p.permission_code IN (
  'verification_code.read','verification_code.regenerate','verification_code.revoke'
)
WHERE r.role_code='PLATFORM_OWNER'
ON CONFLICT DO NOTHING;

INSERT INTO nexora_super_admin.super_admin_role_permissions (role_id,permission_id)
SELECT r.id,p.id
FROM nexora_super_admin.super_admin_roles r
JOIN nexora_super_admin.super_admin_permissions p ON p.permission_code='verification_code.read'
WHERE r.role_code='PLATFORM_ADMIN'
ON CONFLICT DO NOTHING;
