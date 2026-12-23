import type { ItemAttachment } from '../types';
import { createId } from './dates';
import { supabase } from './supabase';

const DB_NAME = 'itinerant-vault-v1';
const STORE_NAME = 'files';
const BUCKET_NAME = 'itinerary-docs';
const MAX_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

interface StoredFileRecord {
  id: string;
  blob: Blob;
  name: string;
  mimeType: string;
  savedAt: string;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open vault DB'));
  });
}

export async function cacheAttachmentBlob(
  id: string,
  blob: Blob,
  name: string,
  mimeType: string
): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const record: StoredFileRecord = {
        id,
        blob,
        name,
        mimeType,
        savedAt: new Date().toISOString(),
      };
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB quota or private browsing errors gracefully
  }
}

export async function getCachedAttachmentBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.blob || null;
  } catch {
    return null;
  }
}

export async function getCachedAttachmentIds(ids: string[]): Promise<Set<string>> {
  const result = new Set<string>();
  if (ids.length === 0) return result;
  try {
    const db = await openVaultDb();
    await Promise.all(
      ids.map(
        (id) =>
          new Promise<void>((resolve) => {
            const tx = db.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).getKey(id);
            req.onsuccess = () => {
              if (req.result) result.add(id);
              resolve();
            };
            req.onerror = () => resolve();
          })
      )
    );
    db.close();
  } catch {
    // Ignore
  }
  return result;
}

export async function removeCachedAttachmentBlob(id: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'document';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function saveItemAttachment(params: {
  userId?: string;
  tripId: string;
  itemId: string;
  file: File;
}): Promise<{ attachment?: ItemAttachment; error?: string; syncedToCloud?: boolean }> {
  const { userId, tripId, itemId, file } = params;

  if (file.size > MAX_FILE_BYTES) {
    return { error: 'File must be under 15 MB.' };
  }

  const mimeType =
    file.type ||
    (file.name.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : 'application/octet-stream');

  const allowed = [
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/heic',
    'image/heif',
  ];
  if (!allowed.includes(mimeType.toLowerCase())) {
    return { error: 'Attach a PDF or image (PNG, JPG, WebP, HEIC).' };
  }

  const id = createId('doc');
  // Always store locally in IndexedDB first for instant offline access
  await cacheAttachmentBlob(id, file, file.name, mimeType);

  let storagePath: string | undefined;
  let syncedToCloud = false;

  if (userId) {
    const safeName = sanitizeFileName(file.name);
    const path = `${userId}/${tripId}/${itemId}/${id}_${safeName}`;
    const { error } = await supabase.storage.from(BUCKET_NAME).upload(path, file, {
      contentType: mimeType,
      upsert: true,
    });
    if (!error) {
      storagePath = path;
      syncedToCloud = true;
    }
  }

  const attachment: ItemAttachment = {
    id,
    name: file.name,
    mimeType,
    size: file.size,
    storagePath,
    addedAt: new Date().toISOString(),
  };

  return { attachment, syncedToCloud };
}

export async function loadAttachmentBlob(att: ItemAttachment): Promise<Blob | null> {
  // 1. Offline-first local vault lookup
  const cached = await getCachedAttachmentBlob(att.id);
  if (cached) return cached;

  // 2. Download from Supabase Storage & cache locally for future offline use
  if (att.storagePath) {
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .download(att.storagePath);
    if (!error && data) {
      await cacheAttachmentBlob(att.id, data, att.name, att.mimeType);
      return data;
    }
  }

  return null;
}

export async function deleteItemAttachment(att: ItemAttachment): Promise<void> {
  await removeCachedAttachmentBlob(att.id);
  if (att.storagePath) {
    await supabase.storage.from(BUCKET_NAME).remove([att.storagePath]);
  }
}
