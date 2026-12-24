import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Loader2, X } from 'lucide-react';
import type { ItemAttachment } from '../types';
import { loadAttachmentBlob } from '../lib/attachments';

interface DocumentLightboxProps {
  attachments: ItemAttachment[];
  initialIndex?: number;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const DocumentLightbox: React.FC<DocumentLightboxProps> = ({
  attachments,
  initialIndex = 0,
  onToast,
  onClose,
}) => {
  const [index, setIndex] = useState(
    Math.max(0, Math.min(initialIndex, Math.max(0, attachments.length - 1)))
  );
  const [loading, setLoading] = useState(true);
  const [docUrl, setDocUrl] = useState<string | null>(null);

  const current = attachments[index];

  useEffect(() => {
    if (!current) {
      onClose();
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setLoading(true);
    setDocUrl(null);

    (async () => {
      const blob = await loadAttachmentBlob(current);
      if (cancelled) return;
      if (!blob) {
        onToast('Document unavailable offline — connect once to sync it');
        onClose();
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      setDocUrl(createdUrl);
      setLoading(false);
    })();

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [current, onClose, onToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
      if (attachments.length > 1) {
        if (e.key === 'ArrowRight') {
          setIndex((i) => (i + 1) % attachments.length);
        } else if (e.key === 'ArrowLeft') {
          setIndex((i) => (i - 1 + attachments.length) % attachments.length);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachments.length, onClose]);

  if (!current) return null;

  const isImage = current.mimeType.startsWith('image/');

  return (
    <div
      className="doc-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={current.name}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div className="doc-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span className="doc-lightbox-title">{current.name}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {attachments.length > 1 && (
            <div className="doc-lightbox-pager tabular">
              <button
                type="button"
                aria-label="Previous document"
                onClick={() =>
                  setIndex((i) => (i - 1 + attachments.length) % attachments.length)
                }
              >
                <ChevronLeft size={15} />
              </button>
              <span>
                {index + 1} / {attachments.length}
              </span>
              <button
                type="button"
                aria-label="Next document"
                onClick={() => setIndex((i) => (i + 1) % attachments.length)}
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}

          {docUrl && (
            <a
              href={docUrl}
              download={current.name}
              className="icon-btn"
              style={{ color: '#ffffff' }}
              title="Download"
            >
              <Download size={16} strokeWidth={2} />
            </a>
          )}
          <button
            type="button"
            className="icon-btn"
            style={{ color: '#ffffff' }}
            aria-label="Close preview"
            onClick={onClose}
          >
            <X size={20} strokeWidth={2.1} />
          </button>
        </div>
      </div>

      <div className="doc-lightbox-body" onClick={(e) => e.stopPropagation()}>
        {loading || !docUrl ? (
          <div className="loading-inline-state" style={{ color: 'rgba(255,255,255,0.8)' }}>
            <Loader2 size={18} strokeWidth={2} className="spin" />
            <span>Loading document…</span>
          </div>
        ) : isImage ? (
          <img src={docUrl} alt={current.name} className="doc-lightbox-img" />
        ) : (
          <iframe
            src={docUrl}
            title={current.name}
            className="doc-lightbox-frame"
          />
        )}
      </div>
    </div>
  );
};
