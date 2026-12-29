import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
try{
 const tables=['users','company_memberships','branches','departments','roles','permissions','role_permissions','membership_roles','user_sessions','company_audit_logs','company_general_settings','company_preferences','company_notification_settings','company_security_policies','company_module_settings','company_backup_jobs'];
 for(const table of tables){
  const r=await pool.query(`SELECT ordinal_position,column_name,data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,[table]);
  console.log(`TABLE ${table}`);
  for(const x of r.rows) console.log(`${x.ordinal_position}|${x.column_name}|${x.data_type}|${x.is_nullable}|${x.column_default||''}`);
 }
}finally{await pool.end();}
