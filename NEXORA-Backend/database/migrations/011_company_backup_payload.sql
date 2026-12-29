ALTER TABLE public.company_backup_jobs
  ADD COLUMN IF NOT EXISTS backup_payload JSONB;
