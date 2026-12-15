import { lazy, Suspense, useRef, useState } from 'react';
import { getJerseyBoard } from '../lib/jersey-boards';

const JerseyViewer = lazy(() => import('./JerseyViewer'));

export default function KitRoom({ teams, jerseys, loading }) {
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(window.location.search).get('team') || 's1-dbxi');
  const [playerName, setPlayerName] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [backRequest, setBackRequest] = useState(0);
  const stage = useRef(null);
  const kits = teams.filter(team => getJerseyBoard(team) || jerseys.some(item =>
    item.teamId === team.id && item.frontImageUrl && item.backImageUrl));
  const selected = kits.find(team => team.id === selectedId) || kits[0];
  const jersey = jerseys.find(item => item.teamId === selected?.id);
  const original = !jersey?.backImageUrl && getJerseyBoard(selected);

  function chooseTeam(event) {
    const id = event.target.value;
    setSelectedId(id);
    const url = new URL(window.location.href);
    url.searchParams.set('team', id);
    window.history.replaceState(window.history.state, '', url);
  }

  function showBack() {
    setBackRequest(n => n + 1);
  }

  return <section className="kit-room section-shell" id="jerseys">
    {!selected ? <p role="status">{loading ? 'Loading team jerseys…' : 'No team jerseys are available.'}</p>
      : <div className="jersey-layout">
        <div className="jersey-stage-wrap" ref={stage}>
          <Suspense fallback={<div className="kit-message" role="status">Loading 3D jersey…</div>}>
            <JerseyViewer team={selected} jersey={jersey} playerName={playerName}
              playerNumber={jerseyNumber} backRequest={backRequest} />
          </Suspense>
        </div>
        <form className="kit-print" onSubmit={event => {
          event.preventDefault();
          showBack();
          document.activeElement?.blur();
          stage.current.scrollIntoView({ block: 'center' });
        }}>
          <h1>Personalise <em>your jersey</em></h1>
          <label>Choose team
            <select value={selected.id} onChange={chooseTeam}>
              {kits.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <label>Player name
            <input value={playerName} maxLength="18" placeholder={original?.name || 'Your name'}
              autoComplete="off" onChange={event => { setPlayerName(event.target.value); showBack(); }} />
          </label>
          <label>Jersey number
            <input type="text" inputMode="numeric" maxLength="4" placeholder={original?.number || '00'}
              value={jerseyNumber} onChange={event => { setJerseyNumber(event.target.value.replace(/\D/g, '').slice(0, 4)); showBack(); }} />
          </label>
          <button type="submit" hidden>View back</button>
          {(playerName || jerseyNumber) && <button type="button" className="route-link" onClick={() => {
            setPlayerName('');
            setJerseyNumber('');
            showBack();
          }}>Reset print</button>}
        </form>
      </div>}
  </section>;
}
