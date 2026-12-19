// Deterministic replay is used by the scorer's preview, the server and corrections.
// Participants are stable MPL IDs. An over is always derived from integer legal balls.
export const methods = ['Bowled', 'Caught', 'Caught behind', 'Caught and bowled', 'LBW', 'Stumped',
  'Run out', 'Hit wicket', 'Obstructing the field', 'Hit the ball twice', 'Timed out', 'Retired hurt', 'Retired out'];
const nonBalls = methods.slice(-3);
const illegalMethods = ['Run out', 'Obstructing the field', 'Hit the ball twice'];
const wideMethods = ['Run out', 'Obstructing the field', 'Stumped', 'Hit wicket'];
const bowlerWickets = methods.slice(0, 8).filter(m => m !== 'Run out');
export const overs = (balls, per = 6) => Math.floor(balls / per) + '.' + (balls % per);
export const rate = (runs, balls, per = 6) => balls ? (runs * per / balls).toFixed(2) : '–';
export const other = (setup, id) => setup.teams.find(t => t.id !== id).id;
export const active = state => state.innings.at(-1);
export function allowedMethods(extra, free) {
  if (extra === 'wide') return free ? ['Run out', 'Obstructing the field'] : wideMethods;
  if (extra === 'noBall' || free) return [...illegalMethods, ...(!extra ? nonBalls : [])];
  return extra ? ['Run out', 'Obstructing the field'] : methods;
}
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function count(n, max = 100) {
  check(Number.isInteger(n) && n >= 0 && n <= max, 'Check the run count or limit.');
  return n;
}
export function breakdown(e, free = false) {
  const { runs = 0, short = 0, overthrow = 0, method = '', boundary = false } = e;
  const extra = e.noBall ? 'noBall' : e.extra || '';
  const by = e.by || '';
  check(['', 'wide', 'noBall', 'bye', 'legBye'].includes(extra), 'Choose a valid extra.');
  check(!by || (extra === 'noBall' && ['bye', 'legBye'].includes(by)), 'Only a no-ball can add separate byes.');
  const wide = extra === 'wide', nb = extra === 'noBall', retirement = nonBalls.includes(method);
  check(!method || allowedMethods(extra, free).includes(method), 'Invalid dismissal on this delivery.');
  check(count(short) <= count(runs), 'Short runs exceed completed runs.');
  check(!boundary || ([4, 6].includes(runs) && !short && !overthrow && !method &&
    (runs === 4 || (!by && (!extra || nb)))), 'Choose a valid boundary or completed runs.');
  const earned = runs - short + count(overthrow);
  check(!method || ['Run out', 'Obstructing the field'].includes(method) || (!runs && !overthrow),
    'This dismissal cannot include completed runs.');
  check(!retirement || !extra, 'Retirements and time-outs are separate from a ball.');
  const bat = (!extra || nb) && !by ? earned : 0;
  const extras = { wides: wide ? earned + 1 : 0, noBalls: Number(nb),
    byes: (by || extra) === 'bye' ? earned : 0, legByes: (by || extra) === 'legBye' ? earned : 0 };
  const total = earned + Number(wide || nb);
  return { ...extras, bat, total, charged: bat + extras.wides + extras.noBalls, extras: total - bat,
    legal: !retirement && !wide && !nb, faced: !retirement && !wide,
    wicket: Boolean(method && method !== 'Retired hurt'), bowlerWicket: bowlerWickets.includes(method),
    change: e.crossed ?? (!boundary && Boolean(runs % 2)), retirement, boundary,
    chip: method || (wide ? 'Wd' : nb ? 'Nb' : extra === 'bye' ? 'B' : extra ? 'Lb' : '') + (total || '0') };
}

