ALTER TABLE public.company_preferences
  ADD COLUMN IF NOT EXISTS default_branch_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'company_preferences_default_branch_company_fk'
  ) THEN
    ALTER TABLE public.company_preferences
      ADD CONSTRAINT company_preferences_default_branch_company_fk
      FOREIGN KEY (company_id, default_branch_id)
      REFERENCES public.branches(company_id, id);
  END IF;
END $$;
