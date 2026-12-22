import React, { useRef } from 'react';
import { Download, Link2, Share2, Smartphone, Upload, X } from 'lucide-react';
import type { AppSettings, MapsProvider, ThemePreference, TimeFormat, Trip } from '../types';
import {
  createShareLink,
  downloadTripsBackup,
  parseTripsJson,
} from '../lib/storage';

interface SyncSettingsModalProps {
  activeTrip: Trip | null;
  allTrips: Trip[];
  settings: AppSettings;
  isStandalone: boolean;
  canPromptInstall: boolean;
  onPromptInstall: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onImportTrips: (trips: Trip[]) => void;
  onToast: (message: string) => void;
  onClose: () => void;
}

export const SyncSettingsModal: React.FC<SyncSettingsModalProps> = ({
  activeTrip,
  allTrips,
  settings,
  isStandalone,
  canPromptInstall,
  onPromptInstall,
  onUpdateSettings,
  onImportTrips,
  onToast,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleCopyShareLink = async () => {
    if (!activeTrip) return;
    const link = createShareLink(activeTrip);
    try {
      await navigator.clipboard.writeText(link);
      onToast('Share link copied — open on another device to import');
    } catch {
      window.prompt('Copy this trip link:', link);
    }
  };

  const handleNativeShare = async () => {
    if (!activeTrip || !navigator.share) return;
    const link = createShareLink(activeTrip);
    try {
      await navigator.share({
        title: `${activeTrip.title} — Itinerant`,
        text: `Open ${activeTrip.title} in Itinerant`,
        url: link,
      });
    } catch {
      // User cancelled share sheet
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
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Sync and Settings"
      >
        <div className="sheet-grabber" />
        <div className="sheet-header">
          <h2 className="sheet-title">Transfer &amp; Preferences</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="sheet-body">
          <div className="form-stack" style={{ gap: 26 }}>
            {/* Install as App (only shown when running inside a browser tab) */}
            {!isStandalone && (
              <section className="form-stack" style={{ gap: 10 }}>
                <span className="field-label">Install on Home Screen / Desktop</span>
                {canPromptInstall ? (
                  <div>
                    <p style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--ink-secondary)' }}>
                      Install Itinerant as a standalone app for offline access and full-screen mode.
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onPromptInstall}
                    >
                      <Smartphone size={15} />
                      Install Itinerant
                    </button>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                    <strong>On iPhone Safari:</strong> Tap Safari’s <strong>Share</strong> button
                    (square with upward arrow at the bottom), scroll down (or tap{' '}
                    <strong>More</strong>), and choose <strong>Add to Home Screen</strong>.
                    <br />
                    <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                      If you opened this link inside another app (like Messages or Mail), tap the
                      Safari compass icon first to open it directly in Safari.
                    </span>
                  </p>
                )}
              </section>
            )}

            {/* Cross-device Trip Transfer */}
            <section className="form-stack" style={{ gap: 10 }}>
              <span className="field-label">Move Trips Between Desktop &amp; iPhone</span>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                Trips are stored locally on each device. Send a self-contained share link
                (via Messages, AirDrop, or email) or export a JSON backup to sync across
                platforms.
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                {activeTrip && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleCopyShareLink}
                  >
                    <Link2 size={15} />
                    Copy “{activeTrip.title}” Link
                  </button>
                )}

                {activeTrip && typeof navigator !== 'undefined' && 'share' in navigator && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleNativeShare}
                  >
                    <Share2 size={15} />
                    Share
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
                  <Download size={15} />
                  Export Backup
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={15} />
                  Import Backup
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

            {/* Preferences */}
            <section className="form-stack" style={{ gap: 16 }}>
              <span className="field-label">Display &amp; Routing</span>

              <div className="field">
                <label className="field-label" htmlFor="pref-theme">
                  Appearance
                </label>
                <select
                  id="pref-theme"
                  className="field-select"
                  value={settings.theme}
                  onChange={(e) =>
                    onUpdateSettings({ theme: e.target.value as ThemePreference })
                  }
                >
                  <option value="system">Match System</option>
                  <option value="light">Light Paper</option>
                  <option value="dark">Dark Charcoal</option>
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="pref-maps">
                  Directions App
                </label>
                <select
                  id="pref-maps"
                  className="field-select"
                  value={settings.mapsProvider}
                  onChange={(e) =>
                    onUpdateSettings({ mapsProvider: e.target.value as MapsProvider })
                  }
                >
                  <option value="auto">Automatic (Apple Maps on iOS/Mac, Google on Desktop)</option>
                  <option value="apple">Always Apple Maps</option>
                  <option value="google">Always Google Maps</option>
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
                    onUpdateSettings({ timeFormat: e.target.value as TimeFormat })
                  }
                >
                  <option value="12h">12-hour (2:30 PM)</option>
                  <option value="24h">24-hour (14:30)</option>
                </select>
              </div>
            </section>
          </div>
        </div>

        <div className="sheet-footer">
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 10px', fontSize: 12.5 }}
            onClick={() => window.location.reload()}
          >
            Reload App
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
