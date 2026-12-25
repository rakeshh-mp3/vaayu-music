import React from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePlayer } from '../context/PlayerPartyContext';
import { formatDuration } from '../utils/format';

export const FullPlayer: React.FC = () => {
  const {
    isFavorite,
    toggleFavorite,
    isDownloaded,
    downloadingIds,
    downloadTrack,
    tracks,
    setPage,
  } = useApp();
  const {
    fullPlayerOpen,
    setFullPlayerOpen,
    currentTrack,
    isPlaying,
    isBuffering,
    isOfflinePlayback,
    currentTime,
    duration,
    volume,
    muted,
    shuffle,
    repeat,
    queue,
    partyRoom,
    canControlParty,
    isPartyHost,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    playTrack,
    removeFromQueue,
    clearQueue,
  } = usePlayer();

  if (!fullPlayerOpen || !currentTrack) return null;

  const liked = isFavorite(currentTrack.id);
  const saved = isDownloaded(currentTrack.id);
  const downloading = downloadingIds.includes(currentTrack.id);

  const displayedQueue = partyRoom
    ? partyRoom.queue
        .map((q) => ({ itemId: q.itemId, track: tracks.find((t) => t.id === q.trackId), addedBy: q.addedBy }))
        .filter((q) => Boolean(q.track))
    : queue.map((t, i) => ({ itemId: `${t.id}_${i}`, track: t, addedBy: '' }));

  return (
    <div className="full-player-backdrop" role="dialog" aria-modal="true" aria-label="Full Music Player">
      <div className="full-player-header">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setFullPlayerOpen(false)}
        >
          <ChevronDown size={18} /> Minimize
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isOfflinePlayback && <span className="pill-tag green">Playing Offline</span>}
          {currentTrack.source === 'drive' && <span className="pill-tag blue">Google Drive</span>}
          {partyRoom && (
            <button
              type="button"
              className="pill-tag green"
              onClick={() => {
                setFullPlayerOpen(false);
                setPage('party');
              }}
              style={{ cursor: 'pointer' }}
            >
              <Radio size={13} /> Party {partyRoom.code} ({partyRoom.members.length}/4)
            </button>
          )}
        </div>
      </div>

      <div className="full-player-grid">
        <div>
          <img src={currentTrack.coverUrl} alt={currentTrack.title} className="full-art" />
        </div>

        <div>
          <span className="pill-tag blue" style={{ marginBottom: 12 }}>
            {currentTrack.contentType === 'podcast' ? 'Podcast Episode' : 'Now Playing'}
          </span>
          <h2 style={{ margin: '0 0 6px', fontFamily: 'var(--font-display)', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', letterSpacing: '-0.03em' }}>
            {currentTrack.title}
          </h2>
          <p style={{ margin: '0 0 4px', color: 'var(--text-secondary)', fontSize: '1rem' }}>
            {currentTrack.artist}
          </p>
          <p style={{ margin: '0 0 22px', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
            {currentTrack.album}
            {currentTrack.driveFolderPath ? ` · ${currentTrack.driveFolderPath}` : ''}
          </p>

          <div className="seek-row" style={{ marginBottom: 18 }}>
            <span>{formatDuration(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 1)}
              step={0.1}
              value={Math.min(currentTime, Math.max(duration, 1))}
              onChange={(e) => seekTo(Number(e.target.value))}
              disabled={!canControlParty}
              className="range-slider"
              aria-label="Full player seek bar"
            />
            <span>{formatDuration(duration)}</span>
          </div>

          <div className="player-controls" style={{ justifyContent: 'space-between', maxWidth: 420, marginBottom: 20 }}>
            <button type="button" className={`icon-btn ${shuffle ? 'active' : ''}`} onClick={toggleShuffle} aria-label="Shuffle">
              <Shuffle size={20} />
            </button>
            <button type="button" className="icon-btn" onClick={playPrev} disabled={!canControlParty} aria-label="Previous">
              <SkipBack size={24} />
            </button>
            <button type="button" className="play-circle lg" onClick={togglePlay} disabled={!canControlParty} aria-label="Play or pause">
              {isBuffering ? (
                <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
              ) : isPlaying ? (
                <Pause size={26} fill="#fff" />
              ) : (
                <Play size={26} fill="#fff" style={{ marginLeft: 3 }} />
              )}
            </button>
            <button type="button" className="icon-btn" onClick={playNext} disabled={!canControlParty} aria-label="Next">
              <SkipForward size={24} />
            </button>
            <button type="button" className={`icon-btn ${repeat !== 'off' ? 'active' : ''}`} onClick={cycleRepeat} aria-label="Repeat">
              {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            </button>
          </div>

          {partyRoom && !isPartyHost && partyRoom.controlMode === 'host_only' && (
            <p style={{ color: 'var(--blue-bright)', fontSize: '0.82rem', marginBottom: 14 }}>
              Playback is synced to the Party Host. You can still adjust your local volume or add songs to the shared queue.
            </p>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void toggleFavorite(currentTrack.id)}
            >
              <Heart size={15} fill={liked ? '#56b4ff' : 'none'} color={liked ? '#56b4ff' : undefined} />
              {liked ? 'Favorited' : 'Favorite'}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void downloadTrack(currentTrack)}
              disabled={downloading}
            >
              {saved ? <Check size={15} color="#22c55e" /> : <Download size={15} />}
              {saved ? 'Saved Offline' : downloading ? 'Downloading...' : 'Download'}
            </button>

            <div className="volume-wrap" style={{ marginLeft: 'auto', width: 150 }}>
              <button type="button" className="icon-btn" onClick={toggleMute}>
                {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={muted ? 0 : volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="range-slider"
              />
            </div>
          </div>

          <div className="full-queue-box">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.88rem' }}>
                <ListMusic size={16} color="#56b4ff" />
                {partyRoom ? 'Shared Party Queue' : 'Up Next Queue'} ({displayedQueue.length})
              </div>
              {!partyRoom && queue.length > 0 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearQueue}>
                  Clear
                </button>
              )}
            </div>

            {displayedQueue.length === 0 ? (
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                Queue is empty. Tap + on any song to queue it next.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {displayedQueue.map((item, idx) =>
                  item.track ? (
                    <div
                      key={item.itemId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '6px 8px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,0.03)',
                      }}
                    >
                      <img src={item.track.coverUrl} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }} />
                      <div
                        style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}
                        onClick={() => void playTrack(item.track!)}
                      >
                        <div className="track-title" style={{ fontSize: '0.84rem' }}>{item.track.title}</div>
                        <div className="track-artist" style={{ fontSize: '0.74rem' }}>
                          {item.track.artist}
                          {item.addedBy ? ` · Added by ${item.addedBy}` : ''}
                        </div>
                      </div>
                      {!partyRoom && (
                        <button type="button" className="icon-btn" onClick={() => removeFromQueue(idx)}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ) : null
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
