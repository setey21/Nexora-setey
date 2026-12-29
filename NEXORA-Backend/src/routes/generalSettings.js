import crypto from 'node:crypto';
import { Router } from 'express';
import { pool, query } from '../config/db.js';
import { companyAccessFailure, touchCompanySession } from '../services/companyAccess.js';

const router = Router();
const companyCookie = () => process.env.COMPANY_SESSION_COOKIE || 'nexora_company_sid';
const tokenHash = token => crypto.createHash('sha256').update(token).digest('hex');

async function companySession(req, res, next) {
  const raw = req.cookies?.[companyCookie()];
  if (!raw) return res.status(401).json({ error: 'Company authentication required.' });
  const result = await query(`
    SELECT s.id session_id,s.company_id,s.membership_id,m.user_id,m.status membership_status,
           c.status company_status,c.subscription_status,c.subscription_start_date,c.subscription_expiry_date,
           c.company_code,c.company_name,c.metadata,
           u.full_name,u.username,u.email
    FROM public.user_sessions s
    JOIN public.company_memberships m ON m.id=s.membership_id
    JOIN public.users u ON u.id=m.user_id
    JOIN public.companies c ON c.id=s.company_id
    WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>NOW()
  `, [tokenHash(raw)]);
  if (!result.rowCount) return res.status(401).json({ error: 'Session is invalid or expired.' });
  const row = result.rows[0];
  const accessFailure = companyAccessFailure({
    status: row.company_status,
    subscription_status: row.subscription_status,
    subscription_start_date: row.subscription_start_date,
    subscription_expiry_date: row.subscription_expiry_date
  });
  if (accessFailure) return res.status(403).json(accessFailure);
  if (row.membership_status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Company membership is inactive.', code: 'COMPANY_MEMBERSHIP_INACTIVE' });
  }
  await touchCompanySession(row.session_id);
  req.companyAuth = row;
  next();
}

async function hasGeneralPermission(req, code) {
  const aliases = code === 'settings.general.view'
    ? ['settings.general.view', 'general.read']
    : ['settings.general.update', 'general.update'];
  const result = await query(`
    SELECT 1
    FROM public.membership_roles mr
    JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
    JOIN public.permissions p ON p.id=rp.permission_id
    WHERE mr.company_id=$1 AND mr.membership_id=$2 AND p.permission_key=ANY($3)
    LIMIT 1
  `, [req.companyAuth.company_id, req.companyAuth.membership_id, aliases]);
  return Boolean(result.rowCount);
}

