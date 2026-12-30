-- Migration 022: Reconcile employee records from nexora_super_admin.erp_parties into public.erp_parties
-- Preserves original UUIDs, company_id, party_type, code, name, JSONB data, status, and timestamps.
-- Never deletes original rows from nexora_super_admin.erp_parties.
-- Stops safely if an existing public UUID conflicts on company_id, party_type, or code.
-- NOT EXECUTED against production automatically.

LOCK TABLE public.erp_parties IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  conflict_count INT;
BEGIN
  SELECT COUNT(*) INTO conflict_count
  FROM nexora_super_admin.erp_parties src
  JOIN public.erp_parties dst ON dst.id = src.id
  WHERE dst.company_id IS DISTINCT FROM src.company_id
     OR dst.party_type IS DISTINCT FROM src.party_type
     OR dst.code IS DISTINCT FROM src.code;

  IF conflict_count > 0 THEN
    RAISE EXCEPTION 'Reconciliation aborted: % conflicting UUID record(s) found in public.erp_parties.', conflict_count;
  END IF;
END $$;

INSERT INTO public.erp_parties (
  id, company_id, party_type, code, name, data, status, created_at, updated_at
)
SELECT
  src.id, src.company_id, src.party_type, src.code, src.name,
  src.data, src.status, src.created_at, src.updated_at
FROM nexora_super_admin.erp_parties src
WHERE src.party_type = 'EMPLOYEE'
  AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = src.company_id)
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
  unmatched_count INT;
BEGIN
  SELECT COUNT(*) INTO unmatched_count
  FROM public.company_memberships m
  WHERE m.employee_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.erp_parties p
      WHERE p.id = m.employee_id
        AND p.company_id = m.company_id
        AND p.party_type = 'EMPLOYEE'
    );

  IF unmatched_count > 0 THEN
    RAISE EXCEPTION 'Reconciliation validation failed: % linked membership(s) do not match public.erp_parties.', unmatched_count;
  END IF;
END $$;
