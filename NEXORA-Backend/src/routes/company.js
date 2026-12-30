import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, pool } from '../config/db.js';
import { verificationCodeHash } from '../services/companyVerification.js';
import { sendCompanyPasswordResetOtp } from '../services/companyPasswordReset.js';
import { sendUserInvitationEmail } from '../services/email.js';
import { isStrongPassword, validateCompanyPassword } from '../services/passwordPolicy.js';
import { companyAccessFailure, touchCompanySession } from '../services/companyAccess.js';
import { createCompanyEmployeeInTransaction } from '../services/employeeRegistration.js';
import { withCompanyTransaction, withCompanyReadOnlyTransaction } from '../database/transaction.js';
import { logCompanyAudit } from '../middleware/companyAuth.js';
import { parseErpItemMasterInput, serializeErpItemMaster } from '../services/erpItemMaster.js';
import { createCompanyRole, normalizeRoleCode, seedCompanyStarterRoles } from '../services/companyRoleTemplates.js';
import { replaceCompanyRolePermissions } from '../services/companyRolePermissions.js';
import { createCompanyBackupsRouter } from './companyBackups.js';
import { sanitizePartyData, synchronizePartyDataStatus } from '../services/partyData.js';

const router=Router();
const companyCookie=()=>process.env.COMPANY_SESSION_COOKIE||'nexora_company_sid';
const tokenHash=token=>crypto.createHash('sha256').update(token).digest('hex');
const passwordHashToken=token=>crypto.createHash('sha256').update(token).digest('hex');
const otpHash=otp=>crypto.createHash('sha256').update(String(otp)).digest('hex');
const sessionCookieOptions=()=>({
 httpOnly:true,
 secure:process.env.NODE_ENV==='production'||process.env.SESSION_COOKIE_SECURE==='true',
 sameSite:(process.env.SESSION_COOKIE_SAMESITE||'lax').toLowerCase(),
 path:'/',
 maxAge:Number(process.env.COMPANY_SESSION_MAX_AGE_MINUTES||480)*60*1000
});
function clearCompanySessionCookie(res){
 res.clearCookie(companyCookie(),{
  httpOnly:true,
  secure:process.env.NODE_ENV==='production'||process.env.SESSION_COOKIE_SECURE==='true',
  sameSite:(process.env.SESSION_COOKIE_SAMESITE||'lax').toLowerCase(),
  path:'/'
 });
}

async function currentMembership(req,res,next){
 const raw=req.cookies?.[companyCookie()];
 if(!raw)return res.status(401).json({error:'Company authentication required.'});
 const client=await pool.connect();
 let row;
 try{
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.session_token_hash',$1::text,false)",[tokenHash(raw)]);
  const session=await client.query(`
   SELECT id session_id,company_id,membership_id
   FROM public.user_sessions
   WHERE token_hash=$1 AND revoked_at IS NULL AND expires_at>NOW()
  `,[tokenHash(raw)]);
  if(!session.rowCount){
   await client.query('ROLLBACK');
   clearCompanySessionCookie(res);
   return res.status(401).json({error:'Session is invalid or expired.'});
  }
  await client.query("SELECT set_config('app.current_company_id',$1::text,true)",[session.rows[0].company_id]);
  const result=await client.query(`
   SELECT s.id session_id,s.company_id,s.membership_id,m.user_id,m.status membership_status,
          u.status account_status,
          c.status company_status,c.subscription_status,c.subscription_start_date,c.subscription_expiry_date,
          c.company_code,c.company_name,c.metadata,u.full_name,u.username,u.email
   FROM public.user_sessions s
   JOIN public.company_memberships m ON m.id=s.membership_id AND m.company_id=s.company_id
   JOIN public.users u ON u.id=m.user_id
   JOIN public.companies c ON c.id=s.company_id
   WHERE s.id=$1 AND s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>NOW()
  `,[session.rows[0].session_id,tokenHash(raw)]);
  if(!result.rowCount){
   await client.query('ROLLBACK');
   clearCompanySessionCookie(res);
   return res.status(401).json({error:'Session is invalid or expired.'});
  }
  row=result.rows[0];
 }catch(error){
  try{await client.query('ROLLBACK');}catch{}
  client.release(error);
  throw error;
 }
 const accessFailure=companyAccessFailure({
  status:row.company_status,
  subscription_status:row.subscription_status,
  subscription_start_date:row.subscription_start_date,
  subscription_expiry_date:row.subscription_expiry_date
 });
 if(accessFailure){
  await client.query('ROLLBACK');
  client.release();
  return res.status(403).json(accessFailure);
 }
 if(row.account_status!=='ACTIVE'){
  await client.query(`UPDATE public.user_sessions SET revoked_at=NOW() WHERE id=$1 AND revoked_at IS NULL`,[row.session_id]);
  await client.query('COMMIT');
  client.release();
  clearCompanySessionCookie(res);
  return res.status(401).json({error:'Account is inactive.'});
 }
 if(row.membership_status!=='ACTIVE'){
  await client.query(`UPDATE public.user_sessions SET revoked_at=NOW() WHERE id=$1 AND revoked_at IS NULL`,[row.session_id]);
  await client.query('COMMIT');
  client.release();
  clearCompanySessionCookie(res);
  return res.status(403).json({error:'Company membership is inactive.',code:'COMPANY_MEMBERSHIP_INACTIVE'});
 }
 try{
  await client.query(`
   UPDATE public.user_sessions
   SET last_activity_at=NOW()
   WHERE id=$1 AND revoked_at IS NULL
     AND (last_activity_at IS NULL OR last_activity_at < NOW()-INTERVAL '5 minutes')
  `,[row.session_id]);
  await client.query('COMMIT');
 }catch(error){
  try{await client.query('ROLLBACK');}catch{}
  client.release(error);
  throw error;
 }
 client.release();
 req.companyAuth=row;
 next();
}

const permissionAliases={
 'report-financial-position.view':['report-financial-position.view','report-financial-position.read'],
 'roles.read':['roles.read','settings.roles.view','settings.roles.read','settings.roles-permissions.view','settings.roles-permissions.read','settings-roles-permissions.view','settings-roles-permissions.read'],
 'roles.create':['roles.create','settings.roles.create','settings.roles-permissions.create','settings-roles-permissions.create'],
 'roles.update':['roles.update','settings.roles.update','settings.roles.edit','settings.roles-permissions.update','settings.roles-permissions.edit','settings-roles-permissions.update','settings-roles-permissions.edit'],
 'roles.manage':['roles.manage','settings.roles.manage','settings.roles-permissions.manage','settings-roles-permissions.manage'],
 'users.read':['users.read','settings.users.view','settings.users.read','settings.security-user-management.view','settings.security-user-management.read','settings-security-user-management.view','settings-security-user-management.read'],
 'users.create':['users.create','settings.users.create','settings.security-user-management.create','settings-security-user-management.create'],
 'users.update':['users.update','users.edit','users.manage','settings.users.update','settings.users.edit','settings.users.manage','settings.security-user-management.update','settings.security-user-management.edit','settings.security-user-management.manage','settings-security-user-management.update','settings-security-user-management.edit','settings-security-user-management.manage'],
 'backups.read':['backups.read','settings.backups.view','settings.backups.read','settings.backup-restore.view','settings.backup-restore.read','settings-backup-restore.view','settings-backup-restore.read'],
 'backups.create':['backups.create','settings.backups.create','settings.backup-restore.create','settings-backup-restore.create'],
 'backups.manage':['backups.manage','settings.backups.manage','settings.backup-restore.manage','settings-backup-restore.manage'],
 'backups.restore':['backups.restore','settings.backups.restore','settings.backup-restore.restore','settings-backup-restore.restore']
};

