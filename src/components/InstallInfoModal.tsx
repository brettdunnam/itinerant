import React from 'react';
import { X } from 'lucide-react';

interface InstallInfoModalProps {
  isInstalledOnDevice: boolean;
  onCopyUrl: (url: string) => void;
  onClose: () => void;
}

export const InstallInfoModal: React.FC<InstallInfoModalProps> = ({
  isInstalledOnDevice,
  onCopyUrl,
  onClose,
}) => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isEdge = /Edg\//i.test(ua);
  const isChromium = /Chrome|Chromium|Edg\//i.test(ua) && !isIOS;
  const appsUrl = isEdge ? 'edge://apps' : 'chrome://apps';
  const showAlreadyInstalled = !isIOS && (isInstalledOnDevice || isChromium);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet-panel"
        style={{ maxWidth: 420 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-info-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="sheet-header">
          <h2 id="install-info-title" className="sheet-title">
            {showAlreadyInstalled ? 'Already Installed' : 'Install Itinerant'}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>
        <div
          className="sheet-body"
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          {isIOS ? (
            <p
              style={{
                margin: 0,
                fontSize: 'var(--type-body)',
                color: 'var(--ink-secondary)',
                lineHeight: 1.55,
              }}
            >
              Tap Safari’s <strong>Share</strong> button at the bottom of your
              screen, scroll down, and tap <strong>Add to Home Screen</strong> to
              install the full-screen app.
            </p>
          ) : showAlreadyInstalled ? (
            <>
              <p
                style={{
                  margin: 0,
                  fontSize: 'var(--type-body)',
                  color: 'var(--ink-primary)',
                  lineHeight: 1.55,
                }}
              >
                This app is already installed on this computer.
              </p>
              <p
                style={{
                  margin: 0,
                  fontSize: 'var(--type-subhead)',
                  color: 'var(--ink-secondary)',
                  lineHeight: 1.55,
                }}
              >
                Click the <strong>Open in app</strong> icon on the right side of
                your browser’s address bar to launch it. If you deleted the
                desktop shortcut and want to reinstall it, open{' '}
                <code>{appsUrl}</code>, uninstall Itinerant, and refresh this page.
              </p>
            </>
          ) : (
            <p
              style={{
                margin: 0,
                fontSize: 'var(--type-body)',
                color: 'var(--ink-secondary)',
                lineHeight: 1.55,
              }}
            >
              To install Itinerant as a desktop app, open this site in{' '}
              <strong>Chrome</strong>, <strong>Edge</strong>, or{' '}
              <strong>Safari</strong> (File → Add to Dock).
            </p>
          )}
        </div>
        <div className="sheet-footer" style={{ justifyContent: 'flex-end' }}>
          {showAlreadyInstalled && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onCopyUrl(appsUrl)}
            >
              Copy {appsUrl}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
