BEGIN;

CREATE TABLE IF NOT EXISTS nexora_super_admin.platform_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  platform_name VARCHAR(120) NOT NULL DEFAULT 'NEXORA Platform',
  support_email VARCHAR(255),
  support_phone VARCHAR(40),
  website VARCHAR(255),
  updated_by UUID REFERENCES nexora_super_admin.super_admins(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO nexora_super_admin.platform_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

COMMIT;
