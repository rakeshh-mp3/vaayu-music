import React, { useState } from 'react';
import {
  AudioLines,
  LogOut,
  Radio,
  Search,
  Server,
  ShieldCheck,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { ServerModal } from './ServerModal';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerPartyContext';

export const TopBar: React.FC = () => {
  const { searchQuery, setSearchQuery, setPage, isOnline } = useApp();
  const { user, needsOwnerSetup, openAuthModal, logout } = useAuth();
  const { partyRoom } = usePlayer();
  const [serverModalOpen, setServerModalOpen] = useState(false);

  return (
    <>
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="mobile-brand" onClick={() => setPage('home')}>
          <div className="brand-mark" style={{ width: 30, height: 30, borderRadius: 8 }}>
            <AudioLines size={16} color="#fff" />
          </div>
          <span>Vaayu</span>
        </button>

        <div className="topbar-search">
          <Search size={17} className="topbar-search-icon" />
          <input
            id="global-search-input"
            type="search"
            placeholder="Search Hindi, Bhojpuri, podcasts, artists..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim()) setPage('search');
            }}
            onFocus={() => setPage('search')}
          />
        </div>
      </div>

      <div className="topbar-right">
        {!isOnline && (
          <span className="pill-tag amber" title="Offline Mode active">
            <WifiOff size={13} /> Offline
          </span>
        )}

        {partyRoom && (
          <button
            type="button"
            className="pill-tag green"
            onClick={() => setPage('party')}
            style={{ cursor: 'pointer', height: 34, padding: '0 12px' }}
          >
            <Radio size={13} /> {partyRoom.code} · {partyRoom.members.length}/4
          </button>
        )}

        <button
          id="server-url-btn"
          type="button"
          className="icon-btn"
          aria-label="Backend Server URL"
          onClick={() => setServerModalOpen(true)}
          title="Backend Server URL"
        >
          <Server size={17} />
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label="Search"
          onClick={() => setPage('search')}
          title="Search"
        >
          <Search size={18} />
        </button>

        {user ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {user.role === 'owner' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPage('admin')}
                title="Owner Admin Dashboard"
              >
                <ShieldCheck size={15} /> Admin
              </button>
            )}
            <span className="pill-tag blue" style={{ height: 34, padding: '0 12px' }}>
              <UserIcon size={13} /> {user.displayName}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void logout()}
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut size={17} />
            </button>
          </div>
        ) : (
          <button
            id="signin-btn"
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openAuthModal(needsOwnerSetup ? 'setup-owner' : 'login')}
          >
            {needsOwnerSetup ? 'Setup Owner' : 'Sign In'}
          </button>
        )}
      </div>
    </header>
    <ServerModal open={serverModalOpen} onClose={() => setServerModalOpen(false)} />
    </>
  );
};