export function nextBatters(s, i = active(s)) {
  return s.squads[i.batting].filter(p => ![i.striker, i.partner].includes(p) &&
    (!i.bat[p] || i.bat[p].dismissal === 'Retired hurt'));
}
export function eligibleBowlers(s, i = active(s)) {
  const { per, cap } = s.setup;
  return s.squads[i.fielding].filter(p => p !== i.bowler && !i.previous.includes(p) &&
    (i.bowl[p]?.balls || 0) < cap * per);
}
function batter(i, p) {
  i.bat[p] ??= { runs: 0, balls: 0, fours: 0, sixes: 0 };
  i.bat[p].dismissal = '';
}
function bowler(s, i, p) {
  check(eligibleBowlers(s, i).includes(p), 'Choose an eligible bowler. Check the previous over and bowling limit.');
  i.bowler = p;
  i.bowl[p] ??= { runs: 0, balls: 0, wickets: 0, dots: 0, wides: 0, noBalls: 0, maidens: 0 };
}
function pairing(i) {
  i.pairs.push({ players: [i.striker, i.partner], runs: 0, balls: 0 });
}
function open(s, e) {
  const n = s.innings.length, { per, wickets } = s.setup;
  const batting = s.next, fielding = other(s.setup, batting);
  check(batting && (n === 0 || s.phase === 'break'), 'An innings is already in progress.');
  const { striker, partner } = e;
  check(striker !== partner && [striker, partner].every(p => s.squads[batting].includes(p)), 'Choose two different eligible openers.');
  const i = { id: s.setup.id + '-' + (n + 1), batting, fielding, striker, partner, runs: 0, balls: 0, wickets: 0,
    max: (n >= 2 ? 1 : s.overs) * per, limit: n >= 2 ? Math.min(2, wickets) : wickets,
    target: n % 2 ? active(s).runs + 1 : null, free: false, bat: {}, bowl: {}, field: {}, previous: [],
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 }, falls: [], pairs: [], overs: [], milestones: [] };
  batter(i, striker);
  batter(i, partner);
  bowler(s, i, e.bowler);
  pairing(i);
  s.innings.push(i);
  s.next = null;
  s.phase = 'playing';
}
function finish(s, i) {
  i.closed = true;
  if (!i.target) {
    s.phase = 'break';
    s.next = i.fielding;
    return;
  }
  const margin = i.runs - i.target + 1;
  if (!margin && s.setup.tie === 'Super Over') {
    s.phase = 'break';
    s.next = i.batting;
    s.note = 'Scores level · Super Over';
    return;
  }
  s.phase = 'review';
  s.winner = margin > 0 ? i.batting : margin < 0 ? i.fielding : null;
  const number = margin > 0 ? i.limit - i.wickets : -margin;
  const team = s.setup.teams.find(t => t.id === s.winner);
  s.result = team ? team.name + ' won by ' + number + (margin > 0 ? ' wicket' : ' run') +
    (number === 1 ? '' : 's') + (s.innings.length > 2 ? ' in Super Over' : '') : 'Match tied';
}

function wicket(s, i, e, credit) {
  const { method, dismissed = i.striker, end = 'striker', next } = e;
  const { names } = s.setup;
  const canChoose = ['Run out', 'Obstructing the field', ...nonBalls].includes(method);
  const timed = method === 'Timed out';
  const out = timed ? e.incoming : dismissed;
  check([i.striker, i.partner].includes(dismissed) && (canChoose || dismissed === i.striker),
    'Choose a valid dismissed batter.');
  check(!timed || (nextBatters(s).includes(out) && !i.bat[out]), 'Select an incoming batter for timed out.');
  const field = method === 'Run out' ? 'runOuts' : method === 'Stumped' ? 'stumpings' :
    method.startsWith('Caught') ? 'catches' : null;
  const keeper = s.keepers[i.fielding];
  const fielders = method === 'Caught and bowled' ? [i.bowler] :
    ['Caught behind', 'Stumped'].includes(method) ? [keeper] : e.fielders || [];
  if (field) {
    check(fielders.length && fielders.length <= (field === 'runOuts' ? 3 : 1) &&
      new Set(fielders).size === fielders.length && fielders.every(p => s.squads[i.fielding].includes(p)),
      'Choose the relevant fielder or keeper.');
    for (const p of fielders) {
      i.field[p] ??= { catches: 0, runOuts: 0, stumpings: 0 };
      i.field[p][field]++;
    }
  }
  if (timed) batter(i, out);
  const detail = (field ? ' ' + fielders.map(p => names[p]).join(' / ') : '') +
    (credit.bowlerWicket && method !== 'Caught and bowled' ? ' b ' + names[i.bowler] : '');
  i.bat[out].dismissal = method + detail;
  if (credit.wicket) {
    i.wickets++;
    i.falls.push({ out, score: i.runs, wicket: i.wickets, ball: overs(i.balls, s.setup.per) });
  }
  if (credit.bowlerWicket) i.bowl[i.bowler].wickets++;
  if (timed) return;
  const remaining = nextBatters(s);
  if (i.wickets >= i.limit || !remaining.length) { i.allOut = true; return; }
  if (i.balls >= i.max) return;
  check(remaining.includes(next), 'Select an eligible next batter or a returning retired batter.');
  const survivor = i.striker === out ? i.partner : i.striker;
  const replaced = ['Run out', 'Obstructing the field'].includes(method) ? end :
    out === i.striker ? 'striker' : 'partner';
  check(['striker', 'partner'].includes(replaced), 'Select the end of dismissal.');
  i.striker = replaced === 'striker' ? next : survivor;
  i.partner = replaced === 'partner' ? next : survivor;
  batter(i, next);
  pairing(i);
}

