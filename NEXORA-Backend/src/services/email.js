import nodemailer from 'nodemailer';

function isConfiguredValue(value) {
  const normalized = String(value || '').trim();
  if (!normalized) return false;
  return !/^(?:<[^>]*>|your(?:\b|[_-])|replace(?:\b|[_-])|change(?:\b|[_-])|placeholder(?:\b|[_-])|example(?:\b|[_-]))/i
    .test(normalized);
}

export function brevoConfigured(environment = process.env) {
  return Boolean(
    isConfiguredValue(environment.BREVO_SMTP_USER) &&
    isConfiguredValue(environment.BREVO_SMTP_PASSWORD)
  );
}

export function brevoTransport() {
  if (!brevoConfigured()) {
    throw new Error('Brevo SMTP credentials are not configured.');
  }
  return nodemailer.createTransport({
    host: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
    port: Number(process.env.BREVO_SMTP_PORT || 587),
    secure: process.env.BREVO_SMTP_SECURE === 'true',
    auth: {
      user: process.env.BREVO_SMTP_USER,
      pass: process.env.BREVO_SMTP_PASSWORD
    }
  });
}

export async function sendSuperAdminPasswordResetEmail({ to, fullName, resetUrl }) {
  const transport = brevoTransport();
  await transport.sendMail({
    from: process.env.EMAIL_FROM || 'NEXORA Security <no-reply@nexora.local>',
    to,
    subject: 'NEXORA Super Admin password reset',
    text: `Hello ${fullName || 'Administrator'},\n\nUse this secure link to reset your NEXORA Super Admin password:\n${resetUrl}\n\nThis link expires in 30 minutes. If you did not request it, ignore this email.\n`,
    html: `
      <p>Hello ${escapeHtml(fullName || 'Administrator')},</p>
      <p>Use this secure link to reset your NEXORA Super Admin password:</p>
      <p><a href="${escapeHtml(resetUrl)}">Reset password</a></p>
      <p>This link expires in 30 minutes. If you did not request it, ignore this email.</p>
    `
  });
}

export async function sendCompanyPasswordResetOtpEmail({ to, fullName, otp, expiresInMinutes = 10 }) {
  const transport = brevoTransport();
  await transport.sendMail({
    from: process.env.EMAIL_FROM || 'NEXORA Security <no-reply@nexora.local>',
    to,
    subject: 'NEXORA password verification code',
    text: `Hello ${fullName || 'User'},\n\nYour NEXORA password verification code is ${otp}. It expires in ${expiresInMinutes} minutes.\n\nIf you did not request it, ignore this email.\n`,
    html: `
      <p>Hello ${escapeHtml(fullName || 'User')},</p>
      <p>Your NEXORA password verification code is:</p>
      <h2>${escapeHtml(otp)}</h2>
      <p>This code expires in ${expiresInMinutes} minutes. If you did not request it, ignore this email.</p>
    `
  });
}

export async function sendUserInvitationEmail({ to, fullName, companyName, loginUrl }) {
  const transport = brevoTransport();
  await transport.sendMail({
    from: process.env.EMAIL_FROM || 'NEXORA Security <no-reply@nexora.local>',
    to,
    subject: `Invitation to ${companyName || 'NEXORA'}`,
    text: `Hello ${fullName || 'User'},\n\nYou have been invited to join ${companyName || 'NEXORA'}. Open ${loginUrl || 'the NEXORA login page'} and sign in with the credentials provided by your company administrator.\n`,
    html: `
      <p>Hello ${escapeHtml(fullName || 'User')},</p>
      <p>You have been invited to join ${escapeHtml(companyName || 'NEXORA')}.</p>
      <p><a href="${escapeHtml(loginUrl || '')}">Open NEXORA</a></p>
      <p>Sign in with the credentials provided by your company administrator.</p>
    `
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
