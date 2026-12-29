import React, { useState } from 'react';
import { Keyboard } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import {
  getCompanyByVerificationCode, getData, getPasswordPolicy, initializeTenantRegistry, validatePassword
} from '../services/storage';
import { companyLogin } from '../services/authApi';
import AppFooter from '../components/AppFooter';

export default function Login({ onLogin, authError = '', onClearAuthError = () => {} }) {
  const location = useLocation();
  const [firstRun, setFirstRun] = useState(false);
  const [username, setUsername] = useState('SYSTEM ADMIN');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [shift, setShift] = useState(false);
  const [activeField, setActiveField] = useState('username');
  const [error, setError] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [identifiedCompany, setIdentifiedCompany] = useState(() => {
    const companies = initializeTenantRegistry();
    const lastCompanyId = localStorage.getItem('nexora_last_company_id');
    return companies.find(company => company.id === lastCompanyId) || null;
  });
  const passwordPolicy = getPasswordPolicy(getData().settings);

  const submit = async e => {
    e.preventDefault();
    setError('');
    onClearAuthError();
    const normalizedCompanyId = String(companyId).trim().toUpperCase();
    if (!normalizedCompanyId) { setError('Enter a Company Verification Code (CVC).'); return; }
    if (firstRun) {
      const accountName = username.trim();
      if (!accountName) { setError('Enter an administrator username.'); return; }
      const passwordError = validatePassword(password, passwordPolicy);
      if (passwordError) { setError(passwordError); return; }
      if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
      setError('Initial account creation must be completed by the backend administrator.');
      return;
    }
    try {
      const session = await companyLogin({ companyCode: normalizedCompanyId, username, password });
      onLogin(session);
    } catch (loginError) {
      setError(loginError.message || 'Login failed.');
    }
  };

  const updateActiveField = update => {
    if (activeField === 'username') setUsername(update);
    else if (activeField === 'confirmPassword') setConfirmPassword(update);
    else if (activeField === 'companyId') setCompanyId(update);
    else setPassword(update);
  };

  const typeKey = key => {
    if (key === 'BACKSPACE') updateActiveField(v => v.slice(0, -1));
    else if (key === 'SPACE') updateActiveField(v => v + ' ');
    else if (key === 'ENTER') submit({ preventDefault() {} });
    else { const value = shift ? key.toUpperCase() : key.toLower(); updateActiveField(v => v + value); setShift(false); }
  };

  const keys = ['qwertyuiop'.split(''), 'asdfghjkl'.split(''), 'zxcvbnm'.split(''), ['1','2','3','4','5','6','7','8','9','0']];
  const company = identifiedCompany
    ? { name: identifiedCompany.name }
    : { name: 'Company Login' };

  return (
    <div className="login-page">
      <section className="login-brand-panel">
        <div className="login-full-brand">
          {identifiedCompany?.logo
            ? <img className="full-brand-logo" src={identifiedCompany.logo} alt={`${identifiedCompany.name} logo`} />
            : <span className="brand-mark full-brand-mark">N</span>}
          <div><h1>NEXORA</h1><p>SMART BUSINESS & INVENTORY MANAGEMENT</p></div>
        </div>
        <div className="login-company">
          <span>WELCOME TO</span>
          <h2>{company.name}</h2>
        </div>
        <div className="login-brand-footer">Smarter operations. Clearer decisions.</div>
      </section>
      <form className="login-card" onSubmit={submit} autoComplete="off">
        {authError && <div className="error-banner" role="alert">{authError}</div>}
        {location.state?.passwordResetMessage && <div className="success-banner" role="status">{location.state.passwordResetMessage}</div>}
        <div className="login-form-heading"><span>{firstRun ? 'FIRST-TIME SETUP' : 'ACCOUNT ACCESS'}</span><h2>{firstRun ? 'Create administrator' : 'Welcome back'}</h2><p>{firstRun ? 'Set up the administrator account for this browser.' : 'Sign in to continue to your workspace.'}</p></div>
        <div className="login-avatar">{identifiedCompany?.logo
          ? <img src={identifiedCompany.logo} alt="" />
          : (identifiedCompany?.name?.[0] || 'A')}</div>
        {error && <div className="error-banner">{error}</div>}
        <label>Company Verification Code (CVC)
          <input className="login-credential-input" placeholder="NXR-XXXX-XXXX-C###" value={companyId} onFocus={() => setActiveField('companyId')} onChange={e => {
            const value = e.target.value.toUpperCase();
            setCompanyId(value);
            setIdentifiedCompany(getCompanyByVerificationCode(value));
            setError('');
          }} autoComplete="off" required />
        </label>
        <label>{firstRun ? 'Administrator username' : 'Username'}
          <input className="login-credential-input" placeholder="Enter username" value={username} onFocus={() => setActiveField('username')} onChange={e => { setUsername(e.target.value); setError(''); onClearAuthError(); }} autoComplete="off" />
        </label>
        <label>Password
          <div className="password-row"><input className="login-credential-input" type={showPassword ? 'text' : 'password'} placeholder="Enter password" value={password} onFocus={() => setActiveField('password')} onChange={e => { setPassword(e.target.value); setError(''); onClearAuthError(); }} autoComplete="new-password" minLength={firstRun ? passwordPolicy.minLength : undefined} required /><button type="button" onClick={() => setShowPassword(v => !v)}>{showPassword ? 'Hide' : 'Show'}</button></div>
        </label>
        {firstRun && <label>Confirm password
          <input type={showPassword ? 'text' : 'password'} value={confirmPassword} onFocus={() => setActiveField('confirmPassword')} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" minLength={passwordPolicy.minLength} required />
        </label>}
        <button className="primary login-button" type="submit">{firstRun ? 'Create administrator' : 'Login'}</button>
        <Link className="login-forgot-password" to={`/forgot-password?accountType=COMPANY_USER&companyCode=${encodeURIComponent(companyId)}`}>Forgot password?</Link>
      </form>
      <button className="keyboard-toggle" onClick={() => setKeyboard(v => !v)} aria-label="Open keyboard"><Keyboard className="keyboard-icon" aria-hidden="true" /></button>
      {keyboard && <div className="virtual-keyboard">
        <div className="keyboard-head"><b>On-screen keyboard</b><button onClick={() => setKeyboard(false)}>Close</button></div>
        {keys.map((row, i) => <div className="key-row" key={i}>{row.map(k => <button type="button" key={k} onClick={() => typeKey(k)}>{shift ? k.toUpperCase() : k}</button>)}</div>)}
        <div className="key-row"><button type="button" onClick={() => setShift(v => !v)}>Shift</button><button type="button" onClick={() => typeKey('SPACE')}>Space</button><button type="button" onClick={() => typeKey('BACKSPACE')}>Backspace</button><button type="button" onClick={() => typeKey('ENTER')}>Enter</button></div>
      </div>}
      <AppFooter className="login-copyright" />
    </div>
  );
}
