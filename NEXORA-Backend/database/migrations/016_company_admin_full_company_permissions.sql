INSERT INTO public.role_permissions(company_id,role_id,permission_id)
SELECT r.company_id,r.id,p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.role_code='COMPANY_ADMIN'
ON CONFLICT DO NOTHING;
