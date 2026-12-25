import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { google, type drive_v3 } from 'googleapis';
import * as mm from 'music-metadata';
import { CONFIG, COVERS_DIR, DRIVE_AUTH_PATH } from './config.js';
import { db, createId, slugify, type ContentType, type SyncJob, type Track } from './db.js';

export interface StoredDriveAuth {
  mode: 'oauth' | 'service_account';
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  refreshToken?: string;
  serviceAccountJson?: string;
  rootFolderId: string;
  accountEmail?: string;
  lastSyncAt?: number;
  connectedAt?: number;
}

const AUDIO_MIME_PREFIXES = ['audio/'];
const AUDIO_EXT_RE = /\.(mp3|m4a|aac|flac|wav|ogg|opus|webm)$/i;

function loadStoredDriveAuth(): StoredDriveAuth | null {
  try {
    if (fs.existsSync(DRIVE_AUTH_PATH)) {
      return JSON.parse(fs.readFileSync(DRIVE_AUTH_PATH, 'utf8')) as StoredDriveAuth;
    }
  } catch (err) {
    console.error('[drive] Failed to read drive-auth.json:', err);
  }
  if (CONFIG.google.serviceAccountJson) {
    return {
      mode: 'service_account',
      serviceAccountJson: CONFIG.google.serviceAccountJson,
      rootFolderId: CONFIG.google.rootFolderId,
    };
  }
  if (CONFIG.google.clientId && CONFIG.google.clientSecret && CONFIG.google.refreshToken) {
    return {
      mode: 'oauth',
      clientId: CONFIG.google.clientId,
      clientSecret: CONFIG.google.clientSecret,
      redirectUri: CONFIG.google.redirectUri,
      refreshToken: CONFIG.google.refreshToken,
      rootFolderId: CONFIG.google.rootFolderId,
    };
  }
  return null;
}

function saveStoredDriveAuth(auth: StoredDriveAuth): void {
  fs.writeFileSync(DRIVE_AUTH_PATH, JSON.stringify(auth, null, 2), { mode: 0o600 });
}

export function clearStoredDriveAuth(): void {
  if (fs.existsSync(DRIVE_AUTH_PATH)) {
    fs.unlinkSync(DRIVE_AUTH_PATH);
  }
}

export function saveDriveConfig(input: {
  mode: 'oauth' | 'service_account';
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  refreshToken?: string;
  serviceAccountJson?: string;
  rootFolderId: string;
}): StoredDriveAuth {
  const existing = loadStoredDriveAuth();
  const merged: StoredDriveAuth = {
    mode: input.mode,
    clientId: input.clientId || existing?.clientId || CONFIG.google.clientId,
    clientSecret: input.clientSecret || existing?.clientSecret || CONFIG.google.clientSecret,
    redirectUri: input.redirectUri || existing?.redirectUri || CONFIG.google.redirectUri,
    refreshToken: input.refreshToken !== undefined ? input.refreshToken : existing?.refreshToken,
    serviceAccountJson: input.serviceAccountJson || existing?.serviceAccountJson,
    rootFolderId: input.rootFolderId.trim(),
    accountEmail: existing?.accountEmail,
    lastSyncAt: existing?.lastSyncAt,
    connectedAt: existing?.connectedAt || (input.refreshToken || input.serviceAccountJson ? Date.now() : undefined),
  };
  saveStoredDriveAuth(merged);
  return merged;
}

export function getPublicDriveStatus() {
  const auth = loadStoredDriveAuth();
  const driveTracks = db.data.tracks.filter((t) => t.source === 'drive');
  const connected = Boolean(
    auth &&
      ((auth.mode === 'oauth' && auth.clientId && auth.clientSecret && auth.refreshToken) ||
        (auth.mode === 'service_account' && auth.serviceAccountJson))
  );
  return {
    connected,
    mode: auth?.mode || 'oauth',
    hasOAuthClient: Boolean((auth?.clientId || CONFIG.google.clientId) && (auth?.clientSecret || CONFIG.google.clientSecret)),
    redirectUri: auth?.redirectUri || CONFIG.google.redirectUri,
    rootFolderId: auth?.rootFolderId || CONFIG.google.rootFolderId || '',
    accountEmail: auth?.accountEmail || '',
    lastSyncAt: auth?.lastSyncAt || null,
    connectedAt: auth?.connectedAt || null,
    syncedTracksCount: driveTracks.length,
    recentJobs: db.data.syncJobs.slice(0, 8),
  };
}

