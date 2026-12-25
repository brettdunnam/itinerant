import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Image as ImageIcon,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import type { ItemAttachment, Trip } from '../types';
import {
  deleteItemAttachment,
  formatFileSize,
  getCachedAttachmentIds,
  saveItemAttachment,
} from '../lib/attachments';
import { DocumentLightbox } from './DocumentLightbox';
import { useSheetSwipeDismiss } from '../hooks/useSheetSwipeDismiss';

interface TripDocsModalProps {
  trip: Trip;
  userId?: string;
  readOnly?: boolean;
  onUpdateDocuments: (tripId: string, docs: ItemAttachment[]) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const TripDocsModal: React.FC<TripDocsModalProps> = ({
  trip,
  userId,
  readOnly = false,
  onUpdateDocuments,
  onToast,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const swipe = useSheetSwipeDismiss(onClose);

  const docs = trip.documents || [];

  useEffect(() => {
    let active = true;
    const ids = docs.map((d) => d.id);
    getCachedAttachmentIds(ids).then((set) => {
      if (active) setCachedIds(set);
    });
    return () => {
      active = false;
    };
  }, [docs]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && previewIndex === null) {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewIndex, onClose]);

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    const nextDocs = [...docs];
    let added = 0;

    for (const file of files) {
      const res = await saveItemAttachment({
        userId,
        tripId: trip.id,
        itemId: 'trip-docs',
        file,
      });
      if (res.error) {
        onToast(res.error);
      } else if (res.attachment) {
        nextDocs.push(res.attachment);
        added += 1;
      }
    }

    setUploading(false);
    if (added > 0) {
      onUpdateDocuments(trip.id, nextDocs);
      onToast(
        added === 1
          ? 'Saved pass offline for this trip'
          : `Saved ${added} documents offline`
      );
    }
  };

  const handleRemove = async (doc: ItemAttachment) => {
    await deleteItemAttachment(doc);
    onUpdateDocuments(
      trip.id,
      docs.filter((d) => d.id !== doc.id)
    );
    onToast('Document removed');
  };

  return (
    <div
      className="sheet-backdrop"
      style={swipe.backdropStyle}
      onClick={onClose}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="sheet-panel"
        style={swipe.panelStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Trip passes and documents"
      >
        <div className="sheet-drag-zone" {...swipe.handleTouchProps}>
          <div className="sheet-grabber" />
          <div className="sheet-header">
            <h2 className="sheet-title">Passes &amp; Documents</h2>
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
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/*"
            multiple
            style={{ display: 'none' }}
            onChange={handleAttachFiles}
          />

          {docs.length === 0 ? (
            <div className="doc-dropzone">
              <div className="doc-hero-inner">
                <div className="doc-hero-icon">
                  <Paperclip size={20} strokeWidth={2} />
                </div>
                <div
                  style={{
                    fontSize: 'var(--type-headline)',
                    fontWeight: 600,
                    color: 'var(--ink-primary)',
                  }}
                >
                  Add passes for {trip.title}
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 'var(--type-subhead)',
                    color: 'var(--ink-secondary)',
                    textAlign: 'center',
                    maxWidth: '38ch',
                    lineHeight: 1.45,
                  }}
                >
                  Keep rail passes, travel insurance, visas, or IDs ready offline—always
                  private from shared links.
                </p>
                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ marginTop: 6 }}
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip size={15} strokeWidth={2} />
                    <span>{uploading ? 'Saving…' : 'Choose PDF or Image'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="form-stack" style={{ gap: 16 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: 'var(--type-subhead)',
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.45,
                    flex: 1,
                    minWidth: 180,
                  }}
                >
                  Stored offline on this device and kept private from shared links.
                </p>

                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Paperclip size={13} strokeWidth={1.75} />
                    <span>{uploading ? 'Saving…' : 'Add Pass / PDF'}</span>
                  </button>
                )}
              </div>

              <div className="attachment-list">
                {docs.map((doc, idx) => {
                  const isImage = doc.mimeType.startsWith('image/');
                  const isOfflineReady = cachedIds.has(doc.id);
                  return (
                    <div key={doc.id} className="attachment-row">
                      <button
                        type="button"
                        className="attachment-open-btn"
                        onClick={() => setPreviewIndex(idx)}
                      >
                        <span className="attachment-icon">
                          {isImage ? (
                            <ImageIcon size={16} strokeWidth={2} />
                          ) : (
                            <FileText size={16} strokeWidth={2} />
                          )}
                        </span>
                        <span className="attachment-meta">
                          <span className="attachment-name">{doc.name}</span>
                          <span className="attachment-sub tabular">
                            {formatFileSize(doc.size)}
                            {isOfflineReady ? ' · Offline ready' : ' · Cloud'}
                          </span>
                        </span>
                      </button>
                      {!readOnly && (
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 32, height: 32, color: 'var(--ink-muted)' }}
                          aria-label={`Remove ${doc.name}`}
                          onClick={() => void handleRemove(doc)}
                        >
                          <Trash2 size={15} strokeWidth={2} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {previewIndex !== null && docs.length > 0 && (
        <DocumentLightbox
          attachments={docs}
          initialIndex={previewIndex}
          onToast={onToast}
          onClose={() => setPreviewIndex(null)}
        />
      )}
    </div>
  );
};
