import React from 'react';
import {
  Heart,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePlayer } from '../context/PlayerPartyContext';
import { formatDuration } from '../utils/format';

export const MiniPlayer: React.FC = () => {
  const { isFavorite, toggleFavorite, setPage } = useApp();
  const {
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
    partyRoom,
    canControlParty,
    togglePlay,
    playNext,
    playPrev,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    setFullPlayerOpen,
  } = usePlayer();

  if (!currentTrack) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const liked = isFavorite(currentTrack.id);

  return (
    <div className="mini-player" role="region" aria-label="Audio Player">
      <div className="mini-progress-strip">
        <div className="mini-progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="mini-track" onClick={() => setFullPlayerOpen(true)}>
        <img src={currentTrack.coverUrl} alt={currentTrack.title} className="mini-cover" />
        <div style={{ minWidth: 0 }}>
          <div className="track-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentTrack.title}
            </span>
            {isOfflinePlayback && (
              <span className="pill-tag green" style={{ fontSize: '0.6rem', padding: '1px 5px' }}>
                Offline
              </span>
            )}
          </div>
          <div className="track-artist">{currentTrack.artist}</div>
        </div>
      </div>

      <div className="mini-center">
        <div className="player-controls">
          <button
            type="button"
            className={`icon-btn desktop-ctrl ${shuffle ? 'active' : ''}`}
            onClick={toggleShuffle}
            title="Shuffle"
            aria-label="Toggle shuffle"
          >
            <Shuffle size={16} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={playPrev}
            disabled={!canControlParty}
            title="Previous"
            aria-label="Previous track"
          >
            <SkipBack size={18} />
          </button>

          <button
            id="mini-play-btn"
            type="button"
            className="play-circle"
            onClick={togglePlay}
            disabled={!canControlParty}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isBuffering ? (
              <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
            ) : isPlaying ? (
              <Pause size={18} fill="#fff" />
            ) : (
              <Play size={18} fill="#fff" style={{ marginLeft: 2 }} />
            )}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={playNext}
            disabled={!canControlParty}
            title="Next"
            aria-label="Next track"
          >
            <SkipForward size={18} />
          </button>

          <button
            type="button"
            className={`icon-btn desktop-ctrl ${repeat !== 'off' ? 'active' : ''}`}
            onClick={cycleRepeat}
            title={`Repeat: ${repeat}`}
            aria-label="Cycle repeat mode"
          >
            {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        <div className="seek-row">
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
            aria-label="Seek timeline"
          />
          <span>{formatDuration(duration)}</span>
        </div>
      </div>

      <div className="mini-right">
        <button
          type="button"
          className={`icon-btn ${liked ? 'liked' : ''}`}
          onClick={() => void toggleFavorite(currentTrack.id)}
          aria-label="Toggle favorite"
        >
          <Heart size={17} fill={liked ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          className={`icon-btn ${partyRoom ? 'active' : ''}`}
          onClick={() => setPage('party')}
          title="Party Mode"
          aria-label="Open Party Mode"
        >
          <Radio size={17} />
        </button>

        <div className="volume-wrap">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleMute}
            aria-label="Toggle mute"
          >
            {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            className="range-slider"
            aria-label="Volume"
          />
        </div>

        <button
          type="button"
          className="icon-btn"
          onClick={() => setFullPlayerOpen(true)}
          title="Expand Player"
          aria-label="Expand full player"
        >
          <Maximize2 size={16} />
        </button>
      </div>
    </div>
  );
};
