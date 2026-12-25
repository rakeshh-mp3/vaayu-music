import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, resolveApiUrl } from '../api';
import type { Category, DownloadedTrack, NavPage, Playlist, Track } from '../types';
import {
  listOfflineTracks,
  removeOfflineTrack,
  saveOfflineTrack,
} from '../utils/offlineStorage';
import { useAuth } from './AuthContext';

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'error';
}

interface AppContextValue {
  page: NavPage;
  setPage: (p: NavPage) => void;
  selectedCategoryId: string | null;
  setSelectedCategoryId: (id: string | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  categories: Category[];
  tracks: Track[];
  playlists: Playlist[];
  downloads: DownloadedTrack[];
  downloadingIds: string[];
  localFavorites: string[];
  localRecent: Array<{ trackId: string; playedAt: number }>;
  playlistModalTrack: Track | null;
  openPlaylistModal: (track: Track | null) => void;
  closePlaylistModal: () => void;
  isPlaylistModalOpen: boolean;
  isOnline: boolean;
  loadingCatalog: boolean;
  toasts: ToastItem[];
  notify: (message: string, variant?: 'info' | 'success' | 'error') => void;
  refreshCatalog: () => Promise<void>;
  refreshDownloads: () => Promise<void>;
  toggleFavorite: (trackId: string) => Promise<void>;
  isFavorite: (trackId: string) => boolean;
  recordRecent: (trackId: string) => void;
  downloadTrack: (track: Track) => Promise<void>;
  deleteDownload: (trackId: string) => Promise<void>;
  isDownloaded: (trackId: string) => boolean;
  createPlaylist: (name: string, description?: string, coverUrl?: string) => Promise<Playlist | null>;
  addTrackToPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
}

const LOCAL_FAV_KEY = 'vaayu_local_favorites';
const LOCAL_RECENT_KEY = 'vaayu_local_recent';
const CATALOG_CACHE_KEY = 'vaayu_catalog_cache';

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, setUserFavorites, pushUserRecent, openAuthModal } = useAuth();
  const [page, setPageState] = useState<NavPage>('home');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [downloads, setDownloads] = useState<DownloadedTrack[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [playlistModalTrack, setPlaylistModalTrack] = useState<Track | null>(null);

  const [localFavorites, setLocalFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_FAV_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [localRecent, setLocalRecent] = useState<Array<{ trackId: string; playedAt: number }>>(() => {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const notify = useCallback((message: string, variant: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const setPage = useCallback((p: NavPage) => {
    setPageState(p);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshDownloads = useCallback(async () => {
    const items = await listOfflineTracks();
    setDownloads(items);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await api.getCatalog();
      setCategories(data.categories);
      setTracks(data.tracks);
      if (user) {
        try {
          const pl = await api.getPlaylists();
          setPlaylists(pl.playlists);
        } catch {
          setPlaylists(data.playlists);
        }
      } else {
        setPlaylists(data.playlists);
      }
      try {
        localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(data));
      } catch {
        // Ignore storage quota
      }
    } catch {
      // Offline fallback to cached catalog
      try {
        const cached = localStorage.getItem(CATALOG_CACHE_KEY);
        if (cached) {
          const data = JSON.parse(cached);
          setCategories(data.categories || []);
          setTracks(data.tracks || []);
          setPlaylists(data.playlists || []);
        }
      } catch {
        // Ignore
      }
    } finally {
      setLoadingCatalog(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshCatalog();
    void refreshDownloads();
  }, [refreshCatalog, refreshDownloads]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      notify('Back online — streaming restored.', 'success');
      void refreshCatalog();
    };
    const onOffline = () => {
      setIsOnline(false);
      notify('You are offline. Downloaded songs remain playable.', 'info');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [notify, refreshCatalog]);

  // Support deep link ?party=CODE
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('party')) {
      setPageState('party');
    }
  }, []);

  const isFavorite = useCallback(
    (trackId: string) => {
      if (user) return user.favorites.includes(trackId);
      return localFavorites.includes(trackId);
    },
    [user, localFavorites]
  );

  const toggleFavorite = useCallback(
    async (trackId: string) => {
      if (user) {
        try {
          const res = await api.toggleFavorite(trackId);
          setUserFavorites(res.favorites);
          notify(res.isFavorite ? 'Added to Favorites' : 'Removed from Favorites', 'success');
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to update favorite', 'error');
        }
        return;
      }
      setLocalFavorites((prev) => {
        const exists = prev.includes(trackId);
        const next = exists ? prev.filter((id) => id !== trackId) : [trackId, ...prev];
        localStorage.setItem(LOCAL_FAV_KEY, JSON.stringify(next));
        notify(exists ? 'Removed from Favorites' : 'Added to Favorites (saved on device)', 'success');
        return next;
      });
    },
    [user, setUserFavorites, notify]
  );

  const recordRecent = useCallback(
    (trackId: string) => {
      const next = [
        { trackId, playedAt: Date.now() },
        ...localRecent.filter((r) => r.trackId !== trackId),
      ].slice(0, 40);
      setLocalRecent(next);
      try {
        localStorage.setItem(LOCAL_RECENT_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      if (user) {
        pushUserRecent(trackId);
        void api.recordRecent(trackId).catch(() => undefined);
      }
    },
    [localRecent, user, pushUserRecent]
  );

  const isDownloaded = useCallback(
    (trackId: string) => downloads.some((d) => d.id === trackId),
    [downloads]
  );

  const downloadTrack = useCallback(
    async (track: Track) => {
      if (downloadingIds.includes(track.id)) return;
      if (isDownloaded(track.id)) {
        notify(`"${track.title}" is already saved offline.`, 'info');
        return;
      }
      setDownloadingIds((prev) => [...prev, track.id]);
      try {
        const signed = await api.getStreamUrl(track.id);
        const audioRes = await fetch(resolveApiUrl(signed.downloadUrl));
        if (!audioRes.ok) throw new Error(`Download failed (${audioRes.status})`);
        const audioBlob = await audioRes.blob();

        let coverBlob: Blob | undefined;
        try {
          const coverRes = await fetch(resolveApiUrl(track.coverUrl));
          if (coverRes.ok) coverBlob = await coverRes.blob();
        } catch {
          // Optional cover blob
        }

        await saveOfflineTrack(track, audioBlob, coverBlob);
        await refreshDownloads();
        notify(`Downloaded "${track.title}" for offline playback.`, 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Download failed.', 'error');
      } finally {
        setDownloadingIds((prev) => prev.filter((id) => id !== track.id));
      }
    },
    [downloadingIds, isDownloaded, notify, refreshDownloads]
  );

  const deleteDownload = useCallback(
    async (trackId: string) => {
      try {
        await removeOfflineTrack(trackId);
        await refreshDownloads();
        notify('Removed from offline downloads.', 'success');
      } catch {
        notify('Could not delete offline file.', 'error');
      }
    },
    [notify, refreshDownloads]
  );

  const openPlaylistModal = useCallback((track: Track | null) => {
    setPlaylistModalTrack(track);
    setIsPlaylistModalOpen(true);
  }, []);

  const closePlaylistModal = useCallback(() => {
    setIsPlaylistModalOpen(false);
    setPlaylistModalTrack(null);
  }, []);

  const createPlaylist = useCallback(
    async (name: string, description = '', coverUrl = '/covers/hindi_midnight.jpg') => {
      if (!user) {
        openAuthModal('login');
        notify('Sign in to create and save playlists.', 'info');
        return null;
      }
      try {
        const res = await api.createPlaylist({ name, description, coverUrl });
        setPlaylists((prev) => [res.playlist, ...prev]);
        notify(`Playlist "${res.playlist.name}" created.`, 'success');
        return res.playlist;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not create playlist.', 'error');
        return null;
      }
    },
    [user, openAuthModal, notify]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      if (!user) {
        openAuthModal('login');
        return;
      }
      try {
        const res = await api.addTrackToPlaylist(playlistId, trackId);
        setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? res.playlist : p)));
        notify(`Added to "${res.playlist.name}".`, 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not add song to playlist.', 'error');
      }
    },
    [user, openAuthModal, notify]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: string, trackId: string) => {
      try {
        const res = await api.removeTrackFromPlaylist(playlistId, trackId);
        setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? res.playlist : p)));
        notify('Removed from playlist.', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not remove song.', 'error');
      }
    },
    [notify]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      try {
        await api.deletePlaylist(playlistId);
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        notify('Playlist deleted.', 'success');
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not delete playlist.', 'error');
      }
    },
    [notify]
  );

  return (
    <AppContext.Provider
      value={{
        page,
        setPage,
        selectedCategoryId,
        setSelectedCategoryId,
        searchQuery,
        setSearchQuery,
        categories,
        tracks,
        playlists,
        downloads,
        downloadingIds,
        localFavorites,
        localRecent,
        playlistModalTrack,
        openPlaylistModal,
        closePlaylistModal,
        isPlaylistModalOpen,
        isOnline,
        loadingCatalog,
        toasts,
        notify,
        refreshCatalog,
        refreshDownloads,
        toggleFavorite,
        isFavorite,
        recordRecent,
        downloadTrack,
        deleteDownload,
        isDownloaded,
        createPlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        deletePlaylist,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
