import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarPlus,
  Copy,
  Download,
  Link2,
  Link2Off,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Printer,
  RefreshCw,
  Share2,
  Smartphone,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import type {
  AppSettings,
  MapsProvider,
  ThemePreference,
  TimeFormat,
  Trip,
} from '../types';
import {
  createShareLink,
  downloadTripsBackup,
  parseTripsJson,
} from '../lib/storage';
import { downloadTripIcs } from '../lib/calendar';
import {
  buildLiveShareUrl,
  createOrGetTripShareToken,
  getForwardingAddress,
  getSharedForwardingAddress,
  getTripShareToken,
  revokeTripShareToken,
  supabase,
  type UserProfile,
} from '../lib/supabase';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

interface SettingsModalProps {
  user: User | null;
  profile: UserProfile | null;
  isOnline: boolean;
  syncing: boolean;
  pendingSyncCount: number;
  initialAuthMode?: 'signin' | 'signup';
  activeTrip: Trip | null;
  allTrips: Trip[];
  settings: AppSettings;
  isStandalone: boolean;
  canPromptInstall: boolean;
  isInstalledOnDevice?: boolean;
  focusInstall?: boolean;
  onPromptInstall: () => void;
  onSyncNow: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportTrips: (trips: Trip[]) => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  user,
  profile,
  isOnline,
  syncing,
  pendingSyncCount,
  initialAuthMode = 'signin',
  activeTrip,
  allTrips,
  settings,
  isStandalone,
  canPromptInstall,
  isInstalledOnDevice = false,
  focusInstall = false,
  onPromptInstall,
  onSyncNow,
  onUpdateSettings,
  onImportTrips,
  onToast,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const installSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!focusInstall) return;
    const t = window.setTimeout(() => {
      installSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [focusInstall]);
  const [mode, setMode] = useState<'signin' | 'signup'>(initialAuthMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [liveShareToken, setLiveShareToken] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const swipe = useSheetSwipeDismiss(onClose);

  useEffect(() => {
    let active = true;
    if (!user || !activeTrip || !isOnline) {
      setLiveShareToken(null);
      return;
    }
    getTripShareToken(user.id, activeTrip.id).then((tok) => {
      if (active) setLiveShareToken(tok);
    });
    return () => {
      active = false;
    };
  }, [user, activeTrip, isOnline]);

  const personalAddress = profile
    ? getForwardingAddress(profile.inbound_token)
    : null;
  const sharedAddress = getSharedForwardingAddress();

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

  const resolveShareLink = async (): Promise<{ url: string; isLive: boolean } | null> => {
    if (!activeTrip) return null;
    if (user && isOnline) {
      setShareBusy(true);
      const { token, error } = await createOrGetTripShareToken(user.id, activeTrip);
      setShareBusy(false);
      if (token) {
        setLiveShareToken(token);
        return { url: buildLiveShareUrl(token), isLive: true };
      }
      if (error) onToast(error);
    }
    return { url: createShareLink(activeTrip), isLive: false };
  };

  const handleCopyShareLink = async () => {
    const resolved = await resolveShareLink();
    if (!resolved) return;
    try {
      await navigator.clipboard.writeText(resolved.url);
      onToast(
        resolved.isLive
          ? 'Live read-only link copied — stays updated automatically'
          : 'Snapshot link copied'
      );
    } catch {
      window.prompt('Copy this trip link:', resolved.url);
    }
  };

  const handleNativeShare = async () => {
    if (!activeTrip || !navigator.share) return;
    const resolved = await resolveShareLink();
    if (!resolved) return;
    try {
      await navigator.share({
        title: `${activeTrip.title} — Itinerant`,
        text: resolved.isLive
          ? `View live itinerary for ${activeTrip.title}`
          : `Open ${activeTrip.title} in Itinerant`,
        url: resolved.url,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleRevokeShareLink = async () => {
    if (!user || !activeTrip) return;
    setShareBusy(true);
    const ok = await revokeTripShareToken(user.id, activeTrip.id);
    setShareBusy(false);
    if (ok) {
      setLiveShareToken(null);
      onToast('Live share link disabled');
    } else {
      onToast('Could not disable link right now');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseTripsJson(text);
    if (!parsed || parsed.length === 0) {
      onToast('Could not read backup file');
    } else {
      onImportTrips(parsed);
      onToast(
        `Imported ${parsed.length} ${parsed.length === 1 ? 'trip' : 'trips'}`
      );
      onClose();
    }
    e.target.value = '';
  };

  return (
    <div className="sheet-backdrop" style={swipe.backdropStyle} onClick={onClose}>
      <div
        className="sheet-panel"
        style={swipe.panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings and Account"
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
          <div className="sheet-grabber" />
          <div className="sheet-header">
            <h2 className="sheet-title">Settings</h2>
            <button
              type="button"
              className="icon-btn icon-btn-subtle"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="sheet-body sheet-body-no-footer" {...swipe.bodyTouchProps}>
          <div className="form-stack" style={{ gap: 24 }}>
            {/* 1. Account, Cloud Sync & Email Forwarding */}
            <section className="form-stack" style={{ gap: 12 }}>
              <span className="field-label">Account &amp; Cloud Sync</span>

              {user ? (
                <>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ fontWeight: 600, fontSize: 'var(--type-body)' }}>
                        {user.email}
                      </div>
                      <div
                        style={{
                          fontSize: 'var(--type-subhead)',
                          color:
                            !isOnline || pendingSyncCount > 0
                              ? 'var(--accent-vermilion)'
                              : 'var(--accent-pine)',
                        }}
                      >
                        {!isOnline
                          ? pendingSyncCount > 0
                            ? `Offline mode — ${pendingSyncCount} unsynced ${
                                pendingSyncCount === 1 ? 'change' : 'changes'
                              } queued`
                            : 'Offline mode — edits sync automatically once back online'
                          : pendingSyncCount > 0
                            ? `${pendingSyncCount} unsynced ${
                                pendingSyncCount === 1 ? 'change' : 'changes'
                              } — tap Sync to retry`
                            : 'Cloud sync active across phone & desktop'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={onSyncNow}
                        disabled={syncing || !isOnline}
                      >
                        <RefreshCw size={13} strokeWidth={1.75} className={syncing ? 'spin' : ''} />
                        {syncing ? 'Syncing…' : 'Sync'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={handleSignOut}
                      >
                        <LogOut size={13} strokeWidth={1.75} />
                        Sign Out
                      </button>
                    </div>
                  </div>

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
                      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div
                          style={{
                            fontSize: 'var(--type-caption)',
                            fontWeight: 600,
                            textTransform: 'uppercase',
                            letterSpacing: '0.06em',
                            color: 'var(--ink-muted)',
                          }}
                        >
                          Email forwarding address
                        </div>
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 'var(--type-subhead)',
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
                        className="btn btn-secondary btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={() =>
                          handleCopy(personalAddress, 'Forwarding address')
                        }
                      >
                        <Copy size={13} strokeWidth={1.75} />
                        Copy
                      </button>
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: 'var(--type-subhead)',
                      color: 'var(--ink-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Mail size={13} style={{ flexShrink: 0 }} />
                    <span>
                      Forward bookings from <strong>{user.email}</strong> to{' '}
                      <button
                        type="button"
                        className="inline-link"
                        style={{ fontFamily: 'var(--font-mono)' }}
                        onClick={() => handleCopy(sharedAddress, sharedAddress)}
                      >
                        {sharedAddress}
                      </button>
                      .
                    </span>
                  </div>
                </>
              ) : (
                <form
                  id="itinerant-auth-form"
                  onSubmit={handleAuthSubmit}
                  className="form-stack"
                  style={{ gap: 12 }}
                >
                  <p style={{ margin: 0, fontSize: 'var(--type-subhead)', color: 'var(--ink-secondary)' }}>
                    Sync trips automatically across your iPhone and computer, and forward
                    booking emails to <code>{sharedAddress}</code>.
                  </p>

                  <div className="segmented-control" style={{ alignSelf: 'flex-start' }}>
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
                  </div>

                  <div className="form-grid-2">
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
                        autoComplete={
                          mode === 'signin' ? 'current-password' : 'new-password'
                        }
                        className="field-input"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        minLength={6}
                        required
                      />
                    </div>
                  </div>

                  {errorMsg && (
                    <p style={{ margin: 0, fontSize: 'var(--type-subhead)', color: 'var(--accent-vermilion)' }}>
                      {errorMsg}
                    </p>
                  )}

                  {infoMsg && (
                    <p style={{ margin: 0, fontSize: 'var(--type-subhead)', color: 'var(--accent-pine)' }}>
                      {infoMsg}
                    </p>
                  )}

                  <div>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={busy}
                    >
                      {busy
                        ? 'Please wait…'
                        : mode === 'signup'
                          ? 'Create Free Account'
                          : 'Sign In'}
                    </button>
                  </div>
                </form>
              )}
            </section>

            {/* 2. Appearance & Preferences */}
            <section className="form-stack" style={{ gap: 12 }}>
              <span className="field-label">Appearance &amp; Preferences</span>

              <div className="field">
                <span className="field-label">Theme</span>
                <div
                  className="theme-segment"
                  role="radiogroup"
                  aria-label="Appearance"
                  style={{ marginTop: 0 }}
                >
                  {(
                    [
                      ['light', 'Light', Sun],
                      ['dark', 'Dark', Moon],
                      ['system', 'Auto', Monitor],
                    ] as const
                  ).map(([value, label, Icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={settings.theme === value}
                      className={settings.theme === value ? 'active' : ''}
                      onClick={() =>
                        onUpdateSettings({ theme: value as ThemePreference })
                      }
                    >
                      <Icon size={13} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label className="ios-switch-row">
                <span>Full-bleed trip color on mobile</span>
                <span className="ios-switch">
                  <input
                    type="checkbox"
                    checked={settings.fullBleedColor}
                    onChange={(e) =>
                      onUpdateSettings({ fullBleedColor: e.target.checked })
                    }
                  />
                  <span className="ios-switch-track" aria-hidden="true" />
                </span>
              </label>

              <div className="form-grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="pref-maps">
                    Directions App
                  </label>
                  <select
                    id="pref-maps"
                    className="field-select"
                    value={settings.mapsProvider === 'apple' ? 'apple' : 'google'}
                    onChange={(e) =>
                      onUpdateSettings({
                        mapsProvider: e.target.value as MapsProvider,
                      })
                    }
                  >
                    <option value="google">Google Maps</option>
                    <option value="apple">Apple Maps</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="pref-time">
                    Time Format
                  </label>
                  <select
                    id="pref-time"
                    className="field-select"
                    value={settings.timeFormat}
                    onChange={(e) =>
                      onUpdateSettings({
                        timeFormat: e.target.value as TimeFormat,
                      })
                    }
                  >
                    <option value="12h">12-hour (2:30 PM)</option>
                    <option value="24h">24-hour (14:30)</option>
                  </select>
                </div>
              </div>
            </section>

            {/* 3. Share & Backup */}
            <section className="form-stack" style={{ gap: 12 }}>
              <span className="field-label">Share &amp; Backup</span>
              {activeTrip && user && (
                <p
                  style={{
                    margin: 0,
                    fontSize: 'var(--type-subhead)',
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.45,
                  }}
                >
                  {liveShareToken
                    ? 'Live read-only link is active — anyone with the link sees your latest updates automatically (tickets stay private).'
                    : 'Create a short read-only link for family or travel companions — updates automatically when your plans change.'}
                </p>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {activeTrip && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={shareBusy}
                    onClick={() => void handleCopyShareLink()}
                  >
                    <Link2 size={14} />
                    {shareBusy
                      ? 'Creating Link…'
                      : user
                        ? `Copy Live Link`
                        : `Copy “${activeTrip.title}” Link`}
                  </button>
                )}

                {activeTrip &&
                  typeof navigator !== 'undefined' &&
                  'share' in navigator && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={shareBusy}
                      onClick={() => void handleNativeShare()}
                    >
                      <Share2 size={14} />
                      Share Trip
                    </button>
                  )}

                {activeTrip && user && liveShareToken && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={shareBusy}
                    onClick={() => void handleRevokeShareLink()}
                  >
                    <Link2Off size={14} />
                    Disable Link
                  </button>
                )}

                {activeTrip && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      downloadTripIcs(activeTrip);
                      onToast(`Exported “${activeTrip.title}” to Calendar (.ics)`);
                    }}
                  >
                    <CalendarPlus size={15} strokeWidth={2} />
                    Add to Calendar (.ics)
                  </button>
                )}

                {activeTrip && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      onClose();
                      window.setTimeout(() => window.print(), 220);
                    }}
                  >
                    <Printer size={15} strokeWidth={2} />
                    Print Itinerary
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    downloadTripsBackup(allTrips);
                    onToast('Exported all trips as JSON');
                  }}
                >
                  <Download size={15} strokeWidth={2} />
                  Export JSON
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} />
                  Import JSON
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
              </div>
            </section>

            {/* 4. Install as App (only shown inside browser tabs) */}
            {!isStandalone && (
              <section
                ref={installSectionRef}
                className="form-stack"
                style={{ gap: 12 }}
              >
                <span className="field-label">Install App</span>
                {canPromptInstall ? (
                  <div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={onPromptInstall}
                    >
                      <Smartphone size={14} />
                      Install Itinerant App
                    </button>
                  </div>
                ) : (
                  <p
                    style={{
                      margin: 0,
                      fontSize: 'var(--type-subhead)',
                      color: 'var(--ink-secondary)',
                      lineHeight: 1.5,
                    }}
                  >
                    {typeof navigator !== 'undefined' &&
                    /iPhone|iPad|iPod/i.test(navigator.userAgent) ? (
                      <>
                        <strong>On iPhone Safari:</strong> Tap Safari’s{' '}
                        <strong>Share</strong> button at the bottom, scroll down, and
                        tap <strong>Add to Home Screen</strong> for the full-screen app.
                      </>
                    ) : (
                      <>
                        {isInstalledOnDevice ? (
                          <>
                            <strong>Itinerant is already installed on this computer.</strong>{' '}
                            Click <strong>Open in app</strong> in your browser’s address
                            bar, or open{' '}
                            <code>
                              {typeof navigator !== 'undefined' &&
                              /Edg\//i.test(navigator.userAgent)
                                ? 'edge://apps'
                                : 'chrome://apps'}
                            </code>{' '}
                            to uninstall and reinstall the desktop shortcut.
                          </>
                        ) : (
                          <>
                            <strong>On Desktop (Chrome or Edge):</strong> Click the{' '}
                            <strong>Install / App</strong> icon at the right end of the
                            address bar. If Itinerant is already installed, the address
                            bar will show <strong>Open in app</strong>—uninstall from{' '}
                            <code>
                              {typeof navigator !== 'undefined' &&
                              /Edg\//i.test(navigator.userAgent)
                                ? 'edge://apps'
                                : 'chrome://apps'}
                            </code>{' '}
                            to recreate the desktop shortcut.
                          </>
                        )}
                      </>
                    )}
                  </p>
                )}
              </section>
            )}
            {/* 5. Quiet App Maintenance */}
            <div style={{ paddingTop: 4 }}>
              <button
                type="button"
                className="inline-link"
                onClick={() => window.location.reload()}
              >
                Reload app to check for updates
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