function ball(s, i, e) {
  const { per, names } = s.setup;
  if (e.swap) [i.striker, i.partner] = [i.partner, i.striker];
  if (e.bowler && i.bowler !== e.bowler) bowler(s, i, e.bowler);
  const c = breakdown(e, i.free);
  check(i.bowler || c.retirement, 'Select the next bowler.');
  if (i.target && c.total >= i.target - i.runs) {
    check(!e.method, 'The winning run ends the chase before the dismissal.');
    check(!(c.wides || c.noBalls) || i.runs + 1 < i.target || c.total === 1, 'The automatic extra already wins the match.');
    check(c.boundary || i.runs + c.total === i.target, 'Stop at the winning run.');
  }
  const bat = i.bat[i.striker], bowl = i.bowl[i.bowler];
  const before = { striker: i.striker, partner: i.partner, bowler: i.bowler, free: i.free };
  const index = Math.floor(i.balls / per);
  const number = index + '.' + (i.balls % per + 1);
  if (!c.retirement) {
    check(bowl.balls < s.setup.cap * per, 'This bowler has reached the limit.');
    const over = i.overs[index] ??= { runs: 0, charged: 0, wickets: 0, bowlers: [], chips: [] };
    if (!over.bowlers.includes(i.bowler)) over.bowlers.push(i.bowler);
    over.chips.push(c.chip);
    over.runs += c.total;
    over.charged += c.charged;
    over.wickets += Number(c.wicket);
    bat.runs += c.bat;
    bat.balls += Number(c.faced);
    if (c.boundary && c.bat) bat[c.bat === 4 ? 'fours' : 'sixes']++;
    bowl.runs += c.charged;
    bowl.balls += Number(c.legal);
    bowl.dots += Number(c.legal && !c.total);
    bowl.wides += c.wides;
    bowl.noBalls += c.noBalls;
    for (const key of ['wides', 'noBalls', 'byes', 'legByes']) i.extras[key] += c[key];
    i.runs += c.total;
    i.balls += Number(c.legal);
    i.pairs.at(-1).runs += c.total;
    i.pairs.at(-1).balls += Number(c.legal);
    i.free = s.setup.freeHit && (Boolean(c.noBalls) || (i.free && !c.legal));
    for (const [value, delta, name] of [[bat.runs, c.bat, names[i.striker]], [i.runs, c.total, 'Team']]) {
      if (Math.floor(value / 50) > Math.floor((value - delta) / 50)) i.milestones.push(name + ' reached ' + Math.floor(value / 50) * 50 + ' · ' + number);
    }
  }
  if (e.method) wicket(s, i, e, c);
  else if (c.change) [i.striker, i.partner] = [i.partner, i.striker];
  if (c.legal && i.balls % per === 0) {
    const over = i.overs[index];
    if (!over.charged && over.bowlers.length === 1) bowl.maidens++;
    i.previous = over.bowlers;
    i.bowler = null;
    [i.striker, i.partner] = [i.partner, i.striker];
  } else if (bowl?.balls >= s.setup.cap * per) i.bowler = null;
  const who = names[e.incoming || e.dismissed || before.striker];
  const parts = [e.method && who + ' · ' + e.method, c.bat && (c.boundary ? (c.bat === 4 ? 'FOUR' : 'SIX') : c.bat + ' off bat'),
    c.wides && c.wides + ' wide', c.noBalls && 'No ball', c.byes && c.byes + ' bye', c.legByes && c.legByes + ' leg bye',
    e.short && e.short + ' short', e.overthrow && e.overthrow + ' overthrow'].filter(Boolean);
  return { ...before, ...c, number: c.retirement ? overs(i.balls, per) : number,
    text: (c.retirement ? '' : names[before.bowler] + ' to ' + names[before.striker] + ' · ') + (parts.join(' + ') || 'Dot ball') };
}

