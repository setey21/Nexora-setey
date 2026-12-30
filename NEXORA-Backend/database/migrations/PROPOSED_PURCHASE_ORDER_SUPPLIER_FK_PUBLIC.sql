-- Migration 023: Re-point purchase order supplier FK to public.erp_parties
-- Validates existing purchase orders before replacing the constraint.
-- NOT EXECUTED against production automatically.

DO $$
DECLARE
  invalid_count INT;
BEGIN
  SELECT COUNT(*) INTO invalid_count
  FROM public.erp_purchase_orders po
  WHERE po.supplier_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.erp_parties p
      WHERE p.id = po.supplier_id
        AND p.company_id = po.company_id
        AND p.party_type = 'SUPPLIER'
    );

  IF invalid_count > 0 THEN
    RAISE EXCEPTION 'Migration 023 aborted: % purchase order(s) reference invalid or non-supplier parties.', invalid_count;
  END IF;
END $$;

ALTER TABLE public.erp_purchase_orders
  DROP CONSTRAINT IF EXISTS erp_purchase_orders_company_supplier_fkey;

ALTER TABLE public.erp_purchase_orders
  ADD CONSTRAINT erp_purchase_orders_company_supplier_fkey
  FOREIGN KEY (company_id, supplier_id)
  REFERENCES public.erp_parties(company_id, id)
  ON DELETE RESTRICT;
