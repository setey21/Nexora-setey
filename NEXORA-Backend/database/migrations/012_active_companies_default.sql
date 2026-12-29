ALTER TABLE public.companies
  ALTER COLUMN status SET DEFAULT 'ACTIVE';

UPDATE public.companies
SET status='ACTIVE',
    updated_at=NOW()
WHERE status='PENDING_REVIEW';
