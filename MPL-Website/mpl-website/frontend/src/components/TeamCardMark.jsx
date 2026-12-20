import { useState } from 'react';
import { getTeamLogoSrc } from '../lib/team-logos';

export default function TeamCardMark({ team }) {
  const logoSrc = getTeamLogoSrc(team);
  const [failedSrc, setFailedSrc] = useState('');
  if (!logoSrc || failedSrc === logoSrc) {
    return <span className="team-crest" aria-hidden="true">{team?.shortName || 'TBA'}</span>;
  }
  const code = logoSrc.match(/^\/assets\/team-logos\/([a-z]+)\.webp$/)?.[1];
  const variants = code ? [128, 256, 512].map((w) => '/assets/team-logos/' + w + '/' + code + '.avif ' + w + 'w').join(', ') : undefined;
  return <span className="team-crest team-crest--image">
    <picture>
      {variants && <source type="image/avif" srcSet={variants} sizes="auto, 112px" />}
      <img src={logoSrc} srcSet={variants?.replaceAll('.avif', '.webp')} sizes="auto, 112px" width="110" height="110" alt={team.name + ' logo'}
        loading="lazy" decoding="async" onError={() => setFailedSrc(logoSrc)} />
    </picture>
  </span>;
}
