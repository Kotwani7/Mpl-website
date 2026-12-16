import { useEffect, useState } from 'react';
import { ArrowUpRight, Camera, Users } from 'lucide-react';
import { api } from '../lib/api';

// Google enforces edit access on this separate two-column workbook.
const photos = 'https://docs.google.com/spreadsheets/d/1YSx6RKW05V15yIC583ZRrHPJXaGyKAMPMBN2RyQalWA/edit#gid=1380005321';

function Portrait({ player }) {
  const [failed, setFailed] = useState(false);
  const initials = player.name.split(' ').slice(0, 2).map(word => Array.from(word)[0]).join('');
  return <span className="ground-player__portrait" aria-hidden="true">
    {player.photo && !failed
      ? <img src={player.photo} width="56" height="56" alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : initials}
  </span>;
}

export default function GroundPlayers({ manage = false, search }) {
  const [roster, setRoster] = useState(null);
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let timer;
    async function load() {
      try {
        const data = await api.groundRegistrations();
        if (active) setRoster(data);
      } catch {
        if (active) setRoster({ error: true });
      } finally {
        if (active) timer = window.setTimeout(load, 60000);
      }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, [retry]);

  const players = roster?.players || [];
  const term = (search ?? query).trim().toLowerCase();
  const visible = players.filter(player => player.name.toLowerCase().includes(term));
  return <section className="ground-players" aria-labelledby="ground-player-title">
    {manage && <div className="ground-players__guide">
      <p>Sign in to Google with the league organizer account. Choose a player below to open their photo cell in Google Sheets.</p>
      <p>Check the name, then choose <strong>Insert → Image → Insert an image in the cell</strong>. On mobile, use <strong>+ → Image → Image in cell</strong>. Clear the cell to remove a photo.</p>
      <p>Only add photos approved for public display. Keep rows in registration order. Changes can take a few minutes to appear.</p>
      <a className="action action--red" href={photos} target="_blank" rel="noreferrer">Open photo sheet <ArrowUpRight size={16} /></a>
    </div>}
    <header className="ground-players__header">
      <div>
        <span>OPEN GROUND · SEASON 2</span>
        <h2 id="ground-player-title">Registered players</h2>
      </div>
      {roster?.players && <span className="ground-players__count" aria-live="polite"><Users size={17} aria-hidden="true" />{term ? visible.length + ' / ' : ''}{players.length}</span>}
    </header>
    {search === undefined && players.length > 0 && <div className="roster-search">
      <input type="search" aria-label="Search registered players" placeholder="Search registered players" value={query} onChange={event => setQuery(event.target.value)} />
    </div>}
    {roster?.stale && <p role="status">Showing the last available list. Retrying shortly.</p>}
    {!roster ? <p role="status">Loading registrations…</p>
      : roster.error ? <p role="status">Registrations are temporarily unavailable. <button className="ground-players__retry" type="button" onClick={() => { setRoster(null); setRetry(value => value + 1); }}>Try again</button></p>
      : players.length === 0 ? <p>No players listed yet. New registrations will appear here after the form syncs.</p>
      : visible.length === 0 ? <p role="status">No registered players match your search.</p>
      : <ul className="ground-players__list">{visible.map(player =>
        <li className="ground-player" key={player.sheetRow}>
          <Portrait key={player.photo} player={player} />
          <div>
            <strong>{player.name}</strong>
            {manage && <a href={photos + '&range=B' + player.sheetRow} target="_blank" rel="noreferrer">
              <Camera size={15} aria-hidden="true" />{player.photo ? 'Change photo' : 'Add photo'} · B{player.sheetRow} <ArrowUpRight size={14} aria-hidden="true" />
            </a>}
          </div>
        </li>)}</ul>}
  </section>;
}

export function PlayerPhotoAdmin() {
  return <section className="section-shell photo-admin">
    <a className="route-link" href="/teams?format=ground">Open Ground teams <ArrowUpRight size={16} /></a>
    <h1>Player photos</h1>
    <GroundPlayers manage />
  </section>;
}
