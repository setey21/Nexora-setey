CREATE POLICY users_employee_registration ON public.users
FOR INSERT
WITH CHECK (
  id::text = NULLIF(current_setting('app.employee_registration_user_id', true), '')
  AND EXISTS (
    SELECT 1
    FROM public.company_memberships actor
    JOIN public.membership_roles mr
      ON mr.company_id = actor.company_id
     AND mr.membership_id = actor.id
    JOIN public.role_permissions rp
      ON rp.company_id = mr.company_id
     AND rp.role_id = mr.role_id
    JOIN public.permissions permission
      ON permission.id = rp.permission_id
    WHERE actor.id::text = NULLIF(
        current_setting('app.employee_registration_actor_membership_id', true),
        ''
      )
      AND actor.company_id::text = NULLIF(
        current_setting('app.current_company_id', true),
        ''
      )
      AND actor.status = 'ACTIVE'
      AND permission.permission_key = ANY(ARRAY[
        'users.create',
        'settings.users.create',
        'settings.security-user-management.create',
        'settings-security-user-management.create'
      ])
  )
  AND EXISTS (
    SELECT 1
    FROM public.erp_parties employee
    WHERE employee.id::text = NULLIF(
        current_setting('app.employee_registration_employee_id', true),
        ''
      )
      AND employee.company_id::text = NULLIF(
        current_setting('app.current_company_id', true),
        ''
      )
      AND employee.party_type = 'EMPLOYEE'
  )
);
