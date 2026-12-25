import React from 'react';
import { Compass, Download, Home, Library, Radio } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavPage } from '../types';

export const BottomNav: React.FC = () => {
  const { page, setPage } = useApp();
  const items: Array<{ id: NavPage; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home size={20} /> },
    { id: 'explore', label: 'Explore', icon: <Compass size={20} /> },
    { id: 'library', label: 'Library', icon: <Library size={20} /> },
    { id: 'downloads', label: 'Offline', icon: <Download size={20} /> },
    { id: 'party', label: 'Party', icon: <Radio size={20} /> },
  ];

  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      <div className="bottom-nav-inner">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`bnav-btn ${page === item.id ? 'active' : ''}`}
            onClick={() => setPage(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
};
