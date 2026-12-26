import { DatabaseSync } from "node:sqlite";
import { config } from "./config";
import { Category, GDriveConnection, ManualAd, Playlist, PublicUser, Song, UserRecord } from "./types";

export const db = new DatabaseSync(config.dbPath);

export function initDatabase(): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      avatar_color TEXT NOT NULL DEFAULT '#00A3FF',
      device_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#00A3FF',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS songs (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT NOT NULL DEFAULT 'Singles',
      category_id TEXT NOT NULL,
      duration_sec INTEGER NOT NULL DEFAULT 180,
      language TEXT NOT NULL DEFAULT 'Hindi',
      release_year INTEGER NOT NULL DEFAULT 2026,
      source_type TEXT NOT NULL DEFAULT 'cloud_storage',
      storage_key TEXT NOT NULL,
      gdrive_file_id TEXT UNIQUE,
      mime_type TEXT NOT NULL DEFAULT 'audio/wav',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      cover_key TEXT NOT NULL DEFAULT '',
      is_featured INTEGER NOT NULL DEFAULT 0,
      play_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL,
      song_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, song_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recently_played (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      song_id TEXT NOT NULL,
      played_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      cover_url TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS playlist_songs (
      playlist_id TEXT NOT NULL,
      song_id TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      added_at TEXT NOT NULL,
      PRIMARY KEY (playlist_id, song_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
      FOREIGN KEY (song_id) REFERENCES songs(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS manual_ads (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      cta_text TEXT NOT NULL DEFAULT 'Explore',
      cta_url TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#00A3FF',
      is_active INTEGER NOT NULL DEFAULT 1,
      impressions INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gdrive_connection (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      connected_email TEXT,
      folder_id TEXT,
      folder_name TEXT,
      access_token TEXT,
      refresh_token TEXT,
      token_expiry INTEGER,
      last_synced_at TEXT,
      synced_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS party_rooms (
      code TEXT PRIMARY KEY,
      host_user_id TEXT NOT NULL,
      max_participants INTEGER NOT NULL DEFAULT 4,
      current_song_id TEXT,
      is_playing INTEGER NOT NULL DEFAULT 0,
      position_ms INTEGER NOT NULL DEFAULT 0,
      queue_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_songs_category ON songs(category_id);
    CREATE INDEX IF NOT EXISTS idx_songs_featured ON songs(is_featured);
    CREATE INDEX IF NOT EXISTS idx_recent_user ON recently_played(user_id, played_at DESC);
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
    CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists(user_id);
  `);

  const existingGdrive = db.prepare("SELECT id FROM gdrive_connection WHERE id = 1").get();
  if (!existingGdrive) {
    db.prepare(
      "INSERT INTO gdrive_connection (id, synced_count) VALUES (1, 0)"
    ).run();
  }
}

export function resolveBaseUrl(reqBase?: string): string {
  if (config.publicBaseUrl) return config.publicBaseUrl;
  return (reqBase || "").replace(/\/+$/, "");
}

export function mapUser(row: Record<string, unknown>): PublicUser {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    role: row.role === "admin" ? "admin" : "user",
    avatarColor: String(row.avatar_color || "#00A3FF"),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapCategory(row: Record<string, unknown>): Category {
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug),
    description: String(row.description || ""),
    accentColor: String(row.accent_color || "#00A3FF"),
    sortOrder: Number(row.sort_order || 0),
    songCount: row.song_count !== undefined ? Number(row.song_count) : undefined,
  };
}

export function mapSong(
  row: Record<string, unknown>,
  baseUrl: string,
  favSet?: Set<string>
): Song {
  const id = String(row.id);
  const coverKey = String(row.cover_key || "");
  return {
    id,
    title: String(row.title),
    artist: String(row.artist),
    album: String(row.album || "Singles"),
    categoryId: String(row.category_id),
    categoryName: String(row.category_name || ""),
    durationSec: Number(row.duration_sec || 0),
    language: String(row.language || "Hindi"),
    releaseYear: Number(row.release_year || 2026),
    sourceType: (row.source_type as Song["sourceType"]) || "cloud_storage",
    storageKey: String(row.storage_key || ""),
    gdriveFileId: row.gdrive_file_id ? String(row.gdrive_file_id) : null,
    mimeType: String(row.mime_type || "audio/wav"),
    fileSizeBytes: Number(row.file_size_bytes || 0),
    coverUrl: coverKey ? `${baseUrl}/api/cover/${id}` : `${baseUrl}/api/cover/${id}`,
    streamUrl: `${baseUrl}/api/stream/${id}`,
    isFeatured: Number(row.is_featured || 0) === 1,
    playCount: Number(row.play_count || 0),
    createdAt: String(row.created_at),
    isFavorite: favSet ? favSet.has(id) : undefined,
  };
}

export function mapPlaylist(row: Record<string, unknown>, baseUrl: string): Playlist {
  const rawCover = String(row.cover_url || "");
  const coverUrl = rawCover.startsWith("http")
    ? rawCover
    : rawCover
      ? `${baseUrl}${rawCover}`
      : "";
  return {
    id: String(row.id),
    userId: String(row.user_id),
    userName: row.user_name ? String(row.user_name) : undefined,
    name: String(row.name),
    description: String(row.description || ""),
    coverUrl,
    isPublic: Number(row.is_public || 0) === 1,
    songCount: Number(row.song_count || 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapAd(row: Record<string, unknown>): ManualAd {
  return {
    id: String(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle),
    ctaText: String(row.cta_text || "Explore"),
    ctaUrl: String(row.cta_url || ""),
    accentColor: String(row.accent_color || "#00A3FF"),
    isActive: Number(row.is_active || 0) === 1,
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    createdAt: String(row.created_at),
  };
}

export function getUserFavoritesSet(userId?: string): Set<string> {
  if (!userId) return new Set();
  const rows = db.prepare("SELECT song_id FROM favorites WHERE user_id = ?").all(userId);
  return new Set(rows.map((r) => String(r.song_id)));
}

export function getSongById(songId: string, baseUrl: string, favSet?: Set<string>): Song | null {
  const row = db
    .prepare(
      `SELECT s.*, c.name AS category_name
       FROM songs s
       LEFT JOIN categories c ON c.id = s.category_id
       WHERE s.id = ?`
    )
    .get(songId);
  if (!row) return null;
  return mapSong(row, baseUrl, favSet);
}

export function getUserRecordByEmail(email: string): UserRecord | null {
  const row = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email);
  return (row as unknown as UserRecord) || null;
}

export function getGDriveRow(): GDriveConnection {
  const row = db.prepare("SELECT * FROM gdrive_connection WHERE id = 1").get() || {};
  return {
    id: 1,
    connectedEmail: row.connected_email ? String(row.connected_email) : null,
    folderId: row.folder_id ? String(row.folder_id) : null,
    folderName: row.folder_name ? String(row.folder_name) : null,
    accessToken: row.access_token ? String(row.access_token) : null,
    refreshToken: row.refresh_token ? String(row.refresh_token) : null,
    tokenExpiry: row.token_expiry !== null && row.token_expiry !== undefined ? Number(row.token_expiry) : null,
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    syncedCount: Number(row.synced_count || 0),
  };
}
