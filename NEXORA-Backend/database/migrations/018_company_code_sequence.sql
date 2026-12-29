CREATE SEQUENCE IF NOT EXISTS public.nexora_company_code_seq
  AS bigint
  INCREMENT BY 1
  MINVALUE 1
  NO MAXVALUE
  START WITH 1
  CACHE 1;

DO $$
DECLARE
  max_suffix bigint;
BEGIN
  SELECT COALESCE(MAX(
    NULLIF(
      substring(
        company_code
        FROM '^NXR-' || to_char(CURRENT_DATE, 'YYYY') || '-([0-9]{6})$'
      ),
      ''
    )::bigint
  ),0)
  INTO max_suffix
  FROM public.companies;

  PERFORM setval(
    'public.nexora_company_code_seq',
    GREATEST(max_suffix,1),
    max_suffix > 0
  );

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexora_company_app') THEN
    GRANT USAGE ON SEQUENCE public.nexora_company_code_seq TO nexora_company_app;
  END IF;
END $$;