function apply(s, e) {
  const { setup } = s, i = active(s);
  const reason = () => check(e.note?.trim(), 'Record the reason or umpire decision.');
  if (e.kind === 'open') {
    open(s, e);
    return { text: 'Innings ' + s.innings.length + ' started' };
  }
  check(i && s.phase !== 'published', 'This match is locked.');
  if (e.kind === 'publish') {
    check(s.phase === 'review' && (!e.player || setup.names[e.player]), 'Check result and player of the match.');
    s.phase = 'published';
    s.player = e.player;
    return { text: s.result };
  }
  if (e.kind === 'end') {
    reason();
    check(['Abandoned', 'No result'].includes(e.result) && s.phase !== 'review', 'Choose the match outcome.');
    s.phase = 'review';
    s.result = e.result;
    return { text: e.result };
  }
  if (e.kind === 'resume') {
    check(s.phase === 'paused', 'Play is not paused.');
    s.phase = 'playing';
    s.note = '';
    return { text: 'Play resumed' };
  }
  check(s.phase === 'playing', 'Resume play or start the next innings before scoring.');
  let detail;
  switch (e.kind) {
    case 'ball':
      detail = ball(s, i, e);
      break;
    case 'bowler':
      if (i.bowler || i.balls % setup.per) reason();
      bowler(s, i, e.bowler);
      detail = { text: 'Bowling · ' + setup.names[e.bowler] };
      break;
    case 'swap':
      [i.striker, i.partner] = [i.partner, i.striker];
      detail = { text: 'Strike corrected' };
      break;
    case 'dead':
      detail = { text: 'Dead ball · no delivery counted' };
      break;
    case 'penalty':
      reason();
      check(count(e.runs) > 0, 'Enter the penalty runs.');
      i.extras.penalty += e.runs;
      i.runs += e.runs;
      detail = { text: e.runs + ' penalty runs to batting side' };
      break;
    case 'pause':
      reason();
      s.phase = 'paused';
      s.note = e.note;
      detail = { text: 'Play paused' };
      break;
    case 'revise':
      reason();
      check(e.overs || e.target, 'Supply a revised limit or target.');
      if (e.overs) {
        check(count(e.overs) * setup.per <= i.max && e.overs * setup.per >= i.balls, 'Check the reduced overs.');
        s.overs = e.overs;
        i.max = e.overs * setup.per;
      }
      if (e.target) {
        check(i.target && count(e.target, 10000) > 0, 'Only a chase has a target.');
        i.target = e.target;
        i.manual = true;
      }
      detail = { text: 'Umpire adjustment · ' + i.max / setup.per + ' overs' + (i.target ? ' · target ' + i.target : '') };
      break;
    case 'sub': {
      reason();
      const team = setup.teams.find(t => s.squads[t.id].includes(e.out));
      check(setup.subs && team?.reserves.includes(e.next) && !s.used.includes(e.next), 'Choose an unused, permitted reserve.');
      s.used.push(e.next);
      s.squads[team.id] = s.squads[team.id].map(p => p === e.out ? e.next : p);
      if (s.keepers[team.id] === e.out) s.keepers[team.id] = e.next;
      if (i.bowler === e.out) bowler(s, i, e.next);
      if ([i.striker, i.partner].includes(e.out)) {
        i.bat[e.out].dismissal = 'Replaced';
        i[i.striker === e.out ? 'striker' : 'partner'] = e.next;
        batter(i, e.next);
        pairing(i);
      }
      detail = { text: setup.names[e.next] + ' replaced ' + setup.names[e.out] };
      break;
    }
    default: throw new Error('Unknown scoring action.');
  }
  if (i.balls >= i.max || i.wickets >= i.limit || i.allOut || (i.target && i.runs >= i.target)) finish(s, i);
  return detail;
}

export function replay(setup, events) {
  const s = { setup, phase: 'ready', innings: [], overs: setup.overs, used: [], events: [],
    squads: Object.fromEntries(setup.teams.map(t => [t.id, t.players])),
    keepers: Object.fromEntries(setup.teams.map(t => [t.id, t.keeper])),
    next: setup.decision === 'bat' ? setup.toss : other(setup, setup.toss) };
  for (const [index, event] of events.entries()) {
    try {
      const detail = apply(s, event);
      const i = active(s);
      s.events.push({ ...event, detail: { ...detail, innings: i.id, score: i.runs + '/' + i.wickets, balls: i.balls } });
    } catch (error) {
      throw new Error('Event ' + (index + 1) + ' · ' + error.message);
    }
  }
  return s;
}
