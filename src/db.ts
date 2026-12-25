import crypto from 'node:crypto';
import fs from 'node:fs';
import { DB_PATH } from './config.js';

export type UserRole = 'user' | 'owner';
export type ContentType = 'music' | 'podcast';
export type TrackSource = 'local' | 'drive';

export interface User {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  favorites: string[];
  recentlyPlayed: Array<{ trackId: string; playedAt: number }>;
  createdAt: number;
  lastSeenAt: number;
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
  source: TrackSource;
  localFile?: string;
  driveFileId?: string;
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
  headline: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
  sponsorName: string;
}

export interface AppSettings {
  appName: string;
  ads: AdSettings;
  defaultPartyControlMode: 'host_only' | 'collaborative';
  allowPublicSignup: boolean;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: 'drive' | 'track' | 'category' | 'playlist' | 'settings' | 'user' | 'auth';
  targetId: string;
  summary: string;
  createdAt: number;
}

export interface PlayEvent {
  id: string;
  trackId: string;
  categoryId: string;
  userId: string;
  bytesServed: number;
  source: 'stream' | 'download' | 'party';
  timestamp: number;
}

export interface SyncJob {
  id: string;
  status: 'running' | 'succeeded' | 'failed';
  filesScanned: number;
  filesAdded: number;
  filesUpdated: number;
  foldersFound: number;
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface Database {
  users: User[];
  categories: Category[];
  tracks: Track[];
  playlists: Playlist[];
  settings: AppSettings;
  auditLogs: AuditLog[];
  playEvents: PlayEvent[];
  syncJobs: SyncJob[];
}

export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function createInitialDatabase(): Database {
  const now = Date.now();

  const categories: Category[] = [
    {
      id: 'cat_hindi',
      name: 'Hindi Songs',
      slug: 'hindi-songs',
      description: 'Late-night Bollywood moods, romantic melodies, and acoustic Hindi sessions.',
      contentType: 'music',
      coverUrl: '/covers/hindi_midnight.jpg',
      driveFolderName: 'Hindi Songs',
      sortOrder: 1,
      createdAt: now - 86400000 * 5,
    },
    {
      id: 'cat_bhojpuri',
      name: 'Bhojpuri Songs',
      slug: 'bhojpuri-songs',
      description: 'High-energy dhol rhythms, modern Bhojpuri beats, and soulful river folk.',
      contentType: 'music',
      coverUrl: '/covers/bhojpuri_beats.jpg',
      driveFolderName: 'Bhojpuri Songs',
      sortOrder: 2,
      createdAt: now - 86400000 * 4,
    },
    {
      id: 'cat_podcasts',
      name: 'Podcasts',
      slug: 'podcasts',
      description: 'Creator conversations, tech deep dives, and late-night audio stories.',
      contentType: 'podcast',
      coverUrl: '/covers/podcast_tech.jpg',
      driveFolderName: 'Podcasts',
      sortOrder: 3,
      createdAt: now - 86400000 * 3,
    },
  ];

  const tracks: Track[] = [
    {
      id: 'trk_hindi_midnight',
      title: 'Raat Ki Baarish (Lo-Fi Mix)',
      artist: 'Vaayu Studio Sessions',
      album: 'Midnight Marine Drive',
      categoryId: 'cat_hindi',
      contentType: 'music',
      source: 'local',
      localFile: 'hindi_midnight.wav',
      driveFolderPath: 'Hindi Songs/Midnight Marine Drive',
      mimeType: 'audio/wav',
      fileSizeBytes: 1234844,
      durationSec: 28,
      coverUrl: '/covers/hindi_midnight.jpg',
      year: 2026,
      description: 'Built-in sample master in Raag Yaman mood. Replace or expand anytime by syncing your Google Drive folder.',
      playCount: 42,
      downloadCount: 9,
      isFeatured: true,
      createdAt: now - 86400000 * 4,
      updatedAt: now - 86400000 * 4,
    },
    {
      id: 'trk_hindi_acoustic',
      title: 'Chandni Unplugged',
      artist: 'Aarav & Strings',
      album: 'Blue Hour Acoustic',
      categoryId: 'cat_hindi',
      contentType: 'music',
      source: 'local',
      localFile: 'hindi_acoustic.wav',
      driveFolderPath: 'Hindi Songs/Blue Hour Acoustic',
      mimeType: 'audio/wav',
      fileSizeBytes: 1146644,
      durationSec: 26,
      coverUrl: '/covers/hindi_acoustic.jpg',
      year: 2026,
      description: 'Warm acoustic instrumental sample built for instant streaming, seeking, and offline playback testing.',
      playCount: 31,
      downloadCount: 7,
      isFeatured: true,
      createdAt: now - 86400000 * 3,
      updatedAt: now - 86400000 * 3,
    },
    {
      id: 'trk_bhojpuri_beats',
      title: 'Electric Dhol Rhythm',
      artist: 'Purvanchal Collective',
      album: 'Ghat Beats Vol. 1',
      categoryId: 'cat_bhojpuri',
      contentType: 'music',
      source: 'local',
      localFile: 'bhojpuri_beats.wav',
      driveFolderPath: 'Bhojpuri Songs/Ghat Beats Vol. 1',
      mimeType: 'audio/wav',
      fileSizeBytes: 1058444,
      durationSec: 24,
      coverUrl: '/covers/bhojpuri_beats.jpg',
      year: 2026,
      description: 'Upbeat percussion-driven sample track ideal for testing Music Party Mode multi-device sync.',
      playCount: 54,
      downloadCount: 14,
      isFeatured: true,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000 * 2,
    },
    {
      id: 'trk_bhojpuri_folk',
      title: 'Nadiya Kinare Shaam',
      artist: 'Kashi Folk Ensemble',
      album: 'Banaras Dusk',
      categoryId: 'cat_bhojpuri',
      contentType: 'music',
      source: 'local',
      localFile: 'bhojpuri_folk.wav',
      driveFolderPath: 'Bhojpuri Songs/Banaras Dusk',
      mimeType: 'audio/wav',
      fileSizeBytes: 1234844,
      durationSec: 28,
      coverUrl: '/covers/bhojpuri_folk.jpg',
      year: 2026,
      description: 'Evening ghat acoustic melody inspired by eastern river folk traditions.',
      playCount: 27,
      downloadCount: 5,
      isFeatured: false,
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000 * 2,
    },
    {
      id: 'trk_podcast_tech',
      title: 'EP 01 · Future of Cloud Audio & Sync',
      artist: 'Vaayu Originals',
      album: 'Sound & Silicon Podcast',
      categoryId: 'cat_podcasts',
      contentType: 'podcast',
      source: 'local',
      localFile: 'podcast_tech.wav',
      driveFolderPath: 'Podcasts/Sound & Silicon',
      mimeType: 'audio/wav',
      fileSizeBytes: 1323044,
      durationSec: 30,
      coverUrl: '/covers/podcast_tech.jpg',
      year: 2026,
      description: 'Sample podcast episode intro bed covering byte-range audio streaming and clock synchronization.',
      playCount: 19,
      downloadCount: 4,
      isFeatured: true,
      createdAt: now - 86400000,
      updatedAt: now - 86400000,
    },
    {
      id: 'trk_podcast_stories',
      title: 'EP 02 · Midnight Radio Stories',
      artist: 'Vaayu Originals',
      album: 'After Hours Tales',
      categoryId: 'cat_podcasts',
      contentType: 'podcast',
      source: 'local',
      localFile: 'podcast_stories.wav',
      driveFolderPath: 'Podcasts/After Hours Tales',
      mimeType: 'audio/wav',
      fileSizeBytes: 1323044,
      durationSec: 30,
      coverUrl: '/covers/podcast_stories.jpg',
      year: 2026,
      description: 'Ambient late-night podcast episode bed ready for offline download and listening.',
      playCount: 16,
      downloadCount: 6,
      isFeatured: false,
      createdAt: now - 43200000,
      updatedAt: now - 43200000,
    },
  ];

  const playlists: Playlist[] = [
    {
      id: 'pl_late_night_hindi',
      name: 'Midnight Hindi Drive',
      description: 'Atmospheric lo-fi & acoustic Hindi favorites crafted for quiet late hours.',
      coverUrl: '/covers/hindi_midnight.jpg',
      ownerId: 'system',
      isPublic: true,
      trackIds: ['trk_hindi_midnight', 'trk_hindi_acoustic'],
      createdAt: now - 86400000 * 3,
      updatedAt: now - 86400000 * 3,
    },
    {
      id: 'pl_bhojpuri_party',
      name: 'Bhojpuri Power & Folk',
      description: 'High-voltage dhol rhythms paired with serene evening river melodies.',
      coverUrl: '/covers/bhojpuri_beats.jpg',
      ownerId: 'system',
      isPublic: true,
      trackIds: ['trk_bhojpuri_beats', 'trk_bhojpuri_folk'],
      createdAt: now - 86400000 * 2,
      updatedAt: now - 86400000 * 2,
    },
    {
      id: 'pl_podcasts_hub',
      name: 'Essential Podcasts',
      description: 'Curated tech insights and calm storytelling episodes for commutes.',
      coverUrl: '/covers/podcast_tech.jpg',
      ownerId: 'system',
      isPublic: true,
      trackIds: ['trk_podcast_tech', 'trk_podcast_stories'],
      createdAt: now - 86400000,
      updatedAt: now - 86400000,
    },
  ];

  return {
    users: [],
    categories,
    tracks,
    playlists,
    settings: {
      appName: 'Vaayu Music',
      ads: {
        enabled: true,
        sponsorName: 'Vaayu Studio',
        headline: 'Host a synced Music Party with friends',
        description: 'Connect up to 4 Android or Chrome devices in real time with shared queue and millisecond drift alignment.',
        ctaLabel: 'Open Party Mode',
        ctaUrl: '#party',
      },
      defaultPartyControlMode: 'host_only',
      allowPublicSignup: true,
    },
    auditLogs: [],
    playEvents: [],
    syncJobs: [],
  };
}

class Store {
  public data: Database;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.data = this.load();
  }

