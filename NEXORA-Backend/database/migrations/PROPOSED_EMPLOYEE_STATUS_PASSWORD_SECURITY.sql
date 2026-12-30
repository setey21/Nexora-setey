BEGIN;
-- Employee status and password security normalization for public.erp_parties.
-- This migration does not modify nexora_super_admin.erp_parties.

LOCK TABLE public.erp_parties IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  invalid_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO invalid_count
  FROM public.erp_parties
  WHERE UPPER(BTRIM(COALESCE(status, ''))) NOT IN ('ACTIVE', 'INACTIVE', 'IN', 'A', 'I');

  IF invalid_count > 0 THEN
    RAISE EXCEPTION
      'Employee status migration aborted: % party status value(s) are outside the known legacy set.',
      invalid_count;
  END IF;
END $$;

UPDATE public.erp_parties
SET status = CASE
      WHEN UPPER(BTRIM(status)) IN ('INACTIVE', 'IN', 'I') THEN 'INACTIVE'
      ELSE 'ACTIVE'
    END,
    data = (
      COALESCE(data, '{}'::jsonb)
      - 'password'
      - 'passwordHash'
      - 'password_hash'
      - 'accountPassword'
      - 'initialPassword'
      - 'confirmPassword'
    ) || jsonb_build_object(
      'status',
      CASE
        WHEN UPPER(BTRIM(status)) IN ('INACTIVE', 'IN', 'I') THEN 'INACTIVE'
        ELSE 'ACTIVE'
      END
    ),
    updated_at = CASE
      WHEN UPPER(BTRIM(status)) IN ('INACTIVE', 'IN', 'I')
        AND status = 'INACTIVE'
        AND (COALESCE(data, '{}'::jsonb) ->> 'status') = 'INACTIVE'
        AND NOT (
          COALESCE(data, '{}'::jsonb) ? 'password'
          OR COALESCE(data, '{}'::jsonb) ? 'passwordHash'
          OR COALESCE(data, '{}'::jsonb) ? 'password_hash'
          OR COALESCE(data, '{}'::jsonb) ? 'accountPassword'
          OR COALESCE(data, '{}'::jsonb) ? 'initialPassword'
          OR COALESCE(data, '{}'::jsonb) ? 'confirmPassword'
        )
      THEN updated_at
      ELSE NOW()
    END;

ALTER TABLE public.erp_parties
  DROP CONSTRAINT IF EXISTS erp_parties_status_check;

ALTER TABLE public.erp_parties
  ADD CONSTRAINT erp_parties_status_check
  CHECK (status IN ('ACTIVE', 'INACTIVE'));

CREATE OR REPLACE FUNCTION public.normalize_erp_party_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  normalized_status TEXT;
BEGIN
  normalized_status := UPPER(BTRIM(COALESCE(NEW.status, '')));

  IF normalized_status IN ('INACTIVE', 'IN', 'I') THEN
    normalized_status := 'INACTIVE';
  ELSIF normalized_status IN ('ACTIVE', 'A') THEN
    normalized_status := 'ACTIVE';
  ELSE
    RAISE EXCEPTION 'Invalid party status %. Allowed values are ACTIVE and INACTIVE.', NEW.status
      USING ERRCODE = '23514',
            CONSTRAINT = 'erp_parties_status_check';
  END IF;

  NEW.status := normalized_status;
  NEW.data :=
    (
      COALESCE(NEW.data, '{}'::jsonb)
      - 'password'
      - 'passwordHash'
      - 'password_hash'
      - 'accountPassword'
      - 'initialPassword'
      - 'confirmPassword'
    ) || jsonb_build_object('status', normalized_status);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS normalize_erp_party_status_trigger ON public.erp_parties;

CREATE TRIGGER normalize_erp_party_status_trigger
BEFORE INSERT OR UPDATE OF status, data ON public.erp_parties
FOR EACH ROW
EXECUTE FUNCTION public.normalize_erp_party_status();

COMMIT;
