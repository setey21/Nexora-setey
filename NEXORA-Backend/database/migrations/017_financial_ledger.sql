CREATE TABLE IF NOT EXISTS public.erp_chart_of_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  account_code VARCHAR(30) NOT NULL,
  account_name VARCHAR(255) NOT NULL,
  account_type VARCHAR(30) NOT NULL,
  parent_account_id UUID,
  normal_balance VARCHAR(10) NOT NULL,
  is_control_account BOOLEAN NOT NULL DEFAULT FALSE,
  is_system_account BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, account_code)
);

CREATE TABLE IF NOT EXISTS public.erp_journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  fiscal_period_id UUID,
  journal_number VARCHAR(100) NOT NULL,
  journal_date DATE NOT NULL,
  reference_number VARCHAR(100),
  description TEXT,
  source_module VARCHAR(50),
  source_document_id UUID,
  status VARCHAR(20) NOT NULL DEFAULT 'POSTED',
  total_debit NUMERIC(18,4) NOT NULL DEFAULT 0,
  total_credit NUMERIC(18,4) NOT NULL DEFAULT 0,
  created_by_membership_id UUID,
  posted_by_membership_id UUID,
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, journal_number)
);

CREATE TABLE IF NOT EXISTS public.erp_journal_entry_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  journal_entry_id UUID NOT NULL,
  account_id UUID NOT NULL,
  description TEXT,
  debit NUMERIC(18,4) NOT NULL DEFAULT 0,
  credit NUMERIC(18,4) NOT NULL DEFAULT 0,
  party_id UUID,
  branch_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS erp_journal_entries_company_date_idx
  ON public.erp_journal_entries(company_id, journal_date);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='erp_journal_entries_company_id_key'
      AND conrelid='public.erp_journal_entries'::regclass
  ) THEN
    ALTER TABLE public.erp_journal_entries
      ADD CONSTRAINT erp_journal_entries_company_id_key UNIQUE (company_id,id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='erp_journal_entry_lines_journal_entry_company_fkey'
      AND conrelid='public.erp_journal_entry_lines'::regclass
  ) THEN
    ALTER TABLE public.erp_journal_entry_lines
      ADD CONSTRAINT erp_journal_entry_lines_journal_entry_company_fkey
      FOREIGN KEY (company_id,journal_entry_id)
      REFERENCES public.erp_journal_entries(company_id,id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='erp_journal_entry_lines_account_company_fkey'
      AND conrelid='public.erp_journal_entry_lines'::regclass
  ) THEN
    ALTER TABLE public.erp_journal_entry_lines
      ADD CONSTRAINT erp_journal_entry_lines_account_company_fkey
      FOREIGN KEY (company_id,account_id)
      REFERENCES public.erp_chart_of_accounts(company_id,id) ON DELETE RESTRICT;
  END IF;
END $$;
