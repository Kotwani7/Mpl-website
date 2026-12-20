import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { active, overs, rate } from '../../../shared/scoring.mjs';
import TeamCardMark from './TeamCardMark';

const observers = new Set();
let source, timer;
function subscribe(fn) {
  observers.add(fn);
  if (!source && !timer) {
    const poll = () => observers.forEach(observer=>observer({}));
    function fallback() { timer ??= setInterval(poll,5000); }
    if (window.EventSource) {
      let first = true;
      source = api.stream();
      source.onerror = () => { first = false; fallback(); };
      source.onmessage = e => {
        clearInterval(timer); timer = null;
        const update = JSON.parse(e.data);
        if (first && !update.id) { first = false; return; }
        first = false;
        observers.forEach(observer=>observer(update));
      };
    } else fallback();
    window.addEventListener('online',poll);
    subscribe.cleanup = () => window.removeEventListener('online',poll);
  }
  return () => {
    observers.delete(fn);
    if (!observers.size) {
      source?.close(); source=null;
      clearInterval(timer); timer=null;
      subscribe.cleanup();
    }
  };
}
export function useRevisions(id,load) {
  const ref = useRef(load);
  ref.current = load;
  useEffect(() => {
    if (id === null) return;
    return subscribe(update => {
      if (!id || !update.id || update.id === id) ref.current(update);
    });
  },[id]);
}

const categories = {live:'Live',scheduled:'Upcoming',completed:'Results'};
export function MatchCentre({matches,organiser,onNavigate,compact,Highlight}) {
  const [tab,setTab] = useState('');
  const [season,setSeason] = useState('');
  const [format,setFormat] = useState('');
  const filtered = matches.filter(m=>(!season || m.season===season) && (!format || m.type===format));
  const chosen = tab || Object.keys(categories).find(k=>filtered.some(m=>m.status===k)) || 'live';
  const rows = filtered.filter(m=>m.status===chosen);
  if (chosen === 'scheduled') rows.reverse();
  return <section aria-label="Match centre" className={compact?'centre-strip':'centre-full'}>
    <div className="centre-tabs">
      {Object.entries(categories).map(([key,label])=><button key={key} aria-pressed={chosen===key}
        onClick={()=>setTab(key)}>{label}</button>)}
      {!compact && <>
        <select aria-label="Filter format" value={format} onChange={e=>{setFormat(e.target.value);setTab('');}}>
          <option value="">All formats</option><option value="turf">Turf</option><option value="ground">Open Ground</option></select>
        <select aria-label="Filter season" value={season} onChange={e=>{setSeason(e.target.value);setTab('');}}>
          <option value="">All seasons</option>{[...new Set(matches.map(m=>m.season))].map(v=><option key={v}>{v}</option>)}</select>
        {organiser && <button className="action action--brass" onClick={()=>onNavigate('/admin?scoring=start')}>Start Live Match</button>}
      </>}
    </div>
    {!rows.length ? <p>{chosen==='completed'?'No results yet.':'No '+categories[chosen].toLowerCase()+' matches.'}</p> : compact ?
      <Highlight matches={[rows[0]]} onNavigate={onNavigate} /> :
      <div className="centre-list">{rows.map(m=><button key={m.id} onClick={()=>onNavigate('/matches/'+m.id)}>
        <small>{m.season} · {m.type==='ground'?'Open Ground':'Turf'} · {m.stage}</small>
        {['A','B'].map(k=><span key={k}><TeamCardMark team={m['team'+k]} />{m['team'+k].name}<b>{m['score'+k]}</b></span>)}
        <small>{m.result || [m.date,m.time+' IST',m.venue].join(' · ')}</small>
      </button>)}</div>}
  </section>;
}

export function ScoreDisplay({ state, status }) {
  const i = active(state);
  if (!i) return null;
  const { names, teams, per, powerplay } = state.setup;
  const team = teams.find(t=>t.id===i.batting);
  const bowler = i.bowler || i.overs.at(-1)?.bowlers.at(-1);
  const b = i.bowl[bowler], pair = i.pairs.at(-1);
  const left = Math.max(0,i.target-i.runs);
  const over = i.overs.at(-1);
  return <section className="score-now" aria-label="Live summary">
    <header><strong>{teams.map(t=>t.shortName).join(' v ')} · Innings {state.innings.length}</strong>
      <span role="status">{status || (state.phase==='playing'?'Live':state.phase)}</span></header>
    <div className="score-total"><span>{team.shortName}</span><b>{i.runs}/{i.wickets}</b>
      <strong>{overs(i.balls,per)} / {i.max/per} ov</strong><span>CRR {rate(i.runs,i.balls,per)}</span></div>
    {i.target && <div>{i.manual?'Umpire target':'Target'} {i.target} · {left} off {i.max-i.balls} · RRR {rate(left,i.max-i.balls,per)}</div>}
    <div className="score-pair">{[i.striker,i.partner].map((p,index)=><strong key={p}>{names[p]}{!index && !i.closed?' *':''} {i.bat[p].runs} ({i.bat[p].balls})</strong>)}</div>
    <div>{b && (!i.bowler ? 'Last · ' : '') + names[bowler] + ' · ' + b.wickets + '/' + b.runs + ' (' + overs(b.balls,per) + ')'} · Partnership {pair.runs} ({pair.balls})</div>
    <div className="ball-chips">{i.free && !i.closed && <strong>Free hit</strong>}
      {i.balls < powerplay*per && state.innings.length<3 && <small>Powerplay</small>}
      {(over?.chips || []).map((v,k)=><span key={k}>{v}</span>)}</div>
  </section>;
}

