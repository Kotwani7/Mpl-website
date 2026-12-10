import { useEffect, useState } from 'react';
import { sponsorArtworkUrl } from '../lib/sponsors';

export default function SponsorArtwork({ sponsor, className = '' }) {
  const src = sponsorArtworkUrl(sponsor);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  if (!src || failed) {
    const initials = sponsor.initials || String(sponsor.name || 'Sponsor').trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 3).toUpperCase();
    return <span className={className + ' sponsor-artwork-fallback'} aria-label={'No logo file uploaded for ' + sponsor.name} style={{ '--sponsor-mark-color': sponsor.color || '#D4AF37' }}>{initials}</span>;
  }
  const type = sponsor.slideKind === 'banner' ? ' banner' : ' logo';
  return <img className={className} src={src} alt={(sponsor.name || 'Sponsor') + type} loading="lazy" onError={() => setFailed(true)} />;
}
