import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { adminOnly, isAdmin } from './organiser.js';
import { temporary } from './environment.js';
import { all, one, run, transaction } from './store.js';
import { active, overs, rate, replay } from '../../shared/scoring.mjs';

const id = z.string().min(1).max(120);
const text = z.string().trim().max(240);
const positive = max => z.number().int().min(1).max(max);
const team = z.object({ id, players: z.array(id).max(30), reserves: z.array(id).max(20).default([]),
  captain: text, keeper: text });
const setupSchema = z.object({
  id, competition: id, teams: z.tuple([team, team]), stage: text.min(1), venue: text.min(2),
  date: z.string().date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), ball: text.min(1),
  officials: text, overs: positive(100).optional(), strength: positive(30).min(2), wickets: positive(29),
  per: positive(9), cap: positive(100), powerplay: z.number().int().min(0).max(100),
  freeHit: z.boolean(), subs: z.boolean(), tie: z.enum(['Tie', 'Super Over']),
  toss: text, decision: z.enum(['bat', 'field']),
  opening: z.object({ striker: text, partner: text, bowler: text }).partial().optional()
});
const event = z.object({
  kind: z.enum(['ball','open','swap','bowler','pause','resume','penalty','dead','revise','end','publish','sub']),
  striker: text, partner: text, bowler: text, player: text, extra: text, by: text, method: text,
  end: text, dismissed: text, next: text, incoming: text, fielders: z.array(id).max(3), out: text,
  runs: z.number(), short: z.number(), overthrow: z.number(), boundary: z.boolean(), crossed: z.boolean(),
  swap: z.boolean(), noBall: z.boolean(), note: text, target: z.number(), overs: z.number(), result: text
}).partial().required({ kind: true }).strict();
const command = z.object({
  eventId: z.string().uuid(), revision: z.number().int().nonnegative(),
  action: z.enum(['draft','scheduled','start','append','edit','undo','reopen']),
  setup: setupSchema.optional(), event: event.optional(), index: z.number().int().nonnegative().optional(),
  reason: text.optional(), truncate: z.boolean().optional()
});
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const digest = key => createHash('sha256').update(key).digest();
const record = id => one('SELECT * FROM live_matches WHERE match_id=?', [id]);
export const liveSnapshot = id => JSON.parse(one('SELECT snapshot FROM live_matches WHERE match_id=?', [id])?.snapshot || 'null');
const publicState = row => ({ ...JSON.parse(row.snapshot), revision: row.revision });

function validateSetup(input, start) {
  const tournament = one('SELECT * FROM tournaments WHERE id=?', [input.competition]);
  if (!tournament) fail('Select an MPL competition.');
  const setup = { ...input, names: {}, type: tournament.type, season: tournament.season,
    tournament: tournament.name, overs: input.overs ?? tournament.overs ?? 8 };
  if (setup.teams[0].id === setup.teams[1].id) fail('Select two different teams.');
  if (setup.wickets >= setup.strength || setup.powerplay > setup.overs ||
      (start && setup.cap * setup.strength < setup.overs)) fail('Check the wicket limit, powerplay and overs per bowler.');
  const players = new Map(all('SELECT id,name FROM players').map(p => [p.id, p.name]));
  for (const t of setup.teams) {
    const found = one("SELECT name,short_name AS shortName FROM teams WHERE id=? AND type IN (?, 'both')", [t.id, tournament.type]);
    if (!found) fail('Select teams entered in this format.');
    Object.assign(t, found);
    for (const p of [...t.players, ...t.reserves]) {
      if (!players.has(p) || setup.names[p]) fail('Each player must be registered and appear once.');
      setup.names[p] = players.get(p);
    }
    if (start && (t.players.length !== setup.strength || !t.players.includes(t.captain) || !t.players.includes(t.keeper)))
      fail('Check playing strength, captain and keeper for ' + t.name + '.');
  }
  if (start && !setup.teams.some(t => t.id === setup.toss)) fail('Select the toss winner.');
  // Once live, the opening ledger entry is authoritative.
  if (start) delete setup.opening;
  return setup;
}

