import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { changePassword } from '../services/authApi';

const initialForm = { currentPassword: '', newPassword: '', confirmPassword: '' };

function passwordRequirements(value) {
  return [
    ['12 characters minimum', value.length >= 12],
    ['Uppercase and lowercase letters', /[A-Z]/.test(value) && /[a-z]/.test(value)],
    ['At least one number', /\d/.test(value)],
    ['At least one symbol', /[^A-Za-z0-9]/.test(value)]
  ];
}

export default function Security({ session }) {
  const [form, setForm] = useState(initialForm);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('error');
  const [busy, setBusy] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const invalid = passwordRequirements(form.newPassword).some(([, valid]) => !valid);
    if (invalid) {
      setMessage('Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol.');
      setBusy(false);
      return;
    }
    if (form.newPassword !== form.confirmPassword) {
      setMessage('New password and confirmation do not match.');
      setBusy(false);
      return;
    }
    try {
      await changePassword({ ...form, revokeOtherSessions: true });
      setForm(initialForm);
      setMessageType('success');
      setMessage('Password updated. Other active sessions have been signed out.');
    } catch (error) {
      setMessageType('error');
      setMessage(error.message || 'Password could not be changed.');
    } finally {
      setBusy(false);
    }
  };

  return <div>
    <div className="page-heading"><div><p>Account</p><h1>Change Password</h1></div></div>
    <section className="panel security-panel">
      <div className="security-user">
        <div className="avatar large-avatar">{session.employeeName?.[0]}</div>
        <div><b>{session.employeeName}</b><small>{session.username}</small></div>
      </div>
      <p className="settings-help">Your password is checked against recent password history. Changing it signs out your other active sessions.</p>
      {message && <div className={`${messageType}-banner`} role={messageType === 'error' ? 'alert' : 'status'}>{message}</div>}
      <form className="form-grid" onSubmit={submit}>
        <label>Current password
          <input type="password" autoComplete="current-password" required value={form.currentPassword}
            onChange={event => setForm(current => ({ ...current, currentPassword: event.target.value }))} disabled={busy} />
        </label>
        <label>New password
          <div className="password-row">
            <input type={showPasswords ? 'text' : 'password'} autoComplete="new-password" required minLength="12" maxLength="128"
              value={form.newPassword} onChange={event => setForm(current => ({ ...current, newPassword: event.target.value }))} disabled={busy} />
            <button type="button" aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
              onClick={() => setShowPasswords(value => !value)} disabled={busy}>
              {showPasswords ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
        </label>
        <label>Confirm new password
          <input type={showPasswords ? 'text' : 'password'} autoComplete="new-password" required minLength="12" maxLength="128"
            value={form.confirmPassword} onChange={event => setForm(current => ({ ...current, confirmPassword: event.target.value }))} disabled={busy} />
        </label>
        <div className="password-recovery-strength" aria-live="polite">
          {passwordRequirements(form.newPassword).map(([label, passed]) => <span className={passed ? 'is-valid' : ''} key={label}>{label}</span>)}
        </div>
        <div className="form-actions"><button className="primary" disabled={busy}>{busy ? 'Updating...' : 'Change Password'}</button></div>
      </form>
    </section>
  </div>;
}