async function hasPermission(req, aliases) {
  const result = await query(`
    SELECT 1
    FROM public.membership_roles mr
    JOIN public.role_permissions rp ON rp.company_id=mr.company_id AND rp.role_id=mr.role_id
    JOIN public.permissions p ON p.id=rp.permission_id
    WHERE mr.company_id=$1 AND mr.membership_id=$2 AND p.permission_key=ANY($3)
    LIMIT 1
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,aliases]);
  return Boolean(result.rowCount);
}

async function loadGeneralSettings(companyId) {
  await query(`INSERT INTO public.company_general_settings(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [companyId]);
  await query(`INSERT INTO public.company_preferences(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [companyId]);
  const [company, general, preferences, branches] = await Promise.all([
    query(`SELECT id,company_code,company_name,legal_name,registration_number,tin_number,business_type,industry,email,phone,website,country,region,city,address,logo_url,status FROM public.companies WHERE id=$1`, [companyId]),
    query(`SELECT display_name,legal_name,support_email,support_phone,website,logo_url,date_format,time_format,timezone FROM public.company_general_settings WHERE company_id=$1 LIMIT 1`, [companyId]),
    query(`SELECT default_language,default_currency,decimal_places,thousand_separator,decimal_separator,fiscal_year_start_month,negative_stock_allowed,default_branch_id FROM public.company_preferences WHERE company_id=$1 LIMIT 1`, [companyId]),
    query(`SELECT id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office,status FROM public.branches WHERE company_id=$1 AND status='ACTIVE' ORDER BY is_head_office DESC,branch_name ASC`, [companyId])
  ]);
  const preference = preferences.rows[0] || {};
  return {
    company: company.rows[0] || {},
    generalSettings: general.rows[0] || {},
    preferences: preference,
    branches: branches.rows,
    defaultBranch: preference.default_branch_id
      ? branches.rows.find(branch => branch.id === preference.default_branch_id) || null
      : null
  };
}

router.use(companySession);

router.get('/general', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.view')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  res.json({ success: true, data: await loadGeneralSettings(req.companyAuth.company_id) });
});

router.get('/general/branches', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.view')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  const branches = await query(`SELECT id,branch_code,branch_name,email,phone,country,region,city,address,is_head_office,status FROM public.branches WHERE company_id=$1 AND status='ACTIVE' ORDER BY is_head_office DESC,branch_name ASC`, [req.companyAuth.company_id]);
  res.json({ success: true, data: { branches: branches.rows } });
});

router.patch('/general', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.update')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  const body = req.body || {};
  const allowed = new Set(['companyName','legalName','registrationNumber','tinNumber','businessType','industry','email','phone','website','logoUrl','country','region','city','address','displayName','supportEmail','supportPhone','dateFormat','timeFormat','timezone','defaultLanguage','defaultCurrency','decimalPlaces','thousandSeparator','decimalSeparator','fiscalYearStartMonth','negativeStockAllowed','defaultBranchId']);
  const unknown = Object.keys(body).filter(key => !allowed.has(key));
  if (unknown.length) return res.status(400).json({ error: `Unknown or unauthorized fields: ${unknown.join(', ')}` });
  if (body.companyName !== undefined && !String(body.companyName || '').trim()) return res.status(400).json({ error: 'Company name is required.' });
  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) return res.status(400).json({ error: 'Email is invalid.' });
  if (body.supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.supportEmail)) return res.status(400).json({ error: 'Support email is invalid.' });
  if (body.website) {
    try { const url = new URL(body.website); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); }
    catch { return res.status(400).json({ error: 'Website must be a valid HTTP or HTTPS URL.' }); }
  }
  if (body.logoUrl) {
    try { const url = new URL(body.logoUrl); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); }
    catch { return res.status(400).json({ error: 'Logo URL must be a valid HTTP or HTTPS URL.' }); }
  }
  if (body.dateFormat !== undefined && !['YYYY-MM-DD','DD/MM/YYYY','MM/DD/YYYY'].includes(body.dateFormat)) return res.status(400).json({ error: 'Unsupported date format.' });
  if (body.timeFormat !== undefined && !['24H','12H'].includes(body.timeFormat)) return res.status(400).json({ error: 'Unsupported time format.' });
  if (body.timezone !== undefined) {
    try { Intl.DateTimeFormat(undefined,{timeZone:body.timezone}); } catch { return res.status(400).json({ error:'Timezone must be a valid IANA timezone.'}); }
  }
  if (body.defaultLanguage !== undefined && !['en','am'].includes(body.defaultLanguage)) return res.status(400).json({ error:'Unsupported language.'});
  if (body.defaultCurrency !== undefined && !/^[A-Z]{3}$/.test(body.defaultCurrency)) return res.status(400).json({ error:'Currency must be a 3-letter uppercase code.'});
  if (body.decimalPlaces !== undefined && (!Number.isInteger(Number(body.decimalPlaces)) || Number(body.decimalPlaces) < 0 || Number(body.decimalPlaces) > 6)) return res.status(400).json({ error: 'Decimal places must be between 0 and 6.' });
  if (body.fiscalYearStartMonth !== undefined && (!Number.isInteger(Number(body.fiscalYearStartMonth)) || Number(body.fiscalYearStartMonth) < 1 || Number(body.fiscalYearStartMonth) > 12)) return res.status(400).json({ error: 'Fiscal year start month must be between 1 and 12.' });
  if (body.thousandSeparator !== undefined && body.decimalSeparator !== undefined && body.thousandSeparator === body.decimalSeparator) return res.status(400).json({ error: 'Thousand and decimal separators must differ.' });
  if (body.defaultBranchId) {
    const branch = await query(`SELECT id FROM public.branches WHERE id=$1 AND company_id=$2 AND status='ACTIVE'`, [body.defaultBranchId, req.companyAuth.company_id]);
    if (!branch.rowCount) return res.status(400).json({ error: 'Default branch does not belong to this company or is inactive.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`UPDATE public.companies SET company_name=COALESCE($2,company_name),legal_name=COALESCE($3,legal_name),registration_number=COALESCE($4,registration_number),tin_number=COALESCE($5,tin_number),business_type=COALESCE($6,business_type),industry=COALESCE($7,industry),email=COALESCE($8,email),phone=COALESCE($9,phone),website=COALESCE($10,website),logo_url=COALESCE($11,logo_url),country=COALESCE($12,country),region=COALESCE($13,region),city=COALESCE($14,city),address=COALESCE($15,address),updated_at=NOW() WHERE id=$1`,
      [req.companyAuth.company_id, body.companyName ?? null, body.legalName ?? null, body.registrationNumber ?? null, body.tinNumber ?? null, body.businessType ?? null, body.industry ?? null, body.email ?? null, body.phone ?? null, body.website ?? null, body.logoUrl ?? null, body.country ?? null, body.region ?? null, body.city ?? null, body.address ?? null]);
    await client.query(`INSERT INTO public.company_general_settings(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [req.companyAuth.company_id]);
    await client.query(`UPDATE public.company_general_settings SET display_name=COALESCE($2,display_name),legal_name=COALESCE($3,legal_name),support_email=COALESCE($4,support_email),support_phone=COALESCE($5,support_phone),website=COALESCE($6,website),logo_url=COALESCE($7,logo_url),date_format=COALESCE($8,date_format),time_format=COALESCE($9,time_format),timezone=COALESCE($10,timezone),updated_at=NOW() WHERE company_id=$1`,
      [req.companyAuth.company_id, body.displayName ?? null, body.legalName ?? null, body.supportEmail ?? null, body.supportPhone ?? null, body.website ?? null, body.logoUrl ?? null, body.dateFormat ?? null, body.timeFormat ?? null, body.timezone ?? null]);
    await client.query(`INSERT INTO public.company_preferences(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [req.companyAuth.company_id]);
    await client.query(`UPDATE public.company_preferences SET default_language=COALESCE($2,default_language),default_currency=COALESCE($3,default_currency),decimal_places=COALESCE($4,decimal_places),thousand_separator=COALESCE($5,thousand_separator),decimal_separator=COALESCE($6,decimal_separator),fiscal_year_start_month=COALESCE($7,fiscal_year_start_month),negative_stock_allowed=COALESCE($8,negative_stock_allowed),default_branch_id=CASE WHEN $10 THEN $9 ELSE default_branch_id END,updated_at=NOW() WHERE company_id=$1`,
      [req.companyAuth.company_id, body.defaultLanguage ?? null, body.defaultCurrency ?? null, body.decimalPlaces !== undefined ? Number(body.decimalPlaces) : null, body.thousandSeparator ?? null, body.decimalSeparator ?? null, body.fiscalYearStartMonth !== undefined ? Number(body.fiscalYearStartMonth) : null, body.negativeStockAllowed ?? null, body.defaultBranchId || null, body.defaultBranchId !== undefined]);
    await client.query(`INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values) VALUES($1,$2,'GENERAL_SETTINGS_UPDATED','general','company',$1,'General settings updated',$3::jsonb)`,
      [req.companyAuth.company_id, req.companyAuth.membership_id, JSON.stringify(body)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  res.json({ success: true, data: await loadGeneralSettings(req.companyAuth.company_id) });
});

router.post('/general/logo', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.update')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({ error: 'Cloudinary logo storage is not configured on the server.' });
  }

  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl);
  if (!match) return res.status(400).json({ error: 'Logo must be a PNG, JPEG, or WebP data URL.' });
  const decodedSize = Buffer.from(match[2], 'base64').length;
  if (!decodedSize || decodedSize > 512 * 1024) {
    return res.status(400).json({ error: 'Logo images must be 512 KB or smaller.' });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `company-${String(req.companyAuth.company_id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const folder = 'nexora/company-logos';
  const signatureSource = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}`;
  const signature = crypto.createHash('sha1').update(signatureSource + apiSecret).digest('hex');
  const form = new FormData();
  form.append('file', dataUrl);
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', folder);
  form.append('public_id', publicId);
  form.append('overwrite', 'true');
  form.append('signature', signature);

  let upload;
  try {
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: form
    });
    upload = await response.json();
    if (!response.ok || !upload.secure_url) {
      throw new Error(upload.error?.message || 'Cloudinary rejected the logo upload.');
    }
  } catch (error) {
    return res.status(502).json({ error: error.message || 'Logo upload failed.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      UPDATE public.companies SET logo_url=$2, updated_at=NOW()
      WHERE id=$1
    `, [req.companyAuth.company_id, upload.secure_url]);
    await client.query(`
      INSERT INTO public.company_general_settings(company_id) VALUES($1)
      ON CONFLICT (company_id) DO NOTHING
    `, [req.companyAuth.company_id]);
    await client.query(`
      UPDATE public.company_general_settings SET logo_url=$2, updated_at=NOW()
      WHERE company_id=$1
    `, [req.companyAuth.company_id, upload.secure_url]);
    await client.query(`
      INSERT INTO public.company_audit_logs(
        company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values
      ) VALUES($1,$2,'COMPANY_LOGO_UPLOADED','general','company',$1,'Company logo uploaded to Cloudinary',$3::jsonb)
    `, [req.companyAuth.company_id, req.companyAuth.membership_id, JSON.stringify({
      logoUrl: upload.secure_url,
      cloudinaryPublicId: upload.public_id
    })]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  res.json({
    success: true,
    data: {
      logoUrl: upload.secure_url,
      publicId: upload.public_id
    }
  });
});

router.get('/security', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.view')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  await query(`INSERT INTO public.company_security_policies(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [req.companyAuth.company_id]);
  const result = await query(`SELECT minimum_password_length,require_uppercase,require_lowercase,require_number,require_special_character,session_timeout_minutes,max_failed_login_attempts,lockout_duration_minutes,mfa_required FROM public.company_security_policies WHERE company_id=$1 LIMIT 1`, [req.companyAuth.company_id]);
  res.json({ success: true, data: { policy: result.rows[0] || null } });
});

router.patch('/security', async (req, res) => {
  if (!await hasGeneralPermission(req, 'settings.general.update')) {
    return res.status(403).json({ error: 'Permission denied.', code: 'PERMISSION_DENIED' });
  }
  const body = req.body || {};
  const allowed = new Set(['minimumPasswordLength','requireUppercase','requireLowercase','requireNumber','requireSpecialCharacter','sessionTimeoutMinutes','maxFailedLoginAttempts','lockoutDurationMinutes','mfaRequired']);
  const unknown = Object.keys(body).filter(key => !allowed.has(key));
  if (unknown.length) return res.status(400).json({ error: `Unknown or unauthorized fields: ${unknown.join(', ')}` });
  for (const key of ['requireUppercase','requireLowercase','requireNumber','requireSpecialCharacter','mfaRequired']) {
    if (body[key] !== undefined && typeof body[key] !== 'boolean') {
      return res.status(400).json({ error: `${key} must be a boolean.` });
    }
  }
  if (body.minimumPasswordLength !== undefined && (!Number.isInteger(Number(body.minimumPasswordLength)) || Number(body.minimumPasswordLength) < 8 || Number(body.minimumPasswordLength) > 64)) {
    return res.status(400).json({ error: 'Minimum password length must be between 8 and 64.' });
  }
  if (body.sessionTimeoutMinutes !== undefined && (!Number.isInteger(Number(body.sessionTimeoutMinutes)) || Number(body.sessionTimeoutMinutes) < 5 || Number(body.sessionTimeoutMinutes) > 10080)) {
    return res.status(400).json({ error: 'Session timeout must be between 5 and 10080 minutes.' });
  }
  if (body.maxFailedLoginAttempts !== undefined && (!Number.isInteger(Number(body.maxFailedLoginAttempts)) || Number(body.maxFailedLoginAttempts) < 1 || Number(body.maxFailedLoginAttempts) > 100)) {
    return res.status(400).json({ error: 'Maximum failed login attempts must be between 1 and 100.' });
  }
  if (body.lockoutDurationMinutes !== undefined && (!Number.isInteger(Number(body.lockoutDurationMinutes)) || Number(body.lockoutDurationMinutes) < 1 || Number(body.lockoutDurationMinutes) > 10080)) {
    return res.status(400).json({ error: 'Lockout duration must be between 1 and 10080 minutes.' });
  }
  await query(`INSERT INTO public.company_security_policies(company_id) VALUES($1) ON CONFLICT (company_id) DO NOTHING`, [req.companyAuth.company_id]);
  await query(`UPDATE public.company_security_policies SET minimum_password_length=COALESCE($2,minimum_password_length),require_uppercase=COALESCE($3,require_uppercase),require_lowercase=COALESCE($4,require_lowercase),require_number=COALESCE($5,require_number),require_special_character=COALESCE($6,require_special_character),session_timeout_minutes=COALESCE($7,session_timeout_minutes),max_failed_login_attempts=COALESCE($8,max_failed_login_attempts),lockout_duration_minutes=COALESCE($9,lockout_duration_minutes),mfa_required=COALESCE($10,mfa_required),updated_at=NOW() WHERE company_id=$1`,
    [req.companyAuth.company_id, body.minimumPasswordLength ?? null, body.requireUppercase ?? null, body.requireLowercase ?? null, body.requireNumber ?? null, body.requireSpecialCharacter ?? null, body.sessionTimeoutMinutes ?? null, body.maxFailedLoginAttempts ?? null, body.lockoutDurationMinutes ?? null, body.mfaRequired ?? null]);
  await query(`
    INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,description,new_values)
    VALUES($1,$2,'SECURITY_POLICY_UPDATED','security','company_security_policies','Company security password policy updated',$3::jsonb)
  `,[req.companyAuth.company_id,req.companyAuth.membership_id,JSON.stringify(body)]);
  const result = await query(`SELECT minimum_password_length,require_uppercase,require_lowercase,require_number,require_special_character,session_timeout_minutes,max_failed_login_attempts,lockout_duration_minutes,mfa_required FROM public.company_security_policies WHERE company_id=$1 LIMIT 1`, [req.companyAuth.company_id]);
  res.json({ success: true, data: { policy: result.rows[0] } });
});

router.get('/preferences', async (req,res)=>{
  if(!await hasPermission(req,['settings.company-preferences.view','preferences.read'])) {
    return res.status(403).json({error:'Permission denied.',code:'PERMISSION_DENIED'});
  }
  const [company,modulesRow,modules]=await Promise.all([
    query(`SELECT business_type FROM public.companies WHERE id=$1`,[req.companyAuth.company_id]),
    query(`SELECT configuration FROM public.company_module_settings WHERE company_id=$1 AND module_key='company_preferences' LIMIT 1`,[req.companyAuth.company_id]),
    query(`SELECT module_key,enabled,configuration FROM public.company_module_settings WHERE company_id=$1 ORDER BY module_key`,[req.companyAuth.company_id])
  ]);
  let metadata={businessTypes:[],customBusinessType:'',calendarMode:'both'};
  if(modulesRow.rows[0]?.configuration)metadata={...metadata,...modulesRow.rows[0].configuration};
  const moduleStates=Object.fromEntries(modules.rows.filter(row=>row.module_key!=='company_preferences').map(row=>[row.module_key,row.enabled]));
  res.json({success:true,data:{
    businessTypes:metadata.businessTypes||[],
    customBusinessType:metadata.customBusinessType||'',
    calendarMode:metadata.calendarMode||'both',
    companyBusinessType:company.rows[0]?.business_type||'',
    modules:moduleStates
  }});
});

router.patch('/preferences', async (req,res)=>{
  if(!await hasPermission(req,['settings.company-preferences.update','preferences.update'])) {
    return res.status(403).json({error:'Permission denied.',code:'PERMISSION_DENIED'});
  }
  const body=req.body||{};
  const allowed=new Set(['businessTypes','customBusinessType','calendarMode','modules']);
  const unknown=Object.keys(body).filter(key=>!allowed.has(key));
  if(unknown.length)return res.status(400).json({error:`Unknown or unauthorized fields: ${unknown.join(', ')}`});
  if(!['both','gc','ec'].includes(body.calendarMode||'both'))return res.status(400).json({error:'Invalid calendar mode.'});
  if(!Array.isArray(body.businessTypes)||!body.modules||typeof body.modules!=='object')return res.status(400).json({error:'Invalid preferences payload.'});
  const metadata={businessTypes:body.businessTypes,customBusinessType:body.customBusinessType||'',calendarMode:body.calendarMode||'both'};
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    await client.query(`INSERT INTO public.company_module_settings(company_id,module_key,enabled,configuration) VALUES($1,'company_preferences',true,$2::jsonb) ON CONFLICT (company_id,module_key) DO UPDATE SET configuration=EXCLUDED.configuration,enabled=true,updated_at=NOW()`,[req.companyAuth.company_id,JSON.stringify(metadata)]);
    for(const [moduleKey,enabled] of Object.entries(body.modules)){
      await client.query(`INSERT INTO public.company_module_settings(company_id,module_key,enabled,configuration) VALUES($1,$2,$3,'{}') ON CONFLICT (company_id,module_key) DO UPDATE SET enabled=EXCLUDED.enabled,updated_at=NOW()`,[req.companyAuth.company_id,moduleKey,Boolean(enabled)]);
    }
    const primaryType=body.businessTypes[0]||null;
    if(primaryType)await client.query(`UPDATE public.companies SET business_type=$2,updated_at=NOW() WHERE id=$1`,[req.companyAuth.company_id,primaryType]);
    await client.query(`INSERT INTO public.company_audit_logs(company_id,membership_id,action_key,module_key,entity_type,entity_id,description,new_values) VALUES($1,$2,'COMPANY_PREFERENCES_UPDATED','preferences','company',$1,'Company preferences updated',$3::jsonb)`,[req.companyAuth.company_id,req.companyAuth.membership_id,JSON.stringify(body)]);
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  res.json({success:true,data:{...metadata,modules:body.modules}});
});

export default router;