export async function hasCompanyPermission(req,code,transactionClient){
 const aliases=code==='settings.general.view'
  ? ['settings.general.view','general.read']
  : code==='settings.general.update'
   ? ['settings.general.update','general.update']
   : permissionAliases[code]||[code];
 const findPermission=client=>client.query(`
   SELECT 1
   FROM public.membership_roles mr
   JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
   JOIN public.permissions p ON p.id=rp.permission_id
   WHERE mr.company_id=$1 AND mr.membership_id=$2 AND p.permission_key=ANY($3)
   LIMIT 1
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,aliases]);
 if(transactionClient)return Boolean((await findPermission(transactionClient)).rowCount);
 const client=await pool.connect();
 try{
  await client.query('BEGIN READ ONLY');
  await client.query("SELECT set_config('app.current_company_id',$1::text,true)",[req.companyAuth.company_id]);
  const result=await findPermission(client);
  await client.query('COMMIT');
  return Boolean(result.rowCount);
 }catch(error){
  try{
   await client.query('ROLLBACK');
  }catch(rollbackError){
   throw new AggregateError([error,rollbackError],'Company permission lookup and rollback both failed.');
  }
  throw error;
 }finally{
  client.release();
 }
}

function permission(code){
 return async(req,res,next)=>{
  if(!await hasCompanyPermission(req,code))return res.status(403).json({error:'Permission denied.',code:'PERMISSION_DENIED'});
  next();
 }
}

router.post('/auth/login',async(req,res)=>{
 const schema=z.object({companyId:z.string().optional(),companyCode:z.string().optional(),verificationCode:z.string().optional(),identifier:z.string().min(1),password:z.string().min(1)});
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:parsed.error.issues});
 const suppliedCode=parsed.data.verificationCode||parsed.data.companyCode;
 const cvcHash=suppliedCode && /^NXR-/i.test(suppliedCode)
 ? verificationCodeHash(suppliedCode)
 : null;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.company_verification_hash',$1::text,false)",[cvcHash||'']);
  const company=await client.query(`
   SELECT id,company_code,company_name,status,subscription_status,subscription_start_date,subscription_expiry_date,metadata FROM public.companies
   WHERE ($1::text IS NOT NULL AND id::text=$1)
      OR ($2::text IS NOT NULL AND LOWER(company_code)=LOWER($2))
      OR ($3::text IS NOT NULL AND verification_code_hash=$3)
   LIMIT 1
  `,[parsed.data.companyId||null,cvcHash?null:suppliedCode||null,cvcHash]);
  if(!company.rowCount){
   await client.query('ROLLBACK');
   return res.status(401).json({error:'Invalid credentials.'});
  }
  const companyRow=company.rows[0];
  const accessFailure=companyAccessFailure(companyRow);
  if(accessFailure){
   await client.query('ROLLBACK');
   return res.status(403).json(accessFailure);
  }
  await client.query("SELECT set_config('app.current_company_id',$1::text,true)",[companyRow.id]);
  const user=await client.query(`
   SELECT u.* FROM public.users u
   JOIN public.company_memberships m ON m.user_id=u.id
   WHERE m.company_id=$1 AND LOWER(u.username)=LOWER($2)
   LIMIT 1
  `,[companyRow.id,parsed.data.identifier]);
  if(!user.rowCount){
   await client.query('ROLLBACK');
   return res.status(401).json({error:'Invalid credentials.'});
  }
  const account=user.rows[0];
  if(account.status!=='ACTIVE'){
   await client.query('ROLLBACK');
   return res.status(401).json({error:'Invalid credentials.'});
  }
  const membership=await client.query(`SELECT id,status FROM public.company_memberships WHERE company_id=$1 AND user_id=$2 LIMIT 1`,[companyRow.id,account.id]);
  if(!membership.rowCount||membership.rows[0].status!=='ACTIVE'){
   await client.query('ROLLBACK');
   return res.status(403).json({error:'Membership is inactive.'});
  }
  const policy=await client.query(`SELECT max_failed_login_attempts,lockout_duration_minutes,session_timeout_minutes FROM public.company_security_policies WHERE company_id=$1 LIMIT 1`,[companyRow.id]);
  const security=policy.rows[0]||{max_failed_login_attempts:5,lockout_duration_minutes:15,session_timeout_minutes:480};
  const lock=await client.query(`SELECT failed_login_attempts,locked_until FROM public.company_memberships WHERE id=$1`,[membership.rows[0].id]);
  if(lock.rows[0].locked_until && new Date(lock.rows[0].locked_until)>new Date()){
   await client.query('ROLLBACK');
   return res.status(423).json({error:'Account is locked.'});
  }
  if(!await bcrypt.compare(parsed.data.password,account.password_hash)){
   await client.query(`
    UPDATE public.company_memberships
    SET failed_login_attempts=failed_login_attempts+1,
        locked_until=CASE WHEN failed_login_attempts+1>=${'$1'} THEN NOW()+($2::int * interval '1 minute') ELSE locked_until END
    WHERE id=$3
   `,[security.max_failed_login_attempts,security.lockout_duration_minutes,membership.rows[0].id]);
   await client.query('COMMIT');
   return res.status(401).json({error:'Invalid credentials.'});
  }
  await client.query(`UPDATE public.company_memberships SET failed_login_attempts=0,locked_until=NULL WHERE id=$1`,[membership.rows[0].id]);
  const raw=crypto.randomBytes(32).toString('hex');
  await client.query(`
   INSERT INTO public.user_sessions(company_id,membership_id,token_hash,ip_address,user_agent,expires_at)
   VALUES($1,$2,$3,$4,$5,NOW()+($6::int * interval '1 minute'))
  `,[companyRow.id,membership.rows[0].id,tokenHash(raw),req.ip||null,req.get('user-agent')||null,security.session_timeout_minutes]);
  const permissions=await client.query(`
   SELECT DISTINCT p.permission_key
   FROM public.membership_roles mr
   JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
   JOIN public.permissions p ON p.id=rp.permission_id
   WHERE mr.company_id=$1 AND mr.membership_id=$2
  `,[companyRow.id,membership.rows[0].id]);
  await client.query('COMMIT');
  res.cookie(companyCookie(),raw,{...sessionCookieOptions(),maxAge:Number(security.session_timeout_minutes)*60*1000});
  const flatPermissions=permissions.rows.map(r=>r.permission_key);
  const sessionData={
   user:{id:account.id,fullName:account.full_name,username:account.username,email:account.email,accountType:'COMPANY_USER'},
   business:{id:companyRow.id,companyCode:companyRow.company_code,name:companyRow.company_name,branch:companyRow.metadata?.branch||null},
   permissions:{},
   flatPermissions
  };
  res.json({data:sessionData,companyId:companyRow.id,membershipId:membership.rows[0].id});
 }catch(error){
  try{await client.query('ROLLBACK');}catch{}
  throw error;
 }finally{
  client.release();
 }
});

router.post(['/forgot-password','/auth/forgot-password'],async(req,res)=>{
 const schema=z.object({
  accountType:z.literal('COMPANY_USER').optional(),
  companyCode:z.string().trim().min(1),
  identifier:z.string().trim().min(1)
 });
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(202).json({success:true,cooldownSeconds:60,expiresInMinutes:10});
 const cvcHash=verificationCodeHash(parsed.data.companyCode);
 const company=await query(`
  SELECT id FROM public.companies
  WHERE verification_code_hash=$1 LIMIT 1
 `,[cvcHash]);
 if(company.rowCount){
  const user=await query(`
   SELECT u.id,u.email,u.full_name,m.id membership_id
   FROM public.users u
   JOIN public.company_memberships m ON m.user_id=u.id
   WHERE m.company_id=$1 AND m.status='ACTIVE'
     AND (LOWER(u.email)=LOWER($2) OR LOWER(u.username)=LOWER($2))
   LIMIT 1
  `,[company.rows[0].id,parsed.data.identifier]);
  if(user.rowCount){
   try{
    await sendCompanyPasswordResetOtp(company.rows[0].id,user.rows[0].membership_id,user.rows[0]);
   }catch(error){
    if(!['EMAIL_NOT_CONFIGURED','EMAIL_DELIVERY_FAILED'].includes(error.code))throw error;
    console.error('Company password reset request could not be delivered.');
   }
  }
 }
 res.status(202).json({success:true,cooldownSeconds:60,expiresInMinutes:10});
});

router.post(['/resend-reset-otp','/auth/resend-reset-otp'],async(req,res)=>{
 const schema=z.object({companyCode:z.string().trim().min(1),identifier:z.string().trim().min(1)});
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(202).json({success:true,cooldownSeconds:60,expiresInMinutes:10});
 const cvcHash=verificationCodeHash(parsed.data.companyCode);
 const result=await query(`
  SELECT c.id company_id,c2.id challenge_id,c2.resend_available_at,u.id,u.email,u.full_name,m.id membership_id
  FROM public.companies c
  JOIN public.company_password_reset_challenges c2 ON c2.company_id=c.id
  JOIN public.users u ON u.id=c2.user_id
  JOIN public.company_memberships m ON m.id=c2.membership_id
  WHERE c.verification_code_hash=$1 AND (LOWER(u.email)=LOWER($2) OR LOWER(u.username)=LOWER($2))
    AND c2.used_at IS NULL AND c2.revoked_at IS NULL
  ORDER BY c2.created_at DESC LIMIT 1
 `,[cvcHash,parsed.data.identifier]);
 if(result.rowCount && new Date(result.rows[0].resend_available_at)<=new Date())
  try{
   await sendCompanyPasswordResetOtp(result.rows[0].company_id,result.rows[0].membership_id,result.rows[0]);
  }catch(error){
   if(!['EMAIL_NOT_CONFIGURED','EMAIL_DELIVERY_FAILED'].includes(error.code))throw error;
   console.error('Company password reset request could not be delivered.');
  }
 res.status(202).json({success:true,cooldownSeconds:60,expiresInMinutes:10});
});

router.post(['/verify-reset-otp','/auth/verify-reset-otp'],async(req,res)=>{
 const schema=z.object({companyCode:z.string().trim().min(1),identifier:z.string().trim().min(1),otp:z.string().regex(/^\d{6}$/)});
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'Invalid verification request.'});
 const cvcHash=verificationCodeHash(parsed.data.companyCode);
 const challenge=await query(`
  SELECT c2.id,c2.user_id,c2.company_id
  FROM public.companies c
  JOIN public.company_password_reset_challenges c2 ON c2.company_id=c.id
  JOIN public.users u ON u.id=c2.user_id
  JOIN public.company_memberships m ON m.id=c2.membership_id
  WHERE c.verification_code_hash=$1 AND (LOWER(u.email)=LOWER($2) OR LOWER(u.username)=LOWER($2))
    AND c2.otp_hash=$3 AND c2.otp_expires_at>NOW() AND c2.used_at IS NULL
    AND c2.revoked_at IS NULL AND c2.attempts<5
  LIMIT 1
 `,[cvcHash,parsed.data.identifier,otpHash(parsed.data.otp)]);
 if(!challenge.rowCount){
  await query(`
   UPDATE public.company_password_reset_challenges c2 SET attempts=attempts+1
   FROM public.companies c
   JOIN public.users u ON u.id=c2.user_id
   WHERE c.id=c2.company_id AND c.verification_code_hash=$1
     AND (LOWER(u.email)=LOWER($2) OR LOWER(u.username)=LOWER($2))
     AND c2.used_at IS NULL AND c2.revoked_at IS NULL
  `,[cvcHash,parsed.data.identifier]);
  return res.status(400).json({error:'Verification code is invalid or expired.'});
 }
 const resetToken=crypto.randomBytes(32).toString('hex');
 await query(`
  UPDATE public.company_password_reset_challenges
  SET otp_verified_at=NOW(),reset_token_hash=$2,reset_expires_at=NOW()+interval '30 minutes'
  WHERE id=$1
 `,[challenge.rows[0].id,passwordHashToken(resetToken)]);
 res.json({resetToken});
});

router.post(['/reset-password','/auth/reset-password'],async(req,res)=>{
 const schema=z.object({resetToken:z.string().min(1),newPassword:z.string().min(1),confirmPassword:z.string().optional()});
 const parsed=schema.safeParse(req.body);
 if(!parsed.success || (parsed.data.confirmPassword && parsed.data.confirmPassword!==parsed.data.newPassword))
  return res.status(400).json({error:'Invalid or weak password.'});
 const challenge=await query(`
  SELECT id,user_id,company_id FROM public.company_password_reset_challenges
  WHERE reset_token_hash=$1 AND reset_expires_at>NOW() AND otp_verified_at IS NOT NULL
    AND used_at IS NULL AND revoked_at IS NULL
 `,[passwordHashToken(parsed.data.resetToken)]);
 if(!challenge.rowCount)return res.status(400).json({error:'Reset token is invalid or expired.'});
 const passwordError=await validateCompanyPassword(challenge.rows[0].company_id,parsed.data.newPassword);
 if(passwordError)return res.status(400).json({error:passwordError});
 const account=await query(`SELECT password_hash FROM public.users WHERE id=$1`,[challenge.rows[0].user_id]);
 if(account.rowCount){
  const history=await query(`SELECT password_hash FROM public.company_password_history WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5`,[challenge.rows[0].user_id]);
  for(const item of history.rows){
   if(await bcrypt.compare(parsed.data.newPassword,item.password_hash))
    return res.status(400).json({error:'This password has been used recently.'});
  }
  if(await bcrypt.compare(parsed.data.newPassword,account.rows[0].password_hash))
   return res.status(400).json({error:'This password has been used recently.'});
 }
 const hash=await bcrypt.hash(parsed.data.newPassword,12);
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const consumed=await client.query(`
   UPDATE public.company_password_reset_challenges
   SET used_at=NOW()
   WHERE id=$1 AND used_at IS NULL AND revoked_at IS NULL
   RETURNING id
  `,[challenge.rows[0].id]);
  if(!consumed.rowCount){
   await client.query('ROLLBACK');
   return res.status(400).json({error:'Reset token is invalid or expired.'});
  }
  await client.query(`UPDATE public.users SET password_hash=$2,password_changed_at=NOW(),updated_at=NOW() WHERE id=$1`,[challenge.rows[0].user_id,hash]);
  await client.query(`
   INSERT INTO public.company_password_history(company_id,user_id,password_hash,action_key,status)
   VALUES($1,$2,$3,'PASSWORD_RESET','SUCCESS')
  `,[challenge.rows[0].company_id,challenge.rows[0].user_id,hash]);
  await client.query(`
   UPDATE public.company_memberships
   SET failed_login_attempts=0,locked_until=NULL,updated_at=NOW()
   WHERE user_id=$1
  `,[challenge.rows[0].user_id]);
  await client.query(`
   UPDATE public.user_sessions SET revoked_at=NOW()
   WHERE membership_id IN (
    SELECT id FROM public.company_memberships WHERE user_id=$1
   ) AND revoked_at IS NULL
  `,[challenge.rows[0].user_id]);
  await client.query('COMMIT');
 }catch(error){
  await client.query('ROLLBACK');
  throw error;
 }finally{
  client.release();
 }
 res.json({success:true});
});

router.use(currentMembership);

router.get('/auth/me',async(req,res)=>{
 const permissions=await query(`
  SELECT DISTINCT p.permission_key
  FROM public.membership_roles mr
  JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
  JOIN public.permissions p ON p.id=rp.permission_id
  WHERE mr.company_id=$1 AND mr.membership_id=$2
 `,[req.companyAuth.company_id,req.companyAuth.membership_id]);
 const flatPermissions=permissions.rows.map(r=>r.permission_key);
 res.json({
  data:{
   user:{id:req.companyAuth.user_id,fullName:req.companyAuth.full_name,username:req.companyAuth.username,email:req.companyAuth.email,accountType:'COMPANY_USER'},
   business:{id:req.companyAuth.company_id,companyCode:req.companyAuth.company_code,name:req.companyAuth.company_name,branch:req.companyAuth.metadata?.branch||null},
   permissions:{},
   flatPermissions
  },
  companyId:req.companyAuth.company_id,
  membershipId:req.companyAuth.membership_id,
  permissions:flatPermissions
 });
});

router.post('/auth/logout',async(req,res)=>{
 await query(`UPDATE public.user_sessions SET revoked_at=NOW() WHERE id=$1`,[req.companyAuth.session_id]);
 res.clearCookie(companyCookie(),{
  httpOnly:true,
  secure:process.env.NODE_ENV==='production'||process.env.SESSION_COOKIE_SECURE==='true',
  sameSite:(process.env.SESSION_COOKIE_SAMESITE||'lax').toLowerCase(),
  path:'/'
 });
 res.json({success:true});
});

router.get('/dashboard',async(req,res)=>{
 const [users,branches,departments,backups,audit,salesMonthly,movementMonthly,salesSummary,inventorySummary,inventoryCounts] = await Promise.all([
  query(`SELECT COUNT(*)::int count FROM public.company_memberships WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int count FROM public.branches WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int count FROM public.departments WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int count FROM public.company_backup_jobs WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int count FROM public.company_audit_logs WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`
   SELECT to_char(m.month_start,'YYYY-MM') key,to_char(m.month_start,'Mon') month_label,
          COALESCE(SUM(s.total),0)::float sales
   FROM generate_series(date_trunc('month',CURRENT_DATE)-interval '11 months',date_trunc('month',CURRENT_DATE),interval '1 month') AS m(month_start)
   LEFT JOIN public.erp_sales s ON s.company_id=$1 AND date_trunc('month',s.sale_date)=m.month_start AND COALESCE(s.status,'') <> 'Cancelled'
   GROUP BY m.month_start ORDER BY m.month_start
  `,[req.companyAuth.company_id]),
  query(`
   SELECT to_char(m.month_start,'YYYY-MM') key,to_char(m.month_start,'Mon') month_label,
          COALESCE(SUM(CASE WHEN mv.movement_type='RECEIVED' THEN mv.quantity_delta ELSE 0 END),0)::float received,
          COALESCE(SUM(CASE WHEN mv.movement_type='ISSUE' THEN ABS(mv.quantity_delta) ELSE 0 END),0)::float issued,
          COUNT(DISTINCT mv.id)::int movement_count
   FROM generate_series(date_trunc('month',CURRENT_DATE)-interval '11 months',date_trunc('month',CURRENT_DATE),interval '1 month') AS m(month_start)
   LEFT JOIN public.erp_stock_movements mv ON mv.company_id=$1 AND date_trunc('month',mv.movement_date)=m.month_start
   GROUP BY m.month_start ORDER BY m.month_start
  `,[req.companyAuth.company_id]),
  query(`
   SELECT COALESCE(SUM(total),0)::float total,
          COUNT(*)::int transactions
   FROM public.erp_sales
   WHERE company_id=$1 AND COALESCE(status,'') <> 'Cancelled'
  `,[req.companyAuth.company_id]),
  query(`
   WITH item_qty AS (
    SELECT i.id,i.data,COALESCE(SUM(b.quantity),0) quantity
    FROM public.erp_items i
    LEFT JOIN public.erp_stock_balances b ON b.company_id=i.company_id AND b.item_id=i.id
    WHERE i.company_id=$1 AND i.kind IN ('ITEM','PRODUCT')
    GROUP BY i.id,i.data
   )
   SELECT
    COUNT(*) FILTER (WHERE (data->>'expiryDate') ~ '^\\d{4}-\\d{2}-\\d{2}$' AND (data->>'expiryDate')::date<CURRENT_DATE)::int expired,
    COUNT(*) FILTER (WHERE (data->>'expiryDate') ~ '^\\d{4}-\\d{2}-\\d{2}$' AND (data->>'expiryDate')::date BETWEEN CURRENT_DATE AND CURRENT_DATE+30)::int expiring,
    COUNT(*) FILTER (WHERE COALESCE(NULLIF(data->>'minimumStock','')::numeric,0)>quantity AND quantity>=0)::int low_stock,
    COUNT(*) FILTER (WHERE quantity<=0)::int out_of_stock,
    COUNT(*) FILTER (WHERE quantity>0 AND COALESCE(NULLIF(data->>'minimumStock','')::numeric,0)<=quantity)::int available,
    COUNT(*)::int items
   FROM item_qty
  `,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int count FROM public.erp_items WHERE company_id=$1 AND kind IN ('ITEM','PRODUCT')`,[req.companyAuth.company_id])
 ]);
 res.json({
  company:{
   id:req.companyAuth.company_id,
   name:req.companyAuth.company_name,
   code:req.companyAuth.company_code,
   branch:req.companyAuth.metadata?.branch||null
  },
  counts:{
   users:users.rows[0].count,
   branches:branches.rows[0].count,
   departments:departments.rows[0].count,
   backups:backups.rows[0].count,
   auditLogs:audit.rows[0].count
  },
  operations:{available:true,reason:null},
  salesTotal:salesSummary.rows[0].total,
  salesTransactions:salesSummary.rows[0].transactions,
  monthly:salesMonthly.rows.map((row,index)=>({
   key:row.key,
   month:row.month_label,
   sales:Number(row.sales||0),
   received:Number(movementMonthly.rows[index]?.received||0),
   issued:Number(movementMonthly.rows[index]?.issued||0),
   movementCount:Number(movementMonthly.rows[index]?.movement_count||0)
  })),
  inventory:{
   items:inventoryCounts.rows[0].count,
   available:Number(inventorySummary.rows[0]?.available||0),
   lowStock:Number(inventorySummary.rows[0]?.low_stock||0),
   outOfStock:Number(inventorySummary.rows[0]?.out_of_stock||0),
   expired:Number(inventorySummary.rows[0]?.expired||0),
   expiring:Number(inventorySummary.rows[0]?.expiring||0)
  }
 });
});

const operationalKindMap={item:'ITEM',product:'PRODUCT',service:'SERVICE'};
const operationalPartyMap={customer:'CUSTOMER',supplier:'SUPPLIER',employee:'EMPLOYEE'};
const documentModuleKeys=new Set(['sales-return','purchase-order','goods-receiving','store-request','store-issue','store-transfer','store-return','stock-adjustment','item-consumption','opening-balance']);
const erpItemSortColumns={
 code:'i.code',
 name:'i.name',
 category:'i.category_name',
 uom:'i.unit_name',
 sellingPrice:'i.selling_price',
 state:'i.status'
};

function erpItemAuditShape(row){
 return {
  id:row.id,
  kind:row.kind,
  code:row.code,
  name:row.name,
  status:row.status,
  category_name:row.category_name,
  unit_name:row.unit_name,
  description:row.description,
  selling_price:row.selling_price,
  purchase_price:row.purchase_price,
  track_inventory:row.track_inventory
 };
}

async function writeErpItemMaster(req,res,kind,id=null){
 const parsedId=id?z.string().uuid().safeParse(id):null;
 if(parsedId&&!parsedId.success)return res.status(400).json({error:'Record ID must be a UUID.'});
 const client=await pool.connect();
 let transactionStarted=false;
 try{
  await client.query('BEGIN');
  transactionStarted=true;
  await client.query(`SELECT set_config('app.current_company_id',$1::text,true)`,[req.companyAuth.company_id]);
  let existing=null;
  if(id){
   const current=await client.query(`SELECT * FROM public.erp_items WHERE id=$1::uuid AND company_id=$2::uuid AND kind=$3::varchar FOR UPDATE`,
    [id,req.companyAuth.company_id,kind]);
   if(!current.rowCount){
    await client.query('ROLLBACK');
    transactionStarted=false;
    return res.status(404).json({error:'Record not found.'});
   }
   existing=current.rows[0];
  }
  const existingItem=existing?serializeErpItemMaster(existing):{};
  const body=req.body&&typeof req.body==='object'&&!Array.isArray(req.body)?req.body:{};
  const candidate=id
   ? {...existingItem,...body,attributes:{...existingItem, ...(body.attributes||{})}}
   : body;
  const parsed=parseErpItemMasterInput(candidate,kind);
  if(!parsed.success){
   await client.query('ROLLBACK');
   transactionStarted=false;
   return res.status(400).json({error:parsed.error});
  }
  const item=parsed.data;
  let saved;
  if(existing){
   const result=await client.query(`
    UPDATE public.erp_items
    SET code=$4::varchar,name=$5::varchar,description=$6::text,category_name=$7::varchar,
        unit_name=$8::varchar,selling_price=$9::numeric,purchase_price=$10::numeric,
        track_inventory=$11::boolean,status=$12::varchar,data=COALESCE(data,'{}'::jsonb)||$13::jsonb,updated_at=NOW()
    WHERE id=$1::uuid AND company_id=$2::uuid AND kind=$3::varchar
    RETURNING *
   `,[id,req.companyAuth.company_id,kind,item.code,item.name,item.description||null,item.categoryName,item.unitName,
    item.sellingPrice,item.purchasePrice,item.trackInventory,item.status,JSON.stringify({attributes:item.attributes})]);
   saved=result.rows[0];
  }else{
   const result=await client.query(`
    INSERT INTO public.erp_items(company_id,kind,code,name,description,category_name,unit_name,
      selling_price,purchase_price,track_inventory,status,data)
    VALUES($1::uuid,$2::varchar,$3::varchar,$4::varchar,$5::text,$6::varchar,$7::varchar,
      $8::numeric,$9::numeric,$10::boolean,$11::varchar,$12::jsonb)
    RETURNING *
   `,[req.companyAuth.company_id,kind,item.code,item.name,item.description||null,item.categoryName,item.unitName,
    item.sellingPrice,item.purchasePrice,item.trackInventory,item.status,JSON.stringify({attributes:item.attributes})]);
   saved=result.rows[0];
  }
  const action=id?'ERP_ITEM_UPDATED':'ERP_ITEM_CREATED';
  await client.query(`
   INSERT INTO public.company_audit_logs
    (company_id,membership_id,action_key,module_key,entity_type,entity_id,description,old_values,new_values)
   VALUES($1::uuid,$2::uuid,$3::varchar,$4::varchar,'erp_item',$5::uuid,$6::text,$7::jsonb,$8::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,action,kind.toLowerCase(),saved.id,
   `${id?'Updated':'Created'} ${kind.toLowerCase()} master record`,
   existing?JSON.stringify(erpItemAuditShape(existing)):null,JSON.stringify(erpItemAuditShape(saved))]);
  await client.query('COMMIT');
  transactionStarted=false;
  return res.status(id?200:201).json({item:serializeErpItemMaster(saved)});
 }catch(error){
  if(transactionStarted)await client.query('ROLLBACK');
  if(error.code==='23505')return res.status(409).json({error:'A record with this code already exists for this company and type.',code:'DUPLICATE_CODE'});
  throw error;
 }finally{
  client.release();
 }
}

