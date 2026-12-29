DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='nexora_company_app') THEN
    CREATE ROLE nexora_company_app NOLOGIN;
  END IF;
END $$;

DO $$
BEGIN
  EXECUTE format('GRANT nexora_company_app TO %I', current_user);
END $$;

GRANT USAGE ON SCHEMA public TO nexora_company_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nexora_company_app;

ALTER TABLE public.company_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_general_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_security_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_module_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_backup_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_memberships_tenant ON public.company_memberships;
CREATE POLICY company_memberships_tenant ON public.company_memberships
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS branches_tenant ON public.branches;
CREATE POLICY branches_tenant ON public.branches
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS departments_tenant ON public.departments;
CREATE POLICY departments_tenant ON public.departments
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS roles_tenant ON public.roles;
CREATE POLICY roles_tenant ON public.roles
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS role_permissions_tenant ON public.role_permissions;
CREATE POLICY role_permissions_tenant ON public.role_permissions
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS membership_roles_tenant ON public.membership_roles;
CREATE POLICY membership_roles_tenant ON public.membership_roles
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS user_sessions_tenant ON public.user_sessions;
CREATE POLICY user_sessions_tenant ON public.user_sessions
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_audit_logs_tenant ON public.company_audit_logs;
CREATE POLICY company_audit_logs_tenant ON public.company_audit_logs
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_general_settings_tenant ON public.company_general_settings;
CREATE POLICY company_general_settings_tenant ON public.company_general_settings
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_preferences_tenant ON public.company_preferences;
CREATE POLICY company_preferences_tenant ON public.company_preferences
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_notification_settings_tenant ON public.company_notification_settings;
CREATE POLICY company_notification_settings_tenant ON public.company_notification_settings
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_security_policies_tenant ON public.company_security_policies;
CREATE POLICY company_security_policies_tenant ON public.company_security_policies
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_module_settings_tenant ON public.company_module_settings;
CREATE POLICY company_module_settings_tenant ON public.company_module_settings
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

DROP POLICY IF EXISTS company_backup_jobs_tenant ON public.company_backup_jobs;
CREATE POLICY company_backup_jobs_tenant ON public.company_backup_jobs
  USING (company_id::text=NULLIF(current_setting('app.current_company_id', true),''))
  WITH CHECK (company_id::text=NULLIF(current_setting('app.current_company_id', true),''));

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS users_tenant ON public.users;
CREATE POLICY users_tenant ON public.users
  USING (
    EXISTS (
      SELECT 1 FROM public.company_memberships cm
      WHERE cm.user_id=users.id
        AND cm.company_id::text=NULLIF(current_setting('app.current_company_id', true),'')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.company_memberships cm
      WHERE cm.user_id=users.id
        AND cm.company_id::text=NULLIF(current_setting('app.current_company_id', true),'')
    )
  );

ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS permissions_catalog_read ON public.permissions;
CREATE POLICY permissions_catalog_read ON public.permissions
  USING (TRUE)
  WITH CHECK (FALSE);

ALTER TABLE public.company_memberships
  ADD COLUMN IF NOT EXISTS failed_login_attempts SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;

