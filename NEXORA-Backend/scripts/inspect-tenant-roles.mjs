import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
try{
 const r=await pool.query(`
  SELECT rolname,rolsuper,rolbypassrls
  FROM pg_roles
  WHERE rolname NOT LIKE 'pg_%'
  ORDER BY rolname
 `);
 const rls=await pool.query(`
  SELECT n.nspname,t.relname,t.relrowsecurity,t.relforcerowsecurity
  FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
  WHERE n.nspname='public'
    AND t.relname IN ('users','company_memberships','branches','departments','roles','permissions','role_permissions','membership_roles','user_sessions','company_audit_logs')
  ORDER BY t.relname
 `);
 console.log(JSON.stringify({roles:r.rows,rls:rls.rows},null,2));
}finally{await pool.end();}
