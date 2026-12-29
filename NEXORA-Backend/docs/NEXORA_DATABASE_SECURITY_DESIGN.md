# NEXORA Database Security Design

## Status

Design only. No RLS, role, grant, constraint or migration change is approved or applied.

## Application database role

Use a dedicated company application role with:

- `NOSUPERUSER`
- `NOBYPASSRLS`
- `NOCREATEDB`
- `NOCREATEROLE`
- `NOINHERIT` or explicitly inherited role only after review
- login only if runtime requires direct login

Grants should be table-operation specific and sequence/function specific. No Super Admin schema access.

Production `neondb_owner` is not a safe application role because it is `BYPASSRLS=true`.

## Tenant context

The backend must derive company identity from verified authentication/membership.

Protected operations must:

1. begin a transaction on one checked-out client;
2. set `app.current_company_id` with parameterized `set_config(..., true)`;
3. execute protected queries on that client;
4. commit or roll back;
5. release the client.

Pool-level persistent context and client-provided company identity are unsafe.

## RLS

Direct tenant tables require policies with:

- `USING (company_id::text = NULLIF(current_setting('app.current_company_id', true), ''))`
- matching `WITH CHECK`.

Policies require table-owner/FORCE RLS review and should not claim isolation merely from policy names.

Line tables require child and parent tenant ownership. The design must also validate item/store/party/account/fiscal/branch/membership references.

`companies` needs an access model reviewed with memberships and Super Admin separation.

Shared permissions remain readable according to approved catalog policy. Company role assignments remain tenant-owned.

Super Admin tables remain in `nexora_super_admin` and must not receive company tenant policies.

## Least privilege

Before grants:

- inventory table/sequence/function usage;
- remove broad public schema writes;
- separate privileged migration/admin role;
- avoid application access to Super Admin tables;
- review SECURITY DEFINER functions and `search_path`.

## Migration gate

No RLS migration or role migration should run until test branch identity, test administrator, SQL review, rollback/recovery and approved test fixtures are verified.

Production changes require separate explicit approval.
