import React from 'react';
import { Download, HardDrive, Play, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { usePlayer } from '../context/PlayerPartyContext';
import { formatBytes, formatDuration, formatRelativeTime } from '../utils/format';

export const DownloadsView: React.FC = () => {
  const { downloads, deleteDownload, setPage } = useApp();
  const { playTrack, currentTrack, isPlaying } = usePlayer();

  const totalBytes = downloads.reduce((sum, d) => sum + d.sizeBytes, 0);
  const offlineTracksList = downloads.map((d) => d.track);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Offline Downloads</h1>
          <p className="page-subtitle">
            Stored directly on your device (IndexedDB on Chrome · Native Filesystem on Android). Play anytime without internet.
          </p>
        </div>
        {offlineTracksList.length > 0 && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void playTrack(offlineTracksList[0], offlineTracksList)}
          >
            <Play size={14} fill="#fff" /> Play All Offline
          </button>
        )}
      </div>

      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Saved Songs &amp; Podcasts</div>
          <div className="stat-value">{downloads.length}</div>
          <div className="stat-meta">Ready for offline playback</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Local Storage Used</div>
          <div className="stat-value">{formatBytes(totalBytes)}</div>
          <div className="stat-meta">
            <HardDrive size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Stored locally on this device
          </div>
        </div>
      </div>

      {downloads.length === 0 ? (
        <div className="empty-state">
          <Download size={36} />
          <h3>No offline downloads yet</h3>
          <p>Click the download icon next to any Hindi song, Bhojpuri track, or Podcast to save it locally.</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            style={{ marginTop: 14 }}
            onClick={() => setPage('home')}
          >
            Browse Songs
          </button>
        </div>
      ) : (
        <div className="panel" style={{ padding: 14 }}>
          <div className="track-list">
            {downloads.map((item, idx) => {
              const isCurrent = currentTrack?.id === item.track.id;
              return (
                <div key={item.id} className={`track-row ${isCurrent ? 'active' : ''}`}>
                  <div className="track-index">{idx + 1}</div>
                  <img
                    src={item.coverDataUrl || item.track.coverUrl}
                    alt={item.track.title}
                    className="track-thumb"
                    onClick={() => void playTrack(item.track, offlineTracksList)}
                    style={{ cursor: 'pointer' }}
                  />
                  <div
                    className="track-meta"
                    onClick={() => void playTrack(item.track, offlineTracksList)}
                    style={{ cursor: 'pointer' }}
                  >
                    <div className="track-title">
                      {item.track.title}{' '}
                      <span className="pill-tag green" style={{ fontSize: '0.62rem', padding: '1px 6px', marginLeft: 6 }}>
                        Saved
                      </span>
                    </div>
                    <div className="track-artist">
                      {item.track.artist} · {formatBytes(item.sizeBytes)} · Saved {formatRelativeTime(item.downloadedAt)}
                    </div>
                  </div>
                  <div className="track-album">{item.track.album}</div>
                  <div className="track-duration">{formatDuration(item.track.durationSec)}</div>
                  <div className="track-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void playTrack(item.track, offlineTracksList)}
                      title="Play Offline"
                    >
                      <Play size={16} fill={isCurrent && isPlaying ? '#56b4ff' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void deleteDownload(item.id)}
                      title="Delete Download"
                      aria-label={`Delete ${item.track.title}`}
                    >
                      <Trash2 size={16} color="#fca5a5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