function Table({heads,rows}) {
  return <div className="book-scroll" tabIndex={0} role="region" aria-label={heads[0]}><table><thead><tr>{heads.map(v=><th key={v}>{v}</th>)}</tr></thead>
    <tbody>{rows.map((row,n)=><tr key={n}>{row.map((v,k)=><td key={k}>{v}</td>)}</tr>)}</tbody></table></div>;
}

export function LiveBook({state}) {
  const { names,teams,per,ball,officials,toss,decision } = state.setup;
  const [selected,setSelected] = useState('');
  const i = state.innings.find(inn=>inn.id===selected) || active(state);
  const team = id=>teams.find(t=>t.id===id)?.name;
  const display = ids=>ids.map(p=>names[p]).join(' / ');
  const peak = Math.max(1,...(i?.overs || []).map(o=>o.runs));
  return <section className="live-book">
    <ScoreDisplay state={state} />
    {state.phase==='review' && <p>Result awaiting confirmation</p>}
    {state.phase==='published' && state.player && <h3>Player of the match · {names[state.player]}</h3>}
    {state.phase==='paused' && <strong>Play paused · {state.note}</strong>}
    {state.phase==='break' && <strong>Innings break · {team(state.next)} to bat</strong>}
    <p>{toss && team(toss) + ' chose to ' + decision + ' · '}{ball} · {state.setup.overs} overs {officials && ' · ' + officials}</p>
    <details><summary>Squads and match rules</summary>
      {teams.map(t=><div key={t.id}><strong>{t.name}</strong><p>{t.players.map(p=>names[p]+(p===t.captain?' (c)':'')+(p===t.keeper?' (wk)':'')).join(', ')}</p>
        {!!t.reserves.length && <p>Reserves · {display(t.reserves)}</p>}</div>)}
      <p>{state.setup.strength} per side · {state.setup.wickets} wickets · {per} balls per over · {state.setup.cap} overs per bowler · {state.setup.powerplay} powerplay overs · {state.setup.tie}
        {' · '}{state.setup.freeHit ? 'Free hits' : 'No free hits'} · {state.setup.subs ? 'Reserve replacements allowed' : 'No replacements'}</p>
    </details>
    {i && <>
      <div className="centre-tabs">{state.innings.map((inn,n)=><button key={inn.id} aria-pressed={inn.id===i.id}
        onClick={()=>setSelected(inn.id)}>{n>=2?'Super Over '+Math.floor(n/2)+' · '+(n%2?'Chase':'First innings'):'Innings '+(n+1)} · {inn.runs}/{inn.wickets}</button>)}</div>
      <h2>{team(i.batting)} · {i.runs}/{i.wickets} ({overs(i.balls,per)})</h2>
      <h3>Batting</h3>
      <Table heads={['Batter','Dismissal','R','B','4s','6s','SR']} rows={Object.entries(i.bat).map(([p,b])=>
        [names[p],b.dismissal || 'Not out',b.runs,b.balls,b.fours,b.sixes,rate(b.runs,b.balls,100)])} />
      <p>Extras {Object.values(i.extras).reduce((n,v)=>n+v,0)} · {i.extras.wides} wides · {i.extras.noBalls} no-balls · {i.extras.byes} byes · {i.extras.legByes} leg byes · {i.extras.penalty} penalty</p>
      <h3>Bowling</h3>
      <Table heads={['Bowler','O','M','R','W','Wd','Nb','Econ']} rows={Object.entries(i.bowl).map(([p,b])=>
        [names[p],overs(b.balls,per),b.maidens,b.runs,b.wickets,b.wides,b.noBalls,rate(b.runs,b.balls,per)])} />
      <h3>Runs by over</h3>
      <div className="over-bars">{i.overs.map((o,n)=><span key={n}>{o.runs}<i style={{height:Math.max(2,84*o.runs/peak)}} />{n+1}</span>)}</div>
      <details><summary>Over summaries</summary>{i.overs.map((o,n)=><p key={n}>{n+1} · {display(o.bowlers)} · {o.chips.join(' · ')} — {o.runs} runs, {o.wickets} wickets</p>)}</details>
      <details><summary>Fall of wickets, partnerships and fielding</summary>
        {i.falls.map(f=><p key={f.wicket}>{f.score}/{f.wicket} · {names[f.out]} ({f.ball})</p>)}
        {i.pairs.map((pair,n)=><p key={n}>{display(pair.players)} · {pair.runs} ({pair.balls})</p>)}
        {Object.entries(i.field).map(([p,f])=><p key={p}>{names[p]} · {f.catches} catches · {f.runOuts} run outs · {f.stumpings} stumpings</p>)}
      </details>
      {i.milestones.map(m=><p key={m}>{m}</p>)}
      <h3>Ball by ball and match notes</h3>
      {state.events.filter(e=>e.detail.innings===i.id).reverse().map(e=><p key={e.eventId}>
        <strong>{e.detail.number} · {e.detail.score}</strong> {e.detail.text} {e.note && ' · '+e.note}</p>)}
    </>}
  </section>;
}
