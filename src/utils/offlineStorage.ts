import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { DownloadedTrack, Track } from '../types.js';

const DB_NAME = 'vaayu-offline-db';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';

interface BlobRecord {
  id: string;
  audio: Blob;
  cover?: Blob;
}

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open offline storage database.'));
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode file for device storage.'));
    reader.readAsDataURL(blob);
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function safeFileExt(mimeType: string): string {
  if (mimeType.includes('mpeg')) return 'mp3';
  if (mimeType.includes('mp4') || mimeType.includes('aac')) return 'm4a';
  if (mimeType.includes('flac')) return 'flac';
  if (mimeType.includes('ogg')) return 'ogg';
  return 'wav';
}

export async function saveOfflineTrack(
  track: Track,
  audioBlob: Blob,
  coverBlob?: Blob
): Promise<DownloadedTrack> {
  const mimeType = audioBlob.type || track.mimeType || 'audio/wav';
  let nativePath: string | undefined;

  // On Android (Capacitor), also save to persistent native device storage
  if (Capacitor.isNativePlatform()) {
    const ext = safeFileExt(mimeType);
    nativePath = `vaayu_offline/${track.id}.${ext}`;
    const base64Data = await blobToBase64(audioBlob);
    await Filesystem.writeFile({
      path: nativePath,
      data: base64Data,
      directory: Directory.Data,
      recursive: true,
    });
  }

  let coverDataUrl: string | undefined;
  if (coverBlob && coverBlob.size > 0 && coverBlob.size < 1.5 * 1024 * 1024) {
    try {
      coverDataUrl = await blobToDataUrl(coverBlob);
    } catch {
      // Optional cover cache
    }
  }

  const record: DownloadedTrack = {
    id: track.id,
    track,
    downloadedAt: Date.now(),
    sizeBytes: audioBlob.size || track.fileSizeBytes,
    mimeType,
    coverDataUrl,
    nativePath,
  };

  const db = await openIDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).put(record);
    if (!Capacitor.isNativePlatform()) {
      tx.objectStore(STORE_BLOBS).put({ id: track.id, audio: audioBlob, cover: coverBlob } satisfies BlobRecord);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save offline track.'));
  });
  db.close();
  return record;
}

export async function listOfflineTracks(): Promise<DownloadedTrack[]> {
  try {
    const db = await openIDB();
    const items = await new Promise<DownloadedTrack[]>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => resolve((req.result as DownloadedTrack[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => b.downloadedAt - a.downloadedAt);
  } catch {
    return [];
  }
}

export async function getOfflinePlayableUrl(trackId: string): Promise<string | null> {
  const db = await openIDB();
  const meta = await new Promise<DownloadedTrack | undefined>((resolve) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(trackId);
    req.onsuccess = () => resolve(req.result as DownloadedTrack | undefined);
    req.onerror = () => resolve(undefined);
  });

  if (!meta) {
    db.close();
    return null;
  }

  if (Capacitor.isNativePlatform() && meta.nativePath) {
    db.close();
    try {
      const uri = await Filesystem.getUri({ path: meta.nativePath, directory: Directory.Data });
      return Capacitor.convertFileSrc(uri.uri);
    } catch {
      return null;
    }
  }

  const blobRec = await new Promise<BlobRecord | undefined>((resolve) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(trackId);
    req.onsuccess = () => resolve(req.result as BlobRecord | undefined);
    req.onerror = () => resolve(undefined);
  });
  db.close();

  if (!blobRec?.audio) return null;
  return URL.createObjectURL(blobRec.audio);
}

export async function removeOfflineTrack(trackId: string): Promise<void> {
  const db = await openIDB();
  const meta = await new Promise<DownloadedTrack | undefined>((resolve) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(trackId);
    req.onsuccess = () => resolve(req.result as DownloadedTrack | undefined);
    req.onerror = () => resolve(undefined);
  });

  if (Capacitor.isNativePlatform() && meta?.nativePath) {
    try {
      await Filesystem.deleteFile({ path: meta.nativePath, directory: Directory.Data });
    } catch {
      // File may already be removed
    }
  }

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).delete(trackId);
    tx.objectStore(STORE_BLOBS).delete(trackId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
