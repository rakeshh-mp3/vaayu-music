import React, { useEffect, useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import { api } from '../api';
import { TrackRow } from '../components/TrackRow';
import { useApp } from '../context/AppContext';
import type { Category, Playlist, Track } from '../types';

export const SearchView: React.FC = () => {
  const { searchQuery, setSearchQuery, tracks, categories, playlists, setSelectedCategoryId, setPage } = useApp();
  const [results, setResults] = useState<{ tracks: Track[]; categories: Category[]; playlists: Playlist[] }>({
    tracks: [],
    categories: [],
    playlists: [],
  });
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setResults({ tracks: [], categories: [], playlists: [] });
      return;
    }

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.search(q);
        setResults(res);
      } catch {
        // Offline local search fallback
        const lower = q.toLowerCase();
        setResults({
          tracks: tracks.filter(
            (t) =>
              t.title.toLowerCase().includes(lower) ||
              t.artist.toLowerCase().includes(lower) ||
              t.album.toLowerCase().includes(lower)
          ),
          categories: categories.filter((c) => c.name.toLowerCase().includes(lower)),
          playlists: playlists.filter((p) => p.name.toLowerCase().includes(lower)),
        });
      } finally {
        setSearching(false);
      }
    }, 180);

    return () => window.clearTimeout(timer);
  }, [searchQuery, tracks, categories, playlists]);

  const hasQuery = searchQuery.trim().length > 0;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Search</h1>
          <p className="page-subtitle">Find Hindi songs, Bhojpuri tracks, podcasts, folders, and playlists.</p>
        </div>
      </div>

      <div style={{ position: 'relative', maxWidth: 640, marginBottom: 26 }}>
        <SearchIcon
          size={19}
          style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
        />
        <input
          type="search"
          className="input"
          placeholder="Try typing: Hindi, Bhojpuri, Dhol, Raat, Podcast..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ paddingLeft: 46, height: 48, borderRadius: 999, fontSize: '0.96rem' }}
          autoFocus
        />
      </div>

      {!hasQuery ? (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title">Browse Quick Genres</h2>
          </div>
          <div className="category-chips" style={{ flexWrap: 'wrap' }}>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className="chip"
                onClick={() => {
                  setSelectedCategoryId(cat.id);
                  setPage('explore');
                }}
              >
                {cat.name}
              </button>
            ))}
            <button type="button" className="chip" onClick={() => setSearchQuery('Lo-Fi')}>
              Lo-Fi
            </button>
            <button type="button" className="chip" onClick={() => setSearchQuery('Dhol')}>
              Dhol
            </button>
            <button type="button" className="chip" onClick={() => setSearchQuery('EP')}>
              Podcast Episodes
            </button>
          </div>
        </section>
      ) : searching ? (
        <p style={{ color: 'var(--text-secondary)' }}>Searching library...</p>
      ) : results.tracks.length === 0 && results.categories.length === 0 ? (
        <div className="empty-state">
          <SearchIcon size={32} />
          <h3>No matches for "{searchQuery}"</h3>
          <p>Check spelling or try searching by artist, album, or Drive folder name.</p>
        </div>
      ) : (
        <>
          {results.categories.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Matching Categories</h2>
              </div>
              <div className="category-chips">
                {results.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className="chip active"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setPage('explore');
                    }}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {results.tracks.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Songs &amp; Podcasts ({results.tracks.length})</h2>
              </div>
              <div className="track-list">
                {results.tracks.map((t, i) => (
                  <TrackRow key={t.id} track={t} index={i} contextList={results.tracks} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