async function changeErpItemMasterStatus(req,res,kind,id,status,successOnly=false){
 const parsedId=z.string().uuid().safeParse(id);
 if(!parsedId.success)return res.status(400).json({error:'Record ID must be a UUID.'});
 const normalizedStatus=String(status||'').trim().toUpperCase();
 if(!['ACTIVE','INACTIVE'].includes(normalizedStatus))return res.status(400).json({error:'Status must be Active or Inactive.'});
 const client=await pool.connect();
 let transactionStarted=false;
 try{
  await client.query('BEGIN');
  transactionStarted=true;
  await client.query(`SELECT set_config('app.current_company_id',$1::text,true)`,[req.companyAuth.company_id]);
  const current=await client.query(`SELECT * FROM public.erp_items WHERE id=$1::uuid AND company_id=$2::uuid AND kind=$3::varchar FOR UPDATE`,
   [id,req.companyAuth.company_id,kind]);
  if(!current.rowCount){
   await client.query('ROLLBACK');
   transactionStarted=false;
   return res.status(404).json({error:'Record not found.'});
  }
  const update=await client.query(`UPDATE public.erp_items SET status=$4::varchar,updated_at=NOW() WHERE id=$1::uuid AND company_id=$2::uuid AND kind=$3::varchar RETURNING *`,
   [id,req.companyAuth.company_id,kind,normalizedStatus]);
  const saved=update.rows[0];
  await client.query(`
   INSERT INTO public.company_audit_logs
    (company_id,membership_id,action_key,module_key,entity_type,entity_id,description,old_values,new_values)
   VALUES($1::uuid,$2::uuid,$3::varchar,$4::varchar,'erp_item',$5::uuid,$6::text,$7::jsonb,$8::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,`ERP_ITEM_${normalizedStatus}`,
   kind.toLowerCase(),saved.id,`${normalizedStatus==='ACTIVE'?'Activated':'Deactivated'} ${kind.toLowerCase()} master record`,
   JSON.stringify(erpItemAuditShape(current.rows[0])),JSON.stringify(erpItemAuditShape(saved))]);
  await client.query('COMMIT');
  transactionStarted=false;
  return res.json(successOnly?{success:true}:{item:serializeErpItemMaster(saved)});
 }catch(error){
  if(transactionStarted)await client.query('ROLLBACK');
  throw error;
 }finally{
  client.release();
 }
}

const masterListQuerySchema=z.object({
 page:z.coerce.number().int().min(1).max(2147483647).default(1),
 pageSize:z.coerce.number().int().min(1).max(100).default(25),
 search:z.string().trim().max(120).default(''),
 searchField:z.enum(['code','name','category','uom','sellingPrice','state']).default('name'),
 status:z.preprocess(value=>value?String(value).trim().toUpperCase():undefined,z.enum(['ACTIVE','INACTIVE']).optional()),
 sort:z.enum(['code','name','category','uom','sellingPrice','state']).default('name'),
 order:z.enum(['asc','desc']).default('asc')
});

for(const [path,kind] of Object.entries(operationalKindMap)){
 router.get(`/${path==='item'?'items':`${path}s`}`,permission('modules.read'),async(req,res)=>{
  const parsed=masterListQuerySchema.safeParse(req.query);
  if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0]?.message||'Invalid list filters.'});
  const filters=parsed.data;
  const where=['i.company_id=$1::uuid','i.kind=$2::varchar'];
  const values=[req.companyAuth.company_id,kind];
  if(filters.status){
   values.push(filters.status);
   where.push(`i.status=$${values.length}::varchar`);
  }
  if(filters.search){
   const column={
    code:'i.code',
    name:'i.name',
    category:'i.category_name',
    uom:'i.unit_name',
    sellingPrice:'i.selling_price',
    state:'i.status'
   }[filters.searchField];
   values.push(`%${filters.search}%`);
   where.push(`${column}::text ILIKE $${values.length}::text`);
  }
  const whereSql=where.join(' AND ');
 const sortColumn=erpItemSortColumns[filters.sort];
 const offset=(filters.page-1)*filters.pageSize;
 const result=await withCompanyReadOnlyTransaction(req.companyAuth.company_id,async client=>{
  const count=await client.query(`SELECT COUNT(*)::int AS total FROM public.erp_items i WHERE ${whereSql}`,values);
  const rows=await client.query(`
   SELECT i.* FROM public.erp_items i
   WHERE ${whereSql}
   ORDER BY ${sortColumn} ${filters.order.toUpperCase()} NULLS LAST,i.id
   LIMIT $${values.length+1}::int OFFSET $${values.length+2}::bigint
  `,[...values,filters.pageSize,offset]);
  return {total:count.rows[0].total,rows:rows.rows};
 });
  res.json({
  items:result.rows.map(serializeErpItemMaster),
  pagination:{page:filters.page,pageSize:filters.pageSize,total:result.total,totalPages:Math.ceil(result.total/filters.pageSize)}
  });
 });
 router.get(`/${path==='item'?'items':`${path}s`}/:id`,permission('modules.read'),async(req,res)=>{
  const parsedId=z.string().uuid().safeParse(req.params.id);
  if(!parsedId.success)return res.status(400).json({error:'Record ID must be a UUID.'});
  const result=await query(`SELECT * FROM public.erp_items WHERE id=$1::uuid AND company_id=$2::uuid AND kind=$3::varchar`,
   [req.params.id,req.companyAuth.company_id,kind]);
  if(!result.rowCount)return res.status(404).json({error:'Record not found.'});
  res.json({item:serializeErpItemMaster(result.rows[0])});
 });
 router.post(`/${path==='item'?'items':`${path}s`}`,permission('modules.update'),(req,res)=>writeErpItemMaster(req,res,kind));
 router.patch(`/${path==='item'?'items':`${path}s`}/:id`,permission('modules.update'),(req,res)=>writeErpItemMaster(req,res,kind,req.params.id));
 router.put(`/${path==='item'?'items':`${path}s`}/:id`,permission('modules.update'),(req,res)=>writeErpItemMaster(req,res,kind,req.params.id));
 router.patch(`/${path==='item'?'items':`${path}s`}/:id/status`,permission('modules.update'),(req,res)=>
  changeErpItemMasterStatus(req,res,kind,req.params.id,req.body?.status));
 router.delete(`/${path==='item'?'items':`${path}s`}/:id`,permission('modules.update'),(req,res)=>
  changeErpItemMasterStatus(req,res,kind,req.params.id,'INACTIVE'));
}

function operationalRow(row){
 const data=row.data||{};
 return {...data,id:row.id,code:row.code||data.code||'',name:row.name||data.name||'',status:row.status||data.status||'ACTIVE',createdAt:row.created_at,updatedAt:row.updated_at};
}

router.get('/operations/:moduleKey',permission('modules.read'),async(req,res)=>{
 const key=req.params.moduleKey;
 if(operationalKindMap[key]){
  const r=await query(`SELECT id,company_id,kind,code,name,data,status,created_at,updated_at FROM public.erp_items WHERE company_id=$1 AND kind=$2 ORDER BY name`,[req.companyAuth.company_id,operationalKindMap[key]]);
  return res.json({items:r.rows.map(operationalRow)});
 }
 if(operationalPartyMap[key]){
  const r=await query(`SELECT id,company_id,party_type,code,name,data,status,created_at,updated_at FROM public.erp_parties WHERE company_id=$1 AND party_type=$2 ORDER BY name`,[req.companyAuth.company_id,operationalPartyMap[key]]);
  return res.json({items:r.rows.map(operationalRow)});
 }
 if(['cash-sales','credit-sales'].includes(key)){
  const saleType=key==='cash-sales'?'CASH':'CREDIT';
  const r=await query(`SELECT id,voucher_number,sale_type,sale_date,status,currency,subtotal,discount,tax,total,amount_paid,balance,data,created_at,updated_at FROM public.erp_sales WHERE company_id=$1 AND sale_type=$2 ORDER BY sale_date DESC,created_at DESC`,[req.companyAuth.company_id,saleType]);
  return res.json({items:r.rows.map(row=>({...row.data,id:row.id,voucherNumber:row.voucher_number,date:row.sale_date,status:row.status,total:Number(row.total||0),amountPaid:Number(row.amount_paid||0)}))});
 }
 if(documentModuleKeys.has(key)){
  const r=await query(`SELECT id,module_key,voucher_number,document_date,status,data,created_at,updated_at FROM public.erp_documents WHERE company_id=$1 AND module_key=$2 ORDER BY document_date DESC,created_at DESC`,[req.companyAuth.company_id,key]);
  return res.json({items:r.rows.map(row=>({...row.data,id:row.id,reference:row.voucher_number||row.data?.reference||'',date:row.document_date,status:row.status||row.data?.status||'Pending'}))});
 }
 return res.status(404).json({error:'Operational module is not supported.'});
});

router.post('/operations/:moduleKey',permission('modules.update'),async(req,res)=>{
 const key=req.params.moduleKey;
 const body=req.body||{};
 if(operationalKindMap[key]){
  return writeErpItemMaster(req,res,operationalKindMap[key]);
 }
 if(operationalPartyMap[key]){
  const partyType=operationalPartyMap[key];
  const name=String(body.name||body.fullName||'').trim();
  if(!name)return res.status(400).json({error:'Name is required.'});
  const r=await query(`INSERT INTO public.erp_parties(company_id,party_type,code,name,data,status) VALUES($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT (company_id,party_type,code) DO UPDATE SET name=EXCLUDED.name,data=EXCLUDED.data,status=EXCLUDED.status,updated_at=NOW() RETURNING *`,
   [req.companyAuth.company_id,partyType,body.code||body.id||null,name,JSON.stringify(body),body.status||'ACTIVE']);
  return res.status(201).json({item:operationalRow(r.rows[0])});
 }
 if(['cash-sales','credit-sales'].includes(key)){
  const saleType=key==='cash-sales'?'CASH':'CREDIT';
  const voucher=String(body.voucherNumber||body.reference||`S-${Date.now()}`);
  const total=Number(body.grandTotal||body.total||body.totalAmount||0);
  const paid=Number(body.amountPaid||0);
  const r=await query(`INSERT INTO public.erp_sales(company_id,sale_type,voucher_number,sale_date,status,currency,subtotal,discount,tax,total,amount_paid,balance,data) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb) RETURNING *`,
   [req.companyAuth.company_id,saleType,voucher,body.date||body.saleDate||new Date().toISOString().slice(0,10),body.status||'Pending',body.currency||null,Number(body.subtotal||0),Number(body.discount||0),Number(body.tax||0),total,paid,total-paid,JSON.stringify(body)]);
  return res.status(201).json({item:{...r.rows[0].data,id:r.rows[0].id,voucherNumber:r.rows[0].voucher_number,date:r.rows[0].sale_date,status:r.rows[0].status,total:Number(r.rows[0].total||0)}});
 }
 if(documentModuleKeys.has(key)){
  const reference=String(body.reference||body.voucherNumber||`D-${Date.now()}`);
  const r=await query(`INSERT INTO public.erp_documents(company_id,module_key,voucher_number,document_date,status,data) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING *`,
   [req.companyAuth.company_id,key,reference,body.date||body.documentDate||body.orderDate||new Date().toISOString().slice(0,10),body.status||'Pending',JSON.stringify(body)]);
  return res.status(201).json({item:{...r.rows[0].data,id:r.rows[0].id,reference:r.rows[0].voucher_number,date:r.rows[0].document_date,status:r.rows[0].status}});
 }
 return res.status(404).json({error:'Operational module is not supported.'});
});

router.patch('/operations/:moduleKey/:id',permission('modules.update'),async(req,res)=>{
 const key=req.params.moduleKey,body=req.body||{};
 if(operationalKindMap[key]){
  return writeErpItemMaster(req,res,operationalKindMap[key],req.params.id);
 }
 if(operationalPartyMap[key]){
  const r=await query(`UPDATE public.erp_parties SET code=COALESCE($4,code),name=COALESCE($5,name),data=$6::jsonb,status=COALESCE($7,status),updated_at=NOW() WHERE id=$1 AND company_id=$2 AND party_type=$3 RETURNING *`,
   [req.params.id,req.companyAuth.company_id,operationalPartyMap[key],body.code||body.id||null,body.name||body.fullName||null,JSON.stringify(body),body.status||null]);
  if(!r.rowCount)return res.status(404).json({error:'Record not found.'});
  return res.json({item:operationalRow(r.rows[0])});
 }
 if(['cash-sales','credit-sales'].includes(key)){
  const r=await query(`UPDATE public.erp_sales SET sale_date=COALESCE($4,sale_date),status=COALESCE($5,status),total=COALESCE($6,total),amount_paid=COALESCE($7,amount_paid),balance=COALESCE($8,balance),data=$9::jsonb,updated_at=NOW() WHERE id=$1 AND company_id=$2 AND sale_type=$3 RETURNING *`,
   [req.params.id,req.companyAuth.company_id,key==='cash-sales'?'CASH':'CREDIT',body.date||body.saleDate||null,body.status||null,body.total!==undefined?Number(body.total):null,body.amountPaid!==undefined?Number(body.amountPaid):null,body.total!==undefined?Number(body.total)-Number(body.amountPaid||0):null,JSON.stringify(body)]);
  if(!r.rowCount)return res.status(404).json({error:'Record not found.'});
  return res.json({item:{...r.rows[0].data,id:r.rows[0].id,voucherNumber:r.rows[0].voucher_number,date:r.rows[0].sale_date,status:r.rows[0].status,total:Number(r.rows[0].total||0)}});
 }
 if(documentModuleKeys.has(key)){
  const r=await query(`UPDATE public.erp_documents SET voucher_number=COALESCE($4,voucher_number),document_date=COALESCE($5,document_date),status=COALESCE($6,status),data=$7::jsonb,updated_at=NOW() WHERE id=$1 AND company_id=$2 AND module_key=$3 RETURNING *`,
   [req.params.id,req.companyAuth.company_id,key,body.reference||body.voucherNumber||null,body.date||body.documentDate||body.orderDate||null,body.status||null,JSON.stringify(body)]);
  if(!r.rowCount)return res.status(404).json({error:'Record not found.'});
  return res.json({item:{...r.rows[0].data,id:r.rows[0].id,reference:r.rows[0].voucher_number,date:r.rows[0].document_date,status:r.rows[0].status}});
 }
 return res.status(404).json({error:'Operational module is not supported.'});
});

router.delete('/operations/:moduleKey/:id',permission('modules.update'),async(req,res)=>{
 const key=req.params.moduleKey;
 let r;
 if(operationalKindMap[key])return changeErpItemMasterStatus(req,res,operationalKindMap[key],req.params.id,'INACTIVE',true);
 else if(operationalPartyMap[key])r=await query(`DELETE FROM public.erp_parties WHERE id=$1 AND company_id=$2 AND party_type=$3 RETURNING id`,[req.params.id,req.companyAuth.company_id,operationalPartyMap[key]]);
 else if(['cash-sales','credit-sales'].includes(key))r=await query(`DELETE FROM public.erp_sales WHERE id=$1 AND company_id=$2 AND sale_type=$3 RETURNING id`,[req.params.id,req.companyAuth.company_id,key==='cash-sales'?'CASH':'CREDIT']);
 else if(documentModuleKeys.has(key))r=await query(`DELETE FROM public.erp_documents WHERE id=$1 AND company_id=$2 AND module_key=$3 RETURNING id`,[req.params.id,req.companyAuth.company_id,key]);
 else return res.status(404).json({error:'Operational module is not supported.'});
 if(!r.rowCount)return res.status(404).json({error:'Record not found.'});
 res.json({success:true});
});

router.post(['/auth/change-password','/change-password'],async(req,res)=>{
 const schema=z.object({currentPassword:z.string().min(1),newPassword:z.string().min(1)});
 const parsed=schema.safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'Invalid or weak password.'});
 const passwordError=await validateCompanyPassword(req.companyAuth.company_id,parsed.data.newPassword);
 if(passwordError)return res.status(400).json({error:passwordError});
 const account=await query(`SELECT password_hash FROM public.users WHERE id=$1`,[req.companyAuth.user_id]);
 if(!account.rowCount || !await bcrypt.compare(parsed.data.currentPassword,account.rows[0].password_hash))
  return res.status(400).json({error:'Current password is incorrect.'});
 const history=await query(`SELECT password_hash FROM public.company_password_history WHERE user_id=$1 ORDER BY created_at DESC LIMIT 5`,[req.companyAuth.user_id]);
 for(const item of history.rows){
  if(await bcrypt.compare(parsed.data.newPassword,item.password_hash))
   return res.status(400).json({error:'This password has been used recently.'});
 }
 if(await bcrypt.compare(parsed.data.newPassword,account.rows[0].password_hash))
  return res.status(400).json({error:'This password has been used recently.'});
 const hash=await bcrypt.hash(parsed.data.newPassword,12);
 await query(`UPDATE public.users SET password_hash=$2,password_changed_at=NOW(),updated_at=NOW() WHERE id=$1`,[req.companyAuth.user_id,hash]);
 await query(`
  INSERT INTO public.company_password_history(company_id,user_id,password_hash,action_key,status,performed_by_membership_id)
  VALUES($1,$2,$3,'PASSWORD_CHANGED','SUCCESS',$4)
 `,[req.companyAuth.company_id,req.companyAuth.user_id,hash,req.companyAuth.membership_id]);
 res.json({success:true});
});

router.get('/employees',permission('users.read'),async(req,res)=>{
 const status=req.query.status?String(req.query.status).toUpperCase():null;
 const search=req.query.search?`%${String(req.query.search).trim()}%`:null;
 const pageSize=Math.min(100,Math.max(1,Number(req.query.pageSize||25)||25));
 const page=Math.max(1,Number(req.query.page||1)||1);
 const offset=(page-1)*pageSize;
 const [count,rows]=await Promise.all([
  query(`SELECT COUNT(*)::int total FROM public.erp_parties WHERE company_id=$1 AND party_type='EMPLOYEE' AND ($2::varchar IS NULL OR status=$2) AND ($3::text IS NULL OR name ILIKE $3 OR COALESCE(code,'') ILIKE $3)`,[req.companyAuth.company_id,status,search]),
  query(`
   SELECT ep.*,m.id membership_id,m.user_id,m.status membership_status,m.employee_code
   FROM public.erp_parties ep
   LEFT JOIN public.company_memberships m ON m.company_id=ep.company_id AND (m.employee_id=ep.id OR m.employee_code=ep.code)
   WHERE ep.company_id=$1 AND ep.party_type='EMPLOYEE'
     AND ($2::varchar IS NULL OR ep.status=$2)
     AND ($3::text IS NULL OR ep.name ILIKE $3 OR COALESCE(ep.code,'') ILIKE $3)
   ORDER BY ep.name LIMIT $4 OFFSET $5
  `,[req.companyAuth.company_id,status,search,pageSize,offset])
 ]);
 res.json({
  items:rows.rows.map(row=>{
   const data=synchronizePartyDataStatus(sanitizePartyData(row.data),row.status);
   return {...data,id:row.id,code:row.code,name:row.name,status:row.status,login:{membershipId:row.membership_id||null,userId:row.user_id||null,status:row.membership_status||null}};
  }),
  pagination:{page,pageSize,total:count.rows[0].total,totalPages:Math.ceil(count.rows[0].total/pageSize)}
 });
});

router.post('/employees',permission('users.create'),async(req,res)=>{
 const s=z.object({
  code:z.string().trim().min(1).max(100).optional(),
  name:z.string().trim().min(1).optional(),
  fullName:z.string().trim().min(1).optional(),
  email:z.string().trim().email().optional(),
  phone:z.string().trim().optional(),
  mobilePhone:z.string().trim().optional(),
  department:z.string().trim().optional(),
  position:z.string().trim().optional(),
  branchId:z.string().uuid().nullable().optional(),
  departmentId:z.string().uuid().nullable().optional(),
  status:z.enum(['ACTIVE','INACTIVE']).optional(),
  createLogin:z.boolean().optional(),
  username:z.string().trim().min(3).optional(),
  password:z.string().optional(),
  roleIds:z.array(z.string().uuid()).optional()
 }).refine(v=>v.name||v.fullName,'Name is required.');
 const p=s.safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.issues});
 const data=p.data;
 if(data.status){
  if(!['ACTIVE','INACTIVE'].includes(data.status)){
   return res.status(400).json({error:'Invalid employee status. Allowed values are ACTIVE and INACTIVE.',code:'INVALID_EMPLOYEE_STATUS'});
  }
 }
 if(data.createLogin){
  if(!data.username||!data.email)return res.status(400).json({error:'Username and email are required when login access is enabled.'});
  if(!data.roleIds?.length)return res.status(400).json({error:'Select at least one active company role for login access.'});
  if(!data.password||!isStrongPassword(data.password))return res.status(400).json({error:'Password must be at least 12 characters and include upper/lowercase letters, a number, and a symbol.'});
 }
 const companyId=req.companyAuth.company_id;
 try{
  const result=await withCompanyTransaction(companyId,client=>createCompanyEmployeeInTransaction(client,{
   companyId,
   actorMembershipId:req.companyAuth.membership_id,
   data,
   req
  }));
  res.status(201).json({success:true,data:result.employee,account:result.account});
 }catch(error){
  if(error?.apiCode)return res.status(error.status).json({error:error.message,code:error.apiCode});
  if(error?.code==='23505')return res.status(409).json({error:'An employee code or account relationship already exists in this company.',code:'EMPLOYEE_OR_ACCOUNT_CONFLICT'});
  if(error?.code==='23514')return res.status(400).json({error:'Invalid employee status or party field value. Allowed employee statuses are ACTIVE and INACTIVE.',code:'CHECK_CONSTRAINT_VIOLATION'});
  if(error?.code==='23503'&&error.constraint==='memberships_employee_company_fk'){
   return res.status(503).json({
    error:'Employee login creation is temporarily unavailable because the employee database relationship needs an update. No changes were saved.',
    code:'EMPLOYEE_SCHEMA_MISMATCH'
   });
  }
  if(error?.code==='23503'){
   return res.status(400).json({
    error:'A selected department, branch, role, or employee reference is invalid for this company.',
    code:'INVALID_EMPLOYEE_REFERENCE'
   });
  }
  throw error;
 }
});

router.post('/employees/:employeeId/account',permission('users.create'),async(req,res)=>{
 const employeeResult=await query(`SELECT id,code,name,data,status FROM public.erp_parties WHERE company_id=$1 AND party_type='EMPLOYEE' AND id=$2`,[req.companyAuth.company_id,req.params.employeeId]);
 if(!employeeResult.rowCount)return res.status(404).json({error:'Employee not found in this company.',code:'EMPLOYEE_NOT_FOUND'});
 const s=z.object({username:z.string().trim().min(3),email:z.string().trim().email(),password:z.string().refine(isStrongPassword,'Password must meet the company password policy.'),roleIds:z.array(z.string().uuid()).min(1),branchId:z.string().uuid().nullable().optional(),departmentId:z.string().uuid().nullable().optional()});
 const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 const employee=employeeResult.rows[0];
 const companyId=req.companyAuth.company_id;
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.current_company_id',$1,true)",[companyId]);
  const lockedEmployee=await client.query(`SELECT status FROM public.erp_parties WHERE id=$1 AND company_id=$2 AND party_type='EMPLOYEE' FOR UPDATE`,[employee.id,companyId]);
  if(!lockedEmployee.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'Employee not found in this company.',code:'EMPLOYEE_NOT_FOUND'});}
  if(lockedEmployee.rows[0].status!=='ACTIVE'){await client.query('ROLLBACK');return res.status(409).json({error:'Activate this employee before creating a login account.',code:'EMPLOYEE_INACTIVE'});}
  const linkedMembership=await client.query(`SELECT id FROM public.company_memberships WHERE company_id=$1 AND (employee_id=$2 OR employee_code=$3) LIMIT 1 FOR UPDATE`,[companyId,employee.id,employee.code]);
  if(linkedMembership.rowCount){await client.query('ROLLBACK');return res.status(409).json({error:'This employee already has a linked login account. Use Restore Login or password recovery.',code:'EMPLOYEE_ACCOUNT_EXISTS'});}
  const roles=await client.query(`SELECT id FROM public.roles WHERE company_id=$1 AND status='ACTIVE' AND id=ANY($2::uuid[])`,[companyId,p.data.roleIds]);
  if(roles.rowCount!==new Set(p.data.roleIds).size){await client.query('ROLLBACK');return res.status(400).json({error:'One or more roles do not belong to this company or are inactive.',code:'INVALID_ROLE_ASSIGNMENT'});}
  if(p.data.branchId){const r=await client.query(`SELECT 1 FROM public.branches WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[p.data.branchId,companyId]);if(!r.rowCount){await client.query('ROLLBACK');return res.status(400).json({error:'Branch does not belong to this company or is inactive.'});}}
  if(p.data.departmentId){const r=await client.query(`SELECT 1 FROM public.departments WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[p.data.departmentId,companyId]);if(!r.rowCount){await client.query('ROLLBACK');return res.status(400).json({error:'Department does not belong to this company or is inactive.'});}}
  let existing=await client.query(`SELECT id FROM public.users WHERE LOWER(username)=LOWER($1) OR LOWER(email)=LOWER($2) LIMIT 1`,[p.data.username,p.data.email]);
  let userId;
  if(existing.rowCount){
   await client.query('ROLLBACK');
   return res.status(409).json({error:'This username or email already belongs to an account. Use its existing credentials or choose a new username and email.',code:'ACCOUNT_ALREADY_EXISTS'});
  }
  const hash=await bcrypt.hash(p.data.password,12);
  const created=await client.query(`INSERT INTO public.users(username,email,password_hash,full_name,phone,status,password_changed_at) VALUES($1,$2,$3,$4,$5,'ACTIVE',NOW()) RETURNING id`,[p.data.username,p.data.email.toLowerCase(),hash,employee.name,employee.data?.phone||employee.data?.mobilePhone||null]);
  userId=created.rows[0].id;
  let membership=await client.query(`SELECT id,employee_id FROM public.company_memberships WHERE company_id=$1 AND user_id=$2 LIMIT 1`,[companyId,userId]);
  if(membership.rowCount){
   if(membership.rows[0].employee_id&&membership.rows[0].employee_id!==employee.id){await client.query('ROLLBACK');return res.status(409).json({error:'This account is already linked to another employee.',code:'EMPLOYEE_ACCOUNT_CONFLICT'});}
   await client.query(`UPDATE public.company_memberships SET employee_id=$3,employee_code=$4,department_id=$5,branch_id=$6,status='ACTIVE',updated_at=NOW() WHERE id=$1 AND company_id=$2`,[membership.rows[0].id,companyId,employee.id,employee.code,p.data.departmentId||null,p.data.branchId||null]);
  }else{
   membership=await client.query(`INSERT INTO public.company_memberships(company_id,user_id,employee_id,employee_code,department_id,branch_id,status,joined_at) VALUES($1,$2,$3,$4,$5,$6,'ACTIVE',NOW()) ON CONFLICT DO NOTHING RETURNING id`,[companyId,userId,employee.id,employee.code,p.data.departmentId||null,p.data.branchId||null]);
   if(!membership.rowCount){await client.query('ROLLBACK');return res.status(409).json({error:'Membership could not be created.',code:'MEMBERSHIP_CONFLICT'});}
  }
  const membershipId=membership.rows[0].id;
  for(const roleId of [...new Set(p.data.roleIds)])await client.query(`INSERT INTO public.membership_roles(company_id,membership_id,role_id,assigned_by_membership_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[companyId,membershipId,roleId,req.companyAuth.membership_id]);
  await logCompanyAudit(client,{companyId,membershipId:req.companyAuth.membership_id,actionKey:'EMPLOYEE_ACCOUNT_CREATED',moduleKey:'employee',entityType:'erp_parties',entityId:employee.id,newValues:{userId,companyMembershipId:membershipId,roleIds:[...new Set(p.data.roleIds)]},req});
  await client.query('COMMIT');res.status(201).json({success:true,data:{employeeId:employee.id,userId,companyMembershipId:membershipId,status:'ACTIVE',roleIds:[...new Set(p.data.roleIds)]}});
 }catch(error){
  await client.query('ROLLBACK');
  if(error?.code==='23505')return res.status(409).json({error:'This username or email already belongs to an account. Choose a new username and email.',code:'ACCOUNT_ALREADY_EXISTS'});
  if(error?.code==='23503'&&error.constraint==='memberships_employee_company_fk'){
   return res.status(503).json({
    error:'Employee login creation is temporarily unavailable because the employee database relationship needs an update. No changes were saved.',
    code:'EMPLOYEE_SCHEMA_MISMATCH'
   });
  }
  if(error?.code==='23503'){
   return res.status(400).json({
    error:'A selected department, branch, role, or employee reference is invalid for this company.',
    code:'INVALID_EMPLOYEE_REFERENCE'
   });
  }
  throw error;
 }finally{client.release();}
});

