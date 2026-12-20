import { useState } from 'react';

export default function PlayerAvatar({ player, team, profile = false }) {
  const [failedSrc, setFailedSrc] = useState('');
  const { name, profileImage } = player;
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  return <div className={profile ? 'profile-avatar' : 'player-avatar'} style={{ '--team-color': team?.color || '#e11d2e' }} aria-hidden="true">
    {profileImage && profileImage !== failedSrc
      ? <img width="96" height="96" src={profileImage} alt="" loading={profile ? 'eager' : 'lazy'} decoding="async" onError={() => setFailedSrc(profileImage)} />
      : initials}
  </div>;
}
