export type UserRole = "user" | "admin";

export type AudioSourceType = "cloud_storage" | "gdrive" | "external";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  avatar_color: string;
  device_count: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarColor: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  accentColor: string;
  sortOrder: number;
  songCount?: number;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  categoryId: string;
  categoryName: string;
  durationSec: number;
  language: string;
  releaseYear: number;
  sourceType: AudioSourceType;
  storageKey: string;
  gdriveFileId: string | null;
  mimeType: string;
  fileSizeBytes: number;
  coverUrl: string;
  streamUrl: string;
  isFeatured: boolean;
  playCount: number;
  createdAt: string;
  isFavorite?: boolean;
}

export interface Playlist {
  id: string;
  userId: string;
  userName?: string;
  name: string;
  description: string;
  coverUrl: string;
  isPublic: boolean;
  songCount: number;
  songs?: Song[];
  createdAt: string;
  updatedAt: string;
}

export interface ManualAd {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  ctaUrl: string;
  accentColor: string;
  isActive: boolean;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface GDriveConnection {
  id: number;
  connectedEmail: string | null;
  folderId: string | null;
  folderName: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  tokenExpiry: number | null;
  lastSyncedAt: string | null;
  syncedCount: number;
}

export interface PartyParticipant {
  userId: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  joinedAt: string;
}

export interface PartyState {
  code: string;
  hostUserId: string;
  maxParticipants: number;
  participants: PartyParticipant[];
  currentSongId: string | null;
  currentSong: Song | null;
  isPlaying: boolean;
  positionMs: number;
  updatedAtMs: number;
  queueIds: string[];
  createdAt: string;
}