router.get('/users',permission('users.read'),async(req,res)=>{
 const search=String(req.query.search||'').trim();
 const status=String(req.query.status||'').trim().toUpperCase();
 const pageSize=Math.min(100,Math.max(1,Number(req.query.pageSize||100)||100));
 const page=Math.max(1,Number(req.query.page||1)||1);
 const offset=(page-1)*pageSize;
 const searchPattern=search?`%${search}%`:null;
 if(status&&!['ACTIVE','INACTIVE'].includes(status))return res.status(400).json({error:'Invalid status filter.'});
 const statusFilter=status||null;
 const count=await query(`
  SELECT COUNT(*)::int total
  FROM public.company_memberships m JOIN public.users u ON u.id=m.user_id
  WHERE m.company_id=$1
    AND ($2::text IS NULL OR (
      $2='ACTIVE' AND m.status='ACTIVE' AND u.status='ACTIVE'
      OR $2='INACTIVE' AND (m.status<> 'ACTIVE' OR u.status<> 'ACTIVE')
    ))
    AND ($3::text IS NULL OR u.full_name ILIKE $3 OR u.username ILIKE $3 OR u.email ILIKE $3 OR COALESCE(m.employee_code,'') ILIKE $3)
 `,[req.companyAuth.company_id,statusFilter,searchPattern]);
 const r=await query(`
  SELECT u.id,u.username,u.email,u.full_name,u.phone,u.status account_status,u.last_login_at,
         m.id membership_id,m.employee_code,m.job_title,m.department_id,m.branch_id,m.status membership_status,
         d.department_name,b.branch_name,
         COALESCE((
          SELECT jsonb_agg(jsonb_build_object('id',r.id,'name',r.role_name) ORDER BY r.role_name)
          FROM public.membership_roles mr JOIN public.roles r
            ON r.id=mr.role_id AND r.company_id=mr.company_id
          WHERE mr.company_id=m.company_id AND mr.membership_id=m.id
         ),'[]'::jsonb) assigned_roles
  FROM public.company_memberships m JOIN public.users u ON u.id=m.user_id
  LEFT JOIN public.departments d ON d.id=m.department_id AND d.company_id=m.company_id
  LEFT JOIN public.branches b ON b.id=m.branch_id AND b.company_id=m.company_id
  WHERE m.company_id=$1
    AND ($2::text IS NULL OR (
      $2='ACTIVE' AND m.status='ACTIVE' AND u.status='ACTIVE'
      OR $2='INACTIVE' AND (m.status<> 'ACTIVE' OR u.status<> 'ACTIVE')
    ))
    AND ($3::text IS NULL OR u.full_name ILIKE $3 OR u.username ILIKE $3 OR u.email ILIKE $3 OR COALESCE(m.employee_code,'') ILIKE $3)
  ORDER BY u.full_name LIMIT $4 OFFSET $5
 `,[req.companyAuth.company_id,statusFilter,searchPattern,pageSize,offset]);
 const total=count.rows[0]?.total||0;
 res.json({items:r.rows,pagination:{page,pageSize,total,totalPages:Math.ceil(total/pageSize)}});
});

