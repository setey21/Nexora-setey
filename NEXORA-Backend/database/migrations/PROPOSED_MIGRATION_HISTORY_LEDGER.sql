-- Migration 021: Create migration history ledger
-- Does NOT falsely mark migrations 001-020 as executed.
-- NOT EXECUTED against production automatically.

CREATE TABLE IF NOT EXISTS public.nexora_migration_history (
  id BIGSERIAL PRIMARY KEY,
  migration_name VARCHAR(255) NOT NULL UNIQUE,
  checksum_sha256 VARCHAR(64),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  applied_by TEXT NOT NULL DEFAULT current_user
);
