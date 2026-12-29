import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function encryptionKey() {
  const value = process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY;
  if (!value) throw new Error('COMPANY_VERIFICATION_ENCRYPTION_KEY is required.');
  let key;
  try {
    key = Buffer.from(value, 'base64');
  } catch {
    throw new Error('COMPANY_VERIFICATION_ENCRYPTION_KEY is invalid.');
  }
  if (key.length !== 32) throw new Error('COMPANY_VERIFICATION_ENCRYPTION_KEY must decode to 32 bytes.');
  return key;
}

function randomSegment(length) {
  const bytes = crypto.randomBytes(length);
  let value = '';
  for (const byte of bytes) value += ALPHABET[byte % ALPHABET.length];
  return value;
}

export function generateVerificationCode() {
  return `NXR-${randomSegment(4)}-${randomSegment(4)}-C${randomSegment(3)}`;
}

export function verificationCodeHash(code) {
  const hmacKey = crypto.createHmac('sha256', encryptionKey())
    .update('nexora-company-verification-hash')
    .digest();
  return crypto.createHmac('sha256', hmacKey).update(String(code).trim().toUpperCase()).digest('hex');
}

export function encryptVerificationCode(code) {
  const key = encryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(code), 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64')
  };
}

export function decryptVerificationCode(ciphertext, iv, authTag) {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    encryptionKey(),
    Buffer.from(iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(authTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

export async function generateUniqueVerificationCode(executor) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateVerificationCode();
    const hash = verificationCodeHash(code);
    await executor.query(
      'SELECT pg_advisory_xact_lock($1, hashtext($2))',
      [61024732, hash]
    );
    const result = await executor.query(
      'SELECT 1 FROM public.companies WHERE verification_code_hash=$1',
      [hash]
    );
    if (result.rowCount === 0) return { code, hash };
  }
  throw new Error('Unable to generate a unique company verification code.');
}

export async function saveVerificationCode(client, companyId, code) {
  const hash = verificationCodeHash(code);
  const encrypted = encryptVerificationCode(code);
  const expiryDays = Number(process.env.COMPANY_VERIFICATION_EXPIRY_DAYS || 365);
  await client.query(`
    UPDATE public.companies
    SET verification_code_hash=$2,
        verification_code_ciphertext=$3,
        verification_code_iv=$4,
        verification_code_auth_tag=$5,
        verification_code_expires_at=NOW() + ($6::int * interval '1 day'),
        verification_code_status='ACTIVE',
        verification_code_generated_at=NOW(),
        verification_code_verified_at=NULL,
        verification_code_attempts=0,
        updated_at=NOW()
    WHERE id=$1
  `, [
    companyId,
    hash,
    encrypted.ciphertext,
    encrypted.iv,
    encrypted.authTag,
    Number.isFinite(expiryDays) && expiryDays > 0 ? expiryDays : 365
  ]);
}

export function timingSafeCodeHashEquals(left, right) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

export async function validateCompanyVerificationCode(executor, companyIdentifier, submittedCode) {
  const company = await executor.query(`
    SELECT id,verification_code_hash,verification_code_status,
           verification_code_expires_at,verification_code_attempts
    FROM public.companies
    WHERE id::text=$1 OR LOWER(company_code)=LOWER($1)
    LIMIT 1
  `,[String(companyIdentifier)]);
  if(!company.rowCount) return {valid:false,reason:'NOT_FOUND'};
  const row=company.rows[0];
  if(row.verification_code_status==='REVOKED') return {valid:false,reason:'REVOKED',companyId:row.id};
  if(row.verification_code_status==='VERIFIED') return {valid:false,reason:'ALREADY_USED',companyId:row.id};
  if(!row.verification_code_expires_at || new Date(row.verification_code_expires_at)<=new Date()) {
    await executor.query(`UPDATE public.companies SET verification_code_status='EXPIRED' WHERE id=$1`,[row.id]);
    return {valid:false,reason:'EXPIRED',companyId:row.id};
  }
  if(row.verification_code_attempts>=Number(process.env.COMPANY_VERIFICATION_MAX_ATTEMPTS||5))
    return {valid:false,reason:'LOCKED',companyId:row.id};
  if(!row.verification_code_hash || !timingSafeCodeHashEquals(row.verification_code_hash,verificationCodeHash(submittedCode)))
    {
      await executor.query(`UPDATE public.companies SET verification_code_attempts=verification_code_attempts+1 WHERE id=$1`,[row.id]);
      return {valid:false,reason:'INVALID',companyId:row.id};
    }
  await executor.query(`
    UPDATE public.companies
    SET verification_code_status='VERIFIED',verification_code_verified_at=NOW(),verification_code_attempts=0
    WHERE id=$1
  `,[row.id]);
  return {valid:true,companyId:row.id};
}
