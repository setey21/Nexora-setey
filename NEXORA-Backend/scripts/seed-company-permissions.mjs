import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';
const pool=new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));
const permissions=[
 ['settings.general','view'],['settings.general','update'],
 ['settings.company-preferences','view'],['settings.company-preferences','update'],
 ['users','read'],['users','create'],['users','update'],
 ['branches','read'],['branches','create'],['branches','update'],
 ['departments','read'],['departments','create'],['departments','update'],
 ['roles','read'],['roles','create'],['roles','update'],['roles','manage'],
 ['audit','read'],
 ['general','read'],['general','update'],['preferences','read'],['preferences','update'],
 ['notifications','read'],['notifications','update'],['security','read'],['security','update'],
 ['modules','read'],['modules','update'],
 ['backups','read'],['backups','create'],['backups','manage'],['backups','restore'],
 ['subscription','read'],['system','read']
];
try{
 for(const [moduleKey,actionKey] of permissions){
  await pool.query(`
   INSERT INTO public.permissions(permission_key,module_key,action_key,description)
   VALUES($1,$2,$3,$4)
   ON CONFLICT DO NOTHING
  `  ,[`${moduleKey}.${actionKey}`,moduleKey,actionKey,`${moduleKey} ${actionKey}`]);
 }
 console.log(`Seeded ${permissions.length} company permissions.`);
}finally{await pool.end();}
