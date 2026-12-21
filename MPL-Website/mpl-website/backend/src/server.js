import { temporary, production, publicOrigin, measurementId } from './environment.js';
import { resolvePage } from '../../shared/pages.mjs';
import { registerLiveRoutes, liveSnapshot } from './live.js';
import { registerOrderRoutes } from './orders.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { adminOnly } from './organiser.js';
import { registerPages } from './pages.js';
import { registerBackupRoutes } from './adminBackup.js';
import { validPhone } from '../../shared/contact.mjs';
import { editions } from '../../shared/editions.mjs';
import { registerGroundRoutes } from './groundRegistrations.js';
import { all, one, run, transaction, initStore, closeStore, getDatabaseStatus } from './store.js';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uploadsDir = path.resolve(process.env.MPL_UPLOADS_DIR || path.join(backendDir, 'uploads'));
const jerseyUploadsDir = path.join(uploadsDir, 'jerseys');
const frontendDistDir = path.resolve(backendDir, '../frontend/dist');
fs.mkdirSync(jerseyUploadsDir, { recursive: true });

const app = express();
const port = Number(process.env.PORT || 4000);
app.set('trust proxy', 1);
const localOrigin = 'http://127.0.0.1:' + port;
const allowedOrigins = new Set([
  publicOrigin,
  ...(process.env.FRONTEND_ORIGIN || '').split(',').map(s => s.trim()),
  ...(production ? [] : [localOrigin, 'http://localhost:' + port, 'http://localhost:5173', 'http://127.0.0.1:5173'])
].filter(Boolean));
const proxyKey = Buffer.from(process.env.MPL_PROXY_KEY || '');
app.use((req, res, next) => {
  // Only a trusted edge may pass the visitor IP through the hosting proxy.
  const token = Buffer.from(req.get('x-mpl-proxy') || '');
  if (proxyKey.length && token.length === proxyKey.length && timingSafeEqual(proxyKey, token)) {
    req.headers['x-forwarded-for'] = req.get('x-mpl-ip') || req.headers['x-forwarded-for'];
  } else if (production && publicOrigin && req.hostname !== new URL(publicOrigin).hostname) {
    res.set('X-Robots-Tag', 'noindex');
  }
  if (publicOrigin && (req.hostname === 'www.' + new URL(publicOrigin).hostname ||
      (req.hostname === new URL(publicOrigin).hostname && !req.secure))) {
    return res.redirect(308, publicOrigin + req.originalUrl);
  }
  if (req.get('origin') && !allowedOrigins.has(req.get('origin'))) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  next();
});
const securityHeaders = (local = false, analytics = false) => helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: { directives: {
    imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
    ...(analytics && {
      scriptSrc: ["'self'", 'https://www.googletagmanager.com'],
      connectSrc: ["'self'", 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com']
    }),
    // WebKit otherwise requests HTTPS scripts from the HTTP loopback preview.
    ...(local && { upgradeInsecureRequests: null })
  } }
});
const standardHeaders = securityHeaders();
const previewHeaders = securityHeaders(true);
const analyticsHeaders = securityHeaders(false, true);
const localAnalyticsHeaders = securityHeaders(true, true);
app.use((req, res, next) => {
  const loopback = !publicOrigin && !req.secure && ['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname);
  if (measurementId && ['GET', 'HEAD'].includes(req.method) && !res.hasHeader('X-Robots-Tag')) {
    const page = resolvePage(req.path);
    if (page.path || page.id === 'scorecard') {
      res.locals.measurementId = measurementId;
      return (loopback ? localAnalyticsHeaders : analyticsHeaders)(req, res, next);
    }
  }
  return (loopback ? previewHeaders : standardHeaders)(req, res, next);
});
app.use(cors({ origin: [...allowedOrigins], methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use(compression());
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-cache');
  next();
});
// Even direct navigation to an uploaded SVG must not run scripts in the site's origin.
app.use('/uploads/sponsors', (_req, res, next) => {
  res.set('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  next();
});
app.use('/uploads', express.static(uploadsDir, { maxAge: '1d', immutable: true }));
// Loading a gallery of lazy thumbnails should not consume the league data allowance.
app.use('/api/ground/portraits', rateLimit({ windowMs: 60000, limit: 600, legacyHeaders: false }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 500, standardHeaders: 'draft-7', legacyHeaders: false,
  skip: req => req.path.startsWith('/ground/portraits/') || req.path.startsWith('/live/') ||
    (req.method==='GET' && /^\/matches(\/|$)/.test(req.path)) }));
app.use('/api/matches', rateLimit({ windowMs: 60000, limit: 300, legacyHeaders: false }));
app.use('/api/live', rateLimit({ windowMs: 60000, limit: 300, legacyHeaders: false }));
registerOrderRoutes(app, publicOrigin || localOrigin);
app.get('/api/admin/access', adminOnly, (_req, res) => res.json({
  authenticated: true,
  temporary
}));
registerBackupRoutes(app, uploadsDir);
// Authenticate before buffering up to five original images and two rendered panels.
app.post('/api/admin/teams/:id/jersey', adminOnly, express.json({ limit: '38mb' }), publishJersey);
app.use(express.json({ limit: '12mb' }));
registerLiveRoutes(app);

const registrationSchema = z.object({
  fullName: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  phone: z.string().trim().max(18).refine(validPhone),
  age: z.coerce.number().int().min(14).max(60),
  city: z.string().trim().min(2).max(80),
  tournamentType: z.enum(['ground', 'turf']),
  role: z.enum(['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper']),
  teamPreference: z.string().max(80).optional().default('No preference'),
  experience: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  battingStyle: z.enum(['Right-hand', 'Left-hand', 'Not applicable']).optional().default('Not applicable'),
  bowlingStyle: z.string().max(60).optional().default('Not applicable'),
  message: z.string().max(500).optional().default(''),
  consent: z.literal(true)
});

const auctionActionSchema = z.object({ playerId: z.string().min(1), teamId: z.string().min(1).optional(), soldPrice: z.coerce.number().int().positive().optional(), basePrice: z.coerce.number().int().positive().optional(), notes: z.string().max(300).optional().default('') });
const settingsSchema = z.object({
  pursePerTeam: z.coerce.number().int().positive().max(1000000).optional(),
  basePrice: z.coerce.number().int().positive().max(100000).optional(),
  bidIncrement: z.coerce.number().int().positive().max(100000).optional(),
  maxSquadSize: z.coerce.number().int().positive().max(100).optional(),
  status: z.enum(['draft','open','paused','closed']).optional()
});
const siteSchema = z.object({
  tagline: z.string().trim().max(140).optional(),
  about: z.string().trim().max(1000).optional(),
  registrationOpen: z.boolean().optional(),
  contactEmail: z.union([z.string().trim().email().max(120), z.literal('')]).optional(),
  contactPhone: z.string().trim().max(30).refine(value => !value || validPhone(value)).optional(),
  socials: z.object({
    instagram: z.union([z.string().url().startsWith('https://').max(300), z.literal('')]).optional(),
    youtube: z.union([z.string().url().startsWith('https://').max(300), z.literal('')]).optional(),
    whatsapp: z.union([z.string().url().startsWith('https://').max(300), z.literal('')]).optional()
  }).partial().optional()
}).partial();
const sponsorUrl = z.string().trim().max(500).optional().default('').refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return /^https:\/\//i.test(value) && url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
});
const localArtwork = z.string().max(500).regex(/^\/(assets|uploads)\/[\w/.%-]+$/)
  .refine((value) => !/\.\.|%2e|%2f|%5c/i.test(value));
