import { awardPoints } from '../../shared/awards.mjs';
import { all } from './store.js';

export function normalizePlayerName(value = '') {
  return String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(\s*(?:RHB|LHB|C|WK|C\s*&\s*WK)\s*\)/gi, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}

function dismissalCredit(status) {
  const caught = status.match(/^c\s*&\s*b\s+(.+)$/i) || status.match(/^c\s+(.+?)\s+b\s+.+$/i);
  if (caught) return ['catches', [caught[1]]];
  const stumped = status.match(/^st\s+(.+?)\s+b\s+.+$/i);
  if (stumped) return ['stumpings', [stumped[1]]];
  const runOut = status.match(/^run out\s+(.+)$/i);
  if (runOut) return ['runOuts', runOut[1].split('/')];
  return null;
}

// Keep all innings of imported matches, including the two-innings Season 1 final.
// For scored matches, project() already excludes Super Overs from batting and bowling.
export function getAwards({ type = '', season = '' } = {}) {
  const clauses = ["m.status='completed'"];
  const params = [];
  if (type === 'turf' || type === 'ground') { clauses.push('m.type=?'); params.push(type); }
  if (season) { clauses.push('m.season=?'); params.push(season); }
  const where = clauses.join(' AND ');
  const matches = all(`SELECT m.id,m.team_a_id,m.team_b_id,m.season,l.snapshot
    FROM matches m LEFT JOIN live_matches l ON l.match_id=m.id
    WHERE ${where} ORDER BY m.match_date,m.match_no`, params);
  if (!matches.length) return new Map();
  const byMatch = new Map(matches.map(m => [m.id, m]));
  const players = all("SELECT id,name,primary_team_id,role FROM players WHERE normalized_name<>'' AND trim(name)<>''");
  const byId = new Map(players.map(p => [p.id, p]));
  const names = new Map();
  function addName(id, name) {
    const key = normalizePlayerName(name);
    if (!key || !byId.has(id)) return;
    if (!names.has(key)) names.set(key, new Set());
    names.get(key).add(id);
  }
  for (const player of players) addName(player.id, player.name);
  for (const row of all('SELECT player_id,alias FROM player_aliases')) addName(row.player_id, row.alias);

  const memberships = new Map();
  for (const p of all('SELECT player_id,team_id,season,appearances FROM player_teams')) {
    memberships.set([p.player_id,p.team_id,p.season].join('/'), p.appearances);
  }
  const totals = new Map();
  function record(id, match, team) {
    const player = byId.get(id);
    if (!player) return null;
    if (!totals.has(id)) totals.set(id, {
      id, name: player.name, role: player.role, team_id: team || player.primary_team_id,
      appearances: new Set(), archive: new Map(),
      runs: 0, fours: 0, sixes: 0, fifties: 0, centuries: 0,
      wickets: 0, dotBalls: 0, maidens: 0, fiveFors: 0,
      catches: 0, runOuts: 0, stumpings: 0, playerOfMatch: 0
    });
    const total = totals.get(id);
    const key = [id,team,match.season].join('/');
    // Imported team appearances also include games without an individual batting or bowling line.
    if (!match.snapshot && memberships.get(key)) total.archive.set(key, memberships.get(key));
    else total.appearances.add(match.id);
    return total;
  }

  for (const row of all(`SELECT b.* FROM batting_performances b JOIN matches m ON m.id=b.match_id WHERE ${where}`, params)) {
    const match = byMatch.get(row.match_id);
    const batter = record(row.player_id, match, row.team_id);
    if (batter) {
      batter.runs += row.runs;
      batter.fours += row.fours;
      batter.sixes += row.sixes;
      if (row.runs >= 100) batter.centuries++;
      else if (row.runs >= 50) batter.fifties++;
    }
    if (match.snapshot) continue;
    const credit = dismissalCredit(row.dismissal_status.trim());
    if (!credit) continue;
    const [field, participants] = credit;
    const team = row.team_id === match.team_a_id ? match.team_b_id : match.team_a_id;
    const credited = new Set();
    for (const name of participants) {
      const candidates = names.get(normalizePlayerName(name));
      if (!candidates) continue;
      const ids = [...candidates].filter(id => memberships.has([id,team,match.season].join('/')) ||
        byId.get(id).primary_team_id === team);
      if (ids.length === 1) credited.add(ids[0]);
    }
    for (const id of credited) record(id, match, team)[field]++;
  }

  // In the imported archive the bowling row carries the batting team. The innings
  // identifies that side consistently across imports and live projections.
  for (const row of all(`SELECT b.player_id,b.match_id,b.wickets,b.dot_balls,b.maidens,i.team_id AS batting_team
    FROM bowling_performances b JOIN matches m ON m.id=b.match_id JOIN innings i ON i.id=b.innings_id
    WHERE ${where}`, params)) {
    const match = byMatch.get(row.match_id);
    const bowler = record(row.player_id, match, row.batting_team === match.team_a_id ? match.team_b_id : match.team_a_id);
    if (!bowler) continue;
    bowler.wickets += row.wickets;
    bowler.dotBalls += row.dot_balls;
    bowler.maidens += row.maidens;
    if (row.wickets >= 5) bowler.fiveFors++;
  }

  for (const match of matches) {
    if (!match.snapshot) continue;
    const state = JSON.parse(match.snapshot);
    for (const team of state.setup.teams) {
      for (const id of new Set([...team.players, ...state.squads[team.id]])) record(id, match, team.id);
    }
    for (const inning of state.innings.slice(0, 2)) {
      for (const [id, fields] of Object.entries(inning.field)) {
        const player = record(id, match, inning.fielding);
        if (!player) continue;
        for (const field of ['catches','stumpings','runOuts']) player[field] += fields[field] || 0;
      }
    }
    if (state.player) {
      const winner = record(state.player, match, state.setup.teams.find(t => t.players.includes(state.player))?.id);
      if (winner) winner.playerOfMatch++;
    }
  }

  return new Map([...totals].map(([id, { appearances, archive, ...stats }]) => [
    id, { ...stats, matches: appearances.size + [...archive.values()].reduce((a,b) => a+b, 0), ...awardPoints(stats) }
  ]));
}

export function rankAwards(awards, metric, limit) {
  const key = metric === 'fielding' ? 'fieldingPoints' : 'mvpPoints';
  let rank = 0;
  return [...awards.values()].filter(p => p[key] > 0)
    .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id))
    .slice(0, limit).map((player, i, rows) => {
      if (!i || player[key] !== rows[i-1][key]) rank = i + 1;
      return { ...player, value: player[key], rank };
    });
}
