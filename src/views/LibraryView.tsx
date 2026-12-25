import React, { useState } from 'react';
import { Clock, Heart, ListMusic, Play, Plus, Trash2 } from 'lucide-react';
import { TrackRow } from '../components/TrackRow';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerPartyContext';

export const LibraryView: React.FC = () => {
  const {
    tracks,
    playlists,
    localFavorites,
    localRecent,
    openPlaylistModal,
    deletePlaylist,
    removeTrackFromPlaylist,
  } = useApp();
  const { user } = useAuth();
  const { queue, removeFromQueue, clearQueue, playTrack } = usePlayer();
  const [tab, setTab] = useState<'favorites' | 'playlists' | 'recent' | 'queue'>('favorites');

  const favIds = user ? user.favorites : localFavorites;
  const favTracks = favIds
    .map((id) => tracks.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const recentSrc = user ? user.recentlyPlayed : localRecent;
  const recentTracks = recentSrc
    .map((r) => tracks.find((t) => t.id === r.trackId))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Your Library</h1>
          <p className="page-subtitle">Favorites, playlists, recently played history, and active queue.</p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openPlaylistModal(null)}>
          <Plus size={16} /> New Playlist
        </button>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'favorites' ? 'active' : ''}`} onClick={() => setTab('favorites')}>
          Favorites ({favTracks.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'playlists' ? 'active' : ''}`} onClick={() => setTab('playlists')}>
          Playlists ({playlists.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'recent' ? 'active' : ''}`} onClick={() => setTab('recent')}>
          Recently Played ({recentTracks.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'queue' ? 'active' : ''}`} onClick={() => setTab('queue')}>
          Queue ({queue.length})
        </button>
      </div>

      {tab === 'favorites' &&
        (favTracks.length === 0 ? (
          <div className="empty-state">
            <Heart size={32} />
            <h3>No favorites yet</h3>
            <p>Tap the heart icon on any song or podcast to save it here.</p>
          </div>
        ) : (
          <div className="track-list">
            {favTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextList={favTracks} />
            ))}
          </div>
        ))}

      {tab === 'playlists' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {playlists.length === 0 ? (
            <div className="empty-state">
              <ListMusic size={32} />
              <h3>No playlists created yet</h3>
              <p>Create your first playlist to organize Hindi, Bhojpuri, or Podcast mixes.</p>
            </div>
          ) : (
            playlists.map((pl) => {
              const items = pl.trackIds
                .map((id) => tracks.find((t) => t.id === id))
                .filter((t): t is NonNullable<typeof t> => Boolean(t));
              const canEdit = user && (user.role === 'owner' || user.id === pl.ownerId);
              return (
                <div key={pl.id} className="panel">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 14, flexWrap: 'wrap' }}>
                    <img
                      src={pl.coverUrl}
                      alt={pl.name}
                      style={{ width: 68, height: 68, borderRadius: 12, objectFit: 'cover' }}
                    />
                    <div style={{ flex: 1, minWidth: 160 }}>
                      <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.15rem' }}>{pl.name}</h3>
                      <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {pl.description || `${items.length} tracks`}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {items.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void playTrack(items[0], items)}
                        >
                          <Play size={14} fill="#fff" /> Play All
                        </button>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => void deletePlaylist(pl.id)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      )}
                    </div>
                  </div>

                  {items.length === 0 ? (
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                      This playlist is empty. Click the playlist icon on any song to add it here.
                    </p>
                  ) : (
                    <div className="track-list">
                      {items.map((t, i) => (
                        <TrackRow
                          key={t.id}
                          track={t}
                          index={i}
                          contextList={items}
                          extraAction={
                            canEdit ? (
                              <button
                                type="button"
                                className="icon-btn"
                                title="Remove from playlist"
                                onClick={() => void removeTrackFromPlaylist(pl.id, t.id)}
                              >
                                <Trash2 size={15} />
                              </button>
                            ) : undefined
                          }
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'recent' &&
        (recentTracks.length === 0 ? (
          <div className="empty-state">
            <Clock size={32} />
            <h3>No listening history yet</h3>
            <p>Play a song or podcast and it will appear right here.</p>
          </div>
        ) : (
          <div className="track-list">
            {recentTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} contextList={recentTracks} />
            ))}
          </div>
        ))}

      {tab === 'queue' && (
        <div>
          {queue.length > 0 && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearQueue}>
                Clear Queue
              </button>
            </div>
          )}
          {queue.length === 0 ? (
            <div className="empty-state">
              <ListMusic size={32} />
              <h3>Up Next queue is empty</h3>
              <p>Click the + icon on any track to line it up next.</p>
            </div>
          ) : (
            <div className="track-list">
              {queue.map((t, i) => (
                <TrackRow
                  key={`${t.id}_${i}`}
                  track={t}
                  index={i}
                  contextList={queue}
                  extraAction={
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeFromQueue(i)}
                      title="Remove from queue"
                    >
                      <Trash2 size={15} />
                    </button>
                  }
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
