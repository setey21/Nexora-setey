-- Proposed NEXORA company runtime role migration.
-- REVIEW ONLY. Do not execute without explicit database-owner approval.
-- This migration does not set a PostgreSQL password.
-- Reset the role password in Neon before enabling LOGIN.

BEGIN;

ALTER ROLE nexora_company_app
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOBYPASSRLS;

-- The company runtime role must not access Super Admin tables.
REVOKE ALL PRIVILEGES ON SCHEMA nexora_super_admin
  FROM nexora_company_app;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA nexora_super_admin
  FROM nexora_company_app;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA nexora_super_admin
  FROM nexora_company_app;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA nexora_super_admin
  FROM nexora_company_app;

GRANT CONNECT, TEMPORARY ON DATABASE neondb TO nexora_company_app;
GRANT USAGE ON SCHEMA public TO nexora_company_app;

-- All existing public application tables are granted DML. RLS remains the
-- tenant boundary and must remain enabled for company and ERP tables.
DO $$
DECLARE
  table_name text;
BEGIN
  FOR table_name IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relkind='r'
  LOOP
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO nexora_company_app',
      table_name
    );
  END LOOP;
END $$;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public
  TO nexora_company_app;

ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nexora_company_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO nexora_company_app;

-- Preserve the existing user_sessions tenant policy. Add a narrowly scoped
-- bootstrap policy so authentication can look up a token hash before a
-- company context is available.
DROP POLICY IF EXISTS user_sessions_session_bootstrap ON public.user_sessions;
CREATE POLICY user_sessions_session_bootstrap ON public.user_sessions
  FOR SELECT
  USING (
    token_hash::text = NULLIF(current_setting('app.session_token_hash', true), '')
  );

DROP POLICY IF EXISTS companies_verification_bootstrap ON public.companies;
CREATE POLICY companies_verification_bootstrap ON public.companies
  FOR SELECT
  USING (
    verification_code_hash::text =
      NULLIF(current_setting('app.company_verification_hash', true), '')
  );

COMMIT;

-- Separate Neon console step, after this SQL is approved and executed:
-- 1. Reset nexora_company_app password in Neon.
-- 2. Enable LOGIN for nexora_company_app.
-- 3. Add COMPANY_DATABASE_URL to the deployment environment.
