import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, pool } from '../config/db.js';
import {
  requireSuperAdmin, requirePermission, hasSuperAdminPermission, hashToken, cookieName
} from '../middleware/superAdminAuth.js';
import {
  decryptVerificationCode,
  generateUniqueVerificationCode,
  saveVerificationCode,
  timingSafeCodeHashEquals,
  verificationCodeHash
} from '../services/companyVerification.js';
import { brevoConfigured, sendSuperAdminPasswordResetEmail } from '../services/email.js';
import { sendCompanyPasswordResetOtp } from '../services/companyPasswordReset.js';
import { isStrongPassword } from '../services/passwordPolicy.js';
import { companyAccessFailure } from '../services/companyAccess.js';
import { seedCompanyStarterRoles } from '../services/companyRoleTemplates.js';
import {
  COMPANY_BUSINESS_TYPES,
  generateCompanyCode,
  normalizeBusinessType,
  validateTin
} from '../services/companyRegistration.js';

const router = Router();
const loginSchema = z.object({ username: z.string().trim().min(1), password: z.string().min(1) });
const sessionCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production' || process.env.SESSION_COOKIE_SECURE === 'true',
  sameSite: (process.env.SESSION_COOKIE_SAMESITE || 'lax').toLowerCase(),
  maxAge: 12 * 60 * 60 * 1000
});

async function audit(superAdminId, action, targetType = null, targetId = null, metadata = {}, req, executor = null, businessId = null) {
  const execute = executor ? executor.query.bind(executor) : query;
  await execute(`
    INSERT INTO nexora_super_admin.super_admin_audit_logs
      (super_admin_id, business_id, action, module, target_type, target_id, ip_address, user_agent, metadata)
    VALUES ($1,$2,$3,'super_admin',$4,$5,$6,$7,$8::jsonb)
  `, [
    superAdminId, businessId, action, targetType, targetId,
    req.ip || null, req.get('user-agent') || null, JSON.stringify(metadata)
  ]);
}

export async function superAdminLoginHandler(req, res) {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: 'Username and password are required.' });
  const account = await query(`
    SELECT * FROM nexora_super_admin.super_admins
    WHERE LOWER(username)=LOWER($1)
  `, [input.data.username]);
  if (!account.rowCount) return res.status(401).json({ error: 'Invalid credentials.' });
  const admin = account.rows[0];
  if (admin.status !== 'ACTIVE' || !admin.is_active) return res.status(403).json({ error: 'Account is inactive.' });
  if (admin.locked_until && admin.locked_until > new Date()) return res.status(423).json({ error: 'Account is locked.' });
  if (!await bcrypt.compare(input.data.password, admin.password_hash)) {
    await query(`
      UPDATE nexora_super_admin.super_admins
      SET failed_login_attempts=failed_login_attempts+1,
          locked_until=CASE WHEN failed_login_attempts+1>=5 THEN NOW()+interval '30 minutes' ELSE locked_until END
      WHERE id=$1
    `, [admin.id]);
    await audit(admin.id, 'LOGIN_FAILED', 'super_admin', admin.id, {}, req);
    return res.status(401).json({ error: 'Invalid credentials.' });
  }
  const rawToken = crypto.randomBytes(32).toString('hex');
  await query(`
    INSERT INTO nexora_super_admin.super_admin_sessions
      (super_admin_id, token_hash, ip_address, user_agent, expires_at)
    VALUES ($1,$2,$3,$4,NOW()+interval '12 hours')
  `, [admin.id, hashToken(rawToken), req.ip || null, req.get('user-agent') || null]);
  await query(`UPDATE nexora_super_admin.super_admins SET failed_login_attempts=0,last_login_at=NOW() WHERE id=$1`, [admin.id]);
  await audit(admin.id, 'LOGIN', 'super_admin', admin.id, {}, req);
  res.cookie(cookieName(), rawToken, sessionCookieOptions());
  const permissions = await query(`
    SELECT DISTINCT p.permission_code
    FROM nexora_super_admin.super_admin_role_assignments ra
    JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
    JOIN nexora_super_admin.super_admin_role_permissions rp ON rp.role_id=r.id
    JOIN nexora_super_admin.super_admin_permissions p ON p.id=rp.permission_id
    WHERE ra.super_admin_id=$1 AND r.is_active=TRUE
  `, [admin.id]);
  const flatPermissions = permissions.rows.map(r => r.permission_code);
  res.json({
    account: { id: admin.id, fullName: admin.full_name, username: admin.username, email: admin.email },
    permissions: flatPermissions,
    data: {
      user: {
        id: admin.id,
        fullName: admin.full_name,
        username: admin.username,
        email: admin.email,
        accountType: 'SUPER_ADMIN'
      },
      business: null,
      permissions: {},
      flatPermissions
    }
  });
}

router.post('/auth/login', superAdminLoginHandler);

router.post('/auth/forgot-password', async (req,res) => {
  const schema=z.object({username:z.string().trim().optional(),email:z.string().email().optional()}).refine(v=>v.username||v.email,{message:'Username or email is required.'});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(202).json({success:true});
  const account=await query(`
    SELECT id,full_name,email FROM nexora_super_admin.super_admins
    WHERE ($1::text IS NULL OR LOWER(username)=LOWER($1))
      AND ($2::text IS NULL OR LOWER(email)=LOWER($2))
    LIMIT 1
  `,[parsed.data.username||null,parsed.data.email||null]);
  if(account.rowCount){
    const raw=crypto.randomBytes(32).toString('hex');
    await query(`
      UPDATE nexora_super_admin.super_admin_password_reset_challenges
      SET revoked_at=NOW() WHERE super_admin_id=$1 AND used_at IS NULL AND revoked_at IS NULL
    `,[account.rows[0].id]);
    await query(`
      INSERT INTO nexora_super_admin.super_admin_password_reset_challenges
        (super_admin_id,token_hash,expires_at)
      VALUES ($1,$2,NOW()+interval '30 minutes')
    `,[account.rows[0].id,hashToken(raw)]);
    if(!brevoConfigured()){
      console.error('Brevo SMTP credentials are not configured; password reset email was not sent.');
    } else {
      const baseUrl=(process.env.SUPER_ADMIN_PASSWORD_RESET_URL || 'http://localhost:5173/forgot-password?accountType=SUPER_ADMIN').replace(/[?&]token=[^&]*$/,'');
      const separator=baseUrl.includes('?')?'&':'?';
      const resetUrl=`${baseUrl}${separator}token=${encodeURIComponent(raw)}&accountType=SUPER_ADMIN`;
      try {
        await sendSuperAdminPasswordResetEmail({
          to:account.rows[0].email,
          fullName:account.rows[0].full_name,
          resetUrl
        });
      } catch(error) {
        console.error('Brevo password reset email failed.', { message:error.message });
      }
    }
  }
  res.status(202).json({success:true});
});

router.post('/auth/reset-password', async (req,res) => {
  const schema=z.object({token:z.string().min(1),newPassword:z.string().min(12)});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Invalid reset request.'});
  const challenge=await query(`
    SELECT id,super_admin_id FROM nexora_super_admin.super_admin_password_reset_challenges
    WHERE token_hash=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at>NOW()
  `,[hashToken(parsed.data.token)]);
  if(!challenge.rowCount) return res.status(400).json({error:'Reset token is invalid or expired.'});
  const hash=await bcrypt.hash(parsed.data.newPassword,12);
  await query(`UPDATE nexora_super_admin.super_admin_password_reset_challenges SET used_at=NOW() WHERE id=$1`,[challenge.rows[0].id]);
  await query(`UPDATE nexora_super_admin.super_admins SET password_hash=$2,password_changed_at=NOW(),must_change_password=FALSE,failed_login_attempts=0,locked_until=NULL,updated_at=NOW() WHERE id=$1`,[challenge.rows[0].super_admin_id,hash]);
  await query(`UPDATE nexora_super_admin.super_admin_sessions SET revoked_at=NOW(),revoked_reason='PASSWORD_RESET' WHERE super_admin_id=$1 AND revoked_at IS NULL`,[challenge.rows[0].super_admin_id]);
  await audit(challenge.rows[0].super_admin_id,'PASSWORD_RESET','super_admin',challenge.rows[0].super_admin_id,{},req);
  res.json({success:true});
});

router.use(requireSuperAdmin);

const platformSettingsSchema = z.object({
  platformName: z.string().trim().min(2).max(120),
  supportEmail: z.union([z.string().trim().email().max(255), z.literal('')]),
  supportPhone: z.string().trim().max(40),
  website: z.union([z.string().trim().url().max(255), z.literal('')])
});

router.get('/platform-settings', requirePermission('platform.settings.read'), async (_req, res) => {
  const result = await query(`
    SELECT platform_name AS "platformName",
           support_email AS "supportEmail",
           support_phone AS "supportPhone",
           website,
           updated_at AS "updatedAt"
    FROM nexora_super_admin.platform_settings
    WHERE id=1
  `);
  if (!result.rowCount) {
    return res.status(503).json({ error: 'Platform settings are not initialized. Apply migration 014.' });
  }
  res.json({ settings: result.rows[0] });
});

