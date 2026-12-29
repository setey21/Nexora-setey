import 'dotenv/config';
import pg from 'pg';
import { seedCompanyStarterRoles } from '../src/services/companyRoleTemplates.js';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

try {
  const companies = await pool.query('SELECT id,company_name FROM public.companies ORDER BY company_name');
  let totalCreated = 0;
  for (const company of companies.rows) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const created = await seedCompanyStarterRoles(client, company.id);
      await client.query('COMMIT');
      totalCreated += created;
      console.log(`${company.company_name}: ${created} starter roles added.`);
    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`${company.company_name}: ${error.message}`);
      process.exitCode = 1;
    } finally {
      client.release();
    }
  }
  console.log(`Completed. ${totalCreated} starter roles added.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
