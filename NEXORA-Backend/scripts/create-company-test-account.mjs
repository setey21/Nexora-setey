import 'dotenv/config';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const companyId='75ee6fd2-d9df-4ef7-b4b3-418296c4003c';
const username='setey';
const email='seteybrhaney8@gmail.com';
const password='setey1234567890';

const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
const client=await pool.connect();
try{
 await client.query('BEGIN');
 const company=await client.query('SELECT id FROM public.companies WHERE id=$1',[companyId]);
 if(!company.rowCount) throw new Error('Company not found.');
 await client.query(`UPDATE public.companies SET status='ACTIVE',updated_at=NOW() WHERE id=$1`,[companyId]);
 let user=await client.query(`SELECT id FROM public.users WHERE LOWER(username)=LOWER($1) OR LOWER(email)=LOWER($2) LIMIT 1`,[username,email]);
 let userId;
 if(user.rowCount){
  userId=user.rows[0].id;
  const hash=await bcrypt.hash(password,12);
  await client.query(`UPDATE public.users SET password_hash=$2,status='ACTIVE',updated_at=NOW() WHERE id=$1`,[user.rows[0].id,hash]);
 } else {
  const hash=await bcrypt.hash(password,12);
  const created=await client.query(`
   INSERT INTO public.users(username,email,password_hash,full_name,status,password_changed_at)
   VALUES($1,$2,$3,'Setey Test','ACTIVE',NOW()) RETURNING id
  `,[username,email.toLowerCase(),hash]);
  userId=created.rows[0].id;
 }
 await client.query(`
  INSERT INTO public.company_memberships(company_id,user_id,employee_code,status,joined_at)
  VALUES($1,$2,'TEST-001','ACTIVE',NOW())
  ON CONFLICT DO NOTHING
 `,[companyId,userId]);
 await client.query('COMMIT');
 console.log(JSON.stringify({companyId,username,email,membership:'ACTIVE'}));
}catch(error){await client.query('ROLLBACK');console.error(error.message);process.exitCode=1;}finally{client.release();await pool.end();}
