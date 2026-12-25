import React, { useState } from 'react';
import { ListPlus, Plus, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

const COVER_PRESETS = [
  '/covers/hindi_midnight.jpg',
  '/covers/hindi_acoustic.jpg',
  '/covers/bhojpuri_beats.jpg',
  '/covers/bhojpuri_folk.jpg',
  '/covers/podcast_tech.jpg',
  '/covers/podcast_stories.jpg',
];

export const PlaylistModal: React.FC = () => {
  const {
    isPlaylistModalOpen,
    playlistModalTrack,
    closePlaylistModal,
    playlists,
    createPlaylist,
    addTrackToPlaylist,
  } = useApp();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0]);
  const [creating, setCreating] = useState(false);

  if (!isPlaylistModalOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    const created = await createPlaylist(name.trim(), description.trim(), coverUrl);
    setCreating(false);
    if (created && playlistModalTrack) {
      await addTrackToPlaylist(created.id, playlistModalTrack.id);
    }
    if (created) {
      setName('');
      setDescription('');
      closePlaylistModal();
    }
  };

  return (
    <div className="modal-backdrop" onClick={closePlaylistModal}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <ListPlus size={20} color="#0a84ff" />
            {playlistModalTrack ? 'Add to Playlist' : 'Create Playlist'}
          </h2>
          <button type="button" className="icon-btn" onClick={closePlaylistModal}>
            <X size={18} />
          </button>
        </div>

        {playlistModalTrack && playlists.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 8 }}>
              Add <strong>{playlistModalTrack.title}</strong> to:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
              {playlists.map((pl) => {
                const alreadyIn = pl.trackIds.includes(playlistModalTrack.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    disabled={alreadyIn}
                    onClick={async () => {
                      await addTrackToPlaylist(pl.id, playlistModalTrack.id);
                      closePlaylistModal();
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'rgba(255,255,255,0.05)',
                      textAlign: 'left',
                      opacity: alreadyIn ? 0.5 : 1,
                    }}
                  >
                    <img src={pl.coverUrl} alt="" style={{ width: 36, height: 36, borderRadius: 7, objectFit: 'cover' }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{pl.name}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {pl.trackIds.length} items {alreadyIn ? '· Already added' : ''}
                      </div>
                    </div>
                    <Plus size={16} color="#56b4ff" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field">
            <label htmlFor="pl-name">New Playlist Name</label>
            <input
              id="pl-name"
              type="text"
              className="input"
              placeholder="e.g. Late Night Classics"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="pl-desc">Description</label>
            <input
              id="pl-desc"
              type="text"
              className="input"
              placeholder="Short mood or vibe description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Choose Cover</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
              {COVER_PRESETS.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setCoverUrl(src)}
                  style={{
                    borderRadius: 8,
                    overflow: 'hidden',
                    border: coverUrl === src ? '2px solid #0a84ff' : '2px solid transparent',
                    aspectRatio: '1/1',
                  }}
                >
                  <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </button>
              ))}
            </div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={creating}>
            {creating ? 'Creating...' : playlistModalTrack ? 'Create & Add Song' : 'Create Playlist'}
          </button>
        </form>
      </div>
    </div>
  );
};
