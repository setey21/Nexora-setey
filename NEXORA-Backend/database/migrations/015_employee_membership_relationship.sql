ALTER TABLE public.company_memberships
  ADD COLUMN IF NOT EXISTS employee_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='memberships_employee_company_fk'
      AND conrelid='public.company_memberships'::regclass
  ) THEN
    ALTER TABLE public.company_memberships
      ADD CONSTRAINT memberships_employee_company_fk
      FOREIGN KEY (employee_id, company_id)
      REFERENCES public.erp_parties(id, company_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS company_memberships_company_employee_unique
  ON public.company_memberships(company_id, employee_id)
  WHERE employee_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_memberships_company_employee
  ON public.company_memberships(company_id, employee_id);
