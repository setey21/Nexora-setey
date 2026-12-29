import 'dotenv/config';
import pg from 'pg';
import crypto from 'node:crypto';
import { createPostgresConnectionConfig } from '../src/config/postgresConnection.js';

const pool = new pg.Pool(createPostgresConnectionConfig(process.env.DATABASE_URL));

const key = Buffer.from(process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY, 'base64');
const decrypt = (ciphertext, iv, authTag) => {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(authTag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
};

try {
  const result = await pool.query(`
    SELECT id,company_code,company_name,status,
           verification_code_ciphertext,verification_code_iv,verification_code_auth_tag
    FROM public.companies
    ORDER BY created_at
  `);
  console.log(JSON.stringify(result.rows.map(row => {
    let verificationCode = null;
    try {
      verificationCode = decrypt(row.verification_code_ciphertext, row.verification_code_iv, row.verification_code_auth_tag);
    } catch {}
    return { id: row.id, companyCode: row.company_code, companyName: row.company_name, status: row.status, verificationCode };
  }), null, 2));
} finally {
  await pool.end();
}
