import { useState } from 'react';
import { getTeamLogoSrc } from '../lib/team-logos';

export default function TeamCardMark({ team }) {
  const logoSrc = getTeamLogoSrc(team);
  const [failedSrc, setFailedSrc] = useState('');
  if (logoSrc && failedSrc !== logoSrc) {
    const root = '/assets/team-logos/';
    const variants = logoSrc.startsWith(root) && team?.logoUrl !== logoSrc
      ? [128, 256].map((width) => logoSrc.replace(root, root + width + '/') + ' ' + width + 'w').join(', ')
      : undefined;
    return <img className="team-crest team-crest--image" src={logoSrc} srcSet={variants}
      sizes="auto, 112px" width="110" height="110" alt={team.name + ' logo'}
      loading="lazy" decoding="async" onError={() => setFailedSrc(logoSrc)} />;
  }
  return <span className="team-crest" aria-hidden="true">{team?.shortName || 'TBA'}</span>;
}