router.get('/users/options',permission('users.read'),async(req,res)=>{
 const [branches,departments,roles]=await Promise.all([
  query(`SELECT id,branch_name,status FROM public.branches WHERE company_id=$1 ORDER BY branch_name`,[req.companyAuth.company_id]),
  query(`SELECT id,department_name,branch_id,status FROM public.departments WHERE company_id=$1 ORDER BY department_name`,[req.companyAuth.company_id]),
  query(`SELECT id,role_name,status FROM public.roles WHERE company_id=$1 AND status='ACTIVE' ORDER BY role_name`,[req.companyAuth.company_id])
 ]);
 res.json({branches:branches.rows,departments:departments.rows,roles:roles.rows});
});

router.post('/users',permission('users.create'),async(req,res)=>{
 const uniqueRoleIds=ids=>new Set(ids).size===ids.length;
 const s=z.object({username:z.string().trim().min(3),email:z.string().trim().email(),fullName:z.string().trim().min(1),phone:z.string().trim().optional(),password:z.string().min(1),employeeCode:z.string().optional(),jobTitle:z.string().optional(),departmentId:z.string().uuid().nullable().optional(),branchId:z.string().uuid().nullable().optional(),roleIds:z.array(z.string().uuid()).min(1).max(50).refine(uniqueRoleIds,'Role assignments must not contain duplicates.')});
 const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 if(!await hasCompanyPermission(req,'roles.manage'))return res.status(403).json({error:'Role assignment permission is required to create a company user.'});
 const passwordError=await validateCompanyPassword(req.companyAuth.company_id,p.data.password);
 if(passwordError)return res.status(400).json({error:passwordError});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const user=await client.query(`SELECT 1 FROM public.users WHERE LOWER(username)=LOWER($1) OR LOWER(email)=LOWER($2) LIMIT 1`,[p.data.username,p.data.email]);
  if(user.rowCount){await client.query('ROLLBACK');return res.status(409).json({error:'Username or email already belongs to an account. Use a new username and email, or edit the existing user instead.'});}
  if(p.data.departmentId){
   const department=await client.query(`SELECT 1 FROM public.departments WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[p.data.departmentId,req.companyAuth.company_id]);
   if(!department.rowCount){await client.query('ROLLBACK');return res.status(400).json({error:'Department does not belong to this company or is inactive.'});}
  }
  if(p.data.branchId){
   const branch=await client.query(`SELECT 1 FROM public.branches WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[p.data.branchId,req.companyAuth.company_id]);
   if(!branch.rowCount){await client.query('ROLLBACK');return res.status(400).json({error:'Branch does not belong to this company or is inactive.'});}
  }
  const roles=await client.query(`SELECT id FROM public.roles WHERE company_id=$1 AND status='ACTIVE' AND id=ANY($2::uuid[])`,[req.companyAuth.company_id,p.data.roleIds]);
  if(roles.rowCount!==new Set(p.data.roleIds).size){await client.query('ROLLBACK');return res.status(400).json({error:'One or more roles do not belong to this company or are inactive.'});}
  const hash=await bcrypt.hash(p.data.password,12);
  const created=await client.query(`INSERT INTO public.users(username,email,password_hash,full_name,phone,status,password_changed_at) VALUES($1,$2,$3,$4,$5,'ACTIVE',NOW()) RETURNING id`,[p.data.username,p.data.email.toLowerCase(),hash,p.data.fullName,p.data.phone||null]);
  const userId=created.rows[0].id;
  const membership=await client.query(`
   INSERT INTO public.company_memberships(company_id,user_id,employee_code,job_title,department_id,branch_id,status,joined_at)
   VALUES($1,$2,$3,$4,$5,$6,'ACTIVE',NOW()) ON CONFLICT DO NOTHING RETURNING id
  `,[req.companyAuth.company_id,userId,p.data.employeeCode||null,p.data.jobTitle||null,p.data.departmentId||null,p.data.branchId||null]);
  if(!membership.rowCount){await client.query('ROLLBACK');return res.status(409).json({error:'Membership already exists.'});}
  for(const roleId of p.data.roleIds){
   await client.query(`INSERT INTO public.membership_roles(company_id,membership_id,role_id,assigned_by_membership_id) VALUES($1,$2,$3,$4)`,[req.companyAuth.company_id,membership.rows[0].id,roleId,req.companyAuth.membership_id]);
  }
  await client.query(`
   INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values)
   VALUES($1,$2,'COMPANY_USER_CREATED','security','user',$3,'Company user account created',$4::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,userId,JSON.stringify({username:p.data.username,roleIds:p.data.roleIds})]);
  await client.query('COMMIT');res.status(201).json({membershipId:membership.rows[0].id,userId});
 }catch(e){
  await client.query('ROLLBACK');
  if(e.code==='23505')return res.status(409).json({error:'Username, email, or employee code is already in use.'});
  console.error('Company user creation failed.',{code:e.code,message:e.message});
  res.status(500).json({error:'Company user could not be created.'});
 }finally{client.release()}
});

router.get('/users/:userId',permission('users.read'),async(req,res)=>{
 const r=await query(`SELECT u.*,m.id membership_id,m.employee_code,m.job_title,m.department_id,m.branch_id,m.status membership_status FROM public.users u JOIN public.company_memberships m ON m.user_id=u.id WHERE u.id=$1 AND m.company_id=$2`,[req.params.userId,req.companyAuth.company_id]);
 if(!r.rowCount)return res.status(404).json({error:'User not found.'});res.json({item:r.rows[0]});
});

router.patch('/users/:userId',permission('users.update'),async(req,res)=>{
 const uniqueRoleIds=ids=>new Set(ids).size===ids.length;
 const s=z.object({
  fullName:z.string().trim().min(1).optional(),
  phone:z.string().nullable().optional(),
  jobTitle:z.string().nullable().optional(),
  departmentId:z.string().uuid().nullable().optional(),
  branchId:z.string().uuid().nullable().optional(),
  status:z.enum(['ACTIVE','INACTIVE','SUSPENDED']).optional(),
  roleIds:z.array(z.string().uuid()).min(1).max(50).refine(uniqueRoleIds,'Role assignments must not contain duplicates.').optional()
 });
 const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 const i=p.data;
 if(i.status&&req.params.userId===req.companyAuth.user_id&&i.status!=='ACTIVE')return res.status(400).json({error:'You cannot deactivate or suspend your own active account.'});
 if(i.roleIds!==undefined&&!await hasCompanyPermission(req,'roles.manage'))return res.status(403).json({error:'Role assignment permission is required to update user roles.'});
 if(i.departmentId){
  const department=await query(`
   SELECT 1 FROM public.departments d
   WHERE d.id=$1 AND d.company_id=$2
    AND (d.status='ACTIVE' OR EXISTS(
     SELECT 1 FROM public.company_memberships m
     WHERE m.company_id=$2 AND m.user_id=$3 AND m.department_id=d.id
    ))
  `,[i.departmentId,req.companyAuth.company_id,req.params.userId]);
  if(!department.rowCount)return res.status(400).json({error:'Department does not belong to this company or is inactive.'});
 }
 if(i.branchId){
  const branch=await query(`
   SELECT 1 FROM public.branches b
   WHERE b.id=$1 AND b.company_id=$2
    AND (b.status='ACTIVE' OR EXISTS(
     SELECT 1 FROM public.company_memberships m
     WHERE m.company_id=$2 AND m.user_id=$3 AND m.branch_id=b.id
    ))
  `,[i.branchId,req.companyAuth.company_id,req.params.userId]);
  if(!branch.rowCount)return res.status(400).json({error:'Branch does not belong to this company or is inactive.'});
 }
 if(i.roleIds!==undefined){
  const roles=await query(`SELECT id FROM public.roles WHERE company_id=$1 AND status='ACTIVE' AND id=ANY($2::uuid[])`,[req.companyAuth.company_id,i.roleIds]);
  if(roles.rowCount!==new Set(i.roleIds).size)return res.status(400).json({error:'One or more roles do not belong to this company or are inactive.'});
 }
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const target=await client.query(`SELECT id FROM public.company_memberships WHERE user_id=$1 AND company_id=$2 FOR UPDATE`,[req.params.userId,req.companyAuth.company_id]);
  if(!target.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'User not found.'});}
  await client.query(`
   UPDATE public.users SET
    full_name=CASE WHEN $2 THEN $3 ELSE full_name END,
    phone=CASE WHEN $4 THEN $5 ELSE phone END,
    updated_at=NOW()
   WHERE id=$1
  `,[req.params.userId,i.fullName!==undefined,i.fullName||null,i.phone!==undefined,i.phone??null]);
  const updatedMembership=await client.query(`
   UPDATE public.company_memberships SET
    job_title=CASE WHEN $3 THEN $4 ELSE job_title END,
    department_id=CASE WHEN $5 THEN $6 ELSE department_id END,
    branch_id=CASE WHEN $7 THEN $8 ELSE branch_id END,
    status=CASE WHEN $9 THEN $10 ELSE status END,
    updated_at=NOW()
   WHERE user_id=$1 AND company_id=$2
   RETURNING id
  `,[req.params.userId,req.companyAuth.company_id,i.jobTitle!==undefined,i.jobTitle??null,i.departmentId!==undefined,i.departmentId??null,i.branchId!==undefined,i.branchId??null,i.status!==undefined,i.status||null]);
  if(i.status && i.status!=='ACTIVE'){
   await client.query(`
    UPDATE public.user_sessions SET revoked_at=NOW()
    WHERE company_id=$1 AND membership_id=$2 AND revoked_at IS NULL
   `,[req.companyAuth.company_id,updatedMembership.rows[0].id]);
  }
  if(i.roleIds!==undefined){
   await client.query(`DELETE FROM public.membership_roles WHERE company_id=$1 AND membership_id=$2`,[req.companyAuth.company_id,target.rows[0].id]);
   for(const roleId of i.roleIds)await client.query(`
    INSERT INTO public.membership_roles(company_id,membership_id,role_id,assigned_by_membership_id)
    VALUES($1,$2,$3,$4)
   `,[req.companyAuth.company_id,target.rows[0].id,roleId,req.companyAuth.membership_id]);
  }
  await client.query(`
   INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values)
   VALUES($1,$2,'COMPANY_USER_UPDATED','security','user',$3,'Company user profile updated',$4::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,req.params.userId,JSON.stringify({fields:Object.keys(i)})]);
  await client.query('COMMIT');
  res.json({success:true});
 }catch(error){
  await client.query('ROLLBACK');
  if(error.code==='23505')return res.status(409).json({error:'One or more user assignments conflict with existing company data.'});
  throw error;
 }finally{client.release();}
});