function saveFixture(setup, action, current) {
  const existing = one('SELECT * FROM matches WHERE id=?', [setup.id]);
  if (existing && (existing.source_scorecard_id || !['scheduled','draft'].includes(existing.status) ||
      (!current && !existing.id.startsWith('fixture-')))) fail('This fixture cannot be started again.', 409);
  if (!existing && !/^live-[a-f0-9-]{36}$/.test(setup.id)) fail('Invalid fixture ID.');
  if (one(`SELECT 1 FROM matches WHERE id<>? AND type=? AND season=? AND match_date=? AND match_time=?
    AND team_a_id IN (?,?) AND team_b_id IN (?,?)`, [setup.id, setup.type, setup.season, setup.date, setup.time,
    ...setup.teams.map(t => t.id), ...setup.teams.map(t => t.id)])) fail('This fixture already exists. Resume it instead.', 409);
  const number = existing?.match_no ?? one('SELECT COALESCE(MAX(match_no),0)+1 AS n FROM matches WHERE type=? AND season=?',
    [setup.type, setup.season]).n;
  run(`INSERT INTO matches(id,type,season,tournament,match_no,stage,team_a_id,team_b_id,match_date,match_time,venue,status,source_datetime_zone)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'Asia/Kolkata') ON CONFLICT(id) DO UPDATE SET type=excluded.type,
    season=excluded.season,tournament=excluded.tournament,stage=excluded.stage,team_a_id=excluded.team_a_id,
    team_b_id=excluded.team_b_id,match_date=excluded.match_date,match_time=excluded.match_time,
    venue=excluded.venue,status=excluded.status`, [setup.id,setup.type,setup.season,setup.tournament,number,setup.stage,
    ...setup.teams.map(t => t.id),setup.date,setup.time,setup.venue,action === 'start' ? 'live' : action]);
}