export function createOAuthClient(override?: { clientId?: string; clientSecret?: string; redirectUri?: string }) {
  const stored = loadStoredDriveAuth();
  const clientId = override?.clientId || stored?.clientId || CONFIG.google.clientId;
  const clientSecret = override?.clientSecret || stored?.clientSecret || CONFIG.google.clientSecret;
  const redirectUri = override?.redirectUri || stored?.redirectUri || CONFIG.google.redirectUri;
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth Client ID and Client Secret are not configured on the server.');
  }
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export function getDriveAuthUrl(state: string): string {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/userinfo.email'],
    state,
  });
}

export async function handleOAuthCallback(code: string): Promise<StoredDriveAuth> {
  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  let accountEmail = '';
  try {
    const drive = google.drive({ version: 'v3', auth: client });
    const about = await drive.about.get({ fields: 'user(emailAddress)' });
    accountEmail = about.data.user?.emailAddress || '';
  } catch {
    // Non-fatal if email scope absent
  }

  const stored = loadStoredDriveAuth();
  const next: StoredDriveAuth = {
    mode: 'oauth',
    clientId: stored?.clientId || CONFIG.google.clientId,
    clientSecret: stored?.clientSecret || CONFIG.google.clientSecret,
    redirectUri: stored?.redirectUri || CONFIG.google.redirectUri,
    refreshToken: tokens.refresh_token || stored?.refreshToken,
    rootFolderId: stored?.rootFolderId || CONFIG.google.rootFolderId || 'root',
    accountEmail,
    connectedAt: Date.now(),
    lastSyncAt: stored?.lastSyncAt,
  };
  saveStoredDriveAuth(next);
  return next;
}

export function getDriveClient(): { drive: drive_v3.Drive; rootFolderId: string } {
  const stored = loadStoredDriveAuth();
  if (!stored) {
    throw new Error('Google Drive is not connected yet. Configure OAuth 2.0 or Service Account credentials in Admin Dashboard → Google Drive.');
  }

  if (stored.mode === 'service_account') {
    if (!stored.serviceAccountJson) {
      throw new Error('Service Account JSON is missing.');
    }
    const creds = JSON.parse(stored.serviceAccountJson);
    const auth = new google.auth.JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: ['https://www.googleapis.com/auth/drive.readonly'],
    });
    return {
      drive: google.drive({ version: 'v3', auth }),
      rootFolderId: stored.rootFolderId || 'root',
    };
  }

  if (!stored.clientId || !stored.clientSecret || !stored.refreshToken) {
    throw new Error('Google Drive OAuth refresh token is missing. Complete OAuth connection in Admin Dashboard.');
  }
  const oauth = new google.auth.OAuth2(stored.clientId, stored.clientSecret, stored.redirectUri || CONFIG.google.redirectUri);
  oauth.setCredentials({ refresh_token: stored.refreshToken });
  return {
    drive: google.drive({ version: 'v3', auth: oauth }),
    rootFolderId: stored.rootFolderId || 'root',
  };
}

function guessCategoryContentType(folderName: string): ContentType {
  return /podcast|episode|talk|story|stories|show/i.test(folderName) ? 'podcast' : 'music';
}