router.patch('/users/:userId/status',permission('users.update'),async(req,res)=>{
 const s=z.object({status:z.enum(['ACTIVE','INACTIVE','SUSPENDED'])});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 if(req.params.userId===req.companyAuth.user_id&&p.data.status!=='ACTIVE')return res.status(400).json({error:'You cannot deactivate or suspend your own active account.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const updated=await client.query(`
   UPDATE public.company_memberships SET status=$3,updated_at=NOW()
   WHERE user_id=$1 AND company_id=$2
   RETURNING id,status
  `,[req.params.userId,req.companyAuth.company_id,p.data.status]);
  if(!updated.rowCount){await client.query('ROLLBACK');return res.status(404).json({error:'User not found.'});}
  let revokedSessions=0;
  if(p.data.status!=='ACTIVE'){
   const revoked=await client.query(`
    UPDATE public.user_sessions SET revoked_at=NOW()
    WHERE company_id=$1 AND membership_id=$2 AND revoked_at IS NULL
   `,[req.companyAuth.company_id,updated.rows[0].id]);
   revokedSessions=revoked.rowCount;
  }
  await client.query(`
   INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values)
   VALUES($1,$2,'COMPANY_USER_STATUS_UPDATED','security','user',$3,'Company user status updated',$4::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,req.params.userId,JSON.stringify({status:updated.rows[0].status,revokedSessions})]);
  await client.query('COMMIT');
  res.json({success:true});
 }catch(error){
  await client.query('ROLLBACK');
  throw error;
 }finally{client.release();}
});

