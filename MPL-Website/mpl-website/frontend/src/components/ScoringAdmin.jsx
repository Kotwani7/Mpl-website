import Notice from './Notice';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { active, other, eligibleBowlers, nextBatters, replay, breakdown, allowedMethods, overs } from '../../../shared/scoring.mjs';
import { ScoreDisplay, useRevisions } from './LiveMatch';

const command = (revision, action, extra) => ({ revision, action, eventId:crypto.randomUUID(), ...extra });
function Pick({ label, values, names={}, value, change, required=false }) {
  return <label>{label}<select required={required} value={value ?? ''} onChange={e=>change(e.target.value)}>
    <option value="">Select</option>{values.map(v=><option key={v} value={v}>{names[v] || v}</option>)}
  </select></label>;
}
function Openers({state,event,setEvent}) {
  const bat = state.squads[state.next];
  return <div className="match-grid">
    {['striker','partner','bowler'].map((key,index)=><Pick key={key} label={['Striker','Non-striker','Opening bowler'][index]}
      values={index===2 ? state.squads[other(state.setup,state.next)] : bat.filter(p=>p!==event[index?'striker':'partner'])}
      names={state.setup.names} value={event[key]} change={v=>setEvent({...event,[key]:v})} />)}
  </div>;
}
const blankTeam = id => ({ id, players:[], reserves:[], captain:'',keeper:'' });
function initial(data,fixture) {
  const comp = data.tournaments.find(t=>t.type===(fixture?.type||'turf') && t.season===(fixture?.season||'Season 2')) || data.tournaments[0];
  const now = new Date(Date.now()+330*60000).toISOString();
  const overs = comp.overs || 8;
  return { id:fixture?.id || 'live-'+crypto.randomUUID(), competition:comp.id, stage:fixture?.stage||'League Match',
    teams:[blankTeam(fixture?.teamAId || ''),blankTeam(fixture?.teamBId || '')], date:fixture?.date||now.slice(0,10),
    time:fixture?.time||now.slice(11,16),venue:fixture?.venue||comp.venue||'',ball:'Tennis',officials:'',
    overs,per:6,strength:8,wickets:7,cap:Math.ceil(overs/4),powerplay:0,freeHit:true,subs:false,tie:'Tie',toss:'',decision:'bat' };
}
function Setup({data,record,access,close,started,refresh}) {
  const [setup,set] = useState(()=>record.setup || initial(data,record.fixture));
  const [opening,open] = useState({kind:'open', ...setup.opening});
  const [error,report] = useState('');
  const [busy,setBusy] = useState(false);
  const [review,setReview] = useState(false);
  const [players,setPlayers] = useState(data.players);
  const competition = data.tournaments.find(t=>t.id===setup.competition);
  const teams = data.teams.filter(t=>[competition.type,'both'].includes(t.type));
  const names = Object.fromEntries([...players,...teams,...data.tournaments].map(p=>[p.id,p.name]));
  const update = patch => { set({...setup,...patch}); setReview(false); };
  const side = (index,patch) => {
    update({teams:setup.teams.map((t,k)=>index===k?{...t,...patch}:t)});
    open({kind:'open'});
  };
  const submit = async action => {
    if (busy) return;
    setBusy(true); report('');
    try {
      const state = await api.scoring(setup.id,{'x-admin-key':access},command(record.revision||0,action,
        { setup:{...setup,opening}, event:action==='start'?opening:undefined }));
      refresh();
      if (action==='start') started(state);
      else close();
    } catch (e) { report(e.message); }
    finally { setBusy(false); }
  };
  const readiness = {...setup,names};
  const teamIds = setup.teams.map(t=>t.id).filter(Boolean);
  const state = teamIds.length===2 && teamIds[0]!==teamIds[1] && teamIds.includes(setup.toss) && replay(readiness,[]);
  return <div className="match-setup">
    <h3>Match details · IST</h3>
    <div className="match-grid">
      <Pick label="Season and format" values={data.tournaments.map(t=>t.id)} names={names}
        value={competition.id} change={id=>{
          const t=data.tournaments.find(t=>t.id===id);
          if (t) {
            const overs=t.overs||8;
            update({competition:id,overs,cap:Math.ceil(overs/4),venue:t.venue||'',teams:[blankTeam(''),blankTeam('')],toss:''});
            open({kind:'open'});
          }
        }} />
      {['stage','venue','date','time','ball','officials'].map((key,n)=><label key={key}>
        {['Stage','Venue','Date (IST)','Time (IST)','Ball type','Officials (optional)'][n]}
        <input type={['date','time'].includes(key)?key:'text'} maxLength={240} value={setup[key]} onChange={e=>update({[key]:e.target.value})} /></label>)}
    </div>
    <h3>Playing rules</h3><div className="match-grid">
      {['overs','strength','wickets','per','cap','powerplay'].map((key,n)=><label key={key}>
        {['Overs','Players per side','Wicket limit','Balls per over','Overs per bowler','Powerplay overs'][n]}
        <input type="number" min={n===5?0:1} max={[100,30,29,9,100,100][n]} value={setup[key]}
          onChange={e=>update({[key]:+e.target.value,...(key==='strength' && {wickets:Math.max(1,+e.target.value-1)})})} /></label>)}
      <Pick label="Tie-break" values={['Tie','Super Over']} value={setup.tie} change={tie=>update({tie})} />
      {['freeHit','subs'].map((k,n)=><label className="print-check" key={k}><input type="checkbox" checked={setup[k]}
        onChange={e=>update({[k]:e.target.checked})} />{n?'Allow reserve replacements':'Free hit after no-ball'}</label>)}
    </div>
    {!teams.length && <p>Add teams for this format in Teams first.</p>}
    {setup.teams.map((t,k)=>{
      const chosen = setup.teams.flatMap(t=>[...t.players,...t.reserves]);
      const available = players.filter(p=>!chosen.includes(p.id)).sort((a,b)=>Number(b.teamId===t.id)-Number(a.teamId===t.id));
      return <section key={k}>
        <h3>Team {k?'B':'A'} · {t.players.length}/{setup.strength}</h3>
        <div className="match-grid">
          <Pick label={k?'Team B':'Team A'} values={teams.filter(a=>a.id!==setup.teams[1-k].id).map(a=>a.id)}
            names={names} value={t.id} change={id=>side(k,blankTeam(id))}/>
          {t.id && <>
            <button className="action" onClick={()=>side(k,{players:[...t.players,...available.filter(p=>p.teamId===t.id)
              .map(p=>p.id)].slice(0,setup.strength)})}>Fill from roster</button>
            <Pick label="Add MPL player" values={available.map(p=>p.id)} names={names}
              change={id=>id && side(k,{players:[...t.players,id]})}/>
            {setup.subs && <Pick label="Add reserve" values={available.map(p=>p.id)} names={names}
              change={id=>id && side(k,{reserves:[...t.reserves,id]})}/>}
            {['captain','keeper'].map(key=><Pick key={key} label={key==='captain'?'Captain':'Wicketkeeper'} values={t.players}
              names={names} value={t[key]} change={id=>side(k,{[key]:id})}/>)}
          </>}
        </div>
        <div className="centre-tabs">{['players','reserves'].map(key=>t[key].map(id=><button key={id}
          onClick={()=>side(k,{[key]:t[key].filter(p=>p!==id),...(t.captain===id && {captain:''}),...(t.keeper===id && {keeper:''})})}>
          {key==='reserves'?'Reserve · ':''}{names[id]} ×</button>))}</div>
        {t.id && <details><summary>Register a missing player</summary>
          <form className="match-grid" onSubmit={async e=>{
            e.preventDefault();
            const form = e.currentTarget;
            try {
              const p=await api.admin(access,'players','POST',{name:form.elements.player.value,teamId:t.id,
                type:competition.type,sourceSeason:competition.season});
              setPlayers([...players,p]); side(k,{players:[...t.players,p.id]}); form.reset(); report(''); refresh();
            } catch(err){report(err.message);}
          }}><label>New player name<input name="player" required minLength={2} maxLength={80}/></label>
            <button className="action">Add player</button></form></details>}
      </section>;
    })}
    <h3>Toss and opening players</h3>
    <div className="match-grid">
      <Pick label="Toss winner" values={[...new Set(teamIds)]} names={names} value={setup.toss} change={toss=>{update({toss});open({kind:'open'});}} />
      <Pick label="Decision" values={['bat','field']} value={setup.decision} change={decision=>{update({decision});open({kind:'open'});}} />
    </div>
    {state && <Openers state={state} event={opening} setEvent={e=>{open(e);setReview(false);}} />}
    <div className="admin-actions">
      <button className="action" disabled={busy} onClick={()=>submit('draft')}>Save draft</button>
      <button className="action" disabled={busy} onClick={()=>submit('scheduled')}>Schedule fixture</button>
      <button className="action" onClick={()=>{
        try {
          if (!state || !setup.decision || setup.teams.some(t=>t.players.length!==setup.strength || !t.captain || !t.keeper))
            throw new Error('Check both squads, captains, wicketkeepers and toss.');
          replay(readiness,[opening]); setReview(true); report('');
        } catch(e) { report(e.message); }
      }}>Check setup</button>
      <button className="route-link" onClick={close}>Cancel</button>
    </div>
    {review && <p>{names[state.next]} bat first · {setup.overs} overs · {names[opening.striker]} and {names[opening.partner]} face {names[opening.bowler]}.
      <button className="action action--brass" disabled={busy} onClick={()=>submit('start')}>Go Live</button></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function ScoringAdmin({data,access,refresh}) {
  const [rows,setRows] = useState([]);
  const [fixture,setFixture] = useState('');
  const [setup,setSetup] = useState(new URLSearchParams(location.search).get('scoring')==='start'?{}:null);
  const [game,setGame] = useState();
  const [error,report] = useState('');
  const auth = {'x-admin-key':access};
  const load = ()=>api.admin(access,'live').then(setRows).catch(e=>report(e.message));
  useEffect(()=>{ load(); },[]);
  const close=()=>{setSetup(null);setGame(null);load();refresh();};
  if (game) return <Console initial={game} auth={auth} access={access} close={close} />;
  if (!data.tournaments.length) return <p>Loading competitions…</p>;
  if (setup) return <Setup {...{data,access,refresh,close}} record={setup} started={setGame} />;
  const fixtures=data.matches.filter(m=>m.status==='scheduled' && !rows.some(r=>r.id===m.id));
  return <div className="match-setup">
    <div className="match-grid">
      <label>Fixture<select value={fixture} onChange={e=>setFixture(e.target.value)}><option value="">New fixture</option>
        {fixtures.map(m=><option key={m.id} value={m.id}>{m.date} · {m.teamA.name} v {m.teamB.name}</option>)}</select></label>
      <button className="action action--brass" onClick={()=>setSetup({fixture:fixtures.find(f=>f.id===fixture)})}>Start Live Match</button>
    </div>
    <h3>Resume Scoring</h3>
    {!rows.length && <p>Drafts, scheduled fixtures and saved games will appear here.</p>}
    {rows.map(row=><article className="order-row" key={row.id}><strong>{row.setup.teams.map(t=>t.name).join(' v ')} · {row.setup.date} · {row.phase}</strong>
      <button className="action" onClick={async ()=>{
        if (['draft','scheduled'].includes(row.phase)) return setSetup(row);
        try { setGame(await api.scoring(row.id,auth)); } catch(e){report(e.message);}
      }}>{['draft','scheduled'].includes(row.phase)?'Continue setup':row.phase==='published'?'Review result':'Resume Scoring'}</button></article>)}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export default function ScorerPage({ matchId }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [game,setGame] = useState();
  const [error,report] = useState('');
  const [key,setKey] = useState('');
  const auth = {'x-scorer-key':key.trim()};
  return <section className="admin-page section-shell"><div className="admin-panel">
    <Notice message={message} />
    {game ? <Console initial={game} auth={auth} close={()=>{setGame(null);setKey('');setMessage('Signed out.');}} /> :
      <form className="admin-form" onSubmit={async e=>{
        e.preventDefault();
        if (busy) return;
        setBusy(true); report(''); setMessage('');
        try {
          setGame(await api.scoring(matchId,auth));
          setMessage('Signed in successfully.');
        } catch(err) { report(err.message); }
        finally { setBusy(false); }
      }}><h1>Resume Scoring</h1>
        <label>Match scorer key<input disabled={busy} type="password" required value={key} autoComplete="off" onChange={e=>setKey(e.target.value)} /></label>
        <button disabled={busy} className="action action--brass">{busy ? 'Checking…' : 'Resume Scoring'}</button><Notice message={error} error /></form>}
  </div></section>;
}

const extras = { normal:'Off bat', wide:'Wide', noBall:'No ball', bye:'Bye', legBye:'Leg bye' };
function BallSheet({state, sheet, close, save, auth}) {
  const dialog = useRef();
  const editing = sheet.index !== undefined;
  const [entry,set] = useState(()=>{
    if (!editing) return {kind:'ball',runs:sheet.runs||0,extra:sheet.extra||'',method:sheet.method||''};
    const {time,eventId,author,detail,...ball} = state.events[sheet.index];
    return ball;
  });
  const [error,report] = useState('');
  const [reason,setReason] = useState('');
  const [truncate,cut] = useState(false);
  const [preview,setPreview] = useState(null);
  const [working,setWorking] = useState(false);
  const prior = editing ? replay(state.setup,state.events.slice(0,sheet.index)) : state;
  const i = active(prior), {names} = state.setup;
  const modify = patch => { set({...entry,...patch}); report(''); setPreview(null); };
  const legalMethods = allowedMethods(entry.extra,i.free);
  const method = entry.method;
  const bat = entry.swap ? i.partner : i.striker;
  const fields = prior.squads[i.fielding];
  let credit, fault;
  try { credit = breakdown(entry,i.free); } catch(e){ fault = e.message; }
  const change = command(state.revision,'edit',{index:sheet.index,event:entry,reason,truncate});
  useEffect(()=>{ dialog.current.showModal(); },[]);
  const submit = async e=>{
    e.preventDefault();
    if (editing && !preview) {
      setWorking(true);
      try { setPreview(await api.scoring(state.setup.id,auth,change,true)); report(''); }
      catch(err){report(err.message);}
      finally{setWorking(false);}
      return;
    }
    try {
      if (!editing) replay(state.setup,[...state.events,entry]);
      close(); save(editing?change:command(state.revision,'append',{event:entry}));
    } catch(err){report(err.message);}
  };
  return <dialog ref={dialog} className="mpl-dialog ball-sheet" onClose={close}>
    <form onSubmit={submit}>
      <header><h3>{editing?'Edit delivery':sheet.title}</h3><button type="button" className="route-link" onClick={close}>Cancel</button></header>
      <div className="match-grid">
        {editing && <>
          <Pick label="Batter" values={[i.striker,i.partner]} names={names} value={bat}
            change={p=>modify({swap:p===i.partner,dismissed:p})} />
          <Pick label="Bowler" values={[i.bowler,...eligibleBowlers(prior)].filter(Boolean)} names={names}
            value={entry.bowler || i.bowler} change={bowler=>modify({bowler})} />
        </>}
        <label>Delivery<select value={entry.extra || 'normal'} onChange={e=>modify({extra:e.target.value==='normal'?'':e.target.value,
          by:'',boundary:false,method:'',fielders:[],dismissed:'',next:'',incoming:'',end:''})}>
          {Object.entries(extras).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
        {entry.extra==='noBall' && <label>Additional runs<select value={entry.by || ''} onChange={e=>modify({by:e.target.value})}>
          <option value="">Off bat</option><option value="bye">Byes</option><option value="legBye">Leg byes</option></select></label>}
        <label>Runs excluding automatic extra<input type="number" min={0} max={100} value={entry.runs || 0}
          onChange={e=>modify({runs:+e.target.value,boundary:false})}/></label>
        <div className="centre-tabs">{[0,1,2,3,4,5,6].map(n=><button type="button" key={n} aria-pressed={entry.runs===n}
          onClick={()=>modify({runs:n,boundary:[4,6].includes(n) && !method})}>{n}</button>)}</div>
        {[4,6].includes(entry.runs) && <label className="print-check"><input type="checkbox" checked={!!entry.boundary}
          onChange={e=>modify({boundary:e.target.checked})}/> Boundary</label>}
        <Pick label="Dismissal or retirement" values={legalMethods} value={method}
          change={method=>modify({method,dismissed:bat,fielders:[],boundary:false,incoming:'',next:'',end:'striker'})} />
        {method && <>
          {method==='Timed out' ? <Pick label="Timed out batter" values={nextBatters(prior)} names={names} required
            value={entry.incoming} change={incoming=>modify({incoming})} /> :
            <Pick label="Dismissed batter" names={names} values={['Run out','Retired hurt','Retired out','Obstructing the field'].includes(method)?[i.striker,i.partner]:[bat]}
              value={entry.dismissed || bat} change={dismissed=>modify({dismissed})} />}
          {['Caught','Run out'].includes(method) && <Pick label="Fielder" names={names} values={fields} required
            value={entry.fielders?.[0]} change={p=>modify({fielders:[p]})} />}
          {method==='Run out' && <Pick label="Assisting fielder" values={fields.filter(p=>p!==entry.fielders?.[0])} names={names}
            value={entry.fielders?.[1]} change={p=>modify({fielders:[entry.fielders?.[0],p].filter(Boolean)})} />}
          {['Stumped','Caught behind'].includes(method) && <span>Keeper · {names[prior.keepers[i.fielding]]}</span>}
          {['Run out','Obstructing the field'].includes(method) && <Pick label="End of dismissal" values={['striker','partner']}
            names={{striker:'Striker end',partner:'Non-striker end'}} value={entry.end || 'striker'} change={end=>modify({end})}/>}
          {method!=='Timed out' && <Pick label="Next batter or return" values={nextBatters(prior)} names={names} value={entry.next}
            change={next=>modify({next})} />}
        </>}
      </div>
      <details><summary>Overthrows, short runs and ends</summary>
        <div className="match-grid">
          {['overthrow','short'].map((k,n)=><label key={k}>{n?'Short runs':'Additional overthrows'}
            <input type="number" min={0} max={100} value={entry[k]||0} onChange={e=>modify({[k]:+e.target.value})}/></label>)}
          <label>Change ends before over ends<select value={String(entry.crossed ?? '')}
            onChange={e=>modify({crossed:e.target.value===''?undefined:e.target.value==='true'})}>
            <option value="">From completed runs</option><option value="true">Yes</option><option value="false">No</option>
          </select></label>
        </div>
      </details>
      <label>Commentary note<input maxLength={240} value={entry.note||''} onChange={e=>modify({note:e.target.value})}/></label>
      {editing && <>
        <label>Correction reason<input required maxLength={240} value={reason} onChange={e=>{setReason(e.target.value);setPreview(null);}} /></label>
        <label className="print-check"><input type="checkbox" checked={truncate} onChange={e=>{cut(e.target.checked);setPreview(null);report('');}}/>
          Remove later entries and score them again</label>
      </>}
      {credit && <p aria-live="polite">+{credit.total} team · {credit.bat} batter · {credit.extras} extras · {credit.charged} bowler · {credit.legal?'Legal ball':'No legal ball'}
        {['wides','noBalls','byes','legByes'].map((key,n)=>credit[key] ? ' · '+credit[key]+' '+['wide','no-ball','bye','leg bye'][n] : '')}
        {method ? ' · '+method+(credit.bowlerWicket?' (bowler wicket)':'') : credit.change && ' · Change ends'}</p>}
      {preview && <p>Revised score · {preview.innings.map(inn=>inn.runs+'/'+inn.wickets+' ('+overs(inn.balls,state.setup.per)+')').join(' · ')} {preview.result}</p>}
      {(error||fault) && <p role="alert">{error||fault}</p>}
      <button className="action action--brass" disabled={!!fault||working}>{editing?preview?'Confirm correction':'Preview correction':'Save delivery'}</button>
    </form>
  </dialog>;
}

function Controls({state,append}) {
  const i = active(state);
  const interrupted = state.phase !== 'playing';
  const [kind,change] = useState(interrupted ? 'end' : 'pause');
  const [event,set] = useState({kind});
  const {names} = state.setup;
  const actions = { pause:'Pause, drinks or rain',swap:'Correct strike',dead:'Dead ball',bowler:'Replace bowler',
    penalty:'Penalty runs',revise:'Reduce overs or revise target',end:'Abandon or no result',...(state.setup.subs && {sub:'Replacement'}) };
  return <details><summary>{interrupted ? 'Abandon or record no result' : 'Match controls · Pause, change bowler, adjustments'}</summary>
    <form className="match-grid" onSubmit={e=>{e.preventDefault();append(event);}}>
      {!interrupted && <Pick label="Action" required values={Object.keys(actions)} names={actions} value={kind} change={kind=>{change(kind);set({kind});}} />}
      {kind==='bowler' && <Pick label="New bowler" values={eligibleBowlers(state)} names={names} required value={event.bowler} change={bowler=>set({...event,bowler})}/>}
      {kind==='end' && <Pick label="Outcome" required values={['Abandoned','No result']} value={event.result} change={result=>set({...event,result})} />}
      {kind==='sub' && <>
        <Pick label="Replace" required names={names} values={Object.values(state.squads).flat()} value={event.out} change={out=>set({...event,out,next:''})}/>
        <Pick label="Replacement" required names={names} values={state.setup.teams.find(t=>state.squads[t.id].includes(event.out))?.reserves.filter(p=>!state.used.includes(p))||[]}
          value={event.next} change={next=>set({...event,next})}/>
      </>}
      {kind==='penalty' && <label>Penalty to batting side<input type="number" min="1" required onChange={e=>set({...event,runs:+e.target.value})}/></label>}
      {kind==='revise' && <>
        <label>Reduced overs<input type="number" min="1" max={i.max/state.setup.per} onChange={e=>set({...event,overs:+e.target.value||undefined})}/></label>
        {i.target && <label>Umpire-supplied target<input type="number" min="1" onChange={e=>set({...event,target:+e.target.value||undefined})}/></label>}
      </>}
      <label>Reason or note<input maxLength={240} value={event.note||''} required={!['dead','swap'].includes(kind)} onChange={e=>set({...event,note:e.target.value})}/></label>
      <button className="action">Apply action</button>
    </form>
  </details>;
}

function Console({initial,auth,access,close}) {
  const [state,set] = useState(initial);
  const [sheet,show] = useState(null);
  const [opening,open] = useState({kind:'open'});
  const [player,choose] = useState('');
  const [busy,saving] = useState(false);
  const [offline,setOffline] = useState(!navigator.onLine);
  const [error,report] = useState('');
  const [audit,history] = useState([]);
  const [assignment,assign] = useState(null);
  const [assigning,setAssigning] = useState(false);
  const lock = useRef(false), latest = useRef(initial.revision), top = useRef();
  const { setup,phase } = state;
  const id = setup.id, i = active(state);
  const storage = 'mpl.pending.'+id;
  const [pending,hold] = useState(()=>JSON.parse(sessionStorage.getItem(storage)||'null'));
  const accept = next=>{
    if (next.revision < latest.current) return;
    if (next.revision > latest.current && !lock.current) {
      show(null);
      report('Another scorer saved an entry. Review the latest score before continuing.');
    }
    latest.current = next.revision;
    set(next);
  };
  const sync = async update=>{
    if (update?.revision && update.revision<=latest.current) return;
    try {
      const snapshot = await api.scoring(id,auth);
      accept(snapshot); setOffline(false);
    } catch(err) { if (err.status) report(err.message); else setOffline(true); }
  };
  useRevisions(id,sync);
  useEffect(()=>{
    top.current?.scrollIntoView({block:'start'});
    const disconnected = ()=>setOffline(true);
    window.addEventListener('offline',disconnected);
    return ()=>window.removeEventListener('offline',disconnected);
  },[]);
  function clear() {
    sessionStorage.removeItem(storage);
    hold(null); report('');
  }
  const save = async cmd=>{
    if (lock.current) return;
    lock.current=true;
    saving(true); report('');
    try {
      sessionStorage.setItem(storage,JSON.stringify(cmd));
      const saved = await api.scoring(id,auth,cmd);
      accept(saved); clear(); setOffline(false); open({kind:'open'});
    } catch(err) {
      if (!err.status || err.status===409 || err.status>=500) { hold(cmd); sync(); }
      else sessionStorage.removeItem(storage);
      report(err.message);
    } finally {
      // Keep rapid taps on the same run key from becoming two deliveries.
      if (cmd.action==='append' && cmd.event.kind==='ball') {
        await new Promise(resolve=>setTimeout(resolve,300));
      }
      lock.current=false;
      saving(false);
    }
  };
  const append = event=>save(command(state.revision,'append',{event}));
  const canEdit = phase!=='published' || access;
  const status = busy?'Saving…':offline?'Offline':pending?'Check unsent entry':'Saved · '+state.revision;
  return <div ref={top} className="scoring-console">
    <ScoreDisplay state={state} status={status} />
    {state.temporary && <small>Temporary scoring · Server restarts clear scores. Ask the organiser to save a backup after play.</small>}
    {error && <p role="alert">{error}</p>}
    {pending && <section className="score-conflict">
      <p>{pending.revision===state.revision?'Unconfirmed entry':'Revision conflict'} · {pending.action} {pending.event?.kind} {pending.event?.extra} {pending.event?.runs} {pending.event?.method}</p>
      <p>Check the latest deliveries below. Retrying the same ID cannot add it twice.</p>
      <button className="action" disabled={busy} onClick={()=>save(pending)}>Retry saved entry</button>
      <button className="action" disabled={busy} onClick={clear}>Discard and review</button>
    </section>}
    <fieldset className="console-input" disabled={busy || !!pending}>
      {phase==='playing' && <>
        {!i.bowler ? <Pick label="Next bowler" names={setup.names} values={eligibleBowlers(state)}
          change={bowler=>bowler && append({kind:'bowler',bowler})} /> :
        <div className="score-pad">
          {[0,1,2,3,4,6].map(runs=><button key={runs} onClick={()=>append({kind:'ball',runs,boundary:runs===4||runs===6})}>{runs}</button>)}
          {Object.entries(extras).slice(1).map(([extra,title])=><button key={extra} onClick={()=>show({extra,title})}>{title}</button>)}
          <button onClick={()=>show({title:'More runs',runs:5})}>More</button>
          <button className="wicket-key" onClick={()=>show({title:'Wicket or retirement',method:i.free?'Run out':'Bowled'})}>Wicket</button>
        </div>}
      </>}
      {phase==='paused' && <button className="action" onClick={()=>append({kind:'resume'})}>Resume play · {state.note}</button>}
      {phase==='break' && <>
        <h3>{state.innings.length>=2?'Super Over':'Innings break'} · {setup.teams.find(t=>t.id===state.next).name} to bat
          {state.innings.length%2===1 && ' · Target '+(i.runs+1)}</h3>
        <Openers state={state} event={opening} setEvent={open}/>
        <button className="action action--brass" onClick={()=>append(opening)}>Start next innings</button>
      </>}
      {phase!=='published' && <button className="action undo-key" disabled={state.events.length<=1}
        onClick={()=>save(command(state.revision,'undo'))}>Undo</button>}
      {['playing','paused','break'].includes(phase) && <Controls key={state.revision} state={state} append={append}/>}
      {phase==='review' && <form className="match-grid" onSubmit={e=>{
        e.preventDefault();
        if (confirm('Publish “'+state.result+'” and lock the match?')) append({kind:'publish',player});
      }}>
        <strong>Result preview · {state.result}</strong>
        <Pick label="Player of the match" names={setup.names} values={Object.keys(setup.names)} value={player} change={choose} />
        <button className="action action--brass">Confirm and publish result</button>
      </form>}
      {phase==='published' && <p>{state.result} · Locked {access && <button className="route-link" onClick={()=>{
        const reason=prompt('Reason for reopening the result');
        if (reason) save(command(state.revision,'reopen',{reason}));
      }}>Reopen for correction</button>}</p>}
    </fieldset>
    <div className="centre-tabs"><button disabled={busy} onClick={close}>{access?'Back to fixtures':'Sign out'}</button>
      <a className="route-link" href={'/matches/'+id} target="_blank" rel="noreferrer">Public scorecard</a></div>
    {access && <details><summary>Assign scorer and review history</summary>
      <form className="match-grid" onSubmit={async e=>{
        e.preventDefault();
        try {
          if (assigning) return;
          setAssigning(true); report('');
          const {key}=await api.admin(access,'live/'+id+'/scorer','POST',{name:e.currentTarget.elements.scorer.value});
          assign(key);
        } catch(err){report(err.message);}
        finally { setAssigning(false); }
      }}>
        <label>Scorer name (leave blank to revoke)<input name="scorer" maxLength={60}/></label>
        <button disabled={assigning} className="action">Replace scorer key</button>
      </form>
      {assignment && <div className="match-grid">
        <label>Scorer link<input readOnly value={location.origin+'/score/'+id} onFocus={e=>e.target.select()}/></label>
        <label>Assigned key<input readOnly value={assignment} onFocus={e=>e.target.select()}/></label>
      </div>}
      {assignment==='' && <p>Scorer access revoked</p>}
      <button className="route-link" onClick={()=>api.admin(access,'live/'+id+'/audit').then(history).catch(e=>report(e.message))}>Show audit history</button>
      {audit.map(a=><p key={a.revision}>{a.revision} · {a.time} · {a.author} · {a.command.action} {a.breakdown.detail?.text} {a.command.reason}</p>)}
    </details>}
    <h3>Recent entries</h3>
    <div className="score-history">{state.events.map((event,index)=>
      <button key={event.eventId} disabled={busy || !!pending || !canEdit || event.kind!=='ball'} onClick={()=>show({index,revision:state.revision})}>
        <strong>{event.detail.number} · {event.detail.score}</strong> {event.detail.text} {event.note}
      </button>).reverse()}</div>
    {sheet && <BallSheet state={state} auth={auth} sheet={sheet} close={()=>show(null)} save={save}/>}
    {phase === 'playing' && <small>Tap a delivery to correct it.</small>}
  </div>;
}
