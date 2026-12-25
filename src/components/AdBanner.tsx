import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';

export const AdBanner: React.FC = () => {
  const { ads } = useAuth();
  const { setPage } = useApp();

  if (!ads || !ads.enabled) return null;

  const handleAction = () => {
    if (ads.ctaUrl === '#party') {
      setPage('party');
      return;
    }
    if (ads.ctaUrl && /^https?:\/\//i.test(ads.ctaUrl)) {
      window.open(ads.ctaUrl, '_blank', 'noopener,noreferrer');
    } else {
      setPage('explore');
    }
  };

  return (
    <section className="ad-banner" aria-label="Sponsored promotion">
      <div>
        <div className="ad-label">Sponsored · {ads.sponsorName || 'Partner'}</div>
        <h3 className="ad-title">{ads.headline}</h3>
        <p className="ad-desc">{ads.description}</p>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={handleAction}>
        {ads.ctaLabel || 'Learn More'} <ArrowUpRight size={15} />
      </button>
    </section>
  );
};
