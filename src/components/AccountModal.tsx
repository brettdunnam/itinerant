import React, { useState } from 'react';
import { Copy, LogOut, Mail, RefreshCw, X } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import {
  getForwardingAddress,
  getSharedForwardingAddress,
  supabase,
  type UserProfile,
} from '../lib/supabase';

interface AccountModalProps {
  user: User | null;
  profile: UserProfile | null;
  syncing: boolean;
  onSyncNow: () => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  user,
  profile,
  syncing,
  onSyncNow,
  onToast,
  onClose,
}) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);

    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setBusy(false);
      if (error) {
        setErrorMsg(error.message);
      } else {
        onToast('Signed in — syncing trips');
        onClose();
      }
    } else {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
        },
      });
      setBusy(false);
      if (error) {
        setErrorMsg(error.message);
      } else if (data.session) {
        onToast('Account created — syncing trips');
        onClose();
      } else {
        setInfoMsg(
          'Check your email to confirm your account, then return here and sign in.'
        );
        setMode('signin');
      }
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    onToast('Signed out (local copy kept on device)');
    onClose();
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied`);
    } catch {
      window.prompt(`Copy ${label}:`, text);
    }
  };

  const personalAddress = profile
    ? getForwardingAddress(profile.inbound_token)
    : null;
  const sharedAddress = getSharedForwardingAddress();

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Cloud Sync and Email Forwarding"
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">
            {user ? 'Cloud Sync & Email' : 'Sign In to Sync'}
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="sheet-body">
          {user ? (
            <div className="form-stack" style={{ gap: 24 }}>
              <section className="form-stack" style={{ gap: 8 }}>
                <span className="field-label">Account</span>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{user.email}</div>
                    <div style={{ fontSize: 13, color: 'var(--accent-pine)' }}>
                      Live cloud sync active across desktop &amp; mobile
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={onSyncNow}
                    disabled={syncing}
                  >
                    <RefreshCw size={14} />
                    {syncing ? 'Syncing…' : 'Sync Now'}
                  </button>
                </div>
              </section>

              <section className="form-stack" style={{ gap: 10 }}>
                <span className="field-label">Forward Confirmation Emails</span>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                  Forward any flight, train, bus, hotel, dining, or museum confirmation
                  from Apple Mail, Gmail, or Outlook and it will appear in your trips
                  automatically.
                </p>

                {personalAddress && (
                  <div
                    style={{
                      background: 'var(--bg-subtle)',
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-md)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          color: 'var(--ink-muted)',
                          marginBottom: 2,
                        }}
                      >
                        Your personal address (works from any sender)
                      </div>
                      <div
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 13.5,
                          fontWeight: 600,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {personalAddress}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ padding: '7px 12px', fontSize: 12.5, flexShrink: 0 }}
                      onClick={() => handleCopy(personalAddress, 'Forwarding address')}
                    >
                      <Copy size={13} />
                      Copy
                    </button>
                  </div>
                )}

                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--ink-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <Mail size={14} style={{ flexShrink: 0 }} />
                  <span>
                    From <strong>{user.email}</strong>, you can also simply forward to{' '}
                    <button
                      type="button"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        color: 'var(--accent-cobalt)',
                      }}
                      onClick={() => handleCopy(sharedAddress, sharedAddress)}
                    >
                      {sharedAddress}
                    </button>
                    .
                  </span>
                </div>
              </section>
            </div>
          ) : (
            <form id="itinerant-auth-form" onSubmit={handleAuthSubmit} className="form-stack">
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                Sign in to sync your trips automatically across desktop and iPhone, and
                unlock email forwarding to <code>{sharedAddress}</code>.
              </p>

              <div className="segmented-control" style={{ alignSelf: 'flex-start' }}>
                <button
                  type="button"
                  className={mode === 'signin' ? 'active' : ''}
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className={mode === 'signup' ? 'active' : ''}
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                  }}
                >
                  Create Account
                </button>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="auth-email">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  className="field-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="auth-password">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="field-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </div>

              {errorMsg && (
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--accent-vermilion)' }}>
                  {errorMsg}
                </p>
              )}

              {infoMsg && (
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--accent-pine)' }}>
                  {infoMsg}
                </p>
              )}
            </form>
          )}
        </div>

        <div className="sheet-footer">
          {user ? (
            <>
              <button type="button" className="btn btn-danger" onClick={handleSignOut}>
                <LogOut size={15} />
                Sign Out
              </button>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Done
              </button>
            </>
          ) : (
            <>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Works offline too
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="submit"
                  form="itinerant-auth-form"
                  className="btn btn-primary"
                  disabled={busy}
                >
                  {busy
                    ? 'Please wait…'
                    : mode === 'signin'
                      ? 'Sign In'
                      : 'Create Account'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
