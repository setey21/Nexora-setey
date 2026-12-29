import 'dotenv/config';
import pg from 'pg';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool({
  ...createPostgresConnectionConfig(process.env.DATABASE_URL)
});

try {
  const tables = await pool.query(`
    SELECT table_schema,table_name
    FROM information_schema.tables
    WHERE table_schema IN ('public','nexora_super_admin')
      AND table_type='BASE TABLE'
    ORDER BY table_schema,table_name
  `);
  const columns = await pool.query(`
    SELECT table_schema,table_name,column_name,ordinal_position,data_type,is_nullable,column_default
    FROM information_schema.columns
    WHERE table_schema IN ('public','nexora_super_admin')
    ORDER BY table_schema,table_name,ordinal_position
  `);
  const constraints = await pool.query(`
    SELECT ns.nspname table_schema,t.relname table_name,c.conname constraint_name,c.contype constraint_type,
           pg_get_constraintdef(c.oid) definition
    FROM pg_constraint c
    JOIN pg_class t ON t.oid=c.conrelid
    JOIN pg_namespace ns ON ns.oid=t.relnamespace
    WHERE ns.nspname IN ('public','nexora_super_admin')
    ORDER BY ns.nspname,t.relname,c.conname
  `);
  const indexes = await pool.query(`
    SELECT ns.nspname table_schema,t.relname table_name,i.relname index_name,
           pg_get_indexdef(i.oid) definition
    FROM pg_index x
    JOIN pg_class t ON t.oid=x.indrelid
    JOIN pg_class i ON i.oid=x.indexrelid
    JOIN pg_namespace ns ON ns.oid=t.relnamespace
    WHERE ns.nspname IN ('public','nexora_super_admin')
    ORDER BY ns.nspname,t.relname,i.relname
  `);
  console.log(JSON.stringify({ tables: tables.rows, columns: columns.rows, constraints: constraints.rows, indexes: indexes.rows }, null, 2));
} finally {
  await pool.end();
}
