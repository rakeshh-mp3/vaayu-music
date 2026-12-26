import crypto from "crypto";
import path from "path";
import fs from "fs";
import { config, isGoogleOAuthConfigured } from "./config";
import { db, getGDriveRow } from "./db";
import { generateCoverPng } from "./mediaAssets";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_DRIVE_API = "https://www.googleapis.com/drive/v3";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const DRIVE_SCOPE = [
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ");

const AUDIO_EXTENSIONS = new Set([".mp3", ".m4a", ".aac", ".wav", ".ogg", ".opus", ".flac", ".webm"]);

const pendingOAuthStates = new Map<string, number>();

export function buildOAuthConsentUrl(): { url: string; state: string } {
  if (!isGoogleOAuthConfigured()) {
    throw new Error(
      "Google Drive OAuth is not configured on the cloud server. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in server environment variables."
    );
  }
  const state = crypto.randomBytes(24).toString("hex");
  pendingOAuthStates.set(state, Date.now() + 10 * 60 * 1000);
  // Prune expired states
  for (const [k, exp] of pendingOAuthStates) {
    if (exp < Date.now()) pendingOAuthStates.delete(k);
  }

  const params = new URLSearchParams({
    client_id: config.googleClientId,
    redirect_uri: config.googleRedirectUri,
    response_type: "code",
    scope: DRIVE_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return { url: `${GOOGLE_AUTH_URL}?${params.toString()}`, state };
}

export async function handleOAuthCallback(code: string, state: string): Promise<{ email: string }> {
  const expiry = pendingOAuthStates.get(state);
  if (!expiry || expiry < Date.now()) {
    throw new Error("Invalid or expired OAuth state token");
  }
  pendingOAuthStates.delete(state);

  const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      redirect_uri: config.googleRedirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google token exchange failed (${tokenRes.status}): ${errText}`);
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  const userRes = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  const profile = userRes.ok
    ? ((await userRes.json()) as { email?: string })
    : { email: "connected-google-account" };

  const current = getGDriveRow();
  const refreshToken = tokens.refresh_token || current.refreshToken;
  const expiresAt = Date.now() + (tokens.expires_in - 60) * 1000;

  db.prepare(
    `UPDATE gdrive_connection
     SET connected_email = ?, access_token = ?, refresh_token = ?, token_expiry = ?
     WHERE id = 1`
  ).run(profile.email || "connected", tokens.access_token, refreshToken, expiresAt);

  return { email: profile.email || "connected" };
}

export async function getValidDriveAccessToken(): Promise<string> {
  const conn = getGDriveRow();
  if (!conn.accessToken && !conn.refreshToken) {
    throw new Error("Google Drive is not connected yet. Connect it from the Admin Dashboard.");
  }

  if (conn.accessToken && conn.tokenExpiry && conn.tokenExpiry > Date.now() + 30_000) {
    return conn.accessToken;
  }

  if (!conn.refreshToken || !isGoogleOAuthConfigured()) {
    throw new Error("Google Drive session expired. Please reconnect Google Drive in Admin Dashboard.");
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.googleClientId,
      client_secret: config.googleClientSecret,
      refresh_token: conn.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to refresh Google Drive token (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  const newExpiry = Date.now() + (data.expires_in - 60) * 1000;
  db.prepare(
    "UPDATE gdrive_connection SET access_token = ?, token_expiry = ? WHERE id = 1"
  ).run(data.access_token, newExpiry);

  return data.access_token;
}

export interface DriveFolderItem {
  id: string;
  name: string;
  modifiedTime?: string;
}

export async function listDriveFolders(): Promise<DriveFolderItem[]> {
  const token = await getValidDriveAccessToken();
  const q = encodeURIComponent("mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const url = `${GOOGLE_DRIVE_API}/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=50&orderBy=name`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    throw new Error(`Google Drive folder list failed (${res.status}): ${await res.text()}`);
  }
  const data = (await res.json()) as { files?: DriveFolderItem[] };
  return data.files || [];
}

interface DriveAudioFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  description?: string;
  parents?: string[];
  thumbnailLink?: string;
}

async function listAudioFilesRecursive(
  token: string,
  folderId: string,
  depth = 0,
  acc: DriveAudioFile[] = []
): Promise<DriveAudioFile[]> {
  if (depth > 3) return acc;
  const escapedId = folderId.replace(/'/g, "\\'");
  const q = encodeURIComponent(`'${escapedId}' in parents and trashed = false`);
  const fields = encodeURIComponent(
    "nextPageToken,files(id,name,mimeType,size,description,parents,thumbnailLink)"
  );
  let pageToken = "";

  do {
    const tokenPart = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
    const res = await fetch(
      `${GOOGLE_DRIVE_API}/files?q=${q}&fields=${fields}&pageSize=100${tokenPart}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      throw new Error(`Google Drive scan failed (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as { files?: DriveAudioFile[]; nextPageToken?: string };
    for (const file of data.files || []) {
      if (file.mimeType === "application/vnd.google-apps.folder") {
        await listAudioFilesRecursive(token, file.id, depth + 1, acc);
      } else {
        const ext = path.extname(file.name).toLowerCase();
        if (file.mimeType.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext)) {
          acc.push(file);
        }
      }
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken);

  return acc;
}

function parseTrackMetadata(filename: string): { title: string; artist: string; album: string } {
  const base = filename.replace(/\.[^/.]+$/, "").replace(/_/g, " ").trim();
  const segments = base.split(" - ").map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 3) {
    return { artist: segments[0], album: segments[1], title: segments.slice(2).join(" - ") };
  }
  if (segments.length === 2) {
    return { artist: segments[0], title: segments[1], album: "Google Drive Imports" };
  }
  return { title: base || "Untitled Track", artist: "Unknown Artist", album: "Google Drive Imports" };
}

function inferCategoryId(fileName: string, defaultCategoryId: string): string {
  const lower = fileName.toLowerCase();
  if (lower.includes("bhojpuri")) return "cat-bhojpuri";
  if (lower.includes("podcast") || lower.includes("ep.")) return "cat-podcasts";
  if (lower.includes("english") || lower.includes("pop") || lower.includes("edm")) return "cat-english";
  if (lower.includes("punjabi") || lower.includes("tamil") || lower.includes("telugu") || lower.includes("marathi") || lower.includes("bengali")) {
    return "cat-regional";
  }
  return defaultCategoryId;
}

export async function syncSelectedDriveFolder(
  folderId: string,
  folderName: string,
  defaultCategoryId = "cat-hindi"
): Promise<{ scanned: number; imported: number; updated: number }> {
  const token = await getValidDriveAccessToken();
  const files = await listAudioFilesRecursive(token, folderId);
  const now = new Date().toISOString();
  let imported = 0;
  let updated = 0;

  for (let idx = 0; idx < files.length; idx++) {
    const file = files[idx];
    const meta = parseTrackMetadata(file.name);
    const categoryId = inferCategoryId(file.name, defaultCategoryId);
    const fileSize = Number(file.size || 0);
    const existing = db.prepare("SELECT id FROM songs WHERE gdrive_file_id = ?").get(file.id);

    if (existing) {
      db.prepare(
        `UPDATE songs
         SET title = ?, artist = ?, album = ?, mime_type = ?, file_size_bytes = ?
         WHERE gdrive_file_id = ?`
      ).run(meta.title, meta.artist, meta.album, file.mimeType || "audio/mpeg", fileSize, file.id);
      updated++;
      continue;
    }

    const songId = `gd-${crypto.createHash("sha256").update(file.id).digest("hex").slice(0, 12)}`;
    const coverKey = `${songId}.png`;
    const coverPath = path.join(config.coversDir, coverKey);
    if (!fs.existsSync(coverPath)) {
      generateCoverPng(coverPath, "#00A3FF", "#2979FF", idx + 21);
    }

    // Estimate rough duration from size if MP3 (~16 KB/s) as fallback until player reads headers
    const estDuration = fileSize > 0 ? Math.max(30, Math.round(fileSize / 16000)) : 210;

    db.prepare(
      `INSERT INTO songs (
        id, title, artist, album, category_id, duration_sec, language, release_year,
        source_type, storage_key, gdrive_file_id, mime_type, file_size_bytes,
        cover_key, is_featured, play_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Hindi', 2026, 'gdrive', ?, ?, ?, ?, ?, 0, 0, ?)`
    ).run(
      songId,
      meta.title,
      meta.artist,
      meta.album,
      categoryId,
      estDuration,
      file.id,
      file.id,
      file.mimeType || "audio/mpeg",
      fileSize,
      coverKey,
      now
    );
    imported++;
  }

  db.prepare(
    `UPDATE gdrive_connection
     SET folder_id = ?, folder_name = ?, last_synced_at = ?, synced_count = ?
     WHERE id = 1`
  ).run(folderId, folderName, now, files.length);

  return { scanned: files.length, imported, updated };
}

export async function proxyGoogleDriveAudioStream(
  gdriveFileId: string,
  rangeHeader: string | undefined
): Promise<globalThis.Response> {
  const token = await getValidDriveAccessToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (rangeHeader) {
    headers.Range = rangeHeader;
  }
  const url = `${GOOGLE_DRIVE_API}/files/${encodeURIComponent(gdriveFileId)}?alt=media`;
  return fetch(url, { headers });
}

export function disconnectGoogleDrive(): void {
  db.prepare(
    `UPDATE gdrive_connection
     SET connected_email = NULL, folder_id = NULL, folder_name = NULL,
         access_token = NULL, refresh_token = NULL, token_expiry = NULL,
         last_synced_at = NULL, synced_count = 0
     WHERE id = 1`
  ).run();
}
