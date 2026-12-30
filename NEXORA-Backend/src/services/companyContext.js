export function validateCompanyId(companyId) {
  if (typeof companyId !== 'string' || !companyId.trim()) {
    throw new Error('A verified company context is required.');
  }
  return companyId.trim();
}

export async function withCompanyContext(client, companyId, operation) {
  const verifiedCompanyId = validateCompanyId(companyId);
  if (typeof operation !== 'function') {
    throw new TypeError('A company-context operation is required.');
  }
  await client.query(
    "SELECT set_config('app.current_company_id', $1::text, true)",
    [verifiedCompanyId]
  );
  return operation(client);
}

export function clearCompanyContextOnConnect(client, callback) {
  client.query(`
    SELECT set_config('app.current_company_id', '', false),
           set_config('app.session_token_hash', '', false),
           set_config('app.company_verification_hash', '', false),
           set_config('app.employee_registration_user_id', '', false),
           set_config('app.employee_registration_employee_id', '', false),
           set_config('app.employee_registration_actor_membership_id', '', false)
  `, error => callback(error));
}
