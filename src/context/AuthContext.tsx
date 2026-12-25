import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setStoredToken } from '../api';
import type { AdSettings, User } from '../types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  needsOwnerSetup: boolean;
  ads: AdSettings | null;
  allowPublicSignup: boolean;
  authModalOpen: boolean;
  authModalMode: 'login' | 'register' | 'setup-owner';
  openAuthModal: (mode?: 'login' | 'register' | 'setup-owner') => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  setupOwner: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  setUserFavorites: (favorites: string[]) => void;
  pushUserRecent: (trackId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false);
  const [ads, setAds] = useState<AdSettings | null>(null);
  const [allowPublicSignup, setAllowPublicSignup] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'setup-owner'>('login');

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await api.getConfig();
      setUser(cfg.user);
      setNeedsOwnerSetup(cfg.needsOwnerSetup);
      setAds(cfg.ads);
      setAllowPublicSignup(cfg.allowPublicSignup);
    } catch {
      // Offline mode — preserve current state gracefully
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const openAuthModal = useCallback(
    (mode?: 'login' | 'register' | 'setup-owner') => {
      if (mode) setAuthModalMode(mode);
      else setAuthModalMode(needsOwnerSetup ? 'setup-owner' : 'login');
      setAuthModalOpen(true);
    },
    [needsOwnerSetup]
  );

  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
  }, []);

  const register = useCallback(async (email: string, password: string, displayName: string) => {
    const res = await api.register({ email, password, displayName });
    setStoredToken(res.token);
    setUser(res.user);
    setAuthModalOpen(false);
  }, []);

  const setupOwner = useCallback(async (email: string, password: string, displayName: string) => {
    const res = await api.setupOwner({ email, password, displayName });
    setStoredToken(res.token);
    setUser(res.user);
    setNeedsOwnerSetup(false);
    setAuthModalOpen(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session even if offline
    }
    setStoredToken(null);
    setUser(null);
  }, []);

  const setUserFavorites = useCallback((favorites: string[]) => {
    setUser((prev) => (prev ? { ...prev, favorites } : null));
  }, []);

  const pushUserRecent = useCallback((trackId: string) => {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            recentlyPlayed: [
              { trackId, playedAt: Date.now() },
              ...prev.recentlyPlayed.filter((r) => r.trackId !== trackId),
            ].slice(0, 40),
          }
        : null
    );
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsOwnerSetup,
        ads,
        allowPublicSignup,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        setupOwner,
        logout,
        refreshConfig,
        setUserFavorites,
        pushUserRecent,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