router.patch('/platform-settings', requirePermission('platform.settings'), async (req, res) => {
  const parsed = platformSettingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const settings = parsed.data;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(`
      UPDATE nexora_super_admin.platform_settings
      SET platform_name=$1,
          support_email=NULLIF($2::varchar(255),''),
          support_phone=NULLIF($3::varchar(40),''),
          website=NULLIF($4::varchar(255),''),
          updated_by=$5,
          updated_at=NOW()
      WHERE id=1
      RETURNING platform_name AS "platformName",
                support_email AS "supportEmail",
                support_phone AS "supportPhone",
                website,
                updated_at AS "updatedAt"
    `, [
      settings.platformName,
      settings.supportEmail,
      settings.supportPhone,
      settings.website,
      req.superAdmin.id
    ]);
    if (!result.rowCount) {
      await client.query('ROLLBACK');
      return res.status(503).json({ error: 'Platform settings are not initialized. Apply migration 014.' });
    }
    await audit(
      req.superAdmin.id,
      'PLATFORM_SETTINGS_UPDATED',
      'platform_settings',
      null,
      { updatedFields: Object.keys(settings) },
      req,
      client
    );
    await client.query('COMMIT');
    res.json({ settings: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.post('/auth/logout', async (req, res) => {
  await query(`UPDATE nexora_super_admin.super_admin_sessions SET revoked_at=NOW(),revoked_reason='LOGOUT' WHERE id=$1`, [req.superAdmin.session_id]);
  await audit(req.superAdmin.id, 'LOGOUT', 'super_admin', req.superAdmin.id, {}, req);
  res.clearCookie(cookieName());
  res.json({ success: true });
});

router.post('/auth/change-password', async (req,res) => {
  const schema=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(12)});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const account=await query(`SELECT password_hash FROM nexora_super_admin.super_admins WHERE id=$1`,[req.superAdmin.id]);
  if(!account.rowCount || !await bcrypt.compare(parsed.data.currentPassword,account.rows[0].password_hash))
    return res.status(400).json({error:'Current password is incorrect.'});
  const hash=await bcrypt.hash(parsed.data.newPassword,12);
  await query(`UPDATE nexora_super_admin.super_admins SET password_hash=$2,password_changed_at=NOW(),must_change_password=FALSE,updated_at=NOW() WHERE id=$1`,[req.superAdmin.id,hash]);
  await audit(req.superAdmin.id,'PASSWORD_CHANGED','super_admin',req.superAdmin.id,{},req);
  res.json({success:true});
});

router.get('/auth/me', async (req, res) => {
  const permissions = await query(`
    SELECT DISTINCT p.permission_code
    FROM nexora_super_admin.super_admin_role_assignments ra
    JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
    JOIN nexora_super_admin.super_admin_role_permissions rp ON rp.role_id=r.id
    JOIN nexora_super_admin.super_admin_permissions p ON p.id=rp.permission_id
    WHERE ra.super_admin_id=$1 AND r.is_active=TRUE
  `, [req.superAdmin.id]);
  const flatPermissions = permissions.rows.map(r => r.permission_code);
  res.json({
    account: req.superAdmin,
    permissions: flatPermissions,
    data: {
      user: {
        id: req.superAdmin.id,
        fullName: req.superAdmin.full_name || req.superAdmin.fullName,
        username: req.superAdmin.username,
        email: req.superAdmin.email,
        accountType: 'SUPER_ADMIN'
      },
      business: null,
      permissions: {},
      flatPermissions
    }
  });
});

router.patch('/account', async (req,res) => {
  const schema=z.object({fullName:z.string().trim().min(1).optional(),email:z.string().email().optional()});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  try {
    const result=await query(`
      UPDATE nexora_super_admin.super_admins
      SET full_name=COALESCE($2,full_name),email=COALESCE($3,email),updated_at=NOW()
      WHERE id=$1
      RETURNING id,full_name,username,email,status,is_active
    `,[req.superAdmin.id,parsed.data.fullName||null,parsed.data.email?.toLowerCase()||null]);
    await audit(req.superAdmin.id,'ADMINISTRATOR_UPDATED','super_admin',req.superAdmin.id,{fields:Object.keys(parsed.data)},req);
    res.json({account:result.rows[0]});
  } catch(error) {
    res.status(error.code==='23505'?409:500).json({error:error.code==='23505'?'Account details already exist.':'Could not update account.'});
  }
});

router.get('/verification-codes', requirePermission('verification_code.read'), async (req,res) => {
  const pageValue=Number(req.query.page);
  const pageSizeValue=Number(req.query.pageSize);
  const page=Number.isSafeInteger(pageValue)&&pageValue>0?pageValue:1;
  const pageSize=Number.isSafeInteger(pageSizeValue)&&pageSizeValue>0?Math.min(100,pageSizeValue):20;
  const search=String(req.query.search||'').trim();
  const statusFilter=String(req.query.status||'').trim().toUpperCase().replaceAll(' ','_');
  if(statusFilter&&!['ACTIVE','INACTIVE','SUSPENDED','PENDING_REVIEW'].includes(statusFilter)){
    return res.status(400).json({error:'Invalid company status filter.'});
  }
  if(!process.env.COMPANY_VERIFICATION_ENCRYPTION_KEY){
    return res.status(503).json({error:'Company verification code encryption key is not configured.'});
  }
  const filters=`
    WHERE ($1='' OR c.company_name ILIKE '%'||$1||'%' OR c.company_code ILIKE '%'||$1||'%')
      AND ($2='' OR UPPER(c.status)=UPPER($2))
  `;
  const params=[search,statusFilter];
  const [count,result]=await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.companies c ${filters}`,params),
    query(`
      SELECT c.id,c.company_code,c.company_name,c.status,c.subscription_status,
             c.verification_code_hash,
             c.verification_code_ciphertext,c.verification_code_iv,
             c.verification_code_auth_tag,c.verification_code_expires_at,
             c.verification_code_status,c.verification_code_generated_at,c.created_at
      FROM public.companies c
      ${filters}
      ORDER BY c.created_at ASC,c.id ASC
      LIMIT $3 OFFSET $4
    `,[...params,pageSize,(page-1)*pageSize])
  ]);
  const items=result.rows.map(row=>{
      const expired=row.verification_code_expires_at && new Date(row.verification_code_expires_at)<=new Date();
      let code=null;
      const encryptedFields=[
        row.verification_code_ciphertext,
        row.verification_code_iv,
        row.verification_code_auth_tag
      ];
      const hasStoredCode=Boolean(row.verification_code_hash)
        || encryptedFields.some(value=>value!==null&&value!==undefined);
      if(hasStoredCode){
        if(!row.verification_code_hash||encryptedFields.some(value=>typeof value!=='string'||!value)){
          const error=new Error('Stored company verification code is incomplete.');
          error.code='VERIFICATION_CODE_INTEGRITY';
          throw error;
        }
        try{
          code=decryptVerificationCode(...encryptedFields);
          if(!timingSafeCodeHashEquals(verificationCodeHash(code),row.verification_code_hash)){
            throw new Error('Stored company verification code hash does not match.');
          }
        }catch{
          const error=new Error('Stored company verification code failed integrity verification.');
          error.code='VERIFICATION_CODE_INTEGRITY';
          throw error;
        }
      }
      return {
        id:row.id,
        companyName:row.company_name,
        companyCode:row.company_code,
        verificationCode:code,
        verificationStatus:expired?'EXPIRED':(row.verification_code_status||'NOT_ISSUED'),
        verificationExpiresAt:row.verification_code_expires_at,
        verificationGeneratedAt:row.verification_code_generated_at,
        status:row.status,
        subscriptionStatus:row.subscription_status,
        createdAt:row.created_at
      };
    });
  res.json({items,page,pageSize,total:count.rows[0].total,totalPages:Math.ceil(count.rows[0].total/pageSize)});
});

router.get('/companies/:companyId/verification-code', requirePermission('verification_code.read'), async (req,res) => {
  const companyId=z.string().uuid().safeParse(req.params.companyId);
  if(!companyId.success) return res.status(400).json({error:'Invalid company ID.'});
  const result=await query(`
    SELECT id,company_code,company_name,verification_code_ciphertext,verification_code_iv,
           verification_code_auth_tag,verification_code_expires_at,verification_code_status
    FROM public.companies WHERE id=$1
  `,[companyId.data]);
  if(!result.rowCount) return res.status(404).json({error:'Company not found.'});
  const row=result.rows[0];
  if(!row.verification_code_ciphertext) return res.status(404).json({error:'Verification code not found.'});
  const status=row.verification_code_expires_at && new Date(row.verification_code_expires_at)<=new Date()
    ? 'EXPIRED'
    : row.verification_code_status;
  const code=decryptVerificationCode(row.verification_code_ciphertext,row.verification_code_iv,row.verification_code_auth_tag);
  await audit(req.superAdmin.id,'COMPANY_VERIFICATION_CODE_VIEWED','verification_code',row.id,{},req);
  res.json({company:{id:row.id,companyName:row.company_name,companyCode:row.company_code},verificationCode:code,status,expiresAt:row.verification_code_expires_at});
});

router.post('/companies/:companyId/verification-code/regenerate', requirePermission('verification_code.regenerate'), async (req,res) => {
  const companyId=z.string().uuid().safeParse(req.params.companyId);
  if(!companyId.success) return res.status(400).json({error:'Invalid company ID.'});
  const client=await pool.connect();
  try {
    await client.query('BEGIN');
    const company=await client.query('SELECT id FROM public.companies WHERE id=$1 FOR UPDATE',[companyId.data]);
    if(!company.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'Company not found.'});}
    const generated=await generateUniqueVerificationCode(client);
    await client.query(`
      UPDATE public.companies
      SET verification_code_status='REVOKED'
      WHERE id=$1 AND verification_code_status='ACTIVE'
    `,[companyId.data]);
    await saveVerificationCode(client,companyId.data,generated.code);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_audit_logs
        (super_admin_id,business_id,action,module,target_type,target_id,metadata)
      VALUES ($1,$2,'COMPANY_VERIFICATION_CODE_REGENERATED','verification_code','company',$2,'{}')
    `,[req.superAdmin.id,companyId.data]);
    await client.query('COMMIT');
    res.json({verificationCode:generated.code,status:'ACTIVE'});
  } catch(error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

router.post('/companies/:companyId/verification-code/revoke', requirePermission('verification_code.revoke'), async (req,res) => {
  const companyId=z.string().uuid().safeParse(req.params.companyId);
  if(!companyId.success) return res.status(400).json({error:'Invalid company ID.'});
  const result=await query(`
    UPDATE public.companies
    SET verification_code_status='REVOKED',updated_at=NOW()
    WHERE id=$1
    RETURNING id
  `,[companyId.data]);
  if(!result.rowCount) return res.status(404).json({error:'Company not found.'});
  await audit(req.superAdmin.id,'COMPANY_VERIFICATION_CODE_REVOKED','verification_code',companyId.data,{},req);
  res.json({success:true,status:'REVOKED'});
});

router.get('/dashboard', requirePermission('company.read'), async (req, res) => {
  const [companies, activeAdmins, recentCompanies, recentAudit] = await Promise.all([
    query(`
      SELECT COUNT(*)::int total,
             COUNT(*) FILTER (WHERE status='ACTIVE')::int active,
             COUNT(*) FILTER (WHERE status='INACTIVE')::int inactive,
             COUNT(*) FILTER (WHERE status='PENDING_REVIEW')::int pending,
             COUNT(*) FILTER (WHERE status='SUSPENDED')::int suspended,
             COUNT(*) FILTER (WHERE subscription_status='ACTIVE')::int active_subscriptions,
             COUNT(*) FILTER (WHERE subscription_status='TRIAL')::int trial_subscriptions,
             COUNT(*) FILTER (WHERE subscription_status='EXPIRED' OR (subscription_expiry_date IS NOT NULL AND subscription_expiry_date < NOW()))::int expired_subscriptions,
             COUNT(*) FILTER (WHERE subscription_status='SUSPENDED')::int suspended_subscriptions
      FROM public.companies
    `),
    query(`SELECT COUNT(*)::int total FROM nexora_super_admin.super_admins WHERE is_active=TRUE AND status='ACTIVE'`),
    query(`SELECT id,company_code,company_name,business_type,subscription_plan,subscription_status,status,created_at FROM public.companies ORDER BY created_at DESC LIMIT 10`),
    query(`SELECT id,super_admin_id,action,module,target_type,target_id,metadata,created_at FROM nexora_super_admin.super_admin_audit_logs ORDER BY created_at DESC LIMIT 20`)
  ]);
  const countsRow=companies.rows[0];
  res.json({
    counts: {
      total: countsRow.total,
      active: countsRow.active,
      inactive: countsRow.inactive,
      pending: countsRow.pending,
      suspended: countsRow.suspended,
      activeSubscriptions: countsRow.active_subscriptions,
      trialSubscriptions: countsRow.trial_subscriptions,
      expiredSubscriptions: countsRow.expired_subscriptions,
      suspendedSubscriptions: countsRow.suspended_subscriptions
    },
    activeSuperAdmins: activeAdmins.rows[0].total,
    recentCompanies: recentCompanies.rows.map(row=>({
      id:row.id,
      companyCode:row.company_code,
      name:row.company_name,
      businessType:row.business_type,
      subscriptionPlan:row.subscription_plan,
      subscriptionStatus:row.subscription_status,
      status:row.status,
      createdAt:row.created_at
    })),
    recentAudit: recentAudit.rows
  });
});

router.get('/companies', requirePermission('company.read'), async (req, res) => {
  const { search='', status='', subscription_status='' } = req.query;
  const page=Math.max(1,Number(req.query.page)||1);
  const pageSize=Math.min(100,Math.max(1,Number(req.query.pageSize)||20));
  const normalizedStatus=String(status||'').trim().toUpperCase().replaceAll(' ','_');
  const normalizedSubscriptionStatus=String(subscription_status||'').trim().toUpperCase();
  const filters = `
    WHERE ($1='' OR c.company_name ILIKE '%'||$1||'%' OR c.company_code ILIKE '%'||$1||'%'
      OR COALESCE(c.tin_number,'') ILIKE '%'||$1||'%' OR COALESCE(c.email,'') ILIKE '%'||$1||'%')
      AND ($2='' OR UPPER(c.status)=UPPER($2))
      AND ($3='' OR UPPER(c.subscription_status)=UPPER($3))
  `;
  const params=[String(search).trim(),normalizedStatus,normalizedSubscriptionStatus];
  const [count,result] = await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.companies c ${filters}`,params),
    query(`
    SELECT c.id,c.company_code,c.company_name,c.business_type,c.subscription_plan,
           c.subscription_status,c.subscription_start_date,c.subscription_expiry_date,
           c.status,c.verification_code_status,c.verification_code_expires_at,c.created_at,
           membership_stats.membership_count,membership_stats.active_membership_count,
           login_stats.last_login_at,activity_stats.last_api_activity_at,
           company_admin.full_name AS system_admin_full_name,
           company_admin.username AS system_admin_username
    FROM public.companies c
    LEFT JOIN LATERAL (
      SELECT COUNT(m.id)::int AS membership_count,
             COUNT(m.id) FILTER (WHERE m.status='ACTIVE' AND u.status='ACTIVE')::int AS active_membership_count
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      WHERE m.company_id=c.id
    ) membership_stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(u.last_login_at) AS last_login_at
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      WHERE m.company_id=c.id
    ) login_stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(s.last_activity_at) AS last_api_activity_at
      FROM public.user_sessions s
      WHERE s.company_id=c.id
        AND s.last_activity_at>s.created_at+INTERVAL '1 minute'
    ) activity_stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT u.full_name,u.username
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      JOIN public.membership_roles mr
        ON mr.company_id=m.company_id AND mr.membership_id=m.id
      JOIN public.roles r
        ON r.company_id=mr.company_id AND r.id=mr.role_id
      WHERE m.company_id=c.id AND r.role_code='COMPANY_ADMIN' AND r.status='ACTIVE'
      ORDER BY (m.status='ACTIVE' AND u.status='ACTIVE') DESC,m.created_at ASC
      LIMIT 1
    ) company_admin ON TRUE
    ${filters}
    ORDER BY c.created_at DESC,c.id
    LIMIT $4 OFFSET $5
  `, [...params,pageSize,(page-1)*pageSize])
  ]);
  const total=count.rows[0].total;
  res.json({
    items: result.rows.map(row=>({
      id:row.id,
      companyCode:row.company_code,
      name:row.company_name,
      companyName:row.company_name,
      branch:row.metadata?.branch||'Main Branch',
      systemAdmin:row.system_admin_full_name ? {
        fullName:row.system_admin_full_name,
        username:row.system_admin_username
      } : null,
      businessType:row.business_type,
      subscriptionPlan:row.subscription_plan,
      subscriptionStatus:row.subscription_status,
      subscriptionStartDate:row.subscription_start_date,
      subscriptionExpiryDate:row.subscription_expiry_date,
      verificationStatus:row.verification_code_status || 'NOT_ISSUED',
      verificationExpiresAt:row.verification_code_expires_at,
      status:row.status,
      membershipCount:row.membership_count,
      activeMembershipCount:row.active_membership_count,
      lastLoginAt:row.last_login_at,
      lastApiActivityAt:row.last_api_activity_at,
      createdAt:row.created_at
    })),
    page,
    pageSize,
    total,
    totalPages:Math.ceil(total/pageSize)
  });
});

router.get('/companies/:id', requirePermission('company.read'), async (req,res) => {
  const parsedId=z.string().uuid().safeParse(req.params.id);
  if(!parsedId.success) return res.status(400).json({error:'Invalid company ID.'});
  const result=await query(`
    SELECT c.id,c.company_code,c.company_name,c.legal_name,c.registration_number,c.tin_number,
           c.business_type,c.industry,c.email,c.phone,c.website,c.country,c.region,c.city,c.address,
           c.logo_url,c.status,c.registered_by_super_admin_id,c.approved_by_super_admin_id,c.approved_at,
           c.suspension_reason,c.suspended_at,suspended_admin.full_name AS suspended_by_name,
           c.subscription_plan,c.subscription_status,c.subscription_start_date,c.subscription_expiry_date,
           c.verification_code_status,c.verification_code_expires_at,c.created_at,c.updated_at,
           membership_stats.membership_count,membership_stats.active_membership_count,
           login_stats.last_login_at,activity_stats.last_api_activity_at
    FROM public.companies c
    LEFT JOIN nexora_super_admin.super_admins suspended_admin
      ON suspended_admin.id=c.suspended_by_super_admin_id
    LEFT JOIN LATERAL (
      SELECT COUNT(m.id)::int AS membership_count,
             COUNT(m.id) FILTER (WHERE m.status='ACTIVE' AND u.status='ACTIVE')::int AS active_membership_count
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      WHERE m.company_id=c.id
    ) membership_stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(u.last_login_at) AS last_login_at
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      WHERE m.company_id=c.id
    ) login_stats ON TRUE
    LEFT JOIN LATERAL (
      SELECT MAX(s.last_activity_at) AS last_api_activity_at
      FROM public.user_sessions s
      WHERE s.company_id=c.id
        AND s.last_activity_at>s.created_at+INTERVAL '1 minute'
    ) activity_stats ON TRUE
    WHERE c.id=$1
  `,[parsedId.data]);
  if(!result.rowCount) return res.status(404).json({error:'Company not found.'});
  const row=result.rows[0];
  res.json({company:{
    id:row.id,
    companyCode:row.company_code,
    name:row.company_name,
    legalName:row.legal_name,
    registrationNumber:row.registration_number,
    tinNumber:row.tin_number,
    businessType:row.business_type,
    industry:row.industry,
    email:row.email,
    phone:row.phone,
    website:row.website,
    country:row.country,
    region:row.region,
    city:row.city,
    address:row.address,
    logoUrl:row.logo_url,
    status:row.status,
    registeredBySuperAdminId:row.registered_by_super_admin_id,
    approvedBySuperAdminId:row.approved_by_super_admin_id,
    approvedAt:row.approved_at,
    suspensionReason:row.suspension_reason,
    suspendedAt:row.suspended_at,
    suspendedBy:row.suspended_by_name,
    subscriptionPlan:row.subscription_plan,
    subscriptionStatus:row.subscription_status,
    subscriptionStartDate:row.subscription_start_date,
    subscriptionExpiryDate:row.subscription_expiry_date,
    verificationStatus:row.verification_code_status || 'NOT_ISSUED',
    verificationExpiresAt:row.verification_code_expires_at,
    membershipCount:row.membership_count,
    activeMembershipCount:row.active_membership_count,
    lastLoginAt:row.last_login_at,
    lastApiActivityAt:row.last_api_activity_at,
    createdAt:row.created_at,
    updatedAt:row.updated_at
  }});
});

router.get('/companies/:id/activity', requirePermission('company.read'), async (req,res) => {
  const parsedId=z.string().uuid().safeParse(req.params.id);
  if(!parsedId.success) return res.status(400).json({error:'Invalid company ID.'});
  const result=await query(`
    SELECT c.id,
      (SELECT COUNT(*)::int FROM public.company_memberships m WHERE m.company_id=c.id) AS membership_count,
      (SELECT COUNT(*)::int
       FROM public.company_memberships m JOIN public.users u ON u.id=m.user_id
       WHERE m.company_id=c.id AND m.status='ACTIVE' AND u.status='ACTIVE') AS active_membership_count,
      (SELECT MAX(u.last_login_at)
       FROM public.company_memberships m JOIN public.users u ON u.id=m.user_id
       WHERE m.company_id=c.id) AS last_login_at,
      (SELECT MAX(s.last_activity_at)
       FROM public.user_sessions s
       WHERE s.company_id=c.id AND s.last_activity_at>s.created_at+INTERVAL '1 minute') AS last_api_activity_at,
      (SELECT MAX(l.created_at) FROM public.company_audit_logs l WHERE l.company_id=c.id) AS last_company_audit_at
    FROM public.companies c WHERE c.id=$1
  `,[parsedId.data]);
  if(!result.rowCount) return res.status(404).json({error:'Company not found.'});
  const row=result.rows[0];
  res.json({activity:{
    membershipCount:row.membership_count,
    activeMembershipCount:row.active_membership_count,
    lastLoginAt:row.last_login_at,
    lastApiActivityAt:row.last_api_activity_at,
    lastCompanyAuditAt:row.last_company_audit_at
  }});
});

router.get('/companies/:id/audit-logs', requirePermission('audit.view'), async (req,res) => {
  const parsedId=z.string().uuid().safeParse(req.params.id);
  if(!parsedId.success) return res.status(400).json({error:'Invalid company ID.'});
  const exists=await query(`SELECT 1 FROM public.companies WHERE id=$1`,[parsedId.data]);
  if(!exists.rowCount) return res.status(404).json({error:'Company not found.'});
  const limit=Math.min(100,Math.max(1,Number(req.query.limit)||50));
  const [platformLogs,companyLogs]=await Promise.all([
    query(`
      SELECT l.id,l.action,l.module,l.target_type,l.target_id,l.metadata,l.created_at,
             a.full_name AS actor
      FROM nexora_super_admin.super_admin_audit_logs l
      LEFT JOIN nexora_super_admin.super_admins a ON a.id=l.super_admin_id
      WHERE l.business_id=$1 OR (l.target_type='company' AND l.target_id=$1)
      ORDER BY l.created_at DESC LIMIT $2
    `,[parsedId.data,limit]),
    query(`
      SELECT l.id,l.action_key,l.module_key,l.entity_type,l.description,l.created_at,
             u.full_name AS actor
      FROM public.company_audit_logs l
      LEFT JOIN public.company_memberships m
        ON m.id=l.membership_id AND m.company_id=l.company_id
      LEFT JOIN public.users u ON u.id=m.user_id
      WHERE l.company_id=$1
      ORDER BY l.created_at DESC LIMIT $2
    `,[parsedId.data,limit])
  ]);
  const items=[
    ...platformLogs.rows.map(row=>({
      id:`platform-${row.id}`,source:'platform',action:row.action,module:row.module,
      description:row.metadata?.reason || row.metadata?.description || row.action,
      actor:row.actor || 'Platform administrator',createdAt:row.created_at,
      metadata:row.metadata
    })),
    ...companyLogs.rows.map(row=>({
      id:`company-${row.id}`,source:'company',action:row.action_key,module:row.module_key,
      description:row.description || row.action_key,entityType:row.entity_type,
      actor:row.actor || 'Company user',createdAt:row.created_at
    }))
  ].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,limit);
  res.json({items});
});

router.patch('/companies/:id', requirePermission('company.update'), async (req,res) => {
  const i=req.body||{};
  const entries=[];
  const values=[];
  const fields={
    name:'company_name',companyName:'company_name',legalName:'legal_name',
    registrationNumber:'registration_number',tinNumber:'tin_number',
    businessType:'business_type',industry:'industry',email:'email',phone:'phone',
    website:'website',country:'country',region:'region',city:'city',address:'address',
    logoUrl:'logo_url',notes:'notes'
  };
  for(const [key,column] of Object.entries(fields)){
    if(Object.hasOwn(i,key)&&i[key]!==undefined&&i[key]!==null){
      values.push(i[key]); entries.push(`${column}=$${values.length}`);
    }
  }
  if(Object.hasOwn(i,'branch')&&i.branch!==undefined){
    values.push(JSON.stringify({branch:i.branch}));
    entries.push(`metadata=COALESCE(metadata,'{}'::jsonb)||$${values.length}::jsonb`);
  }
  if(!entries.length) return res.status(400).json({error:'No supported company fields provided.'});
  values.push(req.params.id);
  const result=await query(`UPDATE public.companies SET ${entries.join(',')},updated_at=NOW() WHERE id=$${values.length} RETURNING *`,values);
  if(!result.rowCount) return res.status(404).json({error:'Company not found.'});
  await audit(req.superAdmin.id,'COMPANY_UPDATED','company',req.params.id,{fields:Object.keys(i)},req);
  res.json({company:result.rows[0]});
});

router.patch('/companies/:id/status', async (req,res) => {
  const schema=z.object({status:z.string().trim().min(1),reason:z.string().trim().max(2000).optional()});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const companyId=z.string().uuid().safeParse(req.params.id);
  if(!companyId.success) return res.status(400).json({error:'Invalid company ID.'});
  const status=String(parsed.data.status).trim().toUpperCase().replaceAll(' ','_');
  if(!['PENDING_REVIEW','ACTIVE','INACTIVE','SUSPENDED'].includes(status))
    return res.status(400).json({error:'Invalid company status.'});
  if(status==='SUSPENDED'&&!parsed.data.reason)
    return res.status(400).json({error:'A suspension reason is required.'});
  const permissionCode=status==='ACTIVE'?'company.activate'
    :status==='SUSPENDED'?'company.suspend':'company.manage';
  if(!await hasSuperAdminPermission(req.superAdmin.id,permissionCode))
    return res.status(403).json({error:'Permission denied.',code:'PERMISSION_DENIED',permission:permissionCode});

  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.current_company_id',$1::text,true)",[companyId.data]);
    const current=await client.query(`
      SELECT id,company_code,company_name,status,subscription_status,subscription_start_date,
             subscription_expiry_date,verification_code_status,approved_at
      FROM public.companies WHERE id=$1 FOR UPDATE
    `,[companyId.data]);
    if(!current.rowCount){
      await client.query('ROLLBACK');
      return res.status(404).json({error:'Company not found.'});
    }
    const company=current.rows[0];
    if(company.status===status){
      await client.query('ROLLBACK');
      return res.status(409).json({error:`Company is already ${status.toLowerCase().replaceAll('_',' ')}.`});
    }
    if(status==='SUSPENDED'&&company.status!=='ACTIVE'){
      await client.query('ROLLBACK');
      return res.status(409).json({error:'Only an active company can be suspended.'});
    }
    if(status==='ACTIVE'){
      const accessFailure=companyAccessFailure({...company,status:'ACTIVE'});
      if(accessFailure){
        await client.query('ROLLBACK');
        return res.status(409).json({error:accessFailure.error,code:'COMPANY_NOT_ELIGIBLE_FOR_ACTIVATION'});
      }
      if(company.status==='PENDING_REVIEW'&&company.verification_code_status!=='VERIFIED'){
        await client.query('ROLLBACK');
        return res.status(409).json({error:'Company verification must be completed before approval.'});
      }
    }

    const updated=await client.query(`
      UPDATE public.companies
      SET status=$2::varchar,
          suspension_reason=CASE WHEN $2::varchar='SUSPENDED' THEN $3 ELSE suspension_reason END,
          suspended_by_super_admin_id=CASE WHEN $2::varchar='SUSPENDED' THEN $4 ELSE suspended_by_super_admin_id END,
          suspended_at=CASE WHEN $2::varchar='SUSPENDED' THEN NOW() ELSE suspended_at END,
          approved_by_super_admin_id=CASE WHEN $2::varchar='ACTIVE' AND status='PENDING_REVIEW' THEN $4 ELSE approved_by_super_admin_id END,
          approved_at=CASE WHEN $2::varchar='ACTIVE' AND status='PENDING_REVIEW' THEN NOW() ELSE approved_at END,
          updated_at=NOW()
      WHERE id=$1
      RETURNING id,company_code,company_name,status,subscription_status,subscription_start_date,subscription_expiry_date
    `,[companyId.data,status,parsed.data.reason||null,req.superAdmin.id]);
    let revokedSessions=0;
    if(status!=='ACTIVE'){
      const revoked=await client.query(`
        UPDATE public.user_sessions SET revoked_at=NOW()
        WHERE company_id=$1 AND revoked_at IS NULL RETURNING id
      `,[companyId.data]);
      revokedSessions=revoked.rowCount;
    }
    const action=status==='SUSPENDED'?'COMPANY_SUSPENDED'
      :status==='ACTIVE'?'COMPANY_ACTIVATED'
        :status==='INACTIVE'?'COMPANY_DEACTIVATED':'COMPANY_STATUS_CHANGED';
    await audit(req.superAdmin.id,action,'company',companyId.data,{
      previousStatus:company.status,status,reason:parsed.data.reason||null,revokedSessions
    },req,client,companyId.data);
    await client.query('COMMIT');
    const row=updated.rows[0];
    res.json({company:{
      id:row.id,companyCode:row.company_code,name:row.company_name,status:row.status,
      subscriptionStatus:row.subscription_status,subscriptionStartDate:row.subscription_start_date,
      subscriptionExpiryDate:row.subscription_expiry_date
    },revokedSessions});
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
  }
});

router.get('/subscriptions', requirePermission('subscription.read'), async (req,res) => {
  const search=String(req.query.search||'').trim();
  const status=String(req.query.status||'').trim().toUpperCase();
  const page=Math.max(1,Number(req.query.page)||1);
  const pageSize=Math.min(100,Math.max(1,Number(req.query.pageSize)||20));
  const params=[search,status];
  const filter=`WHERE ($1='' OR c.company_name ILIKE '%'||$1||'%' OR c.company_code ILIKE '%'||$1||'%')
    AND ($2='' OR UPPER(c.subscription_status)=UPPER($2))`;
  const [count,result]=await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM public.companies c ${filter}`,params),
    query(`
      SELECT c.id,c.company_code,c.company_name,c.status,c.subscription_plan,c.subscription_status,
             c.subscription_start_date,c.subscription_expiry_date,c.created_at
      FROM public.companies c ${filter}
      ORDER BY c.subscription_expiry_date NULLS LAST,c.company_name
      LIMIT $3 OFFSET $4
    `,[...params,pageSize,(page-1)*pageSize])
  ]);
  res.json({
    items:result.rows.map(row=>({
      id:row.id,companyCode:row.company_code,name:row.company_name,status:row.status,
      subscriptionPlan:row.subscription_plan,subscriptionStatus:row.subscription_status,
      subscriptionStartDate:row.subscription_start_date,subscriptionExpiryDate:row.subscription_expiry_date,
      createdAt:row.created_at
    })),
    page,pageSize,total:count.rows[0].total,totalPages:Math.ceil(count.rows[0].total/pageSize)
  });
});

