import React from 'react';
import {
  AudioLines,
  Compass,
  Download,
  Home,
  Library,
  Radio,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerPartyContext';
import type { NavPage } from '../types';

export const Sidebar: React.FC = () => {
  const { page, setPage, playlists, downloads } = useApp();
  const { user, needsOwnerSetup } = useAuth();
  const { partyRoom } = usePlayer();

  const navItems: Array<{ id: NavPage; label: string; icon: React.ReactNode; badge?: string; live?: boolean }> = [
    { id: 'home', label: 'Home', icon: <Home size={19} /> },
    { id: 'explore', label: 'Explore', icon: <Compass size={19} /> },
    { id: 'search', label: 'Search', icon: <Search size={19} /> },
    { id: 'library', label: 'Library', icon: <Library size={19} /> },
    {
      id: 'downloads',
      label: 'Downloads',
      icon: <Download size={19} />,
      badge: downloads.length > 0 ? String(downloads.length) : undefined,
    },
    {
      id: 'party',
      label: 'Party Mode',
      icon: <Radio size={19} />,
      badge: partyRoom ? `${partyRoom.members.length}/4` : undefined,
      live: Boolean(partyRoom),
    },
  ];

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <button type="button" className="brand-row" onClick={() => setPage('home')}>
        <div className="brand-mark">
          <AudioLines size={20} color="#fff" />
        </div>
        <div style={{ textAlign: 'left' }}>
          <div className="brand-name">Vaayu</div>
          <div className="brand-sub">Music &amp; Party</div>
        </div>
      </button>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {navItems.map((item) => (
          <button
            key={item.id}
            id={`nav-${item.id}`}
            type="button"
            className={`nav-item ${page === item.id ? 'active' : ''}`}
            onClick={() => setPage(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge && (
              <span className={`nav-badge ${item.live ? 'live' : ''}`}>{item.badge}</span>
            )}
          </button>
        ))}

        {(user?.role === 'owner' || needsOwnerSetup) && (
          <button
            id="nav-admin"
            type="button"
            className={`nav-item ${page === 'admin' ? 'active' : ''}`}
            onClick={() => setPage('admin')}
            style={{ marginTop: 6 }}
          >
            <ShieldCheck size={19} />
            <span>{needsOwnerSetup && !user ? 'Owner Setup' : 'Admin Panel'}</span>
          </button>
        )}
      </div>

      {playlists.length > 0 && (
        <>
          <div className="nav-section-label">Playlists</div>
          <div className="sidebar-playlists">
            {playlists.slice(0, 6).map((pl) => (
              <button
                key={pl.id}
                type="button"
                className="sidebar-pl-btn"
                onClick={() => setPage('library')}
              >
                <img src={pl.coverUrl} alt="" className="sidebar-pl-thumb" />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{pl.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </aside>
  );
};
