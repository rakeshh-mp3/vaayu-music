import React from 'react';
import { Pause, Play } from 'lucide-react';
import type { Track } from '../types';
import { usePlayer } from '../context/PlayerPartyContext';

interface AlbumCardProps {
  track: Track;
  contextList?: Track[];
  badge?: string;
}

export const AlbumCard: React.FC<AlbumCardProps> = ({ track, contextList, badge }) => {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const isCurrent = currentTrack?.id === track.id;

  const handleClick = () => {
    if (isCurrent) togglePlay();
    else void playTrack(track, contextList);
  };

  return (
    <div
      className={`album-card ${isCurrent && isPlaying ? 'playing' : ''}`}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      <div className="album-cover-wrap">
        <img src={track.coverUrl} alt={track.title} className="album-cover" loading="lazy" />
        {(badge || track.source === 'drive' || track.contentType === 'podcast') && (
          <span className="album-tag">
            {badge || (track.source === 'drive' ? 'Drive' : 'Podcast')}
          </span>
        )}
        <button
          type="button"
          className="album-play-fab"
          aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          onClick={(e) => {
            e.stopPropagation();
            handleClick();
          }}
        >
          {isCurrent && isPlaying ? <Pause size={18} fill="#fff" /> : <Play size={18} fill="#fff" style={{ marginLeft: 2 }} />}
        </button>
      </div>
      <div>
        <h3 className="album-title">{track.title}</h3>
        <p className="album-sub">{track.artist}</p>
      </div>
    </div>
  );
};