function ensureCategoryForFolder(folderName: string, folderId: string): string {
  const norm = folderName.trim().toLowerCase();
  const existing = db.data.categories.find(
    (c) =>
      c.driveFolderId === folderId ||
      (c.driveFolderName && c.driveFolderName.toLowerCase() === norm) ||
      c.name.toLowerCase() === norm
  );
  if (existing) {
    if (!existing.driveFolderId) {
      existing.driveFolderId = folderId;
      existing.driveFolderName = folderName;
    }
    return existing.id;
  }

  const contentType = guessCategoryContentType(folderName);
  const newCatId = createId('cat');
  db.data.categories.push({
    id: newCatId,
    name: folderName.trim(),
    slug: slugify(folderName) || newCatId,
    description: `Synced from Google Drive folder "${folderName.trim()}".`,
    contentType,
    coverUrl: contentType === 'podcast' ? '/covers/podcast_tech.jpg' : '/covers/hindi_midnight.jpg',
    driveFolderId: folderId,
    driveFolderName: folderName.trim(),
    sortOrder: db.data.categories.length + 1,
    createdAt: Date.now(),
  });
  return newCatId;
}

async function listFolderChildren(drive: drive_v3.Drive, folderId: string) {
  const items: drive_v3.Schema$File[] = [];
  let pageToken: string | undefined;
  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, size, modifiedTime, parents, thumbnailLink)',
      pageSize: 200,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    if (res.data.files) items.push(...res.data.files);
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);
  return items;
}

function cleanTitleFromFilename(name: string): { title: string; artist: string } {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const dashIdx = base.indexOf(' - ');
  if (dashIdx > 0 && dashIdx < base.length - 3) {
    return {
      artist: base.slice(0, dashIdx).trim(),
      title: base.slice(dashIdx + 3).trim(),
    };
  }
  return { title: base || name, artist: 'Google Drive Library' };
}

async function extractDriveAudioMetadata(
  drive: drive_v3.Drive,
  fileId: string,
  mimeType: string,
  fileSize: number
): Promise<{ title?: string; artist?: string; album?: string; year?: number; durationSec?: number; coverUrl?: string }> {
  try {
    // Only fetch first 512 KB for header/tag/art parsing to stay fast & conserve quota
    const endByte = Math.min(Math.max(fileSize - 1, 0), 524287);
    const res = await drive.files.get(
      { fileId, alt: 'media', supportsAllDrives: true },
      { responseType: 'stream', headers: fileSize > 0 ? { Range: `bytes=0-${endByte}` } : undefined }
    );
    const stream = res.data as Readable;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buf = Buffer.concat(chunks);
    const metadata = await mm.parseBuffer(buf, { mimeType, size: fileSize || buf.length });
    let coverUrl: string | undefined;
    const pic = metadata.common.picture?.[0];
    if (pic && pic.data?.length) {
      const ext = pic.format.includes('png') ? 'png' : 'jpg';
      const coverName = `drv_${crypto.createHash('sha1').update(fileId).digest('hex').slice(0, 14)}.${ext}`;
      fs.writeFileSync(path.join(COVERS_DIR, coverName), pic.data);
      coverUrl = `/api/covers/${coverName}`;
    }
    return {
      title: metadata.common.title,
      artist: metadata.common.artist || metadata.common.albumartist,
      album: metadata.common.album,
      year: metadata.common.year,
      durationSec: metadata.format.duration ? Math.round(metadata.format.duration) : undefined,
      coverUrl,
    };
  } catch {
    return {};
  }
}

export async function listDriveFolders(folderId?: string) {
  const { drive, rootFolderId } = getDriveClient();
  const target = folderId || rootFolderId || 'root';
  const items = await listFolderChildren(drive, target);
  return items
    .filter((f) => f.mimeType === 'application/vnd.google-apps.folder')
    .map((f) => ({ id: f.id || '', name: f.name || 'Untitled Folder' }));
}

