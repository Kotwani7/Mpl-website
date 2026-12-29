import { useEffect, useRef } from 'react';
import TeamCardMark from './TeamCardMark';
import PlayerAvatar from './PlayerAvatar';
import { X } from 'lucide-react';

export default function PlayerProfile({ player, teams, onClose }) {
  const closeButtonRef = useRef(null);
  useEffect(() => {
    if (!player) return;
    const trigger = document.activeElement;
    closeButtonRef.current?.focus();
    return () => { if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, [player]);
  if (!player) return null;
  const team = teams.find((item) => item.id === player.teamId);
  const card = player.scorecardStats || player;
  const stats = [
    ['MATCHES', card.matches], ['RUNS', card.runs], ['WICKETS', card.wickets], ['DOT BALLS', card.dotBalls],
    ['STRIKE RATE', player.strikeRate], ['AVERAGE', player.average], ['ECONOMY', player.economy],
    ['MVP POINTS', player.mvpPoints], ['FIELDING POINTS', player.fieldingPoints],
    ['CATCHES', player.catches], ['RUN-OUTS', player.runOuts], ['STUMPINGS', player.stumpings]
  ];
  if (player.playerOfMatch) stats.push(['PLAYER OF THE MATCH', player.playerOfMatch]);
  return <div className="profile-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title" aria-describedby="profile-description" tabIndex={-1} onKeyDown={(event) => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'Tab') { event.preventDefault(); closeButtonRef.current?.focus(); }
  }}>
    <button ref={closeButtonRef} className="profile-close" type="button" onClick={onClose} aria-label="Close player profile"><X size={18} /></button>
    <span className="eyebrow">{player.auctionOnly ? 'TURF · SEASON 1 AUCTION' : 'MPL PLAYER CARD'}</span>
    <div className="profile-identity">
      <PlayerAvatar player={player} team={team} profile />
      <div>
        <h3 id="profile-title">{player.auctionName || player.name}</h3>
        {player.auctionName && <p>Scorecard · {player.name}</p>}
        <p className="player-team">{team && <TeamCardMark team={team} />}{team?.name || (player.auctionOnly ? 'Unsold' : 'MPL Player')} · {player.role}</p>
      </div>
    </div>
    {player.auctionOnly
      ? <p id="profile-description" className="profile-footnote">Season 1 Turf auction entry from CricMatters. No scorecard is linked.</p>
      : <>
        <div className="profile-meta"><span>JERSEY <b>#{player.jerseyNumber || '—'}</b></span><span>AGE <b>{player.age || '—'}</b></span><span>FORMAT <b>{player.type === 'both' ? 'BOTH' : player.type === 'turf' ? 'TURF' : 'GROUND'}</b></span></div>
        <div className="profile-stats">{stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? '—'}</strong></div>)}</div>
        <p id="profile-description" className="profile-footnote">MVP points include fielding. Season 1 scorecards did not record Player of the Match awards.</p>
      </>}
  </section></div>;
}