  private load(): Database {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<Database>;
        const defaults = createInitialDatabase();
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : defaults.categories,
          tracks: Array.isArray(parsed.tracks) ? parsed.tracks : defaults.tracks,
          playlists: Array.isArray(parsed.playlists) ? parsed.playlists : defaults.playlists,
          settings: parsed.settings ? { ...defaults.settings, ...parsed.settings, ads: { ...defaults.settings.ads, ...(parsed.settings.ads || {}) } } : defaults.settings,
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
          playEvents: Array.isArray(parsed.playEvents) ? parsed.playEvents : [],
          syncJobs: Array.isArray(parsed.syncJobs) ? parsed.syncJobs : [],
        };
      }
    } catch (err) {
      console.error('[db] Failed to load existing db.json, recreating backup:', err);
      if (fs.existsSync(DB_PATH)) {
        fs.copyFileSync(DB_PATH, `${DB_PATH}.corrupt.${Date.now()}`);
      }
    }
    const fresh = createInitialDatabase();
    this.writeNow(fresh);
    return fresh;
  }

  private writeNow(data: Database): void {
    const tmp = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, DB_PATH);
  }

  public save(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.writeNow(this.data);
    }, 60);
  }

  public saveSync(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeNow(this.data);
  }

  public logAudit(entry: Omit<AuditLog, 'id' | 'createdAt'>): void {
    this.data.auditLogs.unshift({
      ...entry,
      id: createId('aud'),
      createdAt: Date.now(),
    });
    if (this.data.auditLogs.length > 500) {
      this.data.auditLogs = this.data.auditLogs.slice(0, 500);
    }
    this.save();
  }

  public recordPlayEvent(event: Omit<PlayEvent, 'id' | 'timestamp'>): void {
    this.data.playEvents.unshift({
      ...event,
      id: createId('evt'),
      timestamp: Date.now(),
    });
    if (this.data.playEvents.length > 5000) {
      this.data.playEvents = this.data.playEvents.slice(0, 5000);
    }
    this.save();
  }
}

export const db = new Store();