export async function syncDriveLibrary(): Promise<SyncJob> {
  const job: SyncJob = {
    id: createId('sync'),
    status: 'running',
    filesScanned: 0,
    filesAdded: 0,
    filesUpdated: 0,
    foldersFound: 0,
    startedAt: Date.now(),
  };
  db.data.syncJobs.unshift(job);
  db.save();

  try {
    const { drive, rootFolderId } = getDriveClient();
    const seenFolders = new Set<string>();

    const walk = async (folderId: string, pathParts: string[], topCategoryId?: string) => {
      if (seenFolders.has(folderId)) return;
      seenFolders.add(folderId);

      const children = await listFolderChildren(drive, folderId);
      for (const item of children) {
        if (!item.id || !item.name) continue;
        if (item.mimeType === 'application/vnd.google-apps.folder') {
          job.foldersFound += 1;
          const catId = topCategoryId || ensureCategoryForFolder(item.name, item.id);
          await walk(item.id, [...pathParts, item.name], catId);
          continue;
        }

        const isAudio =
          (item.mimeType && AUDIO_MIME_PREFIXES.some((p) => item.mimeType!.startsWith(p))) || AUDIO_EXT_RE.test(item.name);
        if (!isAudio) continue;

        job.filesScanned += 1;
        const sizeBytes = Number(item.size || 0);
        const categoryId = topCategoryId || db.data.categories[0]?.id || 'cat_hindi';
        const cat = db.data.categories.find((c) => c.id === categoryId);
        const contentType: ContentType = cat?.contentType || 'music';
        const folderPath = pathParts.join('/') || 'Drive Root';
        const albumFromFolder = pathParts.length > 1 ? pathParts[pathParts.length - 1] : cat?.name || 'Google Drive';
        const fallback = cleanTitleFromFilename(item.name);

        const existing = db.data.tracks.find((t) => t.driveFileId === item.id);
        if (existing) {
          existing.driveFolderId = folderId;
          existing.driveFolderPath = folderPath;
          existing.fileSizeBytes = sizeBytes || existing.fileSizeBytes;
          existing.categoryId = categoryId;
          existing.contentType = contentType;
          existing.updatedAt = Date.now();
          job.filesUpdated += 1;
          continue;
        }

        const meta = await extractDriveAudioMetadata(drive, item.id, item.mimeType || 'audio/mpeg', sizeBytes);
        const track: Track = {
          id: createId('trk'),
          title: meta.title || fallback.title,
          artist: meta.artist || fallback.artist,
          album: meta.album || albumFromFolder,
          categoryId,
          contentType,
          source: 'drive',
          driveFileId: item.id,
          driveFolderId: folderId,
          driveFolderPath: folderPath,
          mimeType: item.mimeType || 'audio/mpeg',
          fileSizeBytes: sizeBytes,
          durationSec: meta.durationSec || 180,
          coverUrl: meta.coverUrl || cat?.coverUrl || '/covers/hindi_midnight.jpg',
          year: meta.year || new Date().getFullYear(),
          playCount: 0,
          downloadCount: 0,
          isFeatured: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        db.data.tracks.push(track);
        job.filesAdded += 1;
      }
    };

    await walk(rootFolderId, []);

    const stored = loadStoredDriveAuth();
    if (stored) {
      stored.lastSyncAt = Date.now();
      saveStoredDriveAuth(stored);
    }

    job.status = 'succeeded';
    job.finishedAt = Date.now();
    db.saveSync();
    return job;
  } catch (err) {
    job.status = 'failed';
    job.error = err instanceof Error ? err.message : 'Google Drive sync failed';
    job.finishedAt = Date.now();
    db.saveSync();
    throw err;
  }
}

export async function openDriveAudioStream(
  fileId: string,
  rangeHeader?: string
): Promise<{
  stream: Readable;
  status: number;
  headers: Record<string, string>;
}> {
  const { drive } = getDriveClient();
  const reqHeaders: Record<string, string> = {};
  if (rangeHeader) {
    reqHeaders.Range = rangeHeader;
  }
  const res = await drive.files.get(
    { fileId, alt: 'media', supportsAllDrives: true },
    { responseType: 'stream', headers: reqHeaders, validateStatus: (s) => s >= 200 && s < 300 }
  );

  const outHeaders: Record<string, string> = {
    'Accept-Ranges': 'bytes',
  };
  for (const h of ['content-type', 'content-length', 'content-range', 'etag']) {
    const val = res.headers[h];
    if (val) outHeaders[h] = String(val);
  }
  return {
    stream: res.data as Readable,
    status: res.status,
    headers: outHeaders,
  };
}
