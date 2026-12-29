export async function replaceCompanyRolePermissions(client, { companyId, roleId, permissionIds }) {
  const uniquePermissionIds = [...new Set(permissionIds.map(id => id.toLowerCase()))];
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.current_company_id',$1,true)", [companyId]);
    const role = await client.query(
      'SELECT id FROM public.roles WHERE id=$1 AND company_id=$2 FOR UPDATE',
      [roleId, companyId]
    );
    if (!role.rowCount) {
      await client.query('ROLLBACK');
      return { roleFound: false };
    }

    const permissionResult = uniquePermissionIds.length
      ? await client.query(
        'SELECT id FROM public.permissions WHERE id=ANY($1::uuid[])',
        [uniquePermissionIds]
      )
      : { rows: [] };
    const validPermissionIds = new Set(permissionResult.rows.map(permission => permission.id));
    const invalidPermissionIds = uniquePermissionIds.filter(id => !validPermissionIds.has(id));
    if (invalidPermissionIds.length) {
      await client.query('ROLLBACK');
      return { roleFound: true, invalidPermissionIds };
    }

    await client.query(
      'DELETE FROM public.role_permissions WHERE company_id=$1 AND role_id=$2',
      [companyId, roleId]
    );
    if (uniquePermissionIds.length) {
      await client.query(`
        INSERT INTO public.role_permissions(company_id,role_id,permission_id)
        SELECT $1,$2,p.id
        FROM public.permissions p
        WHERE p.id=ANY($3::uuid[])
        ON CONFLICT DO NOTHING
      `, [companyId, roleId, uniquePermissionIds]);
    }
    await client.query('COMMIT');
    return { roleFound: true, invalidPermissionIds: [] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
