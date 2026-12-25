import React from 'react';
import {
  Check,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePlayer } from '../context/PlayerPartyContext';
import type { Track } from '../types';
import { formatDuration } from '../utils/format';

interface TrackRowProps {
  track: Track;
  index: number;
  contextList?: Track[];
  extraAction?: React.ReactNode;
}

export const TrackRow: React.FC<TrackRowProps> = ({ track, index, contextList, extraAction }) => {
  const {
    isFavorite,
    toggleFavorite,
    isDownloaded,
    downloadingIds,
    downloadTrack,
    openPlaylistModal,
  } = useApp();
  const { currentTrack, isPlaying, playTrack, togglePlay, addToQueue } = usePlayer();

  const isCurrent = currentTrack?.id === track.id;
  const liked = isFavorite(track.id);
  const saved = isDownloaded(track.id);
  const downloading = downloadingIds.includes(track.id);

  const handlePlay = () => {
    if (isCurrent) togglePlay();
    else void playTrack(track, contextList);
  };

  return (
    <div className={`track-row ${isCurrent ? 'active' : ''}`}>
      <button
        type="button"
        className="track-index"
        onClick={handlePlay}
        aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
      >
        {isCurrent && isPlaying ? (
          <span className="eq-bars" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        ) : isCurrent ? (
          <Pause size={15} color="#56b4ff" />
        ) : (
          <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            {index + 1}
          </span>
        )}
      </button>

      <img
        src={track.coverUrl}
        alt={track.title}
        className="track-thumb"
        onClick={handlePlay}
        style={{ cursor: 'pointer' }}
        loading="lazy"
      />

      <div className="track-meta" onClick={handlePlay} style={{ cursor: 'pointer' }}>
        <div className="track-title">
          {track.title}{' '}
          {saved && (
            <span className="pill-tag green" style={{ fontSize: '0.62rem', padding: '1px 6px', marginLeft: 6 }}>
              Offline
            </span>
          )}
          {track.source === 'drive' && (
            <span className="pill-tag blue" style={{ fontSize: '0.62rem', padding: '1px 6px', marginLeft: 6 }}>
              Drive
            </span>
          )}
        </div>
        <div className="track-artist">{track.artist}</div>
      </div>

      <div className="track-album">{track.album}</div>

      <div className="track-duration">{formatDuration(track.durationSec)}</div>

      <div className="track-actions">
        <button
          type="button"
          className={`icon-btn ${liked ? 'liked' : ''}`}
          onClick={() => void toggleFavorite(track.id)}
          title={liked ? 'Remove from Favorites' : 'Save to Favorites'}
          aria-label="Toggle favorite"
        >
          <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => addToQueue(track)}
          title="Add to Queue"
          aria-label="Add to queue"
        >
          <Plus size={17} />
        </button>

        <button
          type="button"
          className="icon-btn"
          onClick={() => openPlaylistModal(track)}
          title="Add to Playlist"
          aria-label="Add to playlist"
        >
          <ListPlus size={17} />
        </button>

        <button
          type="button"
          className={`icon-btn ${saved ? 'active' : ''}`}
          onClick={() => void downloadTrack(track)}
          disabled={downloading}
          title={saved ? 'Downloaded Offline' : 'Download for Offline'}
          aria-label="Download offline"
        >
          {downloading ? (
            <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
          ) : saved ? (
            <Check size={16} color="#22c55e" />
          ) : (
            <Download size={16} />
          )}
        </button>

        {extraAction}

        <button
          type="button"
          className="icon-btn"
          onClick={handlePlay}
          title="Play / Pause"
          aria-label="Play or pause"
        >
          {isCurrent && isPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
      </div>
    </div>
  );
};
