import 'dotenv/config';import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
const companyId='75ee6fd2-d9df-4ef7-b4b3-418296c4003c';
const membershipId='de947ced-401b-47a9-bcf0-3a23ea33d0fc';
const client=await pool.connect();
try{
 await client.query('BEGIN');
 let role=await client.query(`SELECT id FROM public.roles WHERE company_id=$1 AND role_code='COMPANY_ADMIN'`,[companyId]);
 let roleId;
 if(role.rowCount)roleId=role.rows[0].id;
 else{const r=await client.query(`INSERT INTO public.roles(company_id,role_code,role_name,description,is_system_role,is_editable,status) VALUES($1,'COMPANY_ADMIN','Company Administrator','Test company administrator',TRUE,FALSE,'ACTIVE') RETURNING id`,[companyId]);roleId=r.rows[0].id;}
 await client.query(`DELETE FROM public.role_permissions WHERE company_id=$1 AND role_id=$2`,[companyId,roleId]);
 await client.query(`
  INSERT INTO public.role_permissions(company_id,role_id,permission_id)
  SELECT $1,$2,id FROM public.permissions
  ON CONFLICT DO NOTHING
 `,[companyId,roleId]);
 await client.query(`
  INSERT INTO public.membership_roles(company_id,membership_id,role_id)
  VALUES($1,$2,$3) ON CONFLICT DO NOTHING
 `,[companyId,membershipId,roleId]);
 await client.query('COMMIT');
 console.log(JSON.stringify({companyId,membershipId,role:'COMPANY_ADMIN'}));
}catch(e){await client.query('ROLLBACK');console.error(e.message);process.exitCode=1;}finally{client.release();await pool.end();}
