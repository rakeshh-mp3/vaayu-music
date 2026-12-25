import React, { useMemo } from 'react';
import { FolderOpen, Play } from 'lucide-react';
import { TrackRow } from '../components/TrackRow';
import { useApp } from '../context/AppContext';
import { usePlayer } from '../context/PlayerPartyContext';

export const ExploreView: React.FC = () => {
  const { categories, tracks, playlists, selectedCategoryId, setSelectedCategoryId } = useApp();
  const { playTrack } = usePlayer();

  const selectedCategory = categories.find((c) => c.id === selectedCategoryId) || null;

  const displayedTracks = useMemo(() => {
    if (!selectedCategory) return tracks;
    return tracks.filter((t) => t.categoryId === selectedCategory.id);
  }, [tracks, selectedCategory]);

  // Group tracks by Google Drive folder path for clear folder-based organization
  const folderGroups = useMemo(() => {
    const map = new Map<string, typeof tracks>();
    for (const t of displayedTracks) {
      const folder = t.driveFolderPath || 'General Library';
      if (!map.has(folder)) map.set(folder, []);
      map.get(folder)!.push(t);
    }
    return Array.from(map.entries());
  }, [displayedTracks]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Explore</h1>
          <p className="page-subtitle">
            Browse Hindi Songs, Bhojpuri Songs, Podcasts, and folders synced from Google Drive.
          </p>
        </div>
        {selectedCategory && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSelectedCategoryId(null)}
          >
            Show All Categories
          </button>
        )}
      </div>

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">Categories</h2>
        </div>
        <div className="explore-cats">
          {categories.map((cat) => {
            const count = tracks.filter((t) => t.categoryId === cat.id).length;
            const active = selectedCategoryId === cat.id;
            return (
              <div
                key={cat.id}
                className="cat-banner"
                onClick={() => setSelectedCategoryId(active ? null : cat.id)}
                style={{
                  outline: active ? '2px solid #0a84ff' : 'none',
                  outlineOffset: 2,
                }}
              >
                <img src={cat.coverUrl} alt={cat.name} />
                <div className="cat-banner-scrim" />
                <div className="cat-banner-body">
                  <h3>{cat.name}</h3>
                  <p>
                    {count} {cat.contentType === 'podcast' ? 'episodes' : 'tracks'}
                    {cat.driveFolderName ? ` · Folder: ${cat.driveFolderName}` : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {!selectedCategory && playlists.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title">Curated Playlists</h2>
          </div>
          <div className="card-grid">
            {playlists.map((pl) => {
              const plTracks = pl.trackIds
                .map((id) => tracks.find((t) => t.id === id))
                .filter((t): t is NonNullable<typeof t> => Boolean(t));
              return (
                <div
                  key={pl.id}
                  className="album-card"
                  onClick={() => {
                    if (plTracks.length > 0) void playTrack(plTracks[0], plTracks);
                  }}
                >
                  <div className="album-cover-wrap">
                    <img src={pl.coverUrl} alt={pl.name} className="album-cover" />
                    <span className="album-tag">{plTracks.length} tracks</span>
                    <button
                      type="button"
                      className="album-play-fab"
                      aria-label={`Play playlist ${pl.name}`}
                    >
                      <Play size={18} fill="#fff" style={{ marginLeft: 2 }} />
                    </button>
                  </div>
                  <div>
                    <h3 className="album-title">{pl.name}</h3>
                    <p className="album-sub">{pl.description || 'Playlist'}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="section">
        <div className="section-header">
          <h2 className="section-title">
            {selectedCategory ? selectedCategory.name : 'Organized by Drive Folders'}
          </h2>
        </div>

        {folderGroups.length === 0 ? (
          <div className="empty-state">
            <h3>No songs found in this category</h3>
            <p>Upload audio or sync your Google Drive folder from the Admin Panel.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {folderGroups.map(([folderPath, items]) => (
              <div key={folderPath} className="panel" style={{ padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.94rem' }}>
                    <FolderOpen size={17} color="#56b4ff" />
                    {folderPath}
                    <span className="pill-tag">{items.length}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void playTrack(items[0], items)}
                  >
                    <Play size={13} fill="#fff" /> Play Folder
                  </button>
                </div>
                <div className="track-list">
                  {items.map((t, i) => (
                    <TrackRow key={t.id} track={t} index={i} contextList={items} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
