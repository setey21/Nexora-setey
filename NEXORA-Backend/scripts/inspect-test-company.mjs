import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
try{
 const r=await pool.query(`SELECT id,status FROM public.companies WHERE id=$1`,['75ee6fd2-d9df-4ef7-b4b3-418296c4003c']);
 console.log(JSON.stringify(r.rows,null,2));
}finally{await pool.end();}
