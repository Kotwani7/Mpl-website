import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { getJerseyBoard } from '../lib/jersey-boards';

import { Checkout, PrintIcon } from './Orders';

const JerseyViewer = lazy(() => import('./JerseyViewer'));

export default function KitRoom({ teams, jerseys, loading }) {
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(window.location.search).get('team') || 's1-dbxi');
  const [playerName, setPlayerName] = useState('');
  const [jerseyNumber, setJerseyNumber] = useState('');
  const [backRequest, setBackRequest] = useState(0);
  const [icon, setIcon] = useState(true);
  const [buy, setBuy] = useState(location.hash === '#buy');
  const [confirmed, setConfirmed] = useState(false);
  const [ordering, setOrdering] = useState(false);
  useEffect(() => {
    const sync = () => setBuy(confirmed || ordering || location.hash === '#buy');
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [confirmed, ordering]);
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
      : <div className={'jersey-layout' + (buy ? ' kit-ordering' : '')}>
        <div className="jersey-stage-wrap" ref={stage}>
          <Suspense fallback={<div className="kit-message" role="status">Loading 3D jersey…</div>}>
            <JerseyViewer team={selected} jersey={jersey} playerName={playerName}
              icon={icon} playerNumber={jerseyNumber} backRequest={backRequest} />
          </Suspense>
        </div>
        <div className="kit-column">
        {!confirmed && <form className="kit-print" onSubmit={event => {
          event.preventDefault();
          showBack();
          document.activeElement?.blur();
          stage.current.scrollIntoView({ block: 'center' });
        }}>
          <h1>Personalise <em>your jersey</em></h1>
          <label>Choose team
            <select value={selected.id} onChange={chooseTeam} disabled={ordering}>
              {kits.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <label>Player name
            <input disabled={ordering} value={playerName} maxLength="18" placeholder={original?.name || 'Your name'}
              autoComplete="off" onChange={event => { setPlayerName(event.target.value); showBack(); }} />
          </label>
          <label>Jersey number
            <input disabled={ordering} type="text" inputMode="numeric" maxLength="4" placeholder={original?.number || '00'}
              value={jerseyNumber} onChange={event => { setJerseyNumber(event.target.value.replace(/\D/g, '').slice(0, 4)); showBack(); }} />
          </label>
          <PrintIcon disabled={ordering} icon={icon} change={value => { setIcon(value); showBack(); }} />
          <button type="submit" className="action">View back</button>
          {!buy && <a className="action action--brass" href="/jerseys#buy" onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            window.location.hash = 'buy';
          }}>Buy Jersey</a>}
          {(playerName || jerseyNumber) && <button disabled={ordering} type="button" className="route-link" onClick={() => {
            setPlayerName('');
            setJerseyNumber('');
            showBack();
          }}>Reset print</button>}
        </form>}
        {buy && <Checkout {...{ kits, selected, chooseTeam, icon, setIcon, playerName, setPlayerName, jerseyNumber, setJerseyNumber,
          showBack, stage, setConfirmed, setOrdering }} />}
        </div>
      </div>}
  </section>;
}