router.patch('/companies/:id/subscription', requirePermission('subscription.manage'), async (req,res) => {
  const calendarDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
    const [year,month,day]=value.split('-').map(Number);
    const date=new Date(Date.UTC(year,month-1,day));
    return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
  },'Enter a valid calendar date.');
  const dateInput=z.union([z.string().datetime(),calendarDate]).nullable().optional();
  const schema=z.object({
    plan:z.string().trim().min(1).max(100).optional(),
    subscriptionPlan:z.string().trim().min(1).max(100).optional(),
    startDate:dateInput,subscriptionStartDate:dateInput,
    expiryDate:dateInput,subscriptionExpiryDate:dateInput,
    status:z.enum(['TRIAL','ACTIVE','EXPIRED','CANCELLED','SUSPENDED']).optional(),
    subscriptionStatus:z.enum(['TRIAL','ACTIVE','EXPIRED','CANCELLED','SUSPENDED']).optional()
  });
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const i=parsed.data;
  const companyId=z.string().uuid().safeParse(req.params.id);
  if(!companyId.success) return res.status(400).json({error:'Invalid company ID.'});
  const plan=i.plan??i.subscriptionPlan;
  const startProvided=i.startDate!==undefined||i.subscriptionStartDate!==undefined;
  const expiryProvided=i.expiryDate!==undefined||i.subscriptionExpiryDate!==undefined;
  const status=i.status??i.subscriptionStatus;
  if(plan===undefined&&!startProvided&&!expiryProvided&&status===undefined)
    return res.status(400).json({error:'Provide at least one subscription field to update.'});
  const parseDate=value=>value===null?null:new Date(value).toISOString();
  const startDate=parseDate(i.startDate??i.subscriptionStartDate??null);
  const expiryDate=parseDate(i.expiryDate??i.subscriptionExpiryDate??null);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const current=await client.query(`
      SELECT id,status,subscription_status,subscription_start_date,subscription_expiry_date
      FROM public.companies
      WHERE id=$1 FOR UPDATE
    `,[companyId.data]);
    if(!current.rowCount){
      await client.query('ROLLBACK');
      return res.status(404).json({error:'Company not found.'});
    }
    const company=current.rows[0];
    const nextStart=startProvided?startDate:company.subscription_start_date;
    const nextExpiry=expiryProvided?expiryDate:company.subscription_expiry_date;
    if(nextStart&&nextExpiry&&new Date(nextExpiry)<=new Date(nextStart)){
      await client.query('ROLLBACK');
      return res.status(400).json({error:'Subscription expiry must be after its start date.'});
    }
    const values=[companyId.data];
    const updates=[];
    const addUpdate=(column,value,cast='')=>{
      values.push(value);
      updates.push(`${column}=$${values.length}${cast}`);
    };
    if(plan!==undefined)addUpdate('subscription_plan',plan);
    if(startProvided)addUpdate('subscription_start_date',startDate,'::timestamptz');
    if(expiryProvided)addUpdate('subscription_expiry_date',expiryDate,'::timestamptz');
    if(status!==undefined)addUpdate('subscription_status',status);
    const updated=await client.query(`
      UPDATE public.companies SET ${updates.join(',')},updated_at=NOW()
      WHERE id=$1
      RETURNING id,company_code,company_name,status,subscription_plan,subscription_status,
                subscription_start_date,subscription_expiry_date
    `,values);
    const row=updated.rows[0];
    let revokedSessions=0;
    if(companyAccessFailure({
      status:'ACTIVE',
      subscription_status:row.subscription_status,
      subscription_start_date:row.subscription_start_date,
      subscription_expiry_date:row.subscription_expiry_date
    })){
      const revoked=await client.query(`
        UPDATE public.user_sessions SET revoked_at=NOW()
        WHERE company_id=$1 AND revoked_at IS NULL RETURNING id
      `,[companyId.data]);
      revokedSessions=revoked.rowCount;
    }
    await audit(req.superAdmin.id,'SUBSCRIPTION_UPDATED','company',companyId.data,{
      plan:row.subscription_plan,status:row.subscription_status,
      subscriptionStartDate:row.subscription_start_date,
      subscriptionExpiryDate:row.subscription_expiry_date,revokedSessions
    },req,client,companyId.data);
    await client.query('COMMIT');
    res.json({company:{
      id:row.id,companyCode:row.company_code,name:row.company_name,status:row.status,
      subscriptionPlan:row.subscription_plan,subscriptionStatus:row.subscription_status,
      subscriptionStartDate:row.subscription_start_date,subscriptionExpiryDate:row.subscription_expiry_date
    },revokedSessions});
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{
    client.release();
  }
});

