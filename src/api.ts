import type {
  AdminStats,
  AppConfigResponse,
  Category,
  DriveStatus,
  Playlist,
  Track,
  User,
} from './types';

const TOKEN_KEY = 'vaayu_auth_token';
const SERVER_URL_KEY = 'vaayu_server_url';

// Allow configuring API origin dynamically (Android APK) or via Vite env at build time
export function getServerBaseUrl(): string {
  try {
    const saved = localStorage.getItem(SERVER_URL_KEY);
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch {
    // Ignore storage errors
  }
  return String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
}

export function setServerBaseUrl(url: string | null): void {
  try {
    if (url && url.trim()) {
      localStorage.setItem(SERVER_URL_KEY, url.trim().replace(/\/+$/, ''));
    } else {
      localStorage.removeItem(SERVER_URL_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${getServerBaseUrl()}${path}`;
}

export function resolveWsUrl(): string {
  const dynamicBase = getServerBaseUrl();
  if (dynamicBase) {
    return `${dynamicBase.replace(/^http/i, 'ws')}/ws/party`;
  }
  if (import.meta.env.VITE_WS_URL) return String(import.meta.env.VITE_WS_URL);
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/party`;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(resolveApiUrl(path), {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) msg = String(data.error);
    } catch {
      // Non-JSON error
    }
    throw new Error(msg);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getConfig: () => request<AppConfigResponse>('/api/config'),
  getCatalog: () => request<{ categories: Category[]; tracks: Track[]; playlists: Playlist[] }>('/api/catalog'),
  search: (q: string) =>
    request<{ tracks: Track[]; categories: Category[]; playlists: Playlist[] }>(
      `/api/search?q=${encodeURIComponent(q)}`
    ),
  getStreamUrl: (trackId: string) =>
    request<{ trackId: string; url: string; downloadUrl: string; expiresAt: number; mimeType: string; fileSizeBytes: number }>(
      `/api/tracks/${encodeURIComponent(trackId)}/stream-url`
    ),

  // Auth
  setupOwner: (payload: { email: string; password: string; displayName: string }) =>
    request<{ user: User; token: string }>('/api/auth/setup-owner', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: { email: string; password: string; displayName: string }) =>
    request<{ user: User; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: User }>('/api/auth/me'),

  // Library
  toggleFavorite: (trackId: string) =>
    request<{ favorites: string[]; isFavorite: boolean }>(`/api/library/favorites/${encodeURIComponent(trackId)}`, {
      method: 'POST',
    }),
  recordRecent: (trackId: string) =>
    request<{ ok: boolean }>(`/api/library/recent/${encodeURIComponent(trackId)}`, { method: 'POST' }),
  getPlaylists: () => request<{ playlists: Playlist[] }>('/api/playlists'),
  createPlaylist: (payload: { name: string; description?: string; coverUrl?: string; isPublic?: boolean }) =>
    request<{ playlist: Playlist }>('/api/playlists', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  addTrackToPlaylist: (playlistId: string, trackId: string) =>
    request<{ playlist: Playlist }>(`/api/playlists/${encodeURIComponent(playlistId)}/tracks`, {
      method: 'POST',
      body: JSON.stringify({ trackId }),
    }),
  removeTrackFromPlaylist: (playlistId: string, trackId: string) =>
    request<{ playlist: Playlist }>(
      `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
      { method: 'DELETE' }
    ),
  deletePlaylist: (playlistId: string) =>
    request<{ ok: boolean }>(`/api/playlists/${encodeURIComponent(playlistId)}`, { method: 'DELETE' }),
  updatePlaylist: (playlistId: string, patch: Partial<Playlist>) =>
    request<{ playlist: Playlist }>(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  // Party info
  checkPartyRoom: (code: string) =>
    request<{ room: { code: string; memberCount: number; maxDevices: number; isFull: boolean } }>(
      `/api/party/${encodeURIComponent(code)}`
    ),

  // Admin
  adminGetStats: () => request<AdminStats>('/api/admin/stats'),
  adminDriveStatus: () => request<DriveStatus>('/api/admin/drive/status'),
  adminSaveDriveConfig: (payload: {
    mode: 'oauth' | 'service_account';
    clientId?: string;
    clientSecret?: string;
    redirectUri?: string;
    refreshToken?: string;
    serviceAccountJson?: string;
    rootFolderId: string;
  }) =>
    request<DriveStatus>('/api/admin/drive/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminGetDriveAuthUrl: () => request<{ url: string }>('/api/admin/drive/auth-url'),
  adminListDriveFolders: (parentId?: string) =>
    request<{ folders: Array<{ id: string; name: string }> }>(
      `/api/admin/drive/folders${parentId ? `?parentId=${encodeURIComponent(parentId)}` : ''}`
    ),
  adminSyncDrive: () =>
    request<{ job: any; status: DriveStatus }>('/api/admin/drive/sync', { method: 'POST' }),
  adminDisconnectDrive: () =>
    request<DriveStatus>('/api/admin/drive/disconnect', { method: 'DELETE' }),

  adminCreateCategory: (payload: {
    name: string;
    description?: string;
    contentType: 'music' | 'podcast';
    coverUrl?: string;
    driveFolderName?: string;
  }) =>
    request<{ category: Category }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  adminDeleteCategory: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/categories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adminUploadCover: (file: File) => {
    const fd = new FormData();
    fd.append('cover', file);
    return request<{ coverUrl: string }>('/api/admin/upload-cover', { method: 'POST', body: fd });
  },
  adminUploadTrack: (formData: FormData) =>
    request<{ track: Track }>('/api/admin/tracks/upload', { method: 'POST', body: formData }),
  adminUpdateTrack: (id: string, patch: Partial<Track>) =>
    request<{ track: Track }>(`/api/admin/tracks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  adminDeleteTrack: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/tracks/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  adminGetSettings: () => request<{ settings: any }>('/api/admin/settings'),
  adminUpdateSettings: (payload: Record<string, unknown>) =>
    request<{ settings: any }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
};
