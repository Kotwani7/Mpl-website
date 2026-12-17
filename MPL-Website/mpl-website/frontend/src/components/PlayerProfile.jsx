import { useEffect, useRef } from 'react';
import TeamCardMark from './TeamCardMark';
import { X } from 'lucide-react';

export default function PlayerProfile({ player, teams, onClose }) {
  const closeButtonRef = useRef(null);
  useEffect(() => { if (player) closeButtonRef.current?.focus(); }, [player]);
  if (!player) return null;
  const team = teams.find((item) => item.id === player.teamId);
  const stats = [['MATCHES', player.matches], ['RUNS', player.runs], ['WICKETS', player.wickets], ['DOT BALLS', player.dotBalls], ['STRIKE RATE', player.strikeRate], ['AVERAGE', player.average], ['ECONOMY', player.economy], ['MVP AWARDS', player.mvpRecorded ? player.mvp : null]];
  return <div className="profile-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title" aria-describedby="profile-description" tabIndex={-1} onKeyDown={(event) => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'Tab') { event.preventDefault(); closeButtonRef.current?.focus(); }
  }}><button ref={closeButtonRef} className="profile-close" type="button" onClick={onClose} aria-label="Close player profile"><X size={18} /></button><span className="eyebrow">MPL PLAYER CARD</span><div className="profile-identity"><div className="profile-avatar" style={{ '--team-color': team?.color || '#e11d2e' }}>{player.profileImage ? <img src={player.profileImage} alt="" /> : player.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}</div><div><h3 id="profile-title">{player.name}</h3><p className="player-team">{team && <TeamCardMark team={team} />}{team?.name || 'MPL Player'} · {player.role}</p></div></div><div className="profile-meta"><span>JERSEY <b>#{player.jerseyNumber || '—'}</b></span><span>AGE <b>{player.age || '—'}</b></span><span>FORMAT <b>{player.type === 'both' ? 'BOTH' : player.type === 'turf' ? 'TURF' : 'GROUND'}</b></span></div><div className="profile-stats">{stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}</div><p id="profile-description" className="profile-footnote">Season 1 figures are aggregated from the uploaded CricHeroes scorecards. MVP awards were not included in the source scorecards.</p></section></div>;
}
