import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
try{
 const role=await pool.query(`SELECT rolname,rolbypassrls FROM pg_roles WHERE rolname='nexora_company_app'`);
 const rls=await pool.query(`SELECT tablename,rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename IN ('users','company_memberships','branches','departments','roles','role_permissions','membership_roles','user_sessions','company_audit_logs') ORDER BY tablename`);
 const policies=await pool.query(`SELECT tablename,policyname FROM pg_policies WHERE schemaname='public' ORDER BY tablename,policyname`);
 console.log(JSON.stringify({role:role.rows,rls:rls.rows,policies:policies.rows},null,2));
}finally{await pool.end();}
