import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { brevoConfigured, sendCompanyPasswordResetOtpEmail } from './email.js';

const otpHash = otp => crypto.createHash('sha256').update(String(otp)).digest('hex');

export async function sendCompanyPasswordResetOtp(companyId, membershipId, user) {
  if (!brevoConfigured()) {
    const error = new Error('Company password reset email is not configured.');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  await query(`
    UPDATE public.company_password_reset_challenges
    SET revoked_at=NOW()
    WHERE company_id=$1 AND user_id=$2 AND used_at IS NULL AND revoked_at IS NULL
  `, [companyId, user.id]);
  const challenge = await query(`
    INSERT INTO public.company_password_reset_challenges
      (company_id,user_id,membership_id,otp_hash,otp_expires_at,resend_available_at)
    VALUES ($1,$2,$3,$4,NOW()+interval '10 minutes',NOW()+interval '60 seconds')
    RETURNING id
  `, [companyId, user.id, membershipId, otpHash(otp)]);

  try {
    await sendCompanyPasswordResetOtpEmail({
      to: user.email,
      fullName: user.full_name,
      otp,
      expiresInMinutes: 10
    });
  } catch (error) {
    await query(`
      UPDATE public.company_password_reset_challenges
      SET revoked_at=NOW()
      WHERE id=$1 AND company_id=$2
    `, [challenge.rows[0]?.id, companyId]);
    console.error('Company password reset email delivery failed.', { message: error.message });
    const deliveryError = new Error('Company password reset email could not be delivered.');
    deliveryError.code = 'EMAIL_DELIVERY_FAILED';
    throw deliveryError;
  }
}