const artworkUrl = z.union([sponsorUrl, localArtwork]);
const sponsorSchema = z.object({
  name: z.string().trim().min(2).max(90),
  tag: z.string().trim().max(100).optional().default(''),
  tier: z.string().trim().max(60).optional().default('Partner'),
  initials: z.string().trim().max(5).optional().default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#d9a21b'),
  imageUrl: artworkUrl,
  bannerImageUrl: artworkUrl,
  linkUrl: sponsorUrl,
  slideKind: z.enum(['logo','banner']).optional().default('logo'),
  displayOrder: z.coerce.number().int().min(0).max(10000).optional().default(0),
  active: z.boolean().optional().default(true)
});
const jerseySideSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  dataUrl: z.string().min(100).max(5_800_000)
});
const jerseyUploadSchema = z.object({
  front: jerseySideSchema.optional(),
  back: jerseySideSchema.optional(),
  originals: z.object({
    board: jerseySideSchema.optional(), front: jerseySideSchema.optional(), back: jerseySideSchema.optional(),
    left: jerseySideSchema.optional(), right: jerseySideSchema.optional()
  }).strict().optional()
}).refine((value) => value.front || value.back, { message: 'Upload at least one jersey side.' });
const teamSchema = z.object({
  name: z.string().trim().min(2).max(90),
  shortName: z.string().trim().min(1).max(8),
  logoUrl: artworkUrl.optional().default(''),
  type: z.enum(['ground','turf','both']).default('ground'),
  city: z.string().trim().max(80).optional().nullable(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#d9a21b'),
  secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#17130d'),
  captain: z.string().trim().max(80).optional().default(''),
  founded: z.coerce.number().int().min(1900).max(2100).optional().nullable()
});

function conflict(message) {
  const error = new Error(message);
  error.status = 409;
  return error;
}
function normalizePlayerName(value = '') {
  return String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(\s*(?:RHB|LHB|C|WK|C\s*&\s*WK)\s*\)/gi, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}
function parseSite() {
  const row = one("SELECT value FROM site_settings WHERE key='site'");
  const site = row ? JSON.parse(row.value) : {};
  // Existing installations can have blank legacy fields. An explicit edit, including
  // clearing either contact, takes precedence once saved in Website settings.
  const { contactsConfigured, ...settings } = site;
  if (!contactsConfigured) {
    settings.contactEmail ||= 'admin@mahakalpremierleague.com';
    settings.socials ||= {};
    settings.socials.instagram ||= 'https://www.instagram.com/mahakal_premier_leaguee?gwpx=Mmhjd3IyMDY5dmt5';
  }
  return settings;
}
function mapTeam(row) {
  return row ? {
    id: row.id, name: row.name, shortName: row.short_name, logoUrl: row.logo_url || '', type: row.type, city: row.city,
    color: row.color, secondaryColor: row.secondary_color, captain: row.captain,
    played: row.played, won: row.won, lost: row.lost, tied: row.tied,
    points: row.points, nrr: row.nrr, founded: row.founded
  } : null;
}
function mapPlayer(row) {
  const mvpPoints = Number(row.runs || 0) + Number(row.fours || 0) * 7 + Number(row.sixes || 0) * 9 +
    Number(row.wickets || 0) * 25 + Number(row.maidens || 0) * 10;
  return {
    id: row.id, name: row.name, teamId: row.primary_team_id, role: row.role, age: row.age,
    profileImage: row.profile_image || '',
    type: row.type, matches: row.matches, runs: row.runs, ballsFaced: row.balls_faced,
    fours: row.fours, sixes: row.sixes, wickets: row.wickets, maidens: row.maidens, dotBalls: row.dot_balls,
    strikeRate: row.strike_rate, average: row.average, economy: row.economy, mvp: row.mvp,
    mvpPoints, mvpRecorded: Boolean(row.mvp_recorded), jerseyNumber: row.jersey_number,
    sourceSeason: row.source_season
  };
}
function getTeams(type = '') {
  const rows = type
    ? all("SELECT * FROM teams WHERE type=? OR type='both' ORDER BY points DESC, won DESC, name COLLATE NOCASE", [type])
    : all('SELECT * FROM teams ORDER BY points DESC, won DESC, name COLLATE NOCASE');
  return rows.map(mapTeam);
}
function getPlayers({ type = '', teamId = '' } = {}) {
  const clauses=[]; const params=[];
  if (type) { clauses.push("(p.type=? OR p.type='both')"); params.push(type); }
  if (teamId) { clauses.push('(p.primary_team_id=? OR EXISTS (SELECT 1 FROM player_teams pt WHERE pt.player_id=p.id AND pt.team_id=?))'); params.push(teamId,teamId); }
  const rows=all(`SELECT p.* FROM players p ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY p.name COLLATE NOCASE`,params);
  const fieldingByPlayer = new Map(getFieldingLeaderboard({ type }).map((player) => [player.id, player]));
  return rows.map((row) => {
    const player = mapPlayer(row);
    const fielding = fieldingByPlayer.get(row.id);
    return { ...player, fieldingPoints: fielding?.value || 0, catches: fielding?.catches || 0,
      runOuts: fielding?.runOuts || 0, stumpings: fielding?.stumpings || 0 };
  });
}
function getStandings(type = '', season = '') {
  const format = ['ground','turf'].includes(type) ? type : '';
  const clauses=["m.status='completed'"]; const params=[];
  if(format){clauses.push('m.type=?');params.push(format);}
  if(season){clauses.push('m.season=?');params.push(season);}
  const matches=all(`SELECT m.id,m.result,m.team_a_id,m.team_b_id,m.match_date,m.type,m.season,
      COALESCE((SELECT MAX(t.overs) FROM tournaments t WHERE t.type=m.type AND t.season=m.season),8) AS allocated_overs
    FROM matches m ${clauses.length?`WHERE ${clauses.join(' AND ')}`:''}
    ORDER BY m.match_date,m.match_no`,params);
  const teams=getTeams(format);
  const table=new Map(teams.map((team)=>[team.id,{...team,played:0,won:0,lost:0,tied:0,points:0,runsFor:0,ballsFor:0,runsAgainst:0,ballsAgainst:0}]));
  const innings=all(`SELECT i.match_id,i.team_id,i.runs,i.wickets,i.overs,m.team_a_id,m.team_b_id,
      COALESCE((SELECT MAX(t.overs) FROM tournaments t WHERE t.type=m.type AND t.season=m.season),8) AS allocated_overs
    FROM innings i JOIN matches m ON m.id=i.match_id ${clauses.length?`WHERE ${clauses.join(' AND ')}`:''}
    ORDER BY i.match_id,i.sequence`,params);
  const inningsByMatch=new Map();
  for(const row of innings){const list=inningsByMatch.get(row.match_id)||[];list.push(row);inningsByMatch.set(row.match_id,list);}
  const toBalls=(overs)=>{const value=Number(overs)||0;const complete=Math.floor(value);const balls=Math.round((value-complete)*10);return complete*6+Math.min(5,Math.max(0,balls));};
  for(const match of matches){
    const teamA=table.get(match.team_a_id); const teamB=table.get(match.team_b_id);
    if(!teamA||!teamB)continue;
    teamA.played+=1;teamB.played+=1;
    const result=String(match.result||'').toLocaleLowerCase();
    const game=liveSnapshot(match.id);
    let winner=game?.winner ? table.get(game.winner) : null;
    if(!game && result.includes(' won by ')){
      if(result.includes(teamA.name.toLocaleLowerCase()))winner=teamA;
      else if(result.includes(teamB.name.toLocaleLowerCase()))winner=teamB;
    }
    if(winner){winner.won+=1;winner.points+=2;(winner===teamA?teamB:teamA).lost+=1;}
    else if(/\b(tie|tied|draw)\b/.test(result)){teamA.tied+=1;teamB.tied+=1;teamA.points+=1;teamB.points+=1;}
    else if (game && ['Abandoned','No result'].includes(game.result)) {
      teamA.points++; teamB.points++;
      continue;
    }
    for(const inning of inningsByMatch.get(match.id)||[]){
      const batting=table.get(inning.team_id);
      const fielding=table.get(inning.team_id===match.team_a_id?match.team_b_id:match.team_a_id);
      if(!batting||!fielding)continue;
      const live=game?.innings.find(i=>i.batting===inning.team_id);
      const balls=live ? (live.allOut || live.wickets>=live.limit ? live.max : live.balls)*6/game.setup.per
        : inning.wickets>=10?Math.round(inning.allocated_overs*6):toBalls(inning.overs);
      batting.runsFor+=inning.runs;batting.ballsFor+=balls;
      fielding.runsAgainst+=inning.runs;fielding.ballsAgainst+=balls;
    }
  }
  return [...table.values()].map((team)=>{
    const oversFor=team.ballsFor/6;const oversAgainst=team.ballsAgainst/6;
    const nrr=oversFor>0&&oversAgainst>0?team.runsFor/oversFor-team.runsAgainst/oversAgainst:null;
    return {...team,nrr:nrr==null?null:Number(nrr.toFixed(3))};
  }).sort((a,b)=>b.points-a.points||(b.nrr??-Infinity)-(a.nrr??-Infinity)||a.name.localeCompare(b.name,'en'))
    .map((team,index)=>({rank:index+1,...team,runsFor:undefined,ballsFor:undefined,runsAgainst:undefined,ballsAgainst:undefined}));
}

function getFieldingLeaderboard({ type = '', season = '', limit = 200 } = {}) {
  const format = ['ground','turf'].includes(type) ? type : '';
  const clauses = [];
  const params = [];
  if (format) { clauses.push('m.type=?'); params.push(format); }
  if (season) { clauses.push('m.season=?'); params.push(season); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const dismissals = all(`SELECT bp.dismissal_status,m.id AS match_id
    FROM batting_performances bp JOIN matches m ON m.id=bp.match_id
    ${where || 'WHERE 1'} AND NOT EXISTS (SELECT 1 FROM live_matches l WHERE l.match_id=m.id)
    ORDER BY m.match_date,m.match_no,bp.id`, params);
  const players = all("SELECT id,name,normalized_name,primary_team_id,role FROM players WHERE normalized_name<>'' AND trim(name)<>''");
  const playerById = new Map(players.map((player) => [player.id, player]));
  const nameIndex = new Map();
  const addName = (name, playerId) => {
    const key = normalizePlayerName(name);
    if (!key) return;
    const ids = nameIndex.get(key) || new Set();
    ids.add(playerId);
    nameIndex.set(key, ids);
  };
  for (const player of players) addName(player.name, player.id);
  for (const alias of all('SELECT player_id,alias FROM player_aliases')) addName(alias.alias, alias.player_id);

  const totals = new Map();
  const credit = (name, field, matchId) => {
    const ids = nameIndex.get(normalizePlayerName(name));
    if (!ids || ids.size !== 1) return;
    const playerId = [...ids][0];
    const player = playerById.get(playerId);
    if (!player) return;
    const total = totals.get(playerId) || { ...player, catches: 0, runOuts: 0, stumpings: 0, matches: new Set() };
    total[field] += 1;
    total.matches.add(matchId);
    totals.set(playerId, total);
  };

  for (const row of dismissals) {
    const status = String(row.dismissal_status || '').trim();
    let dismissal = status.match(/^c\s*&\s*b\s+(.+)$/i);
    if (dismissal) { credit(dismissal[1], 'catches', row.match_id); continue; }
    dismissal = status.match(/^c\s+(.+?)\s+b\s+.+$/i);
    if (dismissal) { credit(dismissal[1], 'catches', row.match_id); continue; }
    dismissal = status.match(/^st\s+(.+?)\s+b\s+.+$/i);
    if (dismissal) { credit(dismissal[1], 'stumpings', row.match_id); continue; }
    dismissal = status.match(/^run out\s+(.+)$/i);
    if (dismissal) {
      for (const fielder of dismissal[1].split(/\s*\/\s*/).filter(Boolean)) credit(fielder, 'runOuts', row.match_id);
    }
  }

  const published = all(`SELECT l.snapshot,m.id FROM live_matches l JOIN matches m ON m.id=l.match_id
    ${where || 'WHERE 1'} AND m.status='completed'`,params);
  for (const m of published) for (const innings of JSON.parse(m.snapshot).innings.slice(0,2)) {
    for (const [id,fields] of Object.entries(innings.field)) {
      const total = totals.get(id) || { ...playerById.get(id), catches:0, runOuts:0, stumpings:0, matches:new Set() };
      for (const field of ['catches','stumpings','runOuts']) total[field]+=fields[field];
      total.matches.add(m.id);
      totals.set(id,total);
    }
  }
  const maxRows = Math.max(1, Math.min(200, Number(limit) || 200));
  return [...totals.values()].map((player) => ({
    id: player.id, name: player.name, team_id: player.primary_team_id, role: player.role,
    matches: player.matches.size, catches: player.catches, runOuts: player.runOuts,
    stumpings: player.stumpings, value: player.catches + player.runOuts + player.stumpings
  })).sort((a, b) => b.value - a.value || b.catches - a.catches || b.runOuts - a.runOuts ||
    b.stumpings - a.stumpings || a.name.localeCompare(b.name, 'en')).slice(0, maxRows);
}

const leaderboardMetrics = new Set(['mostRuns','mostWickets','mostDotBalls','mostSixes','mostFours','highestIndividualScore','bestBowlingFigures','mvp','fielding']);
function getLeaderboard({type='',season='',metric='mostRuns',limit=200}) {
  const format=['ground','turf'].includes(type)?type:'';
  const clauses=["p.normalized_name <> ''","trim(p.name) <> ''"];
  const params=[];
  if(format){clauses.push('m.type=?');params.push(format);}
  if(season){clauses.push('m.season=?');params.push(season);}
  const performanceWhere=clauses.join(' AND ');
  const maxRows=Math.max(1,Math.min(200,Number(limit)||200));
  let rows=[];

  if(['mostRuns','mostSixes','mostFours'].includes(metric)){
    const column=metric==='mostRuns'?'runs':metric==='mostSixes'?'sixes':'fours';
    rows=all(`SELECT p.id,p.name,COALESCE(p.primary_team_id,MAX(bp.team_id)) AS team_id,p.role,
        COUNT(DISTINCT m.id) AS matches,SUM(bp.runs) AS runs,SUM(bp.fours) AS fours,SUM(bp.sixes) AS sixes,
        SUM(bp.${column}) AS value
      FROM players p JOIN batting_performances bp ON bp.player_id=p.id
      JOIN matches m ON m.id=bp.match_id WHERE ${performanceWhere}
      GROUP BY p.id HAVING value>0 ORDER BY value DESC,runs DESC,p.name COLLATE NOCASE LIMIT ?`,[...params,maxRows]);
  } else if(['mostWickets','mostDotBalls'].includes(metric)){
    const column=metric==='mostWickets'?'wickets':'dot_balls';
    rows=all(`SELECT p.id,p.name,COALESCE(p.primary_team_id,MAX(bp.team_id)) AS team_id,p.role,
        COUNT(DISTINCT m.id) AS matches,SUM(bp.wickets) AS wickets,SUM(bp.dot_balls) AS dotBalls,
        SUM(bp.${column}) AS value
      FROM players p JOIN bowling_performances bp ON bp.player_id=p.id
      JOIN matches m ON m.id=bp.match_id WHERE ${performanceWhere}
      GROUP BY p.id HAVING value>0 ORDER BY value DESC,wickets DESC,p.name COLLATE NOCASE LIMIT ?`,[...params,maxRows]);
  } else if(metric==='highestIndividualScore'){
    rows=all(`SELECT p.id,p.name,COALESCE(p.primary_team_id,MAX(bp.team_id)) AS team_id,p.role,
        COUNT(DISTINCT m.id) AS matches,MAX(bp.runs) AS value,MAX(bp.fours) AS fours,MAX(bp.sixes) AS sixes
      FROM players p JOIN batting_performances bp ON bp.player_id=p.id
      JOIN matches m ON m.id=bp.match_id WHERE ${performanceWhere}
      GROUP BY p.id HAVING value>0 ORDER BY value DESC,p.name COLLATE NOCASE LIMIT ?`,[...params,maxRows]);
  } else if(metric==='bestBowlingFigures'){
    rows=all(`WITH ranked AS (
      SELECT p.id,p.name,COALESCE(p.primary_team_id,bp.team_id) AS team_id,p.role,bp.wickets AS value,
        bp.runs_conceded AS runsConceded,bp.overs,bp.dot_balls AS dotBalls,m.id AS match_id,
        ROW_NUMBER() OVER (PARTITION BY p.id ORDER BY bp.wickets DESC,bp.runs_conceded ASC,bp.legal_balls DESC,m.match_date ASC) AS choice
      FROM players p JOIN bowling_performances bp ON bp.player_id=p.id
      JOIN matches m ON m.id=bp.match_id WHERE ${performanceWhere} AND bp.wickets>0
    ) SELECT ranked.id,ranked.name,ranked.team_id,ranked.role,
        (SELECT COUNT(DISTINCT m2.id) FROM bowling_performances bp2
          JOIN matches m2 ON m2.id=bp2.match_id WHERE bp2.player_id=ranked.id
          ${format?"AND m2.type=?":""} ${season?'AND m2.season=?':''}) AS matches,
        ranked.value,ranked.runsConceded,ranked.overs,ranked.dotBalls FROM ranked
      WHERE choice=1 ORDER BY value DESC,runsConceded ASC,name COLLATE NOCASE LIMIT ?`,
      [...params,...(format?[format]:[]),...(season?[season]:[]),maxRows]);
  } else if(metric==='mvp'){
    const matchClauses=[]; const matchParams=[];
    if(format){matchClauses.push('m.type=?');matchParams.push(format);}
    if(season){matchClauses.push('m.season=?');matchParams.push(season);}
    const matchWhere=matchClauses.length?`WHERE ${matchClauses.join(' AND ')}`:'';
    rows=all(`WITH filtered_matches AS (
        SELECT m.id FROM matches m ${matchWhere}
      ), batting AS (
        SELECT bp.player_id,MAX(bp.team_id) AS team_id,SUM(bp.runs) AS runs,
          SUM(bp.fours) AS fours,SUM(bp.sixes) AS sixes
        FROM batting_performances bp JOIN filtered_matches fm ON fm.id=bp.match_id
        GROUP BY bp.player_id
      ), bowling AS (
        SELECT wp.player_id,MAX(wp.team_id) AS team_id,SUM(wp.wickets) AS wickets,SUM(wp.maidens) AS maidens
        FROM bowling_performances wp JOIN filtered_matches fm ON fm.id=wp.match_id
        GROUP BY wp.player_id
      ), appearances AS (
        SELECT bp.player_id,bp.match_id FROM batting_performances bp JOIN filtered_matches fm ON fm.id=bp.match_id
        UNION
        SELECT wp.player_id,wp.match_id FROM bowling_performances wp JOIN filtered_matches fm ON fm.id=wp.match_id
      ), scores AS (
        SELECT p.id,p.name,COALESCE(p.primary_team_id,b.team_id,w.team_id) AS team_id,p.role,
          COALESCE(b.runs,0) AS runs,COALESCE(b.fours,0) AS fours,COALESCE(b.sixes,0) AS sixes,
          COALESCE(w.wickets,0) AS wickets,COALESCE(w.maidens,0) AS maidens,
          COALESCE(b.runs,0)+COALESCE(b.fours,0)*7+COALESCE(b.sixes,0)*9+
            COALESCE(w.wickets,0)*25+COALESCE(w.maidens,0)*10 AS value,
          (SELECT COUNT(*) FROM appearances a WHERE a.player_id=p.id) AS matches
        FROM players p LEFT JOIN batting b ON b.player_id=p.id LEFT JOIN bowling w ON w.player_id=p.id
        WHERE p.normalized_name<>'' AND trim(p.name)<>''
      )
      SELECT * FROM scores WHERE value>0
      ORDER BY value DESC,runs DESC,name COLLATE NOCASE LIMIT ?`,[...matchParams,maxRows]);
  } else if(metric==='fielding'){
    rows=getFieldingLeaderboard({type:format,season,limit:maxRows});
  }
  return rows.map((row,index)=>({id:row.id,name:row.name,teamId:row.team_id,team:getTeam(row.team_id),role:row.role,
    matches:row.matches,value:row.value,runs:row.runs||0,wickets:row.wickets||0,dotBalls:row.dotBalls||0,
    fours:row.fours||0,sixes:row.sixes||0,maidens:row.maidens||0,catches:row.catches||0,
    runOuts:row.runOuts||0,stumpings:row.stumpings||0,runsConceded:row.runsConceded??null,
    overs:row.overs??null,rank:index+1}));
}
function getTeam(teamId) { return mapTeam(one('SELECT * FROM teams WHERE id=?',[teamId])); }
function mapTournament(row) {
  const edition = editions[row.type];
  return { id:row.id,type:row.type,name:row.name,season:row.season,year:row.year,format:row.format,
    description:row.description,overs:row.overs,teamSize:row.team_size,registrationStatus:row.registration_status,
    startDate:row.start_date,endDate:row.end_date || null,
    ...(edition?.id === row.id ? { ...edition, overs:row.overs ?? edition.overs } : {}) };
}
function mapMatch(row, team = getTeam) {
  return {
    id: row.id, type: row.type, season: row.season, tournament: row.tournament,
    matchNo: row.match_no, stage: row.stage, teamAId: row.team_a_id, teamBId: row.team_b_id,
    date: row.match_date, time: row.match_time, timeZone: row.source_datetime_zone,
    venue: row.venue, status: row.status, result: row.result, scoreA: row.score_a, scoreB: row.score_b,
    ...(row.revision && { revision: row.revision }),
    teamA: team(row.team_a_id), teamB: team(row.team_b_id)
  };
}

function scorecard(id) {
  const match = one('SELECT * FROM matches WHERE id=?', [id]);
  if (!match || match.status === 'draft') return null;
  const live = liveSnapshot(id);
  if (live) return { ...mapMatch(match), live, innings: live.innings };
  const innings = all(`SELECT id, sequence, team_id AS teamId, innings_number AS inningsNumber,
    runs, wickets, overs FROM innings WHERE match_id=? ORDER BY sequence`, [id]);
  // Row IDs end in b1, b2... or w1, w2... . Keep the scorebook's numeric order, including b10.
  const batting = all(`SELECT b.id, b.innings_id AS inningsId, b.player_id AS playerId, p.name,
    b.dismissal_status AS dismissal, b.runs, b.balls, b.fours, b.sixes, b.strike_rate AS strikeRate
    FROM batting_performances b JOIN players p ON p.id=b.player_id
    WHERE b.match_id=? ORDER BY length(b.id), b.id`, [id]);
  const bowling = all(`SELECT b.id, b.innings_id AS inningsId, b.player_id AS playerId, p.name,
    b.overs, b.maidens, b.runs_conceded AS runsConceded, b.wickets, b.economy,
    b.dot_balls AS dotBalls, b.wides, b.no_balls AS noBalls
    FROM bowling_performances b JOIN players p ON p.id=b.player_id
    WHERE b.match_id=? ORDER BY length(b.id), b.id`, [id]);
  return { ...mapMatch(match), innings: innings.map((inning) => ({
    ...inning,
    batting: batting.filter((entry) => entry.inningsId === inning.id),
    bowling: bowling.filter((entry) => entry.inningsId === inning.id)
  })) };
}

function publicSponsors() {
  // Old databases can retain sample rows. Never mutate organisers' saved data.
  const entries = all(`SELECT * FROM sponsors WHERE active=1
    AND (trim(image_url)<>'' OR trim(banner_image_url)<>'')
    AND id NOT LIKE 'demo-sponsor-%' AND name NOT LIKE 'sample %'
    AND image_url NOT LIKE '%/sponsors/demo-%' AND banner_image_url NOT LIKE '%/sponsors/demo-%'
    ORDER BY display_order, name COLLATE NOCASE`).map(mapSponsor);
  return entries.filter(item => !item.demo);
}

function mapSponsor(row) {
  return { id:row.id,name:row.name,tag:row.tag,tier:row.tier,initials:row.initials,color:row.color,
    demo:row.image_url.startsWith('/assets/partners/') && row.slide_kind === 'logo',
    imageUrl:row.image_url || '',bannerImageUrl:row.banner_image_url || '',linkUrl:row.link_url || '',
    slideKind:row.slide_kind || 'logo',displayOrder:Number(row.display_order || 0),active:Boolean(row.active) };
}
function getJerseys(teamId = '') {
  const rows=all(`SELECT team_id,side,image_url,file_name,original_name,mime_type,uploaded_at
    FROM team_jersey_assets ${teamId?'WHERE team_id=?':''} ORDER BY team_id,side`,teamId?[teamId]:[]);
  const jerseys=new Map();
  for(const row of rows){
    const jersey=jerseys.get(row.team_id) || {teamId:row.team_id,front:null,back:null,frontImageUrl:'',backImageUrl:'',imageUrl:''};
    const asset={imageUrl:row.image_url,originalName:row.original_name,mimeType:row.mime_type,uploadedAt:row.uploaded_at};
    jersey[row.side]=asset;
    jersey[`${row.side}ImageUrl`]=row.image_url;
    if(row.side==='front') jersey.imageUrl=row.image_url;
    jerseys.set(row.team_id,jersey);
  }
  return [...jerseys.values()];
}
function getAuctionSettings() {
  const row=one('SELECT * FROM auction_settings WHERE id=1');
  return row ? { season:row.season,status:row.status,pursePerTeam:row.purse_per_team,
    basePrice:row.base_price,bidIncrement:row.bid_increment,maxSquadSize:row.max_squad_size,
    currencyLabel:row.currency_label } : null;
}
function addEvent({ season, playerId, teamId = null, eventType, amount = null, notes = '' }) {
  run('INSERT INTO auction_events(id,season,player_id,team_id,event_type,amount,notes) VALUES (?,?,?,?,?,?,?)',
    [randomUUID(),season,playerId,teamId,eventType,amount,notes]);
}
function findOrCreatePlayer({ fullName, tournamentType, role = 'Player', age = null }) {
  const normalized=normalizePlayerName(fullName);
  if (!normalized) throw new Error('Enter a valid player name.');
  let player=one('SELECT * FROM players WHERE normalized_name=?',[normalized]);
  if (player) {
    if (player.type !== tournamentType && player.type !== 'both') {
      run("UPDATE players SET type='both', age=COALESCE(age,?), role=CASE WHEN role='Player' THEN ? ELSE role END WHERE id=?",
        [age,role,player.id]);
      player=one('SELECT * FROM players WHERE id=?',[player.id]);
    } else if (player.age == null && age != null) {
      run('UPDATE players SET age=? WHERE id=?',[age,player.id]);
      player=one('SELECT * FROM players WHERE id=?',[player.id]);
    }
    return { player, created:false };
  }
  const id=`p-${randomUUID()}`;
  run(`INSERT INTO players(id,name,normalized_name,role,age,type,source_season)
    VALUES (?,?,?,?,?,?,'Registration')`,[id,fullName.trim(),normalized,role,age,tournamentType]);
  const settings=getAuctionSettings();
  run(`INSERT OR IGNORE INTO auction_players(season,player_id,base_price,status)
    VALUES (?,?,?,'pending')`,[settings.season,id,settings.basePrice]);
  return { player:one('SELECT * FROM players WHERE id=?',[id]), created:true };
}

function verifyImageSignature(buffer, mimeType) {
  if (mimeType === 'image/png') return buffer.length > 40 && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    && buffer.toString('ascii', 12, 16) === 'IHDR' && buffer.toString('ascii', buffer.length - 8, buffer.length - 4) === 'IEND';
  if (mimeType === 'image/jpeg') return buffer.length > 12 && buffer.readUInt16BE(0) === 0xffd8
    && buffer[2] === 0xff && buffer.includes(Buffer.from([0xff, 0xda])) && buffer.lastIndexOf(Buffer.from([0xff, 0xd9])) > 3;
  if (mimeType === 'image/webp') return buffer.length > 20 && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 15) === 'WEBPVP8' && buffer.readUInt32LE(4) + 8 === buffer.length;
  return false;
}
function jerseyExtension(mimeType) {
  return mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
}

app.get('/api/health', (_req, res, next) => {
  try {
    const revision = process.env.RAILWAY_GIT_COMMIT_SHA;
    if (/^[0-9a-f]{40}$/.test(revision)) res.set('X-MPL-Revision', revision);
    const db = getDatabaseStatus();
    if (db.integrity !== 'ok') return res.status(503).json({ status:'error', service:'mpl-api', database:'disconnected', integrity:db.integrity });
    res.json({ status:'ok', service:'mpl-api', database:'connected', connected:true, engine:'sqlite', sqliteVersion:db.sqliteVersion,
      counts:db.counts, time:new Date().toISOString() });
  } catch (error) { next(error); }
});
app.get('/api/site', (_req,res) => {
  res.json({ site:parseSite(),sponsors:publicSponsors(),
    tournaments:all('SELECT * FROM tournaments ORDER BY year DESC, id').map(mapTournament) });
});
app.get('/api/sponsors', (_req,res) => res.json(publicSponsors()));
app.get('/api/tournaments', (req,res) => {
  const {type}=req.query;
  if(type && !['ground','turf','overall'].includes(type))return res.status(400).json({error:'Type must be ground, turf, or overall.'});
  const params=type?[type]:[];
  const where=type&&type!=='overall';
  res.json(all(`SELECT * FROM tournaments ${where?'WHERE type=?':''} ORDER BY year DESC,id`,where?params:[]).map(mapTournament));
});
app.get('/api/teams', (req,res) => res.json(getTeams(req.query.type || '')));
app.get('/api/jerseys', (_req,res) => {
  res.json(getJerseys());
});
app.get('/api/jerseys/:teamId', (req,res) => {
  const jersey=getJerseys(req.params.teamId)[0];
  if(!jersey)return res.status(404).json({error:'No jersey artwork has been uploaded for this team yet.'});
  res.json(jersey);
});

app.get('/api/players', (req,res) => res.json(getPlayers({type:req.query.type || '',teamId:req.query.teamId || ''})));
app.get('/api/matches', (req,res) => {
  const {status,limit}=req.query; const clauses=["m.status!='draft'"]; const params=[];
  const type=String(req.query.type||'');const season=String(req.query.season||'');
  if(type&&!['ground','turf','overall'].includes(type))return res.status(400).json({error:'Type must be ground, turf, or overall.'});
  if(season&&!/^Season \d{1,2}$/.test(season))return res.status(400).json({error:'Season must use the format “Season 1”.'});
  if(type&&type!=='overall'){clauses.push('m.type=?');params.push(type);} if(season){clauses.push('m.season=?');params.push(season);} if(status){clauses.push('m.status=?');params.push(status);}
  let rows=all(`SELECT m.*,l.revision FROM matches m LEFT JOIN live_matches l ON l.match_id=m.id
    WHERE ${clauses.join(' AND ')} ORDER BY m.match_date,m.match_time,m.match_no`,params);
  if(limit) rows=rows.slice(0,Math.max(1,Math.min(200,Number(limit)||20)));
  const teams = new Map(getTeams().map((team) => [team.id, team]));
  res.json(rows.map((row) => mapMatch(row, (id) => teams.get(id))));
});
app.get('/api/matches/:matchId', (req, res) => {
  const match = scorecard(req.params.matchId);
  if (!match) return res.status(404).json({ error: 'Match not found.' });
  res.json(match);
});
app.get('/api/standings', (req,res) => {
  const type=String(req.query.type||'');const season=String(req.query.season||'');
  if(type&&!['ground','turf','overall'].includes(type))return res.status(400).json({error:'Type must be ground, turf, or overall.'});
  if(season&&!/^Season \d{1,2}$/.test(season))return res.status(400).json({error:'Season must use the format “Season 1”.'});
  res.json(getStandings(type,season));
});
app.get('/api/leaderboards/summary', (_req,res) => {
  const metrics = ['mostRuns','mostWickets','mvp','fielding'];
  res.json(Object.fromEntries(metrics.map(metric => [metric, getLeaderboard({metric,limit:1})[0] || null])));
});
app.get('/api/leaderboards', (req,res) => {
  const metric=String(req.query.metric||'mostRuns');const type=String(req.query.type||'overall');const season=String(req.query.season||'');
  if(!leaderboardMetrics.has(metric))return res.status(400).json({error:'Choose a supported leaderboard metric.'});
  if(!['ground','turf','overall'].includes(type))return res.status(400).json({error:'Type must be ground, turf, or overall.'});
  if(season&&!/^Season \d{1,2}$/.test(season))return res.status(400).json({error:'Season must use the format “Season 1”.'});
  const rows=getLeaderboard({type,season,metric,limit:req.query.limit});
  res.json(rows);
});

registerGroundRoutes(app, { adminOnly, all, run });

app.post('/api/registrations', (req,res,next) => {
  try {
    const parsed=registrationSchema.safeParse(req.body);
    if(!parsed.success) return res.status(400).json({error:'Please check the form fields.',details:parsed.error.flatten().fieldErrors});
    const input=parsed.data; const site=parseSite();
    const tournament=one('SELECT id FROM tournaments WHERE season=? AND type=? ORDER BY year DESC LIMIT 1',['Season 2',input.tournamentType]);
    if(!tournament || !site.registrationOpen) return res.status(409).json({error:'Registrations are currently closed.'});
    if(one('SELECT id FROM registrations WHERE lower(email)=lower(?) AND tournament_type=?',[input.email,input.tournamentType])) return res.status(409).json({error:'This email is already registered for this tournament.'});
    let registrationId=randomUUID(); let playerResult;
    transaction(()=>{
      playerResult=findOrCreatePlayer({fullName:input.fullName,tournamentType:input.tournamentType,role:input.role,age:input.age});
      run(`INSERT INTO registrations(id,player_id,full_name,email,phone,age,city,tournament_type,role,
        team_preference,experience,batting_style,bowling_style,message,consent,status)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'Pending')`,[
        registrationId,playerResult.player.id,input.fullName,input.email.toLowerCase(),input.phone,input.age,
        input.city,input.tournamentType,input.role,input.teamPreference,input.experience,input.battingStyle,
        input.bowlingStyle,input.message
      ]);
    });
    res.status(201).json({message:'Registration received. The MPL team will contact you with next steps.',registrationId,playerId:playerResult.player.id,playerCreated:playerResult.created});
  }catch(error){next(error);}
});

// Public auction board. Mutation endpoints below are organiser-key protected.
app.get('/api/auction/summary', (_req,res) => {
  const settings=getAuctionSettings(); const season=settings.season;
  const statusCounts=one(`SELECT COUNT(*) AS totalPlayers,
    SUM(CASE WHEN status='sold' THEN 1 ELSE 0 END) AS totalPlayersSold,
    SUM(CASE WHEN status='unsold' THEN 1 ELSE 0 END) AS playersUnsold,
    SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS playersPending,
    SUM(CASE WHEN status='nominated' THEN 1 ELSE 0 END) AS playersNominated
    FROM auction_players WHERE season=?`,[season]);
  const spend=one('SELECT COALESCE(SUM(points_spent),0) AS totalPointsSpent FROM auction_team_wallets WHERE season=?',[season]);
  const wallets=all(`SELECT w.*,t.name,t.short_name,t.color,t.secondary_color,t.captain
    FROM auction_team_wallets w JOIN teams t ON t.id=w.team_id WHERE w.season=?
    ORDER BY w.purse_remaining DESC,t.name COLLATE NOCASE`,[season]);
  const current=one(`SELECT ap.*,p.name,p.normalized_name,p.runs,p.wickets,p.dot_balls,p.matches,p.strike_rate,p.average,p.economy
    FROM auction_players ap JOIN players p ON p.id=ap.player_id WHERE ap.season=? AND ap.status='nominated' LIMIT 1`,[season]);
  res.json({settings,totals:{...statusCounts,totalPointsSpent:spend.totalPointsSpent||0},
    currentPlayer:current?{playerId:current.player_id,name:current.name,basePrice:current.base_price,status:current.status,
      runs:current.runs,wickets:current.wickets,dotBalls:current.dot_balls,matches:current.matches,
      strikeRate:current.strike_rate,average:current.average,economy:current.economy}:null,
    teams:wallets.map(w=>({teamId:w.team_id,name:w.name,shortName:w.short_name,color:w.color,captain:w.captain,
      purseTotal:w.starting_purse,purseRemaining:w.purse_remaining,pointsSpent:w.points_spent,playersSold:w.players_sold}))});
});
app.get('/api/auction/players', (req,res) => {
  const settings=getAuctionSettings(); const clauses=['ap.season=?']; const params=[settings.season];
  if(req.query.status && ['pending','unsold','nominated','sold'].includes(req.query.status)){clauses.push('ap.status=?');params.push(req.query.status);}
  if(req.query.search){clauses.push('(p.name LIKE ? OR pt.name LIKE ? OR sold_team.name LIKE ?)');params.push(`%${req.query.search}%`,`%${req.query.search}%`,`%${req.query.search}%`);}
  const rows=all(`SELECT ap.*,p.name,p.role,p.matches,p.runs,p.wickets,p.dot_balls,p.strike_rate,p.average,p.economy,
    p.primary_team_id,historical.team_id AS historical_team_id,pt.name AS previous_team_name,sold_team.name AS sold_team_name
    FROM auction_players ap JOIN players p ON p.id=ap.player_id
    LEFT JOIN player_teams historical ON historical.player_id=p.id AND historical.season='Season 1' AND historical.is_primary=1
    LEFT JOIN teams pt ON pt.id=historical.team_id LEFT JOIN teams sold_team ON sold_team.id=ap.sold_to_team_id
    WHERE ${clauses.join(' AND ')} ORDER BY CASE ap.status WHEN 'nominated' THEN 0 WHEN 'pending' THEN 1 WHEN 'unsold' THEN 2 ELSE 3 END,p.name COLLATE NOCASE`,params);
  res.json(rows.map(p=>({playerId:p.player_id,name:p.name,role:p.role,status:p.status,basePrice:p.base_price,
    soldPrice:p.sold_price,soldToTeamId:p.sold_to_team_id,soldToTeam:p.sold_team_name,
    previousTeamId:p.historical_team_id || p.primary_team_id,previousTeam:p.previous_team_name,matches:p.matches,runs:p.runs,
    wickets:p.wickets,dotBalls:p.dot_balls,strikeRate:p.strike_rate,average:p.average,economy:p.economy,
    nominationNumber:p.nomination_number})));
});
app.get('/api/auction/events', (req,res) => {
  const season=getAuctionSettings().season;
  const events=all(`SELECT e.*,p.name AS player_name,t.name AS team_name FROM auction_events e
    JOIN players p ON p.id=e.player_id LEFT JOIN teams t ON t.id=e.team_id
    WHERE e.season=? ORDER BY e.created_at DESC LIMIT 100`,[season]);
  res.json(events.map(e=>({id:e.id,playerId:e.player_id,playerName:e.player_name,teamId:e.team_id,
    teamName:e.team_name,eventType:e.event_type,amount:e.amount,notes:e.notes,createdAt:e.created_at})));
});

app.post('/api/auction/nominate', adminOnly, (req,res) => {
  const parsed=auctionActionSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid nomination request.'});
  const {playerId,basePrice,notes}=parsed.data; const settings=getAuctionSettings();
  if(settings.status!=='open')return res.status(409).json({error:'The auction is not open for nominations.'});
  const player=one('SELECT status,base_price FROM auction_players WHERE season=? AND player_id=?',[settings.season,playerId]);
  if(!player)return res.status(404).json({error:'Player is not in this season auction pool.'});
  if(!['pending','unsold'].includes(player.status))return res.status(409).json({error:'This player is not available to nominate.'});
  if(one("SELECT player_id FROM auction_players WHERE season=? AND status='nominated'",[settings.season]))return res.status(409).json({error:'Finish the current nomination before nominating another player.'});
  const price=basePrice ?? player.base_price;
  if(price<settings.basePrice || price%settings.bidIncrement!==settings.basePrice%settings.bidIncrement)return res.status(400).json({error:`Base price must be at least ${settings.basePrice} and follow ${settings.bidIncrement}-point increments.`});
  transaction(()=>{
    const number=(one('SELECT COUNT(*) AS n FROM auction_events WHERE season=? AND event_type=\'nominated\'',[settings.season])?.n||0)+1;
    const changed=run(`UPDATE auction_players SET status='nominated',base_price=?,nomination_number=?,nominated_at=CURRENT_TIMESTAMP
      WHERE season=? AND player_id=? AND status IN ('pending','unsold')`,[price,number,settings.season,playerId]);
    if(changed.changes!==1) throw conflict('This player is no longer available for nomination. Refresh the auction list.');
    addEvent({season:settings.season,playerId,eventType:'nominated',amount:price,notes});
  });
  res.json({message:'Player nominated.',playerId,basePrice:price});
});

app.post('/api/auction/sell', adminOnly, (req,res) => {
  const parsed=auctionActionSchema.safeParse(req.body);
  if(!parsed.success || !parsed.data.teamId || !parsed.data.soldPrice)return res.status(400).json({error:'Choose a team and enter a valid sold price.'});
  const {playerId,teamId,soldPrice,notes}=parsed.data; const settings=getAuctionSettings();
  if(settings.status!=='open')return res.status(409).json({error:'The auction is not open for sales.'});
  const player=one('SELECT * FROM auction_players WHERE season=? AND player_id=?',[settings.season,playerId]);
  if(!player)return res.status(404).json({error:'Player not found in the auction pool.'});
  if(player.status!=='nominated')return res.status(409).json({error:'Only the currently nominated player can be sold.'});
  if(soldPrice<player.base_price || (soldPrice-player.base_price)%settings.bidIncrement!==0)return res.status(400).json({error:`Sold price must be at least the base price and follow ${settings.bidIncrement}-point increments.`});
  const wallet=one('SELECT * FROM auction_team_wallets WHERE season=? AND team_id=?',[settings.season,teamId]);
  if(!wallet)return res.status(404).json({error:'Auction team not found.'});
  if(wallet.purse_remaining<soldPrice)return res.status(409).json({error:'This team does not have enough purse points.'});
  if(wallet.players_sold>=settings.maxSquadSize)return res.status(409).json({error:'This team has reached the squad size limit.'});
  transaction(()=>{
    const walletUpdate=run(`UPDATE auction_team_wallets SET purse_remaining=purse_remaining-?,points_spent=points_spent+?,
      players_sold=players_sold+1 WHERE season=? AND team_id=? AND purse_remaining>=? AND players_sold<?`,
      [soldPrice,soldPrice,settings.season,teamId,soldPrice,settings.maxSquadSize]);
    if(walletUpdate.changes!==1) throw conflict('The team purse or squad capacity changed. Refresh the auction and try again.');
    const playerUpdate=run(`UPDATE auction_players SET status='sold',sold_to_team_id=?,sold_price=?,sold_at=CURRENT_TIMESTAMP
      WHERE season=? AND player_id=? AND status='nominated'`,[teamId,soldPrice,settings.season,playerId]);
    if(playerUpdate.changes!==1) throw conflict('This player is no longer nominated. Refresh the auction and try again.');
    run(`INSERT OR IGNORE INTO player_teams(player_id,team_id,season,appearances,is_primary) VALUES (?,?,?,0,1)`,[playerId,teamId,'Season 2']);
    addEvent({season:settings.season,playerId,teamId,eventType:'sold',amount:soldPrice,notes});
  });
  res.json({message:'Player sold successfully.',playerId,teamId,soldPrice});
});

app.post('/api/auction/mark-unsold', adminOnly, (req,res) => {
  const parsed=auctionActionSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid player selection.'});
  const {playerId,notes}=parsed.data;const settings=getAuctionSettings();
  if(settings.status!=='open')return res.status(409).json({error:'The auction is not open for player actions.'});
  const player=one('SELECT status FROM auction_players WHERE season=? AND player_id=?',[settings.season,playerId]);
  if(!player)return res.status(404).json({error:'Player not found.'});
  if(player.status!=='nominated')return res.status(409).json({error:'Only a nominated player can be marked unsold.'});
  transaction(()=>{
    const changed=run(`UPDATE auction_players SET status='unsold',nominated_at=NULL WHERE season=? AND player_id=? AND status='nominated'`,[settings.season,playerId]);
    if(changed.changes!==1) throw conflict('This player is no longer nominated. Refresh the auction and try again.');
    addEvent({season:settings.season,playerId,eventType:'unsold',notes});
  });
  res.json({message:'Player marked unsold.',playerId});
});

app.patch('/api/auction/settings', adminOnly, (req,res) => {
  const parsed=settingsSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid auction settings.',details:parsed.error.flatten().fieldErrors});
  const current=getAuctionSettings();const next={...current,...parsed.data};
  const highestSquad=one('SELECT COALESCE(MAX(players_sold),0) AS value FROM auction_team_wallets WHERE season=?',[current.season]).value;
  if(next.maxSquadSize<highestSquad)return res.status(409).json({error:'The squad limit cannot be lower than a team already-sold player count.'});
  if(next.pursePerTeam<current.pursePerTeam){
    const highestSpent=one('SELECT COALESCE(MAX(points_spent),0) AS value FROM auction_team_wallets WHERE season=?',[current.season]).value;
    if(next.pursePerTeam<highestSpent)return res.status(409).json({error:'The new purse cannot be lower than points already spent by a team.'});
  }
  transaction(()=>{
    if(next.pursePerTeam!==current.pursePerTeam){
      const delta=next.pursePerTeam-current.pursePerTeam;
      run('UPDATE auction_team_wallets SET starting_purse=?,purse_remaining=purse_remaining+? WHERE season=?',
        [next.pursePerTeam,delta,current.season]);
    }
    run(`UPDATE auction_settings SET purse_per_team=?,base_price=?,bid_increment=?,max_squad_size=?,status=? WHERE id=1`,
      [next.pursePerTeam,next.basePrice,next.bidIncrement,next.maxSquadSize,next.status]);
    run(`UPDATE auction_players SET base_price=? WHERE season=? AND status IN ('pending','unsold')`,[next.basePrice,current.season]);
    addEvent({season:current.season,playerId:one('SELECT player_id FROM auction_players WHERE season=? LIMIT 1',[current.season]).player_id,
      eventType:'settings_updated',amount:next.pursePerTeam,notes:'Auction settings updated'});
  });
  res.json({message:'Auction settings saved.',settings:getAuctionSettings()});
});

// Organiser data endpoints. Duplicate players are rejected using normalized_name UNIQUE.
app.patch('/api/admin/site', adminOnly, (req,res) => {
  const parsed=siteSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid site settings.',details:parsed.error.flatten().fieldErrors});
  const current=parseSite();
  const next={...current,...parsed.data,socials:{...(current.socials||{}),...(parsed.data.socials||{})}};
  run("UPDATE site_settings SET value=? WHERE key='site'",[JSON.stringify({ ...next, contactsConfigured: true })]);
  res.json(next);
});
app.get('/api/admin/registrations', adminOnly, (_req,res) => res.json(all('SELECT * FROM registrations ORDER BY created_at DESC')));
app.get('/api/admin/import-info', adminOnly, (_req,res) => res.json(one('SELECT * FROM source_imports ORDER BY imported_at DESC LIMIT 1')));
app.get('/api/admin/players', adminOnly, (_req,res) => res.json(getPlayers()));
const playerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  type: z.enum(['ground', 'turf', 'both']).default('ground'),
  teamId: z.string().max(100).nullable().default(null),
  age: z.coerce.number().int().min(1).max(110).nullable().default(null),
  role: z.string().trim().min(1).max(60).default('Player'),
  jerseyNumber: z.coerce.number().int().min(0).max(9999).nullable().default(null),
  profileImage: artworkUrl.optional().default(''),
  sourceSeason: z.string().max(70).default('Manual')
});
function savePlayer(req, res) {
  const current = req.params.id && one('SELECT * FROM players WHERE id=?', [req.params.id]);
  if (req.params.id && !current) return res.status(404).json({ error: 'Player not found.' });
  const parsed = playerSchema.safeParse({ ...(current && mapPlayer(current)), ...req.body });
  if (!parsed.success) return res.status(400).json({ error: 'Check the player details.' });
  const p = parsed.data;
  const normalized = current?.name === p.name ? current.normalized_name : normalizePlayerName(p.name);
  if (!normalized) return res.status(400).json({ error: 'Enter a valid player name.' });
  if (p.teamId) {
    const team = getTeam(p.teamId);
    if (!team || (p.type !== 'both' && ![p.type, 'both'].includes(team.type))) {
      return res.status(400).json({ error: 'Choose a team that plays this format.' });
    }
  }
  const existing = one('SELECT id,name FROM players WHERE normalized_name=?', [normalized]);
  if (existing && existing.id !== current?.id) return res.status(409).json({ error: existing.name + ' already exists. Select that player to edit.', existingPlayerId: existing.id });
  const id = current?.id || 'p-' + randomUUID();
  transaction(() => {
    if (!current) {
      const settings = getAuctionSettings();
      run('INSERT INTO players(id,name,normalized_name,source_season) VALUES (?,?,?,?)', [id,p.name,normalized,p.sourceSeason]);
      run("INSERT INTO auction_players(season,player_id,base_price,status) VALUES (?,?,?,'pending')", [settings.season,id,settings.basePrice]);
    }
    run('UPDATE players SET name=?,normalized_name=?,role=?,age=?,type=?,primary_team_id=?,jersey_number=?,profile_image=? WHERE id=?',
      [p.name,normalized,p.role,p.age,p.type,p.teamId || null,p.jerseyNumber,p.profileImage,id]);
  });
  res.status(current ? 200 : 201).json(mapPlayer(one('SELECT * FROM players WHERE id=?', [id])));
}
app.post('/api/admin/players', adminOnly, savePlayer);
app.patch('/api/admin/players/:id', adminOnly, savePlayer);

