import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  requestPasswordReset, resetPassword, resendPasswordResetOtp, verifyPasswordResetOtp
} from '../services/authApi';
import AppFooter from '../components/AppFooter';

const initialForm = { accountType: 'COMPANY_USER', companyCode: '', identifier: '' };

function passwordChecks(value) {
  return [
    ['12 characters minimum', value.length >= 12],
    ['Uppercase and lowercase letters', /[A-Z]/.test(value) && /[a-z]/.test(value)],
    ['At least one number', /\d/.test(value)],
    ['At least one symbol', /[^A-Za-z0-9]/.test(value)]
  ];
}

export default function PasswordRecovery() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState(() => ({
    ...initialForm,
    accountType: searchParams.get('accountType') === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'COMPANY_USER',
    companyCode: searchParams.get('companyCode') || ''
  }));
  const [step, setStep] = useState('request');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeRemaining, setCodeRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const token = searchParams.get('token');
    if (form.accountType === 'SUPER_ADMIN' && token) {
      setResetToken(token);
      setStep('reset');
    }
  }, [searchParams, form.accountType]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setTimeout(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (codeRemaining <= 0) return undefined;
    const timer = window.setTimeout(() => setCodeRemaining(value => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [codeRemaining]);

  const payload = {
    accountType: form.accountType,
    ...(form.accountType === 'COMPANY_USER' ? { companyCode: form.companyCode.trim().toUpperCase() } : {}),
    identifier: form.identifier.trim()
  };

  const startRecovery = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await requestPasswordReset(payload);
      if (form.accountType === 'SUPER_ADMIN') {
        setNotice('If an eligible Super Admin account matches, a secure reset link has been sent to its registered email.');
        return;
      }
      setStep('otp');
      setCooldown(result.cooldownSeconds || 60);
      setCodeRemaining((result.expiresInMinutes || 10) * 60);
      setNotice('If an eligible account matches those details, a verification code has been sent to its registered email.');
    } catch (requestError) {
      setError(requestError.message || 'Password recovery could not be started.');
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await resendPasswordResetOtp(payload);
      setCooldown(result.cooldownSeconds || 60);
      setCodeRemaining((result.expiresInMinutes || 10) * 60);
      setNotice('If an eligible account matches those details, a new verification code has been sent.');
    } catch (requestError) {
      setError(requestError.message || 'A new code could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await verifyPasswordResetOtp({ ...payload, otp });
      setResetToken(result.resetToken);
      setStep('reset');
      setNotice('');
    } catch (verifyError) {
      setError(verifyError.message || 'The verification code could not be confirmed.');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const failures = passwordChecks(newPassword).filter(([, valid]) => !valid);
    if (failures.length) {
      setBusy(false);
      setError('Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setBusy(false);
      setError('New password and confirmation do not match.');
      return;
    }
    try {
      await resetPassword({ accountType: form.accountType, resetToken, newPassword, confirmPassword });
      navigate(form.accountType === 'SUPER_ADMIN' ? '/super-admin/login' : '/login', {
        replace: true,
        state: { passwordResetMessage: 'Password reset successfully. Sign in with your new password.' }
      });
    } catch (resetError) {
      setError(resetError.message || 'The password could not be reset.');
    } finally {
      setBusy(false);
    }
  };

  const backToLogin = form.accountType === 'SUPER_ADMIN' ? '/super-admin/login' : '/login';

  return <div className="login-page password-recovery-page">
    <section className="login-brand-panel">
      <div className="login-full-brand">
        <span className="brand-mark full-brand-mark" aria-hidden="true">N</span>
        <div><h1>NEXORA</h1><p>SMART BUSINESS & INVENTORY MANAGEMENT</p></div>
      </div>
      <div className="login-company">
        <span>ACCOUNT SECURITY</span>
        <h2>Secure password recovery</h2>
        <p>Verify your identity using the code sent to your registered email.</p>
      </div>
    </section>

    <section className="login-card password-recovery-card" aria-labelledby="recovery-title">
      <div className="login-form-heading">
        <span><ShieldCheck size={15} aria-hidden="true" /> NEXORA SECURITY</span>
        <h2 id="recovery-title">{step === 'request' ? 'Forgot password?' : step === 'otp' ? 'Verify your email' : 'Create a new password'}</h2>
        <p>{step === 'request'
          ? 'We’ll send a one-time verification code to your registered email.'
          : step === 'otp' ? 'Enter the six-digit code from your recovery email.'
            : 'Choose a strong password that you have not used recently.'}</p>
      </div>

      {notice && <div className="success-banner" role="status">{notice}</div>}
      {error && <div className="error-banner" role="alert">{error}</div>}

      {step === 'request' && <form className="password-recovery-form" onSubmit={startRecovery}>
        <label>Account type
          <select value={form.accountType} onChange={event => setForm(current => ({
            ...current,
            accountType: event.target.value,
            companyCode: event.target.value === 'COMPANY_USER' ? current.companyCode : ''
          }))}>
            <option value="COMPANY_USER">Company account</option>
            <option value="SUPER_ADMIN">Super Admin account</option>
          </select>
        </label>
        {form.accountType === 'COMPANY_USER' && <label>Company Verification Code (CVC)
          <input required value={form.companyCode} onChange={event => setForm(current => ({ ...current, companyCode: event.target.value.toUpperCase() }))} placeholder="NXR-XXXX-XXXX-C001" autoComplete="organization" />
        </label>}
        <label>Registered email or username
          <input required value={form.identifier} onChange={event => setForm(current => ({ ...current, identifier: event.target.value }))} autoComplete="username" />
        </label>
        <button className="primary login-button" type="submit" disabled={busy}>
          {busy ? 'Sending...' : 'Send verification code'}
        </button>
      </form>}

      {step === 'otp' && <form className="password-recovery-form" onSubmit={verifyCode}>
        <p className="password-recovery-countdown" role="status">
          {codeRemaining > 0
            ? `Code expires in ${Math.floor(codeRemaining / 60)}:${String(codeRemaining % 60).padStart(2, '0')}.`
            : 'This code has expired. Request a new one to continue.'}
        </p>
        <label>Six-digit verification code
          <input className="password-recovery-otp" inputMode="numeric" autoComplete="one-time-code"
            pattern="[0-9]{6}" maxLength="6" required value={otp}
            onChange={event => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} />
        </label>
        <button className="primary login-button" type="submit" disabled={busy || otp.length !== 6 || codeRemaining <= 0}>
          {busy ? 'Verifying...' : 'Verify code'}
        </button>
        <button className="password-recovery-resend" type="button" onClick={resendCode} disabled={busy || cooldown > 0}>
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend verification code'}
        </button>
        <button className="password-recovery-back" type="button" onClick={() => { setStep('request'); setOtp(''); setError(''); }}>
          <ArrowLeft size={15} aria-hidden="true" /> Change account details
        </button>
      </form>}

      {step === 'reset' && <form className="password-recovery-form" onSubmit={submitReset}>
        <label>New password
          <div className="password-row">
            <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
              minLength="12" maxLength="128" value={newPassword}
              onChange={event => setNewPassword(event.target.value)} />
            <button type="button" onClick={() => setShowPassword(value => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
        </label>
        <div className="password-recovery-strength" aria-live="polite">
          {passwordChecks(newPassword).map(([label, passed]) => <span className={passed ? 'is-valid' : ''} key={label}>
            <KeyRound size={13} aria-hidden="true" /> {label}
          </span>)}
        </div>
        <label>Confirm new password
          <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" required
            minLength="12" maxLength="128" value={confirmPassword}
            onChange={event => setConfirmPassword(event.target.value)} />
        </label>
        <button className="primary login-button" type="submit" disabled={busy}>
          {busy ? 'Updating...' : 'Reset password'}
        </button>
      </form>}

      <Link className="password-recovery-login-link" to={backToLogin}>
        {step === 'request' ? 'Back to sign in' : 'Return to sign in'}
      </Link>
    </section>
    <AppFooter className="login-copyright" />
  </div>;
}
