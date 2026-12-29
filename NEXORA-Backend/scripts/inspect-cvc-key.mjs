import 'dotenv/config';

const value = process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY;
console.log(JSON.stringify({
  present: Boolean(value),
  decodedLength: value ? Buffer.from(value, 'base64').length : 0
}));