// Replace this match's projections inside the ledger transaction. League totals are
// queried from these rows, never incremented. Super Overs stay on the card only.
function project(state) {
  const { id, per, teams } = state.setup;
  const published = state.phase === 'published';
  const scores = teams.map(t => state.innings.filter(i => i.batting === t.id)
    .map(i => i.runs + '/' + i.wickets + ' (' + overs(i.balls, per) + ')').join(' + '));
  run('UPDATE matches SET status=?,score_a=?,score_b=?,result=? WHERE id=?',
    [published ? 'completed' : 'live', ...scores, published ? state.result : '', id]);
  run('DELETE FROM innings WHERE match_id=?', [id]);
  if (!published) return;
  for (const [index, i] of state.innings.slice(0, 2).entries()) {
    run('INSERT INTO innings VALUES(?,?,?,?,?,?,?,?)',
      [i.id,id,i.batting,index+1,index+1,i.runs,i.wickets,Number(overs(i.balls,per))]);
    for (const [p, b] of Object.entries(i.bat)) {
      run(`INSERT INTO batting_performances(id,match_id,innings_id,player_id,team_id,runs,balls,fours,sixes,strike_rate,dismissal_status)
        VALUES(?,?,?,?,?,?,?,?,?,?,?)`, [i.id+'-bat-'+p,id,i.id,p,i.batting,b.runs,b.balls,b.fours,b.sixes,
        b.balls ? Number(rate(b.runs,b.balls,100)) : 0,b.dismissal || 'Not out']);
    }
    for (const [p,b] of Object.entries(i.bowl)) {
      run(`INSERT INTO bowling_performances(id,match_id,innings_id,player_id,team_id,overs,legal_balls,maidens,
        runs_conceded,wickets,dot_balls,wides,no_balls,economy) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [i.id+'-bowl-'+p,id,i.id,p,i.fielding,Number(overs(b.balls,per)),b.balls,b.maidens,b.runs,b.wickets,b.dots,
          b.wides,b.noBalls,b.balls ? Number(rate(b.runs,b.balls,per)) : 0]);
    }
  }
}

function revise(id, cmd, admin, preview) {
  const current = record(id);
  const prior = one('SELECT match_id,command FROM scoring_log WHERE event_id=?', [cmd.eventId]);
  if (prior) {
    if (prior.match_id !== id || prior.command !== JSON.stringify(cmd)) fail('Event identifier already used.', 409);
    return { state: publicState(current), duplicate: true };
  }
  if (cmd.revision !== (current?.revision || 0)) fail('A newer revision was saved. Review before retrying.', 409);
  const old = current && publicState(current);
  const { action } = cmd;
  const revision = cmd.revision + 1;
  const time = new Date().toISOString();
  const author = admin ? 'Organiser' : current.scorer_name;
  let setup = old?.setup;
  let events = old?.events.map(({ detail, ...e }) => e) || [];
  const fresh = { ...cmd.event, eventId: cmd.eventId, time, author };
  const configuring = ['draft','scheduled','start'].includes(action);
  if (configuring) {
    if (!admin) fail('Only organisers may start a match.', 403);
    if (cmd.setup?.id !== id || events.length || (action === 'start' && fresh.kind !== 'open')) fail('Check match setup or resume scoring.', 409);
    setup = validateSetup(cmd.setup, action === 'start');
    saveFixture(setup, action, current);
    if (action === 'start') events.push(fresh);
  } else {
    if (!events.length) fail('Start a match first.');
    if (old.phase === 'published' && (!admin || !cmd.reason || !['edit','reopen'].includes(action)))
      fail('Final scorecard locked. An organiser must record a correction reason.', 403);
    if (action === 'append') {
      if (!cmd.event || (fresh.kind === 'ball' && (fresh.bowler || fresh.swap))) fail('Use the change bowler or correct strike action.');
      events.push(fresh);
    } else if (action === 'undo' || action === 'reopen') {
      if (events.length <= 1 || (action === 'reopen' && old.phase !== 'published')) fail('Nothing to undo.');
      events.pop();
    } else if (action === 'edit') {
      if (events[cmd.index]?.kind !== 'ball' || fresh.kind !== 'ball' || !cmd.reason) fail('Select a ball and record the correction reason.');
      events[cmd.index] = fresh;
      if (cmd.truncate) events = events.slice(0, cmd.index + 1);
    }
  }
  let state;
  try { state = replay(setup, events); }
  catch (error) { fail(error.message + (action === 'edit' ? ' Resolve later selections or replay from the edited ball.' : '')); }
  state.revision = revision;
  state.phase = events.length ? state.phase : action;
  if (preview) return { state };
  if (events.length) project(state);
  run(`INSERT INTO live_matches(match_id,revision,setup,snapshot) VALUES(?,?,?,?)
    ON CONFLICT(match_id) DO UPDATE SET revision=excluded.revision,setup=excluded.setup,snapshot=excluded.snapshot`,
    [id,revision,JSON.stringify(setup),JSON.stringify(state)]);
  const changed = action === 'edit' ? state.events[cmd.index] : ['undo','reopen'].includes(action) ? old.events.at(-1) : state.events.at(-1);
  run('INSERT INTO scoring_log VALUES(?,?,?,?,?,?,?,?)', [id,revision,cmd.eventId,changed?.detail.innings || id+'-1',
    author,time,JSON.stringify(cmd),JSON.stringify(changed || setup)]);
  return { state };
}

const listeners = new Set();
export function registerLiveRoutes(app) {
  app.get('/api/live/stream', (req,res) => {
    res.set({ 'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no' });
    res.write('retry: 3000\ndata: {}\n\n');
    listeners.add(res);
    const beat = setInterval(() => res.write(': heartbeat\n\n'), 20000);
    res.on('close', () => { clearInterval(beat); listeners.delete(res); });
  });
  app.get('/api/admin/live', adminOnly, (_req,res) => res.json(all(`SELECT match_id AS id,revision,scorer_name AS scorer,
    json_extract(snapshot,'$.phase') AS phase,setup FROM live_matches ORDER BY rowid DESC`)
    .map(r => ({ ...r, setup: JSON.parse(r.setup) }))));
  app.get('/api/admin/live/:id/audit', adminOnly, (req,res) => res.json(all(`SELECT revision,author,recorded_at AS time,
    command,breakdown FROM scoring_log WHERE match_id=? ORDER BY revision DESC`, [req.params.id])
    .map(r => ({ ...r, command: JSON.parse(r.command), breakdown: JSON.parse(r.breakdown) }))));
  app.post('/api/admin/live/:id/scorer', adminOnly, (req,res) => {
    const name = req.body?.name?.trim?.();
    if (typeof name !== 'string' || name.length > 60) return res.status(400).json({ error: 'Check the scorer name.' });
    if (name && !liveSnapshot(req.params.id)?.innings.length)
      return res.status(409).json({ error:'Start play before assigning a scorer.' });
    const key = name ? randomBytes(24).toString('base64url') : '';
    const { changes } = run('UPDATE live_matches SET scorer_hash=?,scorer_name=? WHERE match_id=?',
      [name ? digest(key).toString('hex') : null, name || null, req.params.id]);
    if (!changes) return res.status(404).json({ error: 'Match not found.' });
    res.json({ key });
  });
  const access = (req,res,next) => {
    res.set('Cache-Control','private, no-store');
    req.organiser = isAdmin(req);
    if (req.organiser) return next();
    const hash = record(req.params.id)?.scorer_hash;
    if (!hash || !timingSafeEqual(Buffer.from(hash,'hex'), digest(req.get('x-scorer-key') || '')))
      return res.status(401).json({ error: 'A valid scorer key for this match is required.' });
    next();
  };
  app.get('/api/live/:id',access,(req,res) => {
    const row = record(req.params.id);
    if (!row) return res.status(404).json({ error: 'Match not found.' });
    res.json({ ...publicState(row), temporary });
  });
  app.post('/api/live/:id',access,(req,res,next) => {
    const input = command.safeParse(req.body);
    if (!input.success) return res.status(400).json({ error: 'Check ' + input.error.issues[0].path.join(' ') + ' · ' + input.error.issues[0].message });
    const preview = req.query.preview === '1';
    if (preview && input.data.action !== 'edit') return res.status(400).json({ error: 'Select a correction to preview.' });
    try {
      const { state, duplicate } = transaction(() => revise(req.params.id,input.data,req.organiser,preview));
      if (!preview && !duplicate) {
        const notice = state.phase === 'draft' ? '{}' : JSON.stringify({ id:req.params.id, revision:state.revision });
        for (const stream of listeners) stream.write('data: ' + notice + '\n\n');
      }
      res.json({ ...state, temporary });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  });
}