const fixtureSchema = z.object({
  type: z.enum(['ground','turf']), matchNo: z.coerce.number().int().positive().max(9999),
  stage: z.string().trim().min(1).max(70), date: z.string().date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  teamAId: z.string().min(1), teamBId: z.string().min(1), venue: z.string().trim().min(2).max(140),
  status: z.enum(['scheduled','live','completed']), scoreA: z.string().trim().max(48).default(''),
  scoreB: z.string().trim().max(48).default(''), result: z.string().trim().max(190).default('')
});
function saveFixture(req, res) {
  const parsed = fixtureSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Check the fixture details.' });
  const m = parsed.data;
  if (m.teamAId === m.teamBId || ![m.teamAId, m.teamBId].every(id => [m.type, 'both'].includes(getTeam(id)?.type))) {
    return res.status(400).json({ error: 'Select two different teams in this format.' });
  }
  const id = req.params.id || 'fixture-' + randomUUID();
  if (one('SELECT 1 FROM live_matches WHERE match_id=?', [id])) return res.status(409).json({ error: 'Use Resume Scoring for this fixture.' });
  const values = [m.type, editions[m.type].format + ' Tournament', m.matchNo, m.stage, m.teamAId, m.teamBId,
    m.date, m.time, m.venue, m.status, m.scoreA, m.scoreB, m.result, id];
  if (req.params.id) {
    const saved = run("UPDATE matches SET type=?,tournament=?,match_no=?,stage=?,team_a_id=?,team_b_id=?,match_date=?,match_time=?,venue=?,status=?,score_a=?,score_b=?,result=? WHERE id=? AND id LIKE 'fixture-%' AND source_scorecard_id IS NULL", values);
    if (!saved.changes) return res.status(404).json({ error: 'Editable fixture not found.' });
  } else {
    run("INSERT INTO matches(type,tournament,match_no,stage,team_a_id,team_b_id,match_date,match_time,venue,status,score_a,score_b,result,id,season,source_datetime_zone) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Season 2','Asia/Kolkata')", values);
  }
  res.status(req.params.id ? 200 : 201).json(mapMatch(one('SELECT * FROM matches WHERE id=?', [id])));
}
app.post('/api/admin/fixtures', adminOnly, saveFixture);
app.patch('/api/admin/fixtures/:id', adminOnly, saveFixture);
app.get('/api/admin/teams', adminOnly, (_req,res) => res.json(getTeams()));
app.post('/api/admin/teams', adminOnly, (req,res) => {
  const parsed=teamSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid team details.',details:parsed.error.flatten().fieldErrors});
  const input=parsed.data;const id=`team-${randomUUID()}`;const settings=getAuctionSettings();
  try {
    transaction(()=>{
      run(`INSERT INTO teams(id,name,short_name,logo_url,type,city,color,secondary_color,captain,played,won,lost,tied,points,nrr,founded)
        VALUES (?,?,?,?,?,?,?,?,?,0,0,0,0,0,NULL,?)`,[id,input.name,input.shortName,input.logoUrl,input.type,input.city||null,input.color,input.secondaryColor,input.captain,input.founded||null]);
      run(`INSERT INTO auction_team_wallets(season,team_id,starting_purse,purse_remaining,points_spent,players_sold)
        VALUES (?,?,?, ?,0,0)`,[settings.season,id,settings.pursePerTeam,settings.pursePerTeam]);
    });
  } catch(error) {
    if(String(error.code||'').includes('SQLITE_CONSTRAINT'))return res.status(409).json({error:'A team with this name already exists.'});
    throw error;
  }
  res.status(201).json(getTeam(id));
});
app.patch('/api/admin/teams/:id', adminOnly, (req,res) => {
  const parsed=teamSchema.partial().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid team details.',details:parsed.error.flatten().fieldErrors});
  const fields={name:'name',shortName:'short_name',logoUrl:'logo_url',type:'type',city:'city',color:'color',secondaryColor:'secondary_color',captain:'captain',founded:'founded'};
  const entries=Object.entries(parsed.data).filter(([key])=>fields[key] && Object.hasOwn(req.body, key));
  if(!entries.length)return res.status(400).json({error:'No team fields provided.'});
  if(!getTeam(req.params.id))return res.status(404).json({error:'Team not found.'});
  try {
    run(`UPDATE teams SET ${entries.map(([key])=>`${fields[key]}=?`).join(',')} WHERE id=?`,[...entries.map(([key,value])=>value),req.params.id]);
  } catch(error) {
    if(String(error.code||'').includes('SQLITE_CONSTRAINT'))return res.status(409).json({error:'A team with this name already exists.'});
    throw error;
  }
  res.json(getTeam(req.params.id));
});
function publishJersey(req, res, next) {
  const savedPaths=[];
  try {
    const team=getTeam(req.params.id);
    if(!team)return res.status(404).json({error:'Team not found.'});
    const payload=req.body?.front || req.body?.back ? req.body : {front:req.body};
    const parsed=jerseyUploadSchema.safeParse(payload);
    if(!parsed.success)return res.status(400).json({error:'Choose a PNG, JPG or WebP image under 4 MB for at least one jersey side.'});
    const {originals, ...panels} = parsed.data;
    const preparedAssets=[], sources=[];
    const inputs = [...Object.entries(panels), ...Object.entries(originals || {})];
    for(const [side,input] of inputs){
      const match=input.dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if(!match || match[1]!==input.mimeType)return res.status(400).json({error:`The ${side} image does not match its declared file type.`});
      const buffer=Buffer.from(match[2],'base64');
      if(buffer.length>4*1024*1024)return res.status(413).json({error:`The ${side} jersey image must be 4 MB or smaller.`});
      if(!verifyImageSignature(buffer,input.mimeType))return res.status(400).json({error:`The ${side} file is not a valid PNG, JPG or WebP image.`});
      const asset = {side,buffer,originalName:input.fileName.replace(/[\\/]/g,'_'),mimeType:input.mimeType};
      if (panels[side] === input) preparedAssets.push(asset);
      else sources.push(asset);
    }
    const newAssets=[];
    try {
      for(const asset of preparedAssets){
        const fileName=`${randomUUID()}.${jerseyExtension(asset.mimeType)}`;
        const savedPath=path.join(jerseyUploadsDir,fileName);
        fs.writeFileSync(savedPath,asset.buffer,{flag:'wx'});
        savedPaths.push(savedPath);
        newAssets.push({...asset,fileName,imageUrl:`/uploads/jerseys/${fileName}`});
      }
    } catch(error) {
      for(const file of savedPaths)try { fs.unlinkSync(file); } catch { /* best effort cleanup */ }
      throw error;
    }
    try {
      transaction(()=>{
        for(const source of sources.length ? sources : preparedAssets) {
          run('INSERT INTO team_jersey_sources (team_id,part,original_name,mime_type,content) VALUES (?,?,?,?,?)',
            [team.id,source.side,source.originalName,source.mimeType,source.buffer]);
        }
        for(const asset of newAssets)run(`INSERT INTO team_jersey_assets
          (team_id,side,image_url,file_name,original_name,mime_type,uploaded_at)
          VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP)
          ON CONFLICT(team_id,side) DO UPDATE SET image_url=excluded.image_url,file_name=excluded.file_name,
            original_name=excluded.original_name,mime_type=excluded.mime_type,uploaded_at=CURRENT_TIMESTAMP`,
          [team.id,asset.side,asset.imageUrl,asset.fileName,asset.originalName,asset.mimeType]);
      });
    } catch(error) {
      for(const file of savedPaths)try { fs.unlinkSync(file); } catch { /* best effort cleanup */ }
      throw error;
    }
    res.status(201).json({message:'Team jersey artwork saved.',jersey:getJerseys(team.id)[0]});
  } catch(error) { next(error); }
}

