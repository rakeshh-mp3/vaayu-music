import React, { useMemo, useState } from 'react';
import { Play, Radio } from 'lucide-react';
import { AdBanner } from '../components/AdBanner';
import { AlbumCard } from '../components/AlbumCard';
import { TrackRow } from '../components/TrackRow';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerPartyContext';

export const HomeView: React.FC = () => {
  const { categories, tracks, localRecent, setPage, setSelectedCategoryId } = useApp();
  const { user } = useAuth();
  const { playTrack } = usePlayer();
  const [activeChip, setActiveChip] = useState<string>('all');

  const filteredTracks = useMemo(() => {
    if (activeChip === 'all') return tracks;
    return tracks.filter((t) => t.categoryId === activeChip);
  }, [tracks, activeChip]);

  const recentTracks = useMemo(() => {
    const src = user ? user.recentlyPlayed : localRecent;
    return src
      .map((r) => tracks.find((t) => t.id === r.trackId))
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .slice(0, 6);
  }, [user, localRecent, tracks]);

  const heroTrack = tracks.find((t) => t.isFeatured) || tracks[0];
  const hindiTracks = tracks.filter((t) => {
    const cat = categories.find((c) => c.id === t.categoryId);
    return cat?.slug === 'hindi-songs' || /hindi/i.test(cat?.name || '');
  });
  const bhojpuriTracks = tracks.filter((t) => {
    const cat = categories.find((c) => c.id === t.categoryId);
    return cat?.slug === 'bhojpuri-songs' || /bhojpuri/i.test(cat?.name || '');
  });
  const podcastTracks = tracks.filter((t) => t.contentType === 'podcast');

  return (
    <div>
      {heroTrack && (
        <section className="hero-card">
          <img src={heroTrack.coverUrl} alt={heroTrack.title} className="hero-bg-img" />
          <div className="hero-scrim" />
          <div className="hero-body">
            <span className="hero-eyebrow">Featured Release · Vaayu Audio</span>
            <h1 className="hero-title">{heroTrack.title}</h1>
            <p className="hero-desc">
              Stream Hindi hits, Bhojpuri beats, and curated Podcasts directly from Google Drive or play downloaded tracks offline — synced in real time with Party Mode.
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void playTrack(heroTrack, tracks)}
              >
                <Play size={16} fill="#fff" /> Play Now
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setPage('party')}
              >
                <Radio size={16} /> Start Party Mode
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="category-chips" role="tablist" aria-label="Filter categories">
        <button
          type="button"
          className={`chip ${activeChip === 'all' ? 'active' : ''}`}
          onClick={() => setActiveChip('all')}
        >
          All Audio
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`chip ${activeChip === cat.id ? 'active' : ''}`}
            onClick={() => setActiveChip(cat.id)}
          >
            {cat.name}
          </button>
        ))}
      </div>

      <AdBanner />

      {activeChip !== 'all' ? (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title">
              {categories.find((c) => c.id === activeChip)?.name || 'Filtered Tracks'}
            </h2>
          </div>
          {filteredTracks.length === 0 ? (
            <div className="empty-state">
              <h3>No audio in this category yet</h3>
              <p>Sync a Google Drive folder or upload tracks in the Admin Panel.</p>
            </div>
          ) : (
            <div className="track-list">
              {filteredTracks.map((t, i) => (
                <TrackRow key={t.id} track={t} index={i} contextList={filteredTracks} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <>
          {recentTracks.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Recently Played</h2>
                <button type="button" className="section-link" onClick={() => setPage('library')}>
                  View Library
                </button>
              </div>
              <div className="card-grid">
                {recentTracks.map((t) => (
                  <AlbumCard key={t.id} track={t} contextList={recentTracks} />
                ))}
              </div>
            </section>
          )}

          {hindiTracks.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Hindi Songs</h2>
                <button
                  type="button"
                  className="section-link"
                  onClick={() => {
                    const cat = categories.find((c) => /hindi/i.test(c.name));
                    setSelectedCategoryId(cat?.id || null);
                    setPage('explore');
                  }}
                >
                  See all
                </button>
              </div>
              <div className="card-grid">
                {hindiTracks.map((t) => (
                  <AlbumCard key={t.id} track={t} contextList={hindiTracks} badge="Hindi" />
                ))}
              </div>
            </section>
          )}

          {bhojpuriTracks.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Bhojpuri Songs</h2>
                <button
                  type="button"
                  className="section-link"
                  onClick={() => {
                    const cat = categories.find((c) => /bhojpuri/i.test(c.name));
                    setSelectedCategoryId(cat?.id || null);
                    setPage('explore');
                  }}
                >
                  See all
                </button>
              </div>
              <div className="card-grid">
                {bhojpuriTracks.map((t) => (
                  <AlbumCard key={t.id} track={t} contextList={bhojpuriTracks} badge="Bhojpuri" />
                ))}
              </div>
            </section>
          )}

          {podcastTracks.length > 0 && (
            <section className="section">
              <div className="section-header">
                <h2 className="section-title">Podcasts</h2>
                <button
                  type="button"
                  className="section-link"
                  onClick={() => {
                    const cat = categories.find((c) => c.contentType === 'podcast');
                    setSelectedCategoryId(cat?.id || null);
                    setPage('explore');
                  }}
                >
                  See all
                </button>
              </div>
              <div className="card-grid">
                {podcastTracks.map((t) => (
                  <AlbumCard key={t.id} track={t} contextList={podcastTracks} badge="Podcast" />
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="section-header">
              <h2 className="section-title">All Tracks</h2>
              <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                {tracks.length} playable items
              </span>
            </div>
            <div className="track-list">
              {tracks.map((t, i) => (
                <TrackRow key={t.id} track={t} index={i} contextList={tracks} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
