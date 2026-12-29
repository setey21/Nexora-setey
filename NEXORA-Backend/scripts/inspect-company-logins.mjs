import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
try{
 const r=await pool.query(`
  SELECT c.id company_id,c.company_code,c.company_name,c.status,m.id membership_id,u.username,u.status user_status,m.status membership_status
  FROM public.companies c
  LEFT JOIN public.company_memberships m ON m.company_id=c.id
  LEFT JOIN public.users u ON u.id=m.user_id
  ORDER BY c.created_at DESC LIMIT 20
 `);
 console.log(JSON.stringify(r.rows,null,2));
}finally{await pool.end();}