router.post('/users/invitations',permission('users.create'),async(req,res)=>{
 const s=z.object({email:z.string().email(),fullName:z.string().min(1),employeeCode:z.string().optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 try {
  await sendUserInvitationEmail({
   to:p.data.email,
   fullName:p.data.fullName,
   companyName:req.companyAuth.company_name,
   loginUrl:process.env.FRONTEND_ORIGIN ? `${process.env.FRONTEND_ORIGIN.split(',')[0].trim()}/login` : 'http://localhost:5173/login'
  });
 } catch(error) {
  if(['EMAIL_NOT_CONFIGURED','EMAIL_DELIVERY_FAILED'].includes(error.code)){
   return res.status(503).json({error:'Invitation could not be delivered. Check the company email service configuration and try again.'});
  }
  throw error;
 }
 await query(`
  INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values)
  VALUES($1,$2,'USER_INVITATION_SENT','access-management','user',$3,'User invitation sent',$4::jsonb)
 `,[req.companyAuth.company_id,req.companyAuth.membership_id,p.data.employeeCode||null,JSON.stringify({email:p.data.email,fullName:p.data.fullName,employeeCode:p.data.employeeCode||null})]);
 res.status(201).json({success:true,message:'Invitation sent.'});
});

router.post('/users/:userId/password-reset',permission('users.update'),async(req,res)=>{
 const target=await query(`
  SELECT u.id,u.email,u.full_name,m.id membership_id
  FROM public.users u
  JOIN public.company_memberships m ON m.user_id=u.id
  WHERE u.id=$1 AND m.company_id=$2 LIMIT 1
 `,[req.params.userId,req.companyAuth.company_id]);
 if(!target.rowCount)return res.status(404).json({error:'User not found.'});
 try{
  await sendCompanyPasswordResetOtp(req.companyAuth.company_id,target.rows[0].membership_id,target.rows[0]);
 }catch(error){
  if(['EMAIL_NOT_CONFIGURED','EMAIL_DELIVERY_FAILED'].includes(error.code)){
   return res.status(503).json({error:'Password reset instructions could not be delivered. Check the company email service configuration and try again.'});
  }
  throw error;
 }
 await query(`
  INSERT INTO public.company_password_history(company_id,user_id,password_hash,action_key,status,performed_by_membership_id)
  SELECT $1,$2,password_hash,'PASSWORD_RESET_REQUESTED','SUCCESS',$3 FROM public.users WHERE id=$2
 `,[req.companyAuth.company_id,req.params.userId,req.companyAuth.membership_id]);
 res.json({success:true});
});

router.get('/users/:userId/password-reset-history',permission('users.read'),async(req,res)=>{
 const target=await query(`SELECT 1 FROM public.company_memberships WHERE company_id=$1 AND user_id=$2 LIMIT 1`,[req.companyAuth.company_id,req.params.userId]);
 if(!target.rowCount)return res.status(404).json({error:'User not found.'});
 const r=await query(`
  SELECT h.action_key action,h.status,h.created_at,p.full_name performed_by
  FROM public.company_password_history h
  LEFT JOIN public.company_memberships m ON m.id=h.performed_by_membership_id
  LEFT JOIN public.users p ON p.id=m.user_id
  WHERE h.company_id=$1 AND h.user_id=$2
  ORDER BY h.created_at DESC LIMIT 100
 `,[req.companyAuth.company_id,req.params.userId]);
 res.json({items:r.rows.map(row=>({
  action:row.action,status:row.status,performedBy:row.performed_by||'System',
  createdAt:row.created_at
 }))});
});

router.post('/users/:userId/revoke-sessions',permission('users.update'),async(req,res)=>{
 const target=await query(`SELECT id FROM public.company_memberships WHERE company_id=$1 AND user_id=$2 LIMIT 1`,[req.companyAuth.company_id,req.params.userId]);
 if(!target.rowCount)return res.status(404).json({error:'User not found.'});
 const r=await query(`UPDATE public.user_sessions SET revoked_at=NOW() WHERE company_id=$1 AND membership_id=$2 AND revoked_at IS NULL`,[req.companyAuth.company_id,target.rows[0].id]);
 res.json({revokedSessions:r.rowCount||0});
});

const branchDepartmentCommon = (table, codeColumn, nameColumn) => router;

router.get('/branches',permission('branches.read'),async(req,res)=>{const r=await query(`SELECT * FROM public.branches WHERE company_id=$1 ORDER BY branch_name`,[req.companyAuth.company_id]);res.json({items:r.rows});});
router.post('/branches',permission('branches.create'),async(req,res)=>{
 const s=z.object({branchCode:z.string().min(1),branchName:z.string().min(1),email:z.string().email().optional(),phone:z.string().optional(),country:z.string().optional(),region:z.string().optional(),city:z.string().optional(),address:z.string().optional(),isHeadOffice:z.boolean().optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 const r=await query(`INSERT INTO public.branches(company_id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,[req.companyAuth.company_id,p.data.branchCode,p.data.branchName,p.data.email||null,p.data.phone||null,p.data.country||null,p.data.region||null,p.data.city||null,p.data.address||null,p.data.isHeadOffice||false]);res.status(201).json({item:r.rows[0]});
});
router.patch('/branches/:branchId',permission('branches.update'),async(req,res)=>{
 const s=z.object({branchName:z.string().optional(),email:z.string().email().nullable().optional(),phone:z.string().nullable().optional(),country:z.string().nullable().optional(),region:z.string().nullable().optional(),city:z.string().nullable().optional(),address:z.string().nullable().optional(),status:z.enum(['ACTIVE','INACTIVE']).optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 const i=p.data; const r=await query(`
  UPDATE public.branches SET
   branch_name=COALESCE($3,branch_name),
   email=CASE WHEN $4 THEN $5 ELSE email END,
   phone=CASE WHEN $6 THEN $7 ELSE phone END,
   country=CASE WHEN $8 THEN $9 ELSE country END,
   region=CASE WHEN $10 THEN $11 ELSE region END,
   city=CASE WHEN $12 THEN $13 ELSE city END,
   address=CASE WHEN $14 THEN $15 ELSE address END,
   status=COALESCE($16,status),updated_at=NOW()
  WHERE id=$1 AND company_id=$2 RETURNING *
 `,[req.params.branchId,req.companyAuth.company_id,i.branchName||null,i.email!==undefined,i.email??null,i.phone!==undefined,i.phone??null,i.country!==undefined,i.country??null,i.region!==undefined,i.region??null,i.city!==undefined,i.city??null,i.address!==undefined,i.address??null,i.status||null]);if(!r.rowCount)return res.status(404).json({error:'Branch not found.'});res.json({item:r.rows[0]});
});

router.get('/departments',permission('departments.read'),async(req,res)=>{const r=await query(`SELECT * FROM public.departments WHERE company_id=$1 ORDER BY department_name`,[req.companyAuth.company_id]);res.json({items:r.rows});});
router.post('/departments',permission('departments.create'),async(req,res)=>{
 const s=z.object({departmentCode:z.string().min(1),departmentName:z.string().min(1),branchId:z.string().uuid().nullable().optional(),description:z.string().optional(),managerMembershipId:z.string().uuid().nullable().optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});
 if(p.data.branchId){const branch=await query(`SELECT 1 FROM public.branches WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[p.data.branchId,req.companyAuth.company_id]);if(!branch.rowCount)return res.status(400).json({error:'Branch does not belong to this company or is inactive.'});}
 const r=await query(`INSERT INTO public.departments(company_id,branch_id,department_code,department_name,description,manager_membership_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,[req.companyAuth.company_id,p.data.branchId||null,p.data.departmentCode,p.data.departmentName,p.data.description||null,p.data.managerMembershipId||null]);res.status(201).json({item:r.rows[0]});
});
router.patch('/departments/:departmentId',permission('departments.update'),async(req,res)=>{
 const s=z.object({departmentName:z.string().optional(),branchId:z.string().uuid().nullable().optional(),description:z.string().nullable().optional(),managerMembershipId:z.string().uuid().nullable().optional(),status:z.enum(['ACTIVE','INACTIVE']).optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});const i=p.data;
 if(i.branchId){const branch=await query(`
  SELECT 1 FROM public.branches b
  WHERE b.id=$1 AND b.company_id=$2
   AND (b.status='ACTIVE' OR EXISTS(
    SELECT 1 FROM public.departments d WHERE d.id=$3 AND d.company_id=$2 AND d.branch_id=b.id
   ))
 `,[i.branchId,req.companyAuth.company_id,req.params.departmentId]);if(!branch.rowCount)return res.status(400).json({error:'Branch does not belong to this company or is inactive.'});}
 const r=await query(`
  UPDATE public.departments SET
   department_name=COALESCE($3,department_name),
   branch_id=CASE WHEN $4 THEN $5::uuid ELSE branch_id END,
   description=CASE WHEN $6 THEN $7 ELSE description END,
   manager_membership_id=CASE WHEN $8 THEN $9::uuid ELSE manager_membership_id END,
   status=COALESCE($10,status),updated_at=NOW()
  WHERE id=$1 AND company_id=$2 RETURNING *
 `,[req.params.departmentId,req.companyAuth.company_id,i.departmentName||null,i.branchId!==undefined,i.branchId??null,i.description!==undefined,i.description??null,i.managerMembershipId!==undefined,i.managerMembershipId??null,i.status||null]);if(!r.rowCount)return res.status(404).json({error:'Department not found.'});res.json({item:r.rows[0]});
});

router.get('/roles',permission('roles.read'),async(req,res)=>{
 const r=await query(`
  SELECT r.*,COALESCE(jsonb_agg(DISTINCT rp.permission_id) FILTER (WHERE rp.permission_id IS NOT NULL),'[]') permission_ids
  FROM public.roles r
  LEFT JOIN public.role_permissions rp ON rp.company_id=r.company_id AND rp.role_id=r.id
  WHERE r.company_id=$1
  GROUP BY r.id
  ORDER BY r.role_name
 `,[req.companyAuth.company_id]);
 res.json({items:r.rows});
});
router.post('/roles/seed-starters',permission('roles.manage'),async(req,res)=>{
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const created=await seedCompanyStarterRoles(client,req.companyAuth.company_id);
  await client.query('COMMIT');
  res.json({success:true,created});
 }catch(error){
  await client.query('ROLLBACK');
  throw error;
 }finally{client.release();}
});
router.post('/roles',permission('roles.create'),async(req,res)=>{
 const s=z.object({roleCode:z.string().trim().min(1),roleName:z.string().trim().min(1),description:z.string().optional()});
 const p=s.safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.issues});
 const normalizedCode=normalizeRoleCode(p.data.roleCode);
 if(!normalizedCode)return res.status(400).json({error:'Role code must contain at least one letter or digit.'});
 const result=await createCompanyRole(pool,{
  companyId:req.companyAuth.company_id,
  roleCode:normalizedCode,
  roleName:p.data.roleName,
  description:p.data.description
 });
 if(!result.created){
  return res.status(409).json({
   error:`Role ${result.item.role_code} already exists in this company.`,
   code:'ROLE_ALREADY_EXISTS',
   item:result.item
  });
 }
 res.status(201).json({item:result.item});
});
router.patch('/roles/:roleId',permission('roles.update'),async(req,res)=>{const s=z.object({roleName:z.string().optional(),description:z.string().nullable().optional(),status:z.enum(['ACTIVE','INACTIVE']).optional()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});const i=p.data;const r=await query(`UPDATE public.roles SET role_name=COALESCE($3,role_name),description=COALESCE($4,description),status=COALESCE($5,status),updated_at=NOW() WHERE id=$1 AND company_id=$2 AND is_editable=TRUE RETURNING *`,[req.params.roleId,req.companyAuth.company_id,i.roleName||null,i.description||null,i.status||null]);if(!r.rowCount)return res.status(404).json({error:'Role not found or not editable.'});res.json({item:r.rows[0]});});
router.get('/permissions',permission('roles.read'),async(req,res)=>{const r=await query(`SELECT * FROM public.permissions ORDER BY module_key,action_key`);res.json({items:r.rows});});
router.put('/roles/:roleId/permissions',permission('roles.manage'),async(req,res)=>{
 const params=z.object({roleId:z.string().uuid()}).safeParse(req.params);
 const body=z.object({permissionIds:z.array(z.string().uuid())}).safeParse(req.body);
 if(!params.success||!body.success)return res.status(400).json({error:'A valid role ID and permission ID list are required.'});
 const client=await pool.connect();
 try{
  const result=await replaceCompanyRolePermissions(client,{
   companyId:req.companyAuth.company_id,
   roleId:params.data.roleId,
   permissionIds:body.data.permissionIds
  });
  if(!result.roleFound)return res.status(404).json({error:'Role not found in this company.',code:'COMPANY_ROLE_NOT_FOUND'});
  if(result.invalidPermissionIds.length)return res.status(400).json({error:'One or more permission IDs are not in the company permission catalog.',code:'INVALID_PERMISSION_IDS'});
  res.json({success:true});
 }finally{client.release();}
});
router.post('/memberships/:membershipId/roles',permission('roles.manage'),async(req,res)=>{const s=z.object({roleId:z.string().uuid()});const p=s.safeParse(req.body);if(!p.success)return res.status(400).json({error:p.error.issues});await query(`INSERT INTO public.membership_roles(company_id,membership_id,role_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[req.companyAuth.company_id,req.params.membershipId,p.data.roleId]);res.status(201).json({success:true});});
router.delete('/memberships/:membershipId/roles/:roleId',permission('roles.manage'),async(req,res)=>{await query(`DELETE FROM public.membership_roles WHERE company_id=$1 AND membership_id=$2 AND role_id=$3`,[req.companyAuth.company_id,req.params.membershipId,req.params.roleId]);res.json({success:true});});

async function loadGeneralSettings(companyId){
 await query(`
  INSERT INTO public.company_general_settings(company_id)
  VALUES($1) ON CONFLICT (company_id) DO NOTHING
 `,[companyId]);
 await query(`
  INSERT INTO public.company_preferences(company_id)
  VALUES($1) ON CONFLICT (company_id) DO NOTHING
 `,[companyId]);
 const [company,general,preferences,branches]=await Promise.all([
  query(`SELECT id,company_code,company_name,legal_name,registration_number,tin_number,business_type,industry,email,phone,website,country,region,city,address,logo_url,status FROM public.companies WHERE id=$1`,[companyId]),
  query(`SELECT display_name,legal_name,support_email,support_phone,website,logo_url,date_format,time_format,timezone FROM public.company_general_settings WHERE company_id=$1 LIMIT 1`,[companyId]),
  query(`SELECT default_language,default_currency,decimal_places,thousand_separator,decimal_separator,fiscal_year_start_month,negative_stock_allowed,default_branch_id FROM public.company_preferences WHERE company_id=$1 LIMIT 1`,[companyId]),
  query(`SELECT id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office,status FROM public.branches WHERE company_id=$1 AND status='ACTIVE' ORDER BY is_head_office DESC,branch_name ASC`,[companyId])
 ]);
 const preference=preferences.rows[0]||{};
 const defaultBranch=preference.default_branch_id
  ? branches.rows.find(branch=>branch.id===preference.default_branch_id)||null
  : null;
 return {
  company:company.rows[0]||{},
  generalSettings:general.rows[0]||{},
  preferences:preference,
  branches:branches.rows,
  defaultBranch
 };
}

router.get('/settings/general',permission('settings.general.view'),async(req,res)=>{
 const data=await loadGeneralSettings(req.companyAuth.company_id);
 res.json({success:true,data});
});

router.get('/settings/general/branches',permission('settings.general.view'),async(req,res)=>{
 const branches=await query(`SELECT id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office,status FROM public.branches WHERE company_id=$1 AND status='ACTIVE' ORDER BY is_head_office DESC,branch_name ASC`,[req.companyAuth.company_id]);
 res.json({success:true,data:{branches:branches.rows}});
});

router.patch('/settings/general',permission('settings.general.update'),async(req,res)=>{
 const body=req.body||{};
 const allowed=new Set(['companyName','legalName','registrationNumber','tinNumber','businessType','industry','email','phone','website','country','region','city','address','displayName','supportEmail','supportPhone','dateFormat','timeFormat','timezone','defaultLanguage','defaultCurrency','decimalPlaces','thousandSeparator','decimalSeparator','fiscalYearStartMonth','negativeStockAllowed','defaultBranchId']);
 const unknown=Object.keys(body).filter(key=>!allowed.has(key));
 if(unknown.length)return res.status(400).json({error:`Unknown or unauthorized fields: ${unknown.join(', ')}`});
 if(body.companyName!==undefined && !String(body.companyName||'').trim())return res.status(400).json({error:'Company name is required.'});
 if(body.email!==undefined && body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email))return res.status(400).json({error:'Email is invalid.'});
 if(body.supportEmail!==undefined && body.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.supportEmail))return res.status(400).json({error:'Support email is invalid.'});
 if(body.website!==undefined && body.website){
  try{const url=new URL(body.website);if(!['http:','https:'].includes(url.protocol))throw new Error();}catch{return res.status(400).json({error:'Website must be a valid HTTP or HTTPS URL.'});}
 }
 if(body.decimalPlaces!==undefined && (!Number.isInteger(Number(body.decimalPlaces))||Number(body.decimalPlaces)<0||Number(body.decimalPlaces)>6))return res.status(400).json({error:'Decimal places must be between 0 and 6.'});
 if(body.fiscalYearStartMonth!==undefined && (!Number.isInteger(Number(body.fiscalYearStartMonth))||Number(body.fiscalYearStartMonth)<1||Number(body.fiscalYearStartMonth)>12))return res.status(400).json({error:'Fiscal year start month must be between 1 and 12.'});
 if(body.thousandSeparator!==undefined && body.decimalSeparator!==undefined && body.thousandSeparator===body.decimalSeparator)return res.status(400).json({error:'Thousand and decimal separators must differ.'});
 if(body.defaultBranchId!==undefined && body.defaultBranchId){
  const branch=await query(`SELECT id FROM public.branches WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`,[body.defaultBranchId,req.companyAuth.company_id]);
  if(!branch.rowCount)return res.status(400).json({error:'Default branch does not belong to this company or is inactive.'});
 }
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query(`UPDATE public.companies SET company_name=COALESCE($2,company_name),legal_name=COALESCE($3,legal_name),registration_number=COALESCE($4,registration_number),tin_number=COALESCE($5,tin_number),business_type=COALESCE($6,business_type),industry=COALESCE($7,industry),email=COALESCE($8,email),phone=COALESCE($9,phone),website=COALESCE($10,website),country=COALESCE($11,country),region=COALESCE($12,region),city=COALESCE($13,city),address=COALESCE($14,address),updated_at=NOW() WHERE id=$1`,
   [req.companyAuth.company_id,body.companyName??null,body.legalName??null,body.registrationNumber??null,body.tinNumber??null,body.businessType??null,body.industry??null,body.email??null,body.phone??null,body.website??null,body.country??null,body.region??null,body.city??null,body.address??null]);
  await client.query(`INSERT INTO public.company_general_settings(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`,[req.companyAuth.company_id]);
  await client.query(`UPDATE public.company_general_settings SET display_name=COALESCE($2,display_name),support_email=COALESCE($3,support_email),support_phone=COALESCE($4,support_phone),date_format=COALESCE($5,date_format),time_format=COALESCE($6,time_format),timezone=COALESCE($7,timezone),updated_at=NOW() WHERE company_id=$1`,
   [req.companyAuth.company_id,body.displayName??null,body.supportEmail??null,body.supportPhone??null,body.dateFormat??null,body.timeFormat??null,body.timezone??null]);
  await client.query(`INSERT INTO public.company_preferences(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`,[req.companyAuth.company_id]);
  await client.query(`UPDATE public.company_preferences SET default_language=COALESCE($2,default_language),default_currency=COALESCE($3,default_currency),decimal_places=COALESCE($4,decimal_places),thousand_separator=COALESCE($5,thousand_separator),decimal_separator=COALESCE($6,decimal_separator),fiscal_year_start_month=COALESCE($7,fiscal_year_start_month),negative_stock_allowed=COALESCE($8,negative_stock_allowed),default_branch_id=CASE WHEN $10 THEN $9 ELSE default_branch_id END,updated_at=NOW() WHERE company_id=$1`,
   [req.companyAuth.company_id,body.defaultLanguage??null,body.defaultCurrency??null,body.decimalPlaces!==undefined?Number(body.decimalPlaces):null,body.thousandSeparator??null,body.decimalSeparator??null,body.fiscalYearStartMonth!==undefined?Number(body.fiscalYearStartMonth):null,body.negativeStockAllowed??null,body.defaultBranchId||null,body.defaultBranchId!==undefined]);
  await client.query(`INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values) VALUES($1,$2,'GENERAL_SETTINGS_UPDATED','general','company',$1,'General settings updated',$3::jsonb)`,
   [req.companyAuth.company_id,req.companyAuth.membership_id,JSON.stringify(body)]);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 const data=await loadGeneralSettings(req.companyAuth.company_id);
 res.json({success:true,data});
});

router.get('/audit-logs',permission('audit.read'),async(req,res)=>{const r=await query(`SELECT * FROM public.company_audit_logs WHERE company_id=$1 ORDER BY created_at DESC LIMIT 500`,[req.companyAuth.company_id]);res.json({items:r.rows});});

const settingsRoutes=[
 ['preferences','company_preferences','preferences.read','preferences.update'],
 ['notifications','company_notification_settings','notifications.read','notifications.update'],
 ['security','company_security_policies','security.read','security.update'],
 ['modules','company_module_settings','modules.read','modules.update']
];
for(const [key,table,readPerm,updatePerm] of settingsRoutes){
 router.get(`/settings/${key}`,permission(readPerm),async(req,res)=>{
  const r=await query(`SELECT * FROM public.${table} WHERE company_id=$1 LIMIT 1`,[req.companyAuth.company_id]);res.json({item:r.rows[0]||null});
 });
 router.put(`/settings/${key}`,permission(updatePerm),async(req,res)=>{
 const allowedByTable={
  company_general_settings:['display_name','legal_name','support_email','support_phone','website','logo_url','date_format','time_format','timezone'],
  company_preferences:['default_language','default_currency','decimal_places','thousand_separator','decimal_separator','fiscal_year_start_month','negative_stock_allowed'],
  company_notification_settings:['email_enabled','in_app_enabled','sms_enabled','low_stock_alerts','expired_item_alerts','sales_notifications','security_alerts','notification_recipients'],
  company_security_policies:['minimum_password_length','require_uppercase','require_lowercase','require_number','require_special_character','session_timeout_minutes','max_failed_login_attempts','lockout_duration_minutes','mfa_required'],
  company_module_settings:['module_key','enabled','configuration']
 };
 const allowed=allowedByTable[table]||[];
 const cols=Object.keys(req.body||{}).filter(k=>allowed.includes(k));
 if(!cols.length)return res.status(400).json({error:'No supported settings provided.'});
 const existing=await query(`SELECT id FROM public.${table} WHERE company_id=$1 LIMIT 1`,[req.companyAuth.company_id]);
 if(existing.rowCount){
  const values=[req.companyAuth.company_id];const sets=[];
  for(const col of cols){values.push(req.body[col]);sets.push(`${col}=$${values.length}`);}
  const r=await query(`UPDATE public.${table} SET ${sets.join(',')},updated_at=NOW() WHERE company_id=$1 RETURNING *`,values);
  return res.json({item:r.rows[0]});
 }
 const insertValues=[req.companyAuth.company_id,...cols.map(c=>req.body[c])];
 const placeholders=insertValues.map((_,i)=>`$${i+1}`).join(',');
 const ir=await query(`INSERT INTO public.${table}(company_id,${cols.join(',')}) VALUES(${placeholders}) RETURNING *`,insertValues);
 res.status(201).json({item:ir.rows[0]});
 });
}

router.get('/settings/modules',permission('modules.read'),async(req,res)=>{
 const r=await query(`SELECT * FROM public.company_module_settings WHERE company_id=$1 ORDER BY module_key`,[req.companyAuth.company_id]);
 res.json({items:r.rows});
});

router.patch('/settings/modules/:moduleKey',permission('modules.update'),async(req,res)=>{
 const s=z.object({enabled:z.boolean(),configuration:z.record(z.any()).optional()});const p=s.safeParse(req.body);
 if(!p.success)return res.status(400).json({error:p.error.issues});
 const company=await query(`SELECT subscription_status FROM public.companies WHERE id=$1`,[req.companyAuth.company_id]);
 if(!company.rowCount)return res.status(404).json({error:'Company not found.'});
 if(p.data.enabled && !['ACTIVE','TRIAL'].includes(company.rows[0].subscription_status))
 return res.status(409).json({error:'Module activation requires an active or trial subscription.'});
 const r=await query(`
 UPDATE public.company_module_settings
 SET enabled=$3,configuration=COALESCE($4::jsonb,configuration),updated_at=NOW()
 WHERE company_id=$1 AND module_key=$2 RETURNING *
 `,[req.companyAuth.company_id,req.params.moduleKey,p.data.enabled,p.data.configuration?JSON.stringify(p.data.configuration):null]);
 if(r.rowCount)return res.json({item:r.rows[0]});
 const ir=await query(`
 INSERT INTO public.company_module_settings(company_id,module_key,enabled,configuration)
 VALUES($1,$2,$3,$4) RETURNING *
 `,[req.companyAuth.company_id,req.params.moduleKey,p.data.enabled,p.data.configuration?JSON.stringify(p.data.configuration):{}]);
 res.status(201).json({item:ir.rows[0]});
});

router.use(createCompanyBackupsRouter({pool,permission}));

router.get('/subscription',permission('subscription.read'),async(req,res)=>{
 const r=await query(`
 SELECT subscription_plan,subscription_start_date,subscription_expiry_date,subscription_status
 FROM public.companies WHERE id=$1
 `,[req.companyAuth.company_id]);
 if(!r.rowCount)return res.status(404).json({error:'Company not found.'});res.json({subscription:r.rows[0]});
});

router.get('/system-information',permission('system.read'),async(req,res)=>{
 let database='CONNECTED';
 try{await query('SELECT 1');}catch{database='DISCONNECTED';}
 const [company,employees,memberships,branches,departments,roles,withAccounts]=await Promise.all([
  query(`SELECT id,company_code,company_name,business_type,status,registration_number,tin_number,country,subscription_plan,subscription_status,subscription_start_date,subscription_expiry_date,created_at FROM public.companies WHERE id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int total,COUNT(*) FILTER (WHERE status='ACTIVE')::int active,COUNT(*) FILTER (WHERE status<> 'ACTIVE')::int inactive FROM public.erp_parties WHERE company_id=$1 AND party_type='EMPLOYEE'`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int total,COUNT(*) FILTER (WHERE status='ACTIVE')::int active,COUNT(*) FILTER (WHERE status<> 'ACTIVE')::int inactive FROM public.company_memberships WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int total FROM public.branches WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int total FROM public.departments WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`SELECT COUNT(*)::int total FROM public.roles WHERE company_id=$1`,[req.companyAuth.company_id]),
  query(`
   SELECT COUNT(DISTINCT CASE WHEN ep.code IS NOT NULL AND m.employee_code=ep.code THEN ep.id END)::int with_accounts
   FROM public.erp_parties ep
   LEFT JOIN public.company_memberships m ON m.company_id=ep.company_id AND m.employee_code=ep.code
   WHERE ep.company_id=$1 AND ep.party_type='EMPLOYEE'
  `,[req.companyAuth.company_id])
 ]);
 const employee=employees.rows[0];
 const membership=memberships.rows[0];
 const total=employee.total||0;
 const withAccount=withAccounts.rows[0].with_accounts||0;
 res.json({
  application:{name:process.env.APP_NAME||'NEXORA ERP',version:process.env.npm_package_version||process.env.APP_VERSION||'1.0.0',environment:process.env.NODE_ENV||'development',frontendUrl:process.env.FRONTEND_ORIGIN||null,nodeVersion:process.version},
  health:{api:'AVAILABLE',database,auth:database==='CONNECTED'?'AVAILABLE':'UNAVAILABLE',checkedAt:new Date().toISOString()},
  company:company.rows[0]||null,
  employees:{total,active:employee.active||0,inactive:employee.inactive||0,withLoginAccounts:withAccount,withoutLoginAccounts:Math.max(0,total-withAccount)},
  memberships:{total:membership.total||0,active:membership.active||0,inactive:membership.inactive||0},
  organization:{branches:branches.rows[0].total,departments:departments.rows[0].total,roles:roles.rows[0].total}
 });
});

export default router;