router.post('/companies', requirePermission('company.register'), async (req, res) => {
  const optionalDate=z.union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
      const [year,month,day]=value.split('-').map(Number);
      const date=new Date(Date.UTC(year,month-1,day));
      return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
    },'Enter a valid calendar date.'),
    z.null()
  ]).optional();
  const schema = z.object({
    companyName: z.string().trim().min(1),
    legalName:z.string().trim().optional(),
    businessType:z.enum(COMPANY_BUSINESS_TYPES),
    country:z.string().trim().default('Ethiopia'),
    region:z.string().trim().optional(),
    city:z.string().trim().optional(),
    email: z.string().email().optional().or(z.literal('')), phone: z.string().optional(),
    registrationNumber:z.string().trim().optional(),
    tinNumber:z.string().trim().min(1).refine(value=>validateTin(value).valid,{
      message:'Official Ethiopian TIN number must contain exactly 10 digits.'
    }),
    systemAdminFullName:z.string().trim().min(1),
    systemAdminUsername:z.string().trim().min(3),
    systemAdminEmail:z.string().trim().email(),
    initialPassword:z.string().max(128).refine(
      isStrongPassword,
      'Password must be at least 12 characters and include uppercase and lowercase letters, a number, and a symbol.'
    ),
    branch:z.string().trim().min(1).max(160).default('Head Office'),
    branchName:z.string().trim().min(1).max(160).optional(),
    branchAddress:z.string().trim().max(4000).optional(),
    logoUrl:z.string().max(750000).optional().default(''),
    address:z.string().max(4000).optional().default(''),
    subscriptionPlan:z.string().trim().min(1).max(64).default('Standard'),
    subscriptionStartDate:optionalDate,
    subscriptionExpiryDate:optionalDate,
    subscriptionStatus:z.preprocess(value=>typeof value==='string'?value.trim().toUpperCase():value,
      z.enum(['TRIAL','ACTIVE','EXPIRED','CANCELLED','SUSPENDED']).default('TRIAL')),
    status:z.preprocess(value=>typeof value==='string'?value.trim().toUpperCase():value,
      z.enum(['PENDING_REVIEW','ACTIVE','INACTIVE','SUSPENDED']).default('ACTIVE'))
  }).refine(value=>!value.subscriptionStartDate||!value.subscriptionExpiryDate
    || value.subscriptionExpiryDate>value.subscriptionStartDate,{
      message:'Subscription expiry date must be after its start date.',
      path:['subscriptionExpiryDate']
    });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const input = parsed.data;
  input.tinNumber=validateTin(input.tinNumber).normalized;
  input.businessType=normalizeBusinessType(input.businessType);
  input.branchName=input.branchName||input.branch||'Head Office';
  let code=null;
  const initialPasswordHash = await bcrypt.hash(input.initialPassword, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(61024731, hashtext('nexora-company-registration'))");
    code=await generateCompanyCode(client);
    const duplicate=await client.query(`
      SELECT
        EXISTS(
          SELECT 1 FROM public.companies
          WHERE LOWER(company_code::text)=LOWER($1::text)
        ) AS company_code_exists,
        ($2::text IS NOT NULL AND EXISTS(
          SELECT 1 FROM public.companies
          WHERE LOWER(COALESCE(registration_number,''))=LOWER($2::text)
        )) AS registration_number_exists,
        ($3::text IS NOT NULL AND EXISTS(
          SELECT 1 FROM public.companies
          WHERE LOWER(COALESCE(tin_number,''))=LOWER($3::text)
        )) AS tin_number_exists
    `,[code,input.registrationNumber||null,input.tinNumber||null]);
    const companyConflicts=[];
    if(duplicate.rows[0].company_code_exists) companyConflicts.push('company code');
    if(duplicate.rows[0].registration_number_exists) companyConflicts.push('registration number');
    if(duplicate.rows[0].tin_number_exists) companyConflicts.push('TIN number');
    if(companyConflicts.length){
      await client.query('ROLLBACK');
      if(duplicate.rows[0].tin_number_exists){
        return res.status(409).json({
          error:'This TIN number is already registered. Please enter a different TIN number.',
          field:'tinNumber'
        });
      }
      const fields=companyConflicts.join(' and ');
      return res.status(409).json({error:`These company registration values are already in use: ${fields}. Enter unique values.`});
    }
    const duplicateUser = await client.query(`
      SELECT
        EXISTS(SELECT 1 FROM public.users WHERE LOWER(username)=LOWER($1::text)) AS username_exists,
        EXISTS(SELECT 1 FROM public.users WHERE LOWER(email)=LOWER($2::text)) AS email_exists
    `, [input.systemAdminUsername, input.systemAdminEmail]);
    if (duplicateUser.rows[0].username_exists || duplicateUser.rows[0].email_exists) {
      await client.query('ROLLBACK');
      const conflicts=[];
      if(duplicateUser.rows[0].username_exists) conflicts.push('username');
      if(duplicateUser.rows[0].email_exists) conflicts.push('email');
      const fields=conflicts.join(' and ');
      return res.status(409).json({ error: `The System Administrator ${fields} already ${conflicts.length===1?'belongs':'belong'} to an account. Use a unique ${fields}.` });
    }
    const adminRoleTemplate = await client.query(`
      SELECT r.id,r.company_id,r.role_name,r.description,
             (SELECT COUNT(*)::int FROM public.role_permissions rp
              WHERE rp.company_id=r.company_id AND rp.role_id=r.id) AS permission_count
      FROM public.roles r
      WHERE r.role_code='COMPANY_ADMIN' AND r.is_system_role=TRUE AND r.status='ACTIVE'
        AND EXISTS (
          SELECT 1 FROM public.role_permissions rp
          WHERE rp.company_id=r.company_id AND rp.role_id=r.id
        )
      ORDER BY permission_count DESC,r.created_at ASC
      LIMIT 1
    `);
    if (!adminRoleTemplate.rowCount) {
      await client.query('ROLLBACK');
      return res.status(503).json({ error: 'Company Administrator role permissions are not configured. Registration was not completed.' });
    }
    const { code: verificationCode }=await generateUniqueVerificationCode(client);
    const result = await client.query(`
      INSERT INTO public.companies (
        company_code,company_name,legal_name,business_type,country,region,city,email,phone,tin_number,registration_number,
        logo_url,address,subscription_plan,subscription_start_date,subscription_expiry_date,
        registered_by_super_admin_id,metadata,status,subscription_status
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19,$20) RETURNING *
    `, [
      code,input.companyName,input.legalName||null,input.businessType,input.country,input.region||null,input.city||null,
      input.email||null,input.phone||null,input.tinNumber,input.registrationNumber||null,input.logoUrl,input.address,
      input.subscriptionPlan,input.subscriptionStartDate,input.subscriptionExpiryDate,
      req.superAdmin.id,JSON.stringify({branch:input.branchName,branchAddress:input.branchAddress||null}),
      input.status,input.subscriptionStatus
    ]);
    const companyId = result.rows[0].id;
    const branchCode=`${code}-HQ`;
    await client.query(`
      INSERT INTO public.branches(
        company_id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office,status
      )
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'ACTIVE')
    `,[
      companyId,branchCode,input.branchName,
      input.email||null,input.phone||null,input.country,input.region||null,input.city||null,
      input.branchAddress||input.address||null
    ]);
    const adminUser = await client.query(`
      INSERT INTO public.users(username,email,password_hash,full_name,status,password_changed_at)
      VALUES($1,$2,$3,$4,'ACTIVE',NOW())
      RETURNING id
    `, [
      input.systemAdminUsername,
      input.systemAdminEmail.toLowerCase(),
      initialPasswordHash,
      input.systemAdminFullName
    ]);
    const membership = await client.query(`
      INSERT INTO public.company_memberships(company_id,user_id,status,joined_at)
      VALUES($1,$2,'ACTIVE',NOW())
      RETURNING id
    `, [companyId, adminUser.rows[0].id]);
    const role = await client.query(`
      INSERT INTO public.roles(company_id,role_code,role_name,description,is_system_role,is_editable,status)
      VALUES($1,'COMPANY_ADMIN',$2,$3,TRUE,FALSE,'ACTIVE')
      RETURNING id
    `, [companyId, adminRoleTemplate.rows[0].role_name, adminRoleTemplate.rows[0].description]);
    const permissions = await client.query(`
      INSERT INTO public.role_permissions(company_id,role_id,permission_id)
      SELECT $1,$2,permission_id
      FROM public.role_permissions
      WHERE company_id=$3 AND role_id=$4
      ON CONFLICT DO NOTHING
    `, [
      companyId,
      role.rows[0].id,
      adminRoleTemplate.rows[0].company_id,
      adminRoleTemplate.rows[0].id
    ]);
    if (!permissions.rowCount)
      throw new Error('The Company Administrator role permission template could not be copied.');
    await client.query(`
      INSERT INTO public.membership_roles(company_id,membership_id,role_id)
      VALUES($1,$2,$3)
    `, [companyId, membership.rows[0].id, role.rows[0].id]);
    await seedCompanyStarterRoles(client, companyId);
    await client.query(`
      INSERT INTO public.role_permissions(company_id,role_id,permission_id)
      SELECT $1,$2,id FROM public.permissions
      ON CONFLICT DO NOTHING
    `, [companyId, role.rows[0].id]);
    await saveVerificationCode(client,result.rows[0].id,verificationCode);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_audit_logs
        (super_admin_id,business_id,action,module,target_type,target_id,metadata)
      VALUES ($1,$2,'COMPANY_REGISTER','company','company',$2,'{}')
    `, [req.superAdmin.id,result.rows[0].id]);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_audit_logs
        (super_admin_id,business_id,action,module,target_type,target_id,metadata)
      VALUES ($1,$2,'COMPANY_VERIFICATION_CODE_GENERATED','verification_code','company',$2,'{}')
    `,[req.superAdmin.id,result.rows[0].id]);
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_audit_logs
        (super_admin_id,business_id,action,module,target_type,target_id,metadata)
      VALUES ($1,$2,'COMPANY_ADMIN_CREATED','company','company_membership',$3,$4::jsonb)
    `, [
      req.superAdmin.id,
      companyId,
      membership.rows[0].id,
      JSON.stringify({ username: input.systemAdminUsername })
    ]);
    await client.query('COMMIT');
    res.status(201).json({
      company: result.rows[0],
      verificationCode,
      companyCode: result.rows[0].company_code,
      systemAdministrator: {
        username: input.systemAdminUsername,
        email: input.systemAdminEmail.toLowerCase()
      }
    });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') {
      const conflictMessages={
        uq_companies_company_code:'This company code is already registered.',
        uq_companies_tin_number:'This TIN number is already registered to another company.',
        uq_companies_registration_number:'This registration number is already registered to another company.',
        users_username_key:'The System Administrator username already belongs to an account.',
        users_email_key:'The System Administrator email already belongs to an account.'
      };
      return res.status(409).json({
        error:conflictMessages[error.constraint]||'A unique company registration value is already in use. Check the TIN number and System Administrator username/email.'
      });
    }
    console.error('Company registration transaction failed.', { code: error.code, message: error.message });
    res.status(500).json({ error: 'Company registration failed. No company or administrator was created.' });
  } finally { client.release(); }
});

router.get('/roles', requirePermission('super_admin.manage'), async (req,res) => {
  const roles=await query(`SELECT * FROM nexora_super_admin.super_admin_roles ORDER BY role_code`);
  const grants=await query(`
    SELECT rp.role_id,p.permission_code
    FROM nexora_super_admin.super_admin_role_permissions rp
    JOIN nexora_super_admin.super_admin_permissions p ON p.id=rp.permission_id
  `);
  const byRole=new Map();
  for(const grant of grants.rows){
    if(!byRole.has(grant.role_id)) byRole.set(grant.role_id,[]);
    byRole.get(grant.role_id).push(grant.permission_code);
  }
  res.json({items:roles.rows.map(role=>({...role,permissions:byRole.get(role.id)||[]}))});
});

router.get('/permissions', requirePermission('super_admin.manage'), async (req,res) => {
  const result = await query(`SELECT * FROM nexora_super_admin.super_admin_permissions ORDER BY permission_code`);
  res.json({ items: result.rows });
});

router.put('/roles/:roleId/permissions', requirePermission('super_admin.manage'), async (req,res) => {
  const roleId=z.string().uuid().safeParse(req.params.roleId);
  if(!roleId.success) return res.status(400).json({error:'Invalid role ID.'});
  const schema=z.object({permissionCodes:z.array(z.string().min(1))});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const role=await client.query('SELECT id,is_system_role,role_code FROM nexora_super_admin.super_admin_roles WHERE id=$1',[roleId.data]);
    if(!role.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'Role not found.'});}
    if(role.rows[0].role_code==='PLATFORM_OWNER'){
      await client.query('ROLLBACK');
      return res.status(409).json({error:'The PLATFORM_OWNER role is protected and always retains every platform permission.'});
    }
    const permissions=await client.query(`
      SELECT id,permission_code FROM nexora_super_admin.super_admin_permissions
      WHERE permission_code=ANY($1)
    `,[parsed.data.permissionCodes]);
    const returned=new Set(permissions.rows.map(permission=>permission.permission_code));
    const unknown=parsed.data.permissionCodes.filter(code=>!returned.has(code));
    if(unknown.length){
      await client.query('ROLLBACK');
      return res.status(400).json({error:`Unknown platform permissions: ${[...new Set(unknown)].join(', ')}`});
    }
    await client.query('DELETE FROM nexora_super_admin.super_admin_role_permissions WHERE role_id=$1',[roleId.data]);
    for(const permission of permissions.rows){
      await client.query(`
        INSERT INTO nexora_super_admin.super_admin_role_permissions(role_id,permission_id)
        VALUES($1,$2) ON CONFLICT DO NOTHING
      `,[roleId.data,permission.id]);
    }
    await client.query(`
      INSERT INTO nexora_super_admin.super_admin_audit_logs
        (super_admin_id,action,module,target_type,target_id,metadata)
      VALUES($1,'PERMISSION_CHANGES','super_admin','role',$2,$3::jsonb)
    `,[req.superAdmin.id,roleId.data,JSON.stringify({permissionCodes:permissions.rows.map(p=>p.permission_code)})]);
    await client.query('COMMIT');
    res.json({success:true,permissionCodes:permissions.rows.map(p=>p.permission_code)});
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
});

router.get('/administrators', requirePermission('super_admin.manage'), async (req,res) => {
  const page=Math.max(1,Number(req.query.page)||1);
  const pageSize=Math.min(100,Math.max(1,Number(req.query.pageSize)||20));
  const search=String(req.query.search||'').trim();
  const status=String(req.query.status||'').trim().toUpperCase();
  const filters=`
    WHERE ($1='' OR full_name ILIKE '%'||$1||'%' OR username ILIKE '%'||$1||'%'
      OR COALESCE(email,'') ILIKE '%'||$1||'%')
      AND ($2='' OR UPPER(status)=UPPER($2))
  `;
  const [count,result]=await Promise.all([
    query(`SELECT COUNT(*)::int AS total FROM nexora_super_admin.super_admins ${filters}`,[search,status]),
    query(`
      SELECT id,full_name,username,email,status,is_active,must_change_password,
             failed_login_attempts,locked_until,last_login_at,created_at
      FROM nexora_super_admin.super_admins
      ${filters}
      ORDER BY created_at DESC,id
      LIMIT $3 OFFSET $4
    `,[search,status,pageSize,(page-1)*pageSize])
  ]);
  const total=count.rows[0].total;
  res.json({items:result.rows,page,pageSize,total,totalPages:Math.ceil(total/pageSize)});
});

router.get('/company-users', requirePermission('super_admin.manage'), async (req,res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
  const search = String(req.query.search || '').trim();
  const status = String(req.query.status || '').trim().toUpperCase();
  const filters = `
    WHERE ($1='' OR u.full_name ILIKE '%'||$1||'%' OR u.username ILIKE '%'||$1||'%'
      OR COALESCE(u.email,'') ILIKE '%'||$1||'%'
      OR c.company_name ILIKE '%'||$1||'%' OR c.company_code ILIKE '%'||$1||'%'
      OR EXISTS (
        SELECT 1 FROM public.membership_roles search_mr
        JOIN public.roles search_r ON search_r.id=search_mr.role_id
        WHERE search_mr.company_id=m.company_id
          AND search_mr.membership_id=m.id AND search_r.role_name ILIKE '%'||$1||'%'
      ))
      AND ($2='' OR UPPER(CASE WHEN u.status='ACTIVE' THEN m.status ELSE u.status END)=UPPER($2))
  `;
  const [count, result] = await Promise.all([
    query(`
      SELECT COUNT(*)::int AS total
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      JOIN public.companies c ON c.id=m.company_id
      ${filters}
    `, [search, status]),
    query(`
      SELECT m.id, m.user_id,
             CASE WHEN u.status='ACTIVE' THEN m.status ELSE u.status END AS membership_status,
             u.full_name, u.username,
             u.email, u.status AS account_status, c.company_name, c.company_code,
             (SELECT MAX(s.created_at) FROM public.user_sessions s
              WHERE s.company_id=m.company_id AND s.membership_id=m.id) AS last_login_at,
             COALESCE((
               SELECT array_agg(DISTINCT r.role_name::text ORDER BY r.role_name::text)
               FROM public.membership_roles mr
               JOIN public.roles r ON r.id=mr.role_id AND r.company_id=mr.company_id
               WHERE mr.company_id=m.company_id AND mr.membership_id=m.id
             ), ARRAY[]::text[]) AS roles
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      JOIN public.companies c ON c.id=m.company_id
      ${filters}
      ORDER BY c.company_name, u.full_name, m.id
      LIMIT $3 OFFSET $4
    `, [search, status, pageSize, (page - 1) * pageSize])
  ]);
  const total = count.rows[0].total;
  res.json({ items: result.rows, page, pageSize, total, totalPages: Math.ceil(total / pageSize) });
});

router.patch('/company-users/:membershipId/status', requirePermission('super_admin.update'), async (req,res) => {
  const membershipId = z.string().uuid().safeParse(req.params.membershipId);
  const parsed = z.object({ status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']) }).safeParse(req.body);
  if (!membershipId.success) return res.status(400).json({ error: 'Invalid membership ID.' });
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const client = await pool.connect();
  let result;
  let revokedSessions = 0;
  try {
    await client.query('BEGIN');
    const membership = await client.query(`
      SELECT m.id,m.company_id,u.status AS account_status
      FROM public.company_memberships m
      JOIN public.users u ON u.id=m.user_id
      WHERE m.id=$1
      FOR UPDATE OF m,u
    `, [membershipId.data]);
    if (!membership.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Company user not found.' });
    }
    if (parsed.data.status === 'ACTIVE' && membership.rows[0].account_status !== 'ACTIVE') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'The user account is inactive. Reactivating this company membership alone cannot enable their account.' });
    }
    result = await client.query(`
      UPDATE public.company_memberships
      SET status=$2,updated_at=NOW()
      WHERE id=$1
      RETURNING id,company_id,status
    `, [membershipId.data, parsed.data.status]);
    if (parsed.data.status !== 'ACTIVE') {
      const sessions = await client.query(`
        UPDATE public.user_sessions SET revoked_at=NOW()
        WHERE membership_id=$1 AND revoked_at IS NULL
        RETURNING id
      `, [membershipId.data]);
      revokedSessions = sessions.rowCount;
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  await audit(req.superAdmin.id, 'COMPANY_USER_STATUS_UPDATED', 'company_membership',
    result.rows[0].id, { companyId: result.rows[0].company_id, status: result.rows[0].status, revokedSessions }, req);
  res.json({ success: true, status: result.rows[0].status, revokedSessions });
});

router.post('/company-users/:membershipId/password-reset', requirePermission('password.reset'), async (req,res) => {
  const membershipId = z.string().uuid().safeParse(req.params.membershipId);
  const parsed = z.object({ currentPassword: z.string().min(1) }).safeParse(req.body);
  if (!membershipId.success) return res.status(400).json({ error: 'Invalid membership ID.' });
  if (!parsed.success) return res.status(400).json({ error: 'Step-up password is required.' });
  const actor = await query(`SELECT password_hash FROM nexora_super_admin.super_admins WHERE id=$1`, [req.superAdmin.id]);
  if (!actor.rowCount || !await bcrypt.compare(parsed.data.currentPassword, actor.rows[0].password_hash))
    return res.status(403).json({ error: 'Step-up password is incorrect.' });
  const target = await query(`
    SELECT m.id,m.company_id,m.user_id,u.email,u.full_name
    FROM public.company_memberships m
    JOIN public.users u ON u.id=m.user_id
    WHERE m.id=$1
  `, [membershipId.data]);
  if (!target.rowCount) return res.status(404).json({ error: 'Company user not found.' });
  if (!target.rows[0].email) return res.status(409).json({ error: 'This user has no registered email address for password recovery.' });
  try {
    await sendCompanyPasswordResetOtp(
      target.rows[0].company_id,
      target.rows[0].id,
      { id: target.rows[0].user_id, email: target.rows[0].email, full_name: target.rows[0].full_name }
    );
  } catch (error) {
    if (['EMAIL_NOT_CONFIGURED', 'EMAIL_DELIVERY_FAILED'].includes(error.code))
      return res.status(503).json({ error: 'Password reset instructions could not be delivered. Check the email service configuration and retry.' });
    throw error;
  }
  await audit(req.superAdmin.id, 'COMPANY_USER_PASSWORD_RESET_REQUESTED', 'company_membership',
    target.rows[0].id, { companyId: target.rows[0].company_id, result: 'EMAIL_SENT' }, req);
  res.json({ success: true, message: 'Password reset verification code was sent to the user email.' });
});

router.get('/company-users/:membershipId/password-reset-history', requirePermission('password.reset'), async (req,res) => {
  const membershipId = z.string().uuid().safeParse(req.params.membershipId);
  if (!membershipId.success) return res.status(400).json({ error: 'Invalid membership ID.' });
  const target = await query(`SELECT id,company_id,user_id FROM public.company_memberships WHERE id=$1`, [membershipId.data]);
  if (!target.rowCount) return res.status(404).json({ error: 'Company user not found.' });
  const item = target.rows[0];
  const result = await query(`
    SELECT history.action_key AS action,history.status,history.created_at AS "createdAt",
           COALESCE(actor.full_name,'Company system') AS "performedBy"
    FROM public.company_password_history history
    LEFT JOIN public.company_memberships actor_membership
      ON actor_membership.id=history.performed_by_membership_id
    LEFT JOIN public.users actor ON actor.id=actor_membership.user_id
    WHERE history.company_id=$1 AND history.user_id=$2
    UNION ALL
    SELECT logs.action,
           COALESCE(logs.metadata->>'result','RECORDED') AS status,
           logs.created_at AS "createdAt",
           COALESCE(platform_admin.full_name,'Platform administrator') AS "performedBy"
    FROM nexora_super_admin.super_admin_audit_logs logs
    LEFT JOIN nexora_super_admin.super_admins platform_admin ON platform_admin.id=logs.super_admin_id
    WHERE logs.target_id=$3 AND logs.action='COMPANY_USER_PASSWORD_RESET_REQUESTED'
    ORDER BY "createdAt" DESC
    LIMIT 100
  `, [item.company_id, item.user_id, item.id]);
  res.json({ items: result.rows });
});

router.post('/company-users/:membershipId/revoke-sessions', requirePermission('session.revoke'), async (req,res) => {
  const membershipId = z.string().uuid().safeParse(req.params.membershipId);
  const parsed = z.object({ currentPassword: z.string().min(1) }).safeParse(req.body);
  if (!membershipId.success) return res.status(400).json({ error: 'Invalid membership ID.' });
  if (!parsed.success) return res.status(400).json({ error: 'Step-up password is required.' });
  const actor = await query(`SELECT password_hash FROM nexora_super_admin.super_admins WHERE id=$1`, [req.superAdmin.id]);
  if (!actor.rowCount || !await bcrypt.compare(parsed.data.currentPassword, actor.rows[0].password_hash))
    return res.status(403).json({ error: 'Step-up password is incorrect.' });
  const result = await query(`
    UPDATE public.user_sessions
    SET revoked_at=NOW()
    WHERE membership_id=$1 AND revoked_at IS NULL
    RETURNING id
  `, [membershipId.data]);
  await audit(req.superAdmin.id, 'COMPANY_USER_SESSIONS_REVOKED', 'company_membership',
    membershipId.data, { revokedSessions: result.rowCount }, req);
  res.json({ revokedSessions: result.rowCount });
});

router.patch('/administrators/:id', requirePermission('super_admin.update'), async (req,res) => {
  const schema=z.object({fullName:z.string().trim().min(1).optional(),username:z.string().trim().min(3).optional(),email:z.string().email().optional()});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const i=parsed.data;
  try{
    const result=await query(`
      UPDATE nexora_super_admin.super_admins
      SET full_name=COALESCE($2,full_name),username=COALESCE($3,username),email=COALESCE($4,email),updated_at=NOW()
      WHERE id=$1
      RETURNING id,full_name,username,email,status,is_active
    `,[req.params.id,i.fullName||null,i.username||null,i.email?.toLowerCase()||null]);
    if(!result.rowCount) return res.status(404).json({error:'Administrator not found.'});
    await audit(req.superAdmin.id,'ADMINISTRATOR_UPDATED','super_admin',req.params.id,{fields:Object.keys(i)},req);
    res.json({administrator:result.rows[0]});
  }catch(error){
    res.status(error.code==='23505'?409:500).json({error:error.code==='23505'?'Administrator details already exist.':'Could not update administrator.'});
  }
});

router.post('/administrators', requirePermission('super_admin.create'), async (req,res) => {
  const schema = z.object({
    fullName:z.string().trim().min(1),
    username:z.string().trim().min(3),
    email:z.string().email(),
    password:z.string().min(12)
  });
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const hash=await bcrypt.hash(parsed.data.password,12);
  try {
    const result=await query(`
      INSERT INTO nexora_super_admin.super_admins
        (full_name,username,email,password_hash,status,is_active,must_change_password,password_changed_at)
      VALUES ($1,$2,$3,$4,'ACTIVE',TRUE,FALSE,NOW()) RETURNING id,full_name,username,email,status,is_active
    `,[parsed.data.fullName,parsed.data.username,parsed.data.email.toLowerCase(),hash]);
    await audit(req.superAdmin.id,'ADMINISTRATOR_CREATED','super_admin',result.rows[0].id,{username:parsed.data.username},req);
    res.status(201).json({administrator:result.rows[0]});
  } catch(error) {
    res.status(error.code==='23505'?409:500).json({error:error.code==='23505'?'Administrator already exists.':'Could not create administrator.'});
  }
});

router.patch('/administrators/:id/status', requirePermission('super_admin.deactivate'), async (req,res) => {
  const schema=z.object({status:z.enum(['ACTIVE','INACTIVE','LOCKED']),isActive:z.boolean().optional()});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  if(parsed.data.status !== 'ACTIVE' || parsed.data.isActive === false){
    const owner=await query(`
      SELECT 1 FROM nexora_super_admin.super_admin_role_assignments ra
      JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
      WHERE ra.super_admin_id=$1 AND r.role_code='PLATFORM_OWNER'
        AND (ra.expires_at IS NULL OR ra.expires_at>NOW())
    `,[req.params.id]);
    if(owner.rowCount){
      const owners=await query(`
        SELECT COUNT(*)::int count
        FROM nexora_super_admin.super_admin_role_assignments ra
        JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
        JOIN nexora_super_admin.super_admins a ON a.id=ra.super_admin_id
        WHERE r.role_code='PLATFORM_OWNER' AND r.is_active=TRUE AND a.is_active=TRUE AND a.status='ACTIVE'
          AND (ra.expires_at IS NULL OR ra.expires_at>NOW())
      `);
      if(owners.rows[0].count<=1) return res.status(409).json({error:'The last active PLATFORM_OWNER cannot be deactivated.'});
    }
  }
  const result=await query(`
    UPDATE nexora_super_admin.super_admins
    SET status=$2,is_active=COALESCE($3,is_active),updated_at=NOW()
    WHERE id=$1
    RETURNING id,full_name,username,email,status,is_active
  `,[req.params.id,parsed.data.status,parsed.data.isActive ?? null]);
  if(!result.rowCount) return res.status(404).json({error:'Administrator not found.'});
  await audit(req.superAdmin.id,'ADMINISTRATOR_STATUS_UPDATED','super_admin',req.params.id,{status:parsed.data.status},req);
  res.json({administrator:result.rows[0]});
});

router.post('/administrators/:id/roles', requirePermission('super_admin.assign_roles'), async (req,res) => {
  const schema=z.object({roleCode:z.string().min(1)});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:parsed.error.issues});
  const role=await query(`SELECT id,role_code FROM nexora_super_admin.super_admin_roles WHERE role_code=$1 AND is_active=TRUE`,[parsed.data.roleCode]);
  if(!role.rowCount) return res.status(404).json({error:'Role not found.'});
  if(role.rows[0].role_code==='PLATFORM_OWNER'){
    const actorOwner=await query(`
      SELECT 1 FROM nexora_super_admin.super_admin_role_assignments ra
      JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
      WHERE ra.super_admin_id=$1 AND r.role_code='PLATFORM_OWNER'
    `,[req.superAdmin.id]);
    if(!actorOwner.rowCount) return res.status(403).json({error:'Only PLATFORM_OWNER can assign PLATFORM_OWNER.'});
  }
  await query(`
    INSERT INTO nexora_super_admin.super_admin_role_assignments
      (super_admin_id,role_id,assigned_by)
    VALUES ($1,$2,$3)
    ON CONFLICT (super_admin_id,role_id) DO NOTHING
  `,[req.params.id,role.rows[0].id,req.superAdmin.id]);
  await audit(req.superAdmin.id,'ROLE_ASSIGNED','super_admin',req.params.id,{roleCode:parsed.data.roleCode},req);
  res.json({success:true});
});

router.delete('/administrators/:id/roles/:roleCode', requirePermission('super_admin.assign_roles'), async (req,res) => {
  if(req.params.roleCode==='PLATFORM_OWNER'){
    const owners=await query(`
      SELECT COUNT(*)::int count
      FROM nexora_super_admin.super_admin_role_assignments ra
      JOIN nexora_super_admin.super_admin_roles r ON r.id=ra.role_id
      JOIN nexora_super_admin.super_admins a ON a.id=ra.super_admin_id
      WHERE r.role_code='PLATFORM_OWNER' AND r.is_active=TRUE AND a.is_active=TRUE AND a.status='ACTIVE'
        AND (ra.expires_at IS NULL OR ra.expires_at>NOW())
    `);
    if(owners.rows[0].count<=1) return res.status(409).json({error:'The last active PLATFORM_OWNER cannot lose this role.'});
  }
  const result=await query(`
    DELETE FROM nexora_super_admin.super_admin_role_assignments ra
    USING nexora_super_admin.super_admin_roles r
    WHERE ra.role_id=r.id AND ra.super_admin_id=$1 AND r.role_code=$2
    RETURNING ra.id
  `,[req.params.id,req.params.roleCode]);
  if(!result.rowCount) return res.status(404).json({error:'Role assignment not found.'});
  await audit(req.superAdmin.id,'ROLE_REVOKED','super_admin',req.params.id,{roleCode:req.params.roleCode},req);
  res.json({success:true});
});

router.post('/administrators/:id/password-reset', requirePermission('password.reset'), async (req,res) => {
  const schema=z.object({currentPassword:z.string().min(1)});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Step-up password is required.'});
  const actor=await query(`SELECT password_hash FROM nexora_super_admin.super_admins WHERE id=$1`,[req.superAdmin.id]);
  if(!actor.rowCount || !await bcrypt.compare(parsed.data.currentPassword,actor.rows[0].password_hash))
    return res.status(403).json({error:'Step-up password is incorrect.'});
  const target=await query(`SELECT id,full_name,email FROM nexora_super_admin.super_admins WHERE id=$1`,[req.params.id]);
  if(!target.rowCount) return res.status(404).json({error:'Administrator not found.'});
  if(!target.rows[0].email) return res.status(409).json({error:'This administrator has no registered email address for password recovery.'});
  if(!brevoConfigured()) return res.status(503).json({error:'Password recovery email is not configured. Configure the backend email service and retry.'});
  await query(`
    UPDATE nexora_super_admin.super_admin_password_reset_challenges
    SET revoked_at=NOW() WHERE super_admin_id=$1 AND used_at IS NULL AND revoked_at IS NULL
  `,[req.params.id]);
  const raw=crypto.randomBytes(32).toString('hex');
  await query(`
    INSERT INTO nexora_super_admin.super_admin_password_reset_challenges
      (super_admin_id,token_hash,expires_at)
    VALUES ($1,$2,NOW()+interval '30 minutes')
  `,[req.params.id,hashToken(raw)]);
  const baseUrl=(process.env.SUPER_ADMIN_PASSWORD_RESET_URL || 'http://localhost:5173/forgot-password?accountType=SUPER_ADMIN').replace(/[?&]token=[^&]*$/,'');
  const separator=baseUrl.includes('?')?'&':'?';
  const resetUrl=`${baseUrl}${separator}token=${encodeURIComponent(raw)}&accountType=SUPER_ADMIN`;
  try {
    await sendSuperAdminPasswordResetEmail({
      to:target.rows[0].email,
      fullName:target.rows[0].full_name,
      resetUrl
    });
  } catch(error) {
    await query(`
      UPDATE nexora_super_admin.super_admin_password_reset_challenges
      SET revoked_at=NOW()
      WHERE super_admin_id=$1 AND token_hash=$2 AND used_at IS NULL AND revoked_at IS NULL
    `,[req.params.id,hashToken(raw)]);
    console.error('Administrator password reset email failed.', { message:error.message });
    return res.status(502).json({error:'Password recovery email could not be sent. No password was changed; retry later.'});
  }
  await audit(req.superAdmin.id,'PASSWORD_RESET_REQUESTED','super_admin',req.params.id,{},req);
  res.json({success:true,message:'Password recovery instructions were sent.'});
});

router.get('/administrators/:id/password-reset-history', requirePermission('password.reset'), async (req,res) => {
  const result=await query(`
    SELECT logs.id,logs.action,logs.target_id,logs.metadata,
           'COMPLETED' AS status,COALESCE(actor.full_name,'System') AS "performedBy",
           logs.created_at AS "createdAt"
    FROM nexora_super_admin.super_admin_audit_logs logs
    LEFT JOIN nexora_super_admin.super_admins actor ON actor.id=logs.super_admin_id
    WHERE logs.target_id=$1 AND logs.action IN ('PASSWORD_RESET_REQUESTED','PASSWORD_RESET','PASSWORD_CHANGED')
    ORDER BY logs.created_at DESC LIMIT 100
  `,[req.params.id]);
  res.json({items:result.rows});
});

router.post('/administrators/:id/revoke-sessions', requirePermission('session.revoke'), async (req,res) => {
  const schema=z.object({currentPassword:z.string().min(1)});
  const parsed=schema.safeParse(req.body);
  if(!parsed.success) return res.status(400).json({error:'Step-up password is required.'});
  const actor=await query(`SELECT password_hash FROM nexora_super_admin.super_admins WHERE id=$1`,[req.superAdmin.id]);
  if(!actor.rowCount || !await bcrypt.compare(parsed.data.currentPassword,actor.rows[0].password_hash))
    return res.status(403).json({error:'Step-up password is incorrect.'});
  const result=await query(`
    UPDATE nexora_super_admin.super_admin_sessions
    SET revoked_at=NOW(),revoked_reason='REVOKED_BY_ADMIN'
    WHERE super_admin_id=$1 AND revoked_at IS NULL
    RETURNING id
  `,[req.params.id]);
  await audit(req.superAdmin.id,'SESSIONS_REVOKED','super_admin',req.params.id,{count:result.rowCount},req);
  res.json({revokedSessions:result.rowCount});
});

router.get('/audit-logs', requirePermission('audit.view'), async (req,res) => {
  const result = await query(`SELECT * FROM nexora_super_admin.super_admin_audit_logs ORDER BY created_at DESC LIMIT 500`);
  res.json({ items: result.rows });
});

router.get('/sessions', requirePermission('session.read'), async (req,res) => {
  const result = await query(`SELECT s.*,a.username,a.full_name FROM nexora_super_admin.super_admin_sessions s JOIN nexora_super_admin.super_admins a ON a.id=s.super_admin_id ORDER BY s.created_at DESC LIMIT 500`);
  res.json({ items: result.rows });
});

router.delete('/sessions/:id', requirePermission('session.revoke'), async (req,res) => {
  const result=await query(`
    UPDATE nexora_super_admin.super_admin_sessions
    SET revoked_at=NOW(),revoked_reason='REVOKED_BY_ADMIN'
    WHERE id=$1 AND revoked_at IS NULL
    RETURNING id
  `,[req.params.id]);
  if(!result.rowCount) return res.status(404).json({error:'Active session not found.'});
  await audit(req.superAdmin.id,'SESSION_REVOKED','session',req.params.id,{},req);
  res.json({success:true});
});

export default router;
