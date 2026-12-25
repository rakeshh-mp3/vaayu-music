export type UserRole = 'user' | 'owner';
export type ContentType = 'music' | 'podcast';
export type NavPage = 'home' | 'explore' | 'search' | 'library' | 'downloads' | 'party' | 'admin';

export interface User {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  favorites: string[];
  recentlyPlayed: Array<{ trackId: string; playedAt: number }>;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  contentType: ContentType;
  coverUrl: string;
  driveFolderId?: string;
  driveFolderName?: string;
  sortOrder: number;
  createdAt: number;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  categoryId: string;
  contentType: ContentType;
  source: 'local' | 'drive';
  hasDriveLink?: boolean;
  driveFolderId?: string;
  driveFolderPath?: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSec: number;
  coverUrl: string;
  year?: number;
  description?: string;
  playCount: number;
  downloadCount: number;
  isFeatured: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  coverUrl: string;
  ownerId: string;
  isPublic: boolean;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface AdSettings {
  enabled: boolean;
  sponsorName: string;
  headline: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface AppConfigResponse {
  appName: string;
  ads: AdSettings;
  defaultPartyControlMode: 'host_only' | 'collaborative';
  allowPublicSignup: boolean;
  needsOwnerSetup: boolean;
  user: User | null;
}

export interface DownloadedTrack {
  id: string;
  track: Track;
  downloadedAt: number;
  sizeBytes: number;
  mimeType: string;
  coverDataUrl?: string;
  nativePath?: string;
}

export interface PartyMember {
  deviceId: string;
  userId: string;
  displayName: string;
  platform: 'web' | 'android';
  isHost: boolean;
  isReady: boolean;
  rttMs: number;
  driftMs: number;
  joinedAt: number;
}

export interface PartyPlayback {
  trackId: string | null;
  state: 'idle' | 'buffering' | 'playing' | 'paused';
  anchorPositionMs: number;
  anchorServerTimeMs: number;
  playbackRate: number;
  seq: number;
}

export interface PartyQueueItem {
  itemId: string;
  trackId: string;
  addedBy: string;
  addedAt: number;
}

export interface PartyRoomState {
  code: string;
  hostDeviceId: string;
  controlMode: 'host_only' | 'collaborative';
  maxDevices: number;
  serverNow: number;
  playback: PartyPlayback;
  queue: PartyQueueItem[];
  members: PartyMember[];
}

export interface AdminStats {
  totals: {
    tracks: number;
    podcasts: number;
    categories: number;
    playlists: number;
    users: number;
    plays: number;
    downloads: number;
    storageBytes: number;
    activePartyRooms: number;
    activePartyListeners: number;
  };
  categoryBreakdown: Array<{
    categoryId: string;
    name: string;
    contentType: ContentType;
    trackCount: number;
    plays: number;
  }>;
  topTracks: Track[];
  activeRooms: Array<{
    code: string;
    memberCount: number;
    maxDevices: number;
    state: string;
    trackId: string | null;
    controlMode: string;
    createdAt: number;
  }>;
  recentAuditLogs: Array<{
    id: string;
    actorEmail: string;
    action: string;
    targetType: string;
    summary: string;
    createdAt: number;
  }>;
}

export interface DriveStatus {
  connected: boolean;
  mode: 'oauth' | 'service_account';
  hasOAuthClient: boolean;
  redirectUri: string;
  rootFolderId: string;
  accountEmail: string;
  lastSyncAt: number | null;
  connectedAt: number | null;
  syncedTracksCount: number;
  recentJobs: Array<{
    id: string;
    status: 'running' | 'succeeded' | 'failed';
    filesScanned: number;
    filesAdded: number;
    filesUpdated: number;
    foldersFound: number;
    error?: string;
    startedAt: number;
    finishedAt?: number;
  }>;
}
