import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Printer, Share2 } from 'lucide-react';
import { updateMetadata } from '../lib/metadata';
import { api } from '../lib/api';
import PlayerProfile from './PlayerProfile';
import TeamCardMark from './TeamCardMark';
import { LiveBook, useRevisions } from './LiveMatch';

const batting = [['R', 'Runs', 'runs'], ['B', 'Balls', 'balls'], ['4s', 'Fours', 'fours'],
  ['6s', 'Sixes', 'sixes'], ['SR', 'Strike rate', 'strikeRate']];
const bowling = [['O', 'Overs', 'overs'], ['M', 'Maidens', 'maidens'], ['R', 'Runs conceded', 'runsConceded'],
  ['W', 'Wickets', 'wickets'], ['Econ', 'Economy', 'economy'], ['Dots', 'Dot balls', 'dotBalls'],
  ['Wd', 'Wides', 'wides'], ['Nb', 'No balls', 'noBalls']];

function ScoreTable({ rows, columns, label, selectPlayer }) {
  if (!rows.length) return null;
  return <div className="score-table" role="region" aria-label={label} tabIndex={0}>
    <table>
      <thead><tr><th scope="col">{label}</th>{columns.map(([short, name]) =>
        <th key={short} scope="col"><abbr title={name}>{short}</abbr></th>)}</tr></thead>
      <tbody>{rows.map((entry) => <tr key={entry.id}>
        <th scope="row">
          <button onClick={(event) => selectPlayer(entry.playerId, event.currentTarget)}>{entry.name}</button>
          {entry.dismissal && <small>{entry.dismissal}</small>}
        </th>
        {columns.map(([short, , field]) => {
          const value = entry[field];
          const rate = field === 'strikeRate' || field === 'economy';
          return <td key={short}>{value == null ? '—' : rate ? value.toFixed(2) : value}</td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function MatchActions({ title, match }) {
  const [status, setStatus] = useState('');
  const [showLink, setShowLink] = useState(false);
  const url = new URL('/matches/' + match.id, window.location.origin).href;
  const text = [title, match.result].filter(Boolean).join(' · ');
  useEffect(() => {
    if (!status) return;
    const timeout = setTimeout(() => setStatus(''), 2600);
    return () => clearTimeout(timeout);
  }, [status]);
  const share = async () => {
    if (!navigator.share) { setShowLink(!showLink); return; }
    try { await navigator.share({ title, text, url }); }
    catch (error) { if (error.name !== 'AbortError') setShowLink(true); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setStatus('Copied'); }
    catch { setShowLink(true); }
  };
  return <>
    <div className="match-actions">
      <button className="action action--brass" onClick={share}><Share2 size={16} /> Share match</button>
      <button className="action" onClick={copy}>{status ? <Check size={16} /> : <Copy size={16} />}<span aria-live="polite">{status || 'Copy link'}</span></button>
      <a className="route-link" href={'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url)} target="_blank" rel="noreferrer">WhatsApp</a>
      <button className="route-link" onClick={() => window.print()}><Printer size={16} /> Print</button>
    </div>
    {showLink && <label className="share-url">Match link<input value={url} readOnly autoFocus onFocus={(event) => event.target.select()} /></label>}
  </>;
}

function TeamScore({ team, innings, score }) {
  const overs = innings.filter((item) => item.teamId === team.id && !Array.isArray(item.overs)).map((item) => item.overs);
  return <div className="score-side">
    <TeamCardMark team={team} />
    <div><strong>{team.name}</strong><b>{score || '—'}</b>
      {overs.length > 0 && <small>{overs.join(' & ')} overs</small>}
    </div>
  </div>;
}

export default function MatchScorecard({ matchId, data, onNavigate, onMissing }) {
  const [match, setMatch] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [active, setActive] = useState(0);
  const [playerId, setPlayerId] = useState(null);
  const trigger = useRef(null);
  useRevisions(match?.status === 'completed' && !match.live ? null : matchId, () => setRetry(v=>v+1));
  const title = match && match.teamA.name + ' v ' + match.teamB.name + ' · ' + match.stage;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const fresh = await api.match(matchId, controller.signal);
        if (controller.signal.aborted) return;
        if (!fresh?.teamA || !fresh?.teamB) throw new Error('Invalid scorecard');
        setMatch(fresh);
      }
      catch (err) {
        if (controller.signal.aborted) return;
        if (err.status === 404) onMissing();
        else setError('Scorecard unavailable');
      }
    });
    return () => controller.abort();
  }, [matchId, retry]);
  useEffect(() => {
    if (match) updateMetadata({ id: 'scorecard' }, match);
  }, [match]);

  if (!match) return <section className="scorecard pavilion-width" role="status">
    <h1>{error || 'Loading scorecard…'}</h1>
    {error && <button className="route-link" onClick={() => onNavigate('/tournaments')}>Match centre</button>}
    {error === 'Scorecard unavailable' && <button className="action" onClick={() => setRetry(retry + 1)}>Try again</button>}
  </section>;

  const teams = [match.teamA, match.teamB];
  const teamFor = (item) => teams.find((team) => team.id === item.teamId);
  const format = match.type === 'ground' ? 'Open Ground' : 'Turf';
  const date = new Date(match.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const selectPlayer = (id, target) => { trigger.current = target; setPlayerId(id); };
  return <article className="scorecard pavilion-width">
    <button className="route-link" onClick={() => onNavigate('/' + match.type)}><ArrowLeft size={16} /> {format} matches</button>
    {error && <p role="alert">Score update unavailable. <button className="route-link" onClick={() => setRetry(retry + 1)}>Try again</button></p>}
    <header className="scorecard__header">
      <div className="scorecard__meta">
        <span>{match.season} · {format} · Match {match.matchNo}</span>
        <strong>{match.status}</strong>
      </div>
      <h1>{match.stage}</h1>
      <p>{[date, [match.time, match.timeZone].filter(Boolean).join(' '), match.venue].filter(Boolean).join(' · ')}</p>
      <div className="score-sides">
        <TeamScore team={match.teamA} score={match.scoreA} innings={match.innings} />
        <TeamScore team={match.teamB} score={match.scoreB} innings={match.innings} />
      </div>
      {match.result && <p className="scorecard__result">{match.result}</p>}
    </header>
    <MatchActions title={title} match={match} />
    {match.live ? <LiveBook state={match.live} /> : <>
    {match.innings.length ? <div className="innings-switch" role="group" aria-label="Choose innings">
      {match.innings.map((item, i) => <button key={item.id} type="button" aria-pressed={active === i} onClick={() => setActive(i)}>
        <span>Innings {item.sequence}</span>{teamFor(item)?.shortName} · {item.runs}/{item.wickets}
      </button>)}
    </div> : <p>The scorecard will appear when play begins.</p>}
    {match.innings.map((item, i) => <section className="innings" key={item.id} hidden={i !== active}>
      <h2>{teamFor(item)?.name} <small>Innings {item.sequence}</small></h2>
      <ScoreTable rows={item.batting} columns={batting} label="Batting" selectPlayer={selectPlayer} />
      <div className="innings-total"><strong>Total</strong><span>{item.overs} overs</span><b>{item.runs}/{item.wickets}</b></div>
      <ScoreTable rows={item.bowling} columns={bowling} label="Bowling" selectPlayer={selectPlayer} />
    </section>)}
    </>}
    <PlayerProfile player={data.players.find((player) => player.id === playerId)} teams={data.teams}
      onClose={() => { setPlayerId(null); requestAnimationFrame(() => trigger.current?.focus()); }} />
  </article>;
}