app.post('/api/admin/sponsors/artwork', adminOnly, (req, res) => {
  const upload = /^data:image\/(png|jpeg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.dataUrl);
  if (!upload) return res.status(400).json({ error: 'Choose a PNG, JPEG, WebP or SVG image.' });
  const bytes = Buffer.from(upload[2], 'base64');
  const ext = upload[1] === 'svg+xml' ? 'svg' : upload[1];
  if (bytes.length > 4 * 1024 * 1024) return res.status(413).json({ error: 'Use an image smaller than 4 MB.' });
  const signatures = {
    png: bytes.toString('hex', 0, 8) === '89504e470d0a1a0a',
    jpeg: bytes.toString('hex', 0, 3) === 'ffd8ff',
    webp: bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
    svg: ext === 'svg' && /<svg[\s>]/i.test(bytes.toString()) && !/<(?:script|foreignObject|!DOCTYPE)|\son\w+\s*=/i.test(bytes.toString())
  };
  if (!signatures[ext]) return res.status(400).json({ error: 'Use valid, static artwork.' });
  const dir = path.join(uploadsDir, 'sponsors');
  fs.mkdirSync(dir, { recursive: true });
  const name = randomUUID() + '.' + ext;
  fs.writeFileSync(path.join(dir, name), bytes, { flag: 'wx' });
  res.status(201).json({ url: '/uploads/sponsors/' + name });
});
app.get('/api/admin/sponsors', adminOnly, (_req,res) => res.json(all('SELECT * FROM sponsors ORDER BY display_order ASC,created_at DESC,name COLLATE NOCASE').map(mapSponsor)));
app.post('/api/admin/sponsors', adminOnly, (req,res) => {
  const parsed=sponsorSchema.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid sponsor details.',details:parsed.error.flatten().fieldErrors});
  const input=parsed.data;const id=`s-${randomUUID()}`;
  run(`INSERT INTO sponsors(id,name,tag,tier,initials,color,image_url,banner_image_url,link_url,slide_kind,display_order,active)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,[id,input.name,input.tag,input.tier,input.initials||input.name.slice(0,2).toUpperCase(),
    input.color,input.imageUrl,input.bannerImageUrl,input.linkUrl,input.slideKind,input.displayOrder,input.active?1:0]);
  res.status(201).json(mapSponsor(one('SELECT * FROM sponsors WHERE id=?',[id])));
});
app.patch('/api/admin/sponsors/:id', adminOnly, (req,res) => {
  const parsed=sponsorSchema.partial().safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Invalid sponsor details.',details:parsed.error.flatten().fieldErrors});
  const fields={name:'name',tag:'tag',tier:'tier',initials:'initials',color:'color',imageUrl:'image_url',bannerImageUrl:'banner_image_url',linkUrl:'link_url',slideKind:'slide_kind',displayOrder:'display_order',active:'active'};
  const entries=Object.entries(parsed.data).filter(([key])=>fields[key] && Object.hasOwn(req.body, key));
  if(!entries.length)return res.status(400).json({error:'No sponsor fields provided.'});
  if(!one('SELECT id FROM sponsors WHERE id=?',[req.params.id]))return res.status(404).json({error:'Sponsor not found.'});
  run(`UPDATE sponsors SET ${entries.map(([key])=>`${fields[key]}=?`).join(',')} WHERE id=?`,[
    ...entries.map(([key,value])=>key==='active'?(value?1:0):value),req.params.id]);
  res.json(mapSponsor(one('SELECT * FROM sponsors WHERE id=?',[req.params.id])));
});
app.delete('/api/admin/sponsors/:id', adminOnly, (req,res) => {
  const result=run('DELETE FROM sponsors WHERE id=?',[req.params.id]);
  if(result.changes!==1)return res.status(404).json({error:'Sponsor not found.'});
  res.status(204).end();
});
app.get('/api/admin/auction-events', adminOnly, (_req,res) => res.json(all('SELECT * FROM auction_events ORDER BY created_at DESC LIMIT 500')));

registerPages(app, frontendDistDir, publicOrigin || localOrigin, mapMatch);

app.use((err,_req,res,_next)=>{
  if (err.type === 'entity.too.large' || err.type === 'entity.parse.failed') {
    return res.status(err.status).json({error: err.status===413 ? 'Upload too large.' : 'Invalid request.'});
  }
  if (!production) console.error(err.message);
  const isConstraint=String(err.code||'').includes('SQLITE_CONSTRAINT');
  const status=err.status || (isConstraint?409:500);
  res.status(status).json({error:isConstraint?'A matching record already exists. Check the details and try again.':'The request could not be completed. Please try again.'});
});

try {
  await initStore();
} catch (error) {
  console.error('MPL database startup failed. The API was not started.');
  if (!production) console.error(error);
  process.exit(1);
}
const server=app.listen(port,()=>{
  console.log('MPL API listening on port ' + port);
});
function shutdown(){server.close(()=>{closeStore();process.exit(0);});}
process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
