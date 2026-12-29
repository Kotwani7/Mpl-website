import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, BarChart3, CalendarDays, ChevronDown, ChevronUp,
  ChevronRight, CircleDot, Handshake, Instagram, Mail, Phone, MapPin, Medal, Menu, Shield,
  Trophy, Users, X, Youtube
} from 'lucide-react';
import { pages, resolvePage } from '../../shared/pages.mjs';
import { hasCanonicalPath, updateMetadata } from './lib/metadata';
import { analyticsAvailable, analyticsChoice, chooseAnalytics } from './lib/analytics';
import SectionHeading from './components/SectionHeading';
import PlayerProfile from './components/PlayerProfile';
import PlayerAvatar from './components/PlayerAvatar';
import GroundPlayers, { PlayerPhotoAdmin } from './components/GroundPlayers';
import MatchScorecard from './components/MatchScorecard';
import TeamCardMark from './components/TeamCardMark';
import HomePage from './components/HomePage';
import { AwardGuide, AwardHead, AwardRow } from './components/AwardStandings';
import SponsorsPage from './components/SponsorsPage';
import RegistrationForm from './components/RegistrationForm';
import AuctionRoom from './components/AuctionRoom';
import { api } from './lib/api';
import { MatchCentre, useRevisions } from './components/LiveMatch';
const ScorerPage = lazy(() => import('./components/ScoringAdmin'));
import KitRoom from './components/KitRoom';
import { EditionBanner, TournamentCards } from './components/TournamentEdition';
import { editions } from '../../shared/editions.mjs';
import { season1Auction } from '../../shared/season1-auction.mjs';

const AdminPage = lazy(() => import('./components/AdminPage'));
const metrics = [
  { id: 'mvp', label: 'MVP Points' },
  { id: 'fielding', label: 'Best Fielder' },
  { id: 'mostRuns', label: 'Most Runs', short: 'RUNS', unit: 'runs' },
  { id: 'mostWickets', label: 'Most Wickets', short: 'WICKETS', unit: 'wkts' },
  { id: 'mostDotBalls', label: 'Most Dot Balls', short: 'DOT BALLS', unit: 'dots' },
  { id: 'mostSixes', label: 'Most Sixes', short: 'SIXES', unit: 'sixes' },
  { id: 'mostFours', label: 'Most Fours', short: 'FOURS', unit: 'fours' },
  { id: 'highestIndividualScore', label: 'Highest Score', short: 'HIGH SCORE', unit: 'runs' },
  { id: 'bestBowlingFigures', label: 'Best Bowling', short: 'BEST BOWLING', unit: 'wickets' },
];
const navItems = pages.filter(item => !['ground', 'turf', 'register'].includes(item.id));
const destinations = pages.filter(item => item.id !== 'register');

function useLeagueData() {
  const [data, setData] = useState({ site: null, sponsors: [], tournaments: [], teams: [], players: [], matches: [], jerseys: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const sequence = useRef(0);
  useRevisions('', () => {
    const token = ++sequence.current;
    api.matches().then(matches => {
      if (token === sequence.current) setData(d => ({ ...d, matches }));
    }).catch(() => {});
  });

  useEffect(() => {
    let alive = true;
    let timer = null;
    const load = async () => {
      let nextDelay = 30000;
      setError('');
      try {
        const requestSequence = sequence.current;
        const [siteData, teams, players, matches, jerseys] = await Promise.all([
          api.site(), api.teams(), api.players(), api.matches(), api.jerseys()
        ]);
        if (alive) {
          setData(current => ({ site: siteData.site, sponsors: siteData.sponsors, tournaments: siteData.tournaments, teams, players,
            matches: requestSequence === sequence.current ? matches : current.matches, jerseys }));
        }
      } catch (e) {
        nextDelay = 5000;
        if (alive) {
          setError(e.message || 'League information is temporarily unavailable.');
        }
      } finally {
        if (alive) {
          setLoading(false);
          timer = window.setTimeout(load, nextDelay);
        }
      }
    };
    load();
    return () => { alive = false; if (timer) window.clearTimeout(timer); };
  }, [retryCount]);

  const updateSponsors = (sponsors) => setData((current) => ({ ...current, sponsors }));
  // Refresh open tables on publication, correction or reopening, without resetting them on every ball.
  const results = data.matches.filter(m => m.status === 'completed' && m.revision)
    .map(m => m.id + '/' + m.revision).join(',');
  return { data: { ...data, results }, error, loading, updateSponsors, retry: () => setRetryCount((value) => value + 1) };
}

function Header({ page, onNavigate }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const menuPanelRef = useRef(null);
  const firstMenuLinkRef = useRef(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [page]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const desktop = window.matchMedia('(min-width: 1081px)');
    const close = () => {
      setMenuOpen(false);
      menuButtonRef.current?.focus({ preventScroll: true });
    };
    const handleKey = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key !== 'Tab') return;
      const links = menuRef.current.querySelectorAll('a, button');
      const first = links[0], last = links[links.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const outside = event => {
      if (!menuRef.current?.contains(event.target)) close();
    };
    const resize = () => { if (desktop.matches) setMenuOpen(false); };
    const background = document.querySelectorAll('#root > :not(header), .league-header .league-wordmark, .league-nav');
    background.forEach(node => { node.inert = true; });
    firstMenuLinkRef.current?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', handleKey);
    desktop.addEventListener('change', resize);
    return () => {
      background.forEach(node => { node.inert = false; });
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', handleKey);
      desktop.removeEventListener('change', resize);
    };
  }, [menuOpen]);
  const goTo = (event, path) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setMenuOpen(false);
    onNavigate(path);
  };
  const moveMenuFocus = (event) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const links = [...(menuPanelRef.current?.querySelectorAll('a[href]') || [])];
    if (!links.length) return;
    event.preventDefault();
    const activeIndex = links.indexOf(document.activeElement);
    const nextIndex = event.key === 'Home' ? 0
      : event.key === 'End' ? links.length - 1
        : (activeIndex + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
    links[nextIndex].focus();
  };
  const isCurrent = (id) => id === page || (id === 'tournaments' && ['ground', 'turf', 'scorecard'].includes(page));
  return <header className="league-header">
    <div className="league-header__inner pavilion-width">
      <a className="league-wordmark" href="/" onClick={(event) => goTo(event, '/')} aria-label="MPL home">
        <img src="/assets/mpl-nav.webp" width="51" height="51" alt="" /> MPL
      </a>
      <nav className="league-nav" aria-label="Main navigation">
        {navItems.map(({ id, label, path }) => <a key={id} href={path} className={id === 'sponsors' ? 'league-nav__sponsors' : undefined}
          aria-current={isCurrent(id) ? 'page' : undefined} onClick={(event) => goTo(event, path)}>
          {id === 'sponsors' && <Handshake size={18} aria-hidden="true" />}{label}
        </a>)}
      </nav>
      {menuOpen && <div className="site-menu-shade" aria-hidden="true" />}
      <div className="league-header__actions" ref={menuRef}>
        <a className="action action--red" href="/register" aria-current={page === 'register' ? 'page' : undefined} onClick={(event) => goTo(event, '/register')}>
          Register <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <div className="site-menu-control">
          <button ref={menuButtonRef} className="site-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen} aria-controls="site-menu-panel" onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          <nav id="site-menu-panel" ref={menuPanelRef} className="site-menu-panel" aria-label="MPL destinations" hidden={!menuOpen} onKeyDown={moveMenuFocus}>
            <span className="site-menu-panel__title">Explore the league</span>
            <div className="site-menu-panel__links">{destinations.map((item, index) => {
              const active = item.id === page || (item.id === 'tournaments' && page === 'scorecard');
              return <a key={item.id} ref={index === 0 ? firstMenuLinkRef : null} href={item.path} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined} onClick={(event) => goTo(event, item.path)}>
                <span>{item.label}</span><ArrowUpRight size={15} aria-hidden="true" />
              </a>;
            })}</div>
          </nav>
        </div>
      </div>
    </div>
  </header>;
}

function newestFirst(matches = []) {
  return [...matches].sort((a, b) => {
    const timeA = new Date(`${a.date || '2000-01-01'}T${a.time || '00:00'}:00`).getTime() || 0;
    const timeB = new Date(`${b.date || '2000-01-01'}T${b.time || '00:00'}:00`).getTime() || 0;
    return timeB - timeA || Number(b.matchNo || 0) - Number(a.matchNo || 0);
  });
}

function ScoreBadge({ matches, loading, onNavigate }) {
  const match = matches.find(item => item.status === 'live') || matches.find(item => item.status === 'completed');
  if (!match) return loading ? <div className="score-strip" aria-hidden="true" /> : null;
  const live = match.status === 'live';
  const path = '/matches/' + encodeURIComponent(match.id);
  const label = live ? 'Live' : 'Latest';
  return <div className="score-strip">
    <a className="score-badge" href={path}
      aria-label={`${label} scorecard, ${match.teamA.name} ${match.scoreA || 'yet to bat'} versus ${match.teamB.name} ${match.scoreB || 'yet to bat'}`}
      onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(path);
      }}>
      <span className={`score-badge__status${live ? ' is-live' : ''}`}>{label}</span>
      <span className="score-badge__team">{match.teamA.shortName || match.teamA.name} <strong>{match.scoreA || '–'}</strong></span>
      <span className="score-badge__versus">v</span>
      <span className="score-badge__team">{match.teamB.shortName || match.teamB.name} <strong>{match.scoreB || '–'}</strong></span>
      <span className="score-badge__link">Scorecard</span>
      <ChevronRight size={15} aria-hidden="true" />
    </a>
  </div>;
}

function matchStageLabel(stage) {
  const value = String(stage || '').trim();
  if (!value) return 'STAGE TBA';
  if (/league/i.test(value)) return 'LEAGUE STAGE';
  if (/quarter/i.test(value)) return 'QUARTER FINAL';
  if (/semi/i.test(value)) return 'SEMI FINAL';
  if (/\bfinal\b/i.test(value)) return 'FINAL';
  return value.toUpperCase();
}

function MatchTicker({ matches = [], onNavigate }) {
  const recentMatches = useMemo(() => newestFirst(matches).slice(0, 6), [matches]);
  if (!recentMatches.length) return null;
  return <section className="match-ticker" aria-label="Recent MPL match scores">
    <div className="match-ticker__label"><span className="match-ticker__mark"><CircleDot size={15} /></span><span><strong>MATCH CENTRE</strong><small>{recentMatches[0].season || 'MPL'}</small></span></div>
    <div className="match-ticker__track">{recentMatches.map((match) => {
      const resultPage = '/matches/' + match.id;
      const status = match.status === 'completed' ? 'RESULT' : match.status === 'live' ? 'LIVE' : 'FIXTURE';
      return <button className="match-ticker__match" key={match.id} type="button" onClick={() => onNavigate(resultPage)}>
        <span className={`match-ticker__status match-ticker__status--${match.status || 'scheduled'}`}>{status}<i aria-hidden="true"> · </i><em className="match-ticker__stage">{matchStageLabel(match.stage)}</em></span>
        <span className="match-ticker__side"><b>{match.teamA?.shortName || 'TBA'}</b><strong>{match.scoreA || '—'}</strong></span>
        <span className="match-ticker__versus">v</span>
        <span className="match-ticker__side"><b>{match.teamB?.shortName || 'TBA'}</b><strong>{match.scoreB || '—'}</strong></span>
        <small>{match.date || 'Date TBA'}</small>
      </button>;
    })}</div>
    <button className="match-ticker__all" type="button" onClick={() => onNavigate('/tournaments')}>ALL SCORES <ArrowRight size={14} /></button>
  </section>;
}

function MatchCard({ match, onNavigate }) {
  const date = new Date(`${match.date}T${match.time || '00:00'}:00`);
  const dateText = Number.isNaN(date.getTime()) ? match.date : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  const timeText = Number.isNaN(date.getTime()) ? match.time : date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const path = '/matches/' + match.id;
  return <a className="match-card" href={path} onClick={(event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path);
  }}>
    <div className="match-meta"><span>MATCH {String(match.matchNo).padStart(2, '0')}</span><span className={`match-state match-state--${match.status}`}>{match.status === 'completed' ? 'RESULT' : match.status === 'live' ? 'LIVE' : 'UPCOMING'}</span></div>
    <div className="match-teams">
      <div className="match-team"><TeamCardMark team={match.teamA} /><strong>{match.teamA?.name || 'Team TBA'}</strong><small>{match.scoreA || 'READY TO PLAY'}</small></div>
      <span className="versus">VS</span>
      <div className="match-team match-team--right"><TeamCardMark team={match.teamB} /><strong>{match.teamB?.name || 'Team TBA'}</strong><small>{match.scoreB || 'READY TO PLAY'}</small></div>
    </div>
    <div className="match-bottom"><span><CalendarDays size={14} /> {dateText} · {timeText}</span><span><MapPin size={14} /> {match.venue}</span></div>
    {match.result && <div className="match-result">{match.result}</div>}
    <span className="match-card__link">Scorecard <ArrowUpRight size={15} /></span>
  </a>;
}

function TeamCards({ teams = [], onNavigate }) {
  return <div className="team-grid">{teams.map((team) => <article className="team-card" key={team.id}>
    <div className="team-card__top" style={{ '--team-color': team.color, '--team-secondary': team.secondaryColor }}><button className="team-card__squad" aria-label={'View ' + team.name + ' squad'} onClick={() => onNavigate('/players?team=' + encodeURIComponent(team.id))}><TeamCardMark team={team} /></button>{team.founded && <span className="team-year">EST. {team.founded}</span>}</div>
    <div className="team-card__body"><div><h4>{team.name}</h4><span className="team-city"><MapPin size={12} /> {team.city || 'Season 1 squad'}</span></div><div className="team-captain"><small>CAPTAIN</small><strong>{team.captain || 'To be announced'}</strong><small className="team-record">{team.won || 0}W · {team.lost || 0}L · {team.points || 0} PTS</small></div></div>
  </article>)}</div>;
}

const auctionByPlayer = new Map(season1Auction.filter(entry => entry.playerId).map(entry => [entry.playerId, entry]));
function withSeason1Details(player) {
  const entry = auctionByPlayer.get(player.id);
  if (!entry || player.sourceSeason !== 'Season 1' || player.type !== 'turf' || entry.teamId !== player.teamId) return player;
  return {
    ...player,
    auctionName: entry.name !== player.name ? entry.name : '',
    role: player.role === 'Player' ? entry.role : player.role
  };
}

const auctionOnly = season1Auction.filter(entry => !entry.playerId).map(entry => ({
  ...entry, auctionOnly: true, type: 'turf', sourceSeason: 'Season 1'
}));

function Season1AuctionPlayers({ players, teams, onSelect }) {
  if (!players.length) return null;
  return <section className="roster-players auction-archive" aria-labelledby="auction-players">
    <div className="roster-section-heading">
      <h2 id="auction-players" tabIndex={-1}>Season 1 auction</h2>
      <span>{players.length} {players.length === 1 ? 'ENTRY' : 'ENTRIES'}</span>
    </div>
    <p>These Turf auction entries have no confirmed match in the Season 1 scorecards.</p>
    <PlayerCards players={players} teams={teams} onSelect={onSelect} />
  </section>;
}

function PlayerCards({ players = [], teams = [], onSelect }) {
  const teamMap = new Map(teams.map((team) => [team.id, team]));
  return <div className="player-grid">{players.map((player) => {
    const team = teamMap.get(player.teamId);
    return <button className="player-card" key={player.id} onClick={(event) => onSelect(player, event.currentTarget)} aria-label={`View ${player.auctionName || player.name} player profile`}>
      <PlayerAvatar player={player} team={team} />
      <div className="player-card__info">
        <strong>{player.auctionName || player.name}</strong>
        <span className="player-team">{team && <TeamCardMark team={team} />}{team?.name || (player.auctionOnly ? 'Unsold' : 'MPL Player')}</span>
        <small>{player.auctionName ? 'Scorecard · ' + player.name : player.role}{player.jerseyNumber ? ' · #' + player.jerseyNumber : ''}</small>
      </div>
      {!player.auctionOnly && <div className="player-mini-stats"><span><b>{player.runs}</b><small>RUNS</small></span><span><b>{player.wickets}</b><small>WKTS</small></span></div>}
      <ChevronRight className="player-card__arrow" size={18} aria-hidden="true" />
    </button>;
  })}</div>;
}

function TeamsDirectory({ data, loading, activeTab = 'teams', onNavigate }) {
  const params = new URLSearchParams(window.location.search);
  const requestedTeam = activeTab === 'players' ? params.get('team') : null;
  const requestedFormat = params.get('format');
  const [format, setFormat] = useState(['turf', 'ground', 'overall'].includes(requestedFormat) ? requestedFormat : requestedTeam ? 'overall' : 'turf');
  const [teamFilter, setTeamFilter] = useState(requestedTeam || 'all');
  const [search, setSearch] = useState('');
  const updateTeam = (team, selectedFormat = format) => {
    setTeamFilter(team);
    const url = new URL(window.location.href);
    url.searchParams.set('format', selectedFormat);
    if (team === 'all') url.searchParams.delete('team');
    else url.searchParams.set('team', team);
    window.history.replaceState(window.history.state, '', url);
  };
  useEffect(() => {
    if (!loading && teamFilter !== 'all' && !data.teams.some((team) => team.id === teamFilter)) setTeamFilter('all');
  }, [data.teams, loading, teamFilter]);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const profileTriggerRef = useRef(null);
  const openProfile = (player, trigger) => {
    profileTriggerRef.current = trigger;
    setSelectedPlayer(player);
  };
  const closePlayerProfile = () => {
    setSelectedPlayer(null);
    requestAnimationFrame(() => profileTriggerRef.current?.focus());
  };
  const teams = data.teams.filter((team) => format === 'overall' || team.type === format || team.type === 'both');
  const query = search.trim().toLowerCase();
  const matchesTeam = player => teamFilter === 'all' || player.teamId === teamFilter;
  const players = data.players.map(withSeason1Details).filter(player =>
    (format === 'overall' || player.type === format || player.type === 'both') && matchesTeam(player)
    && (player.name.toLowerCase().includes(query) || player.auctionName?.toLowerCase().includes(query))
  );
  const morePlayers = activeTab === 'players' && format !== 'ground'
    ? auctionOnly.filter(player => matchesTeam(player) && player.name.toLowerCase().includes(query))
    : [];
  const formats = [{ id: 'overall', label: 'All formats' }, { id: 'ground', label: 'Open Ground' }, { id: 'turf', label: 'Turf' }];
  return <section className="roster-page section-shell" aria-labelledby="roster-title">
    {activeTab === 'teams' && format !== 'overall'
      ? <EditionBanner format={format} titleId="roster-title" title={<>{editions[format].format} <em>teams</em></>} />
      : <header className="roster-page__masthead">
        <div>
          <h1 id="roster-title">Meet the <em>{activeTab === 'teams' ? 'teams.' : 'players.'}</em></h1>
          <p>{activeTab === 'teams' ? 'Explore the MPL franchises and their season records.' : format === 'ground' ? 'Follow Ground registrations and announced squads.' : 'Open a profile for match stats.'}
            {morePlayers.length > 0 && players.length > 0 && !loading && <> <a href="#auction-players">{morePlayers.length} more from the Season 1 auction</a></>}
          </p>
        </div>
        <div className="roster-count">
          <strong>{loading ? '—' : activeTab === 'teams' ? teams.length : players.length || morePlayers.length}</strong>
          <span>{activeTab === 'teams' ? 'TEAMS' : !players.length && morePlayers.length ? 'AUCTION ENTRIES' : 'SQUAD PLAYERS'}<br />IN THIS VIEW</span>
        </div>
      </header>}
    <nav className="roster-view-tabs" aria-label="Teams and players"><button type="button" aria-current={activeTab === 'teams' ? 'page' : undefined} className={activeTab === 'teams' ? 'is-active' : ''} onClick={() => onNavigate('/teams?format=' + format)}>Teams</button><button type="button" aria-current={activeTab === 'players' ? 'page' : undefined} className={activeTab === 'players' ? 'is-active' : ''} onClick={() => onNavigate('/players?format=' + format)}>Players</button></nav>
    <div className="roster-toolbar">
      <div className="roster-format-tabs" role="group" aria-label="Filter teams and players by format">
        {formats.map((item) => <button type="button" key={item.id} className={format === item.id ? 'is-active' : ''} aria-pressed={format === item.id} onClick={() => { setFormat(item.id); updateTeam('all', item.id); }}>{item.label}</button>)}
      </div>
      {activeTab === 'teams' && format === 'turf' && <button type="button" className="route-link ground-players-link" onClick={() => onNavigate('/teams?format=ground')}>
        Ground registrations <ArrowRight size={16} aria-hidden="true" />
      </button>}
      {activeTab === 'players' && <label className="roster-team-filter">Team
        <select value={teamFilter} onChange={(event) => updateTeam(event.target.value)}>
          <option value="all">All teams</option>
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>}
    </div>
    {activeTab === 'players' && <div className="roster-search">
      <input type="search" aria-label="Search players by name" placeholder="Search players by name" value={search} onChange={(event) => setSearch(event.target.value)} />
    </div>}
    {format !== 'turf' && (activeTab === 'teams' || teamFilter === 'all') &&
      <GroundPlayers search={activeTab === 'players' ? search : undefined} />}
    {activeTab === 'teams' ? <section className="roster-teams" aria-labelledby="roster-teams-title"><div className="roster-section-heading"><div><span className="eyebrow">FRANCHISE FILES</span><h2 id="roster-teams-title">Teams</h2></div><span>{teams.length ? teams.length + ' LISTED' : 'PENDING'}</span></div>{loading ? <div className="empty-state">Loading team records…</div> : teams.length ? <TeamCards teams={teams} onNavigate={onNavigate} /> : <p className="empty-state">No teams have been announced for this format.</p>}</section> : loading ? (
      <div className="empty-state">Loading player records…</div>
    ) : <>
      {players.length > 0 && <section className="roster-players" aria-labelledby="roster-players-title">
        <div className="roster-section-heading">
          <h2 id="roster-players-title">{format === 'turf' && players.every(p => p.sourceSeason === 'Season 1') ? 'Season 1 players' : 'Players'}</h2>
          <span aria-live="polite">{players.length} {players.length === 1 ? 'PLAYER' : 'PLAYERS'}</span>
        </div>
        <PlayerCards players={players} teams={teams} onSelect={openProfile} />
      </section>}
      <Season1AuctionPlayers players={morePlayers} teams={teams} onSelect={openProfile} />
      {!players.length && !morePlayers.length && <div className="empty-state">{query ? 'No matching players. Try another name or change the filters.' : 'No players have been announced for this selection.'}</div>}
    </>}
    <PlayerProfile player={selectedPlayer} teams={data.teams} onClose={closePlayerProfile} />
  </section>;
}

function StandingsTable({ standings = [] }) {
  return <div className="table-wrap" tabIndex={0} role="region" aria-label="Season standings"><table className="standings-table"><thead><tr><th>POS</th><th>TEAM</th><th>PLAYED</th><th>W</th><th>L</th><th>PTS</th><th>NRR</th></tr></thead><tbody>{standings.map((team, index) => <tr key={team.id}><td><span className={`rank-number ${index === 0 ? 'rank-number--gold' : ''}`}>{String(team.rank || index + 1).padStart(2, '0')}</span></td><td><span className="table-team"><TeamCardMark team={team} />{team.name}</span></td><td>{team.played}</td><td>{team.won}</td><td>{team.lost}</td><td className="points-cell">{team.points}</td><td>{team.nrr == null ? '—' : Number(team.nrr).toFixed(2)}</td></tr>)}</tbody></table>{standings.length === 0 && <div className="empty-state">Season table records will appear when teams and results are added.</div>}</div>;
}

function LeagueHub({ data, loading, onNavigate, initialFormat = 'turf', lockedFormat = '', initialView = 'matches' }) {
  const [format, setFormat] = useState(lockedFormat || initialFormat);
  const [view, setView] = useState(initialView);
  const [showAll, setShowAll] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [seasonOverride, setSeasonOverride] = useState('');
  const [standings, setStandings] = useState([]);
  const [standingsLoading, setStandingsLoading] = useState(false);
  const [standingsError, setStandingsError] = useState('');
  const seasons = useMemo(() => [...new Map(data.tournaments.filter((t) => t.type === format).map((t) => [t.season, { season: t.season, year: t.year }])).values()].sort((a, b) => b.year - a.year), [data.tournaments, format]);
  const populatedSeason = seasons.find((item) => data.matches.some((match) => match.type === format && match.season === item.season));
  const season = seasons.some((item) => item.season === seasonOverride) ? seasonOverride : (populatedSeason?.season || seasons[0]?.season || '');
  const teams = data.teams.filter((team) => team.type === format || team.type === 'both');
  const players = data.players.filter((player) => (player.type === format || player.type === 'both') && (!season || !player.sourceSeason || player.sourceSeason === season)).map(withSeason1Details);
  const matches = data.matches.filter((match) => match.type === format && (!season || match.season === season));
  const tabs = [{ id: 'matches', label: 'Matches', icon: CalendarDays }, { id: 'players', label: 'Players', icon: Users }, { id: 'teams', label: 'Teams', icon: Shield }, { id: 'table', label: 'Season table', icon: BarChart3 }];

  useEffect(() => { if (lockedFormat) setFormat(lockedFormat); }, [lockedFormat]);
  useEffect(() => {
    if (seasonOverride && !seasons.some((item) => item.season === seasonOverride)) setSeasonOverride('');
  }, [seasons, seasonOverride]);
  useEffect(() => {
    let active = true;
    setStandingsLoading(true);
    setStandingsError('');
    api.standings(format, season).then((rows) => { if (active) setStandings(rows); })
      .catch(() => {
        if (active) {
          setStandings([]);
          setStandingsError('The season table is temporarily unavailable.');
        }
      })
      .finally(() => { if (active) setStandingsLoading(false); });
    return () => { active = false; };
  }, [format, season, data.results]);

  const edition = editions[format];
  return <section className={`league-section section-shell format-page format-page--${format}`} id="league">
    {!season || season === edition.season
      ? <EditionBanner format={format} title={<>{edition.format} <em>tournament</em></>} />
      : <header className="format-masthead"><h1>{edition.format} · {season}</h1></header>}
    <div className="league-console">
      <div className="league-console__head">
        {!lockedFormat ? <div className="format-switch"><button className={format === 'ground' ? 'is-selected' : ''} onClick={() => { setFormat('ground'); setSeasonOverride(''); }}><span className="switch-icon">OG</span> OPEN GROUND</button><button className={format === 'turf' ? 'is-selected' : ''} onClick={() => { setFormat('turf'); setSeasonOverride(''); }}><span className="switch-icon">TF</span> TURF</button></div> : <div className="format-switch format-switch--locked"><span className="is-selected"><span className="switch-icon">{format === 'ground' ? 'OG' : 'TF'}</span> {format === 'ground' ? 'OPEN GROUND' : 'TURF'}</span></div>}
        <label className="season-select-label">SEASON<select value={season} onChange={(event) => setSeasonOverride(event.target.value)}>{seasons.map((item) => <option key={item.season} value={item.season}>{item.season} · {item.year}</option>)}</select></label>
      </div>
      <div className="league-console__body">
        <div className="console-sidebar"><span className="console-sidebar__label">LEAGUE CENTRE</span>{tabs.map(({ id, label, icon: Icon }) => <button key={id} className={view === id ? 'console-tab is-selected' : 'console-tab'} onClick={() => { setView(id); setShowAll(false); }}><Icon size={17} /> {label}<ChevronRight size={15} /></button>)}<div className="console-sidebar__note"><Trophy size={22} /><strong>CHASE THE<br />MPL TITLE.</strong><span>Every run counts.<br />Every player matters.</span></div></div>
        <div className="console-content">
          <div className="console-content__head"><div><span className="eyebrow">{format === 'ground' ? 'OPEN GROUND SERIES' : 'TURF SERIES'} · {season || 'SEASON TO BE ANNOUNCED'}</span><h3>{tabs.find((tab) => tab.id === view)?.label}</h3></div><span className="count-tag">{view === 'matches' ? `${matches.length} FIXTURES` : view === 'players' ? `${players.length} PLAYERS` : view === 'teams' ? `${teams.length} TEAMS` : `${standings.length} TEAMS`}</span></div>
          {loading ? <div className="empty-state">Loading league data...</div> : <>
            {view === 'matches' && <div className="match-list">{(showAll ? matches : matches.slice(0, 4)).map((match) => <MatchCard key={match.id} match={match} onNavigate={onNavigate} />)}{matches.length === 0 && <div className="empty-state">No verified {format === 'ground' ? 'open-ground' : 'turf'} fixtures are published for {season || 'this season'} yet.</div>}</div>}
            {format === 'ground' && (!season || season === edition.season) && ['teams', 'players'].includes(view) && <GroundPlayers />}
            {view === 'players' && (players.length ? <PlayerCards players={players} teams={teams} onSelect={setSelectedPlayer} /> : <p className="empty-state">Squads to be announced.</p>)}
            {view === 'players' && format === 'turf' && season === 'Season 1' &&
              <Season1AuctionPlayers players={auctionOnly} teams={teams} onSelect={setSelectedPlayer} />}
            {view === 'teams' && (teams.length ? <TeamCards teams={teams} onNavigate={onNavigate} /> : <p className="empty-state">{format === 'ground' ? 'Ground' : 'Turf'} teams to be announced.</p>)}
            {view === 'table' && (standingsError ? <p className="empty-state" role="alert">{standingsError}</p>
              : standingsLoading ? <div className="empty-state">Loading the season table…</div> : <StandingsTable standings={standings} />)}
            {view === 'matches' && matches.length > 4 && <button className="view-more" onClick={() => setShowAll((value) => !value)}>{showAll ? 'SHOW LESS' : 'VIEW ALL FIXTURES'} <ChevronDown size={15} className={showAll ? 'rotate-up' : ''} /></button>}
          </>}
        </div>
      </div>
    </div>
    <PlayerProfile player={selectedPlayer} teams={data.teams} onClose={() => setSelectedPlayer(null)} />
  </section>;
}

function Leaderboards({ teams, tournaments = [], results, location, onLocation }) {
  const [format, setFormat] = useState('overall');
  const [season, setSeason] = useState('overall');
  const requested = new URLSearchParams(location.split('?')[1]).get('metric');
  const metric = metrics.some(item => item.id === requested) ? requested : 'mvp';
  const isAward = metric === 'mvp' || metric === 'fielding';
  function selectMetric(id) {
    const url = new URL(window.location.href);
    url.searchParams.set('metric', id);
    window.history.replaceState(window.history.state, '', url);
    onLocation(url.pathname + url.search);
  }
  const [ranked, setRanked] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  const seasonOptions = [...new Map(tournaments.map((tournament) => [tournament.season, tournament])).values()].sort((a, b) => b.year - a.year);
  const selectedMetric = metrics.find((item) => item.id === metric);
  const teamMap = new Map(teams.map((team) => [team.id, team]));

  useEffect(() => {
    let active = true;
    setLoading(true); setRanked([]); setError(''); setShowAll(false);
    api.leaderboard(format, metric, season === 'overall' ? '' : season)
      .then((rows) => { if (active) setRanked(rows); })
      .catch((cause) => { if (active) { setRanked([]); setError(cause.message || 'Could not load leaderboard records.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [format, metric, season, results]);

  const visible = showAll ? ranked : ranked.slice(0, 10);
  const metricValue = (player) => metric === 'bestBowlingFigures'
    ? <>{player.value}/{player.runsConceded}<small> · {player.overs} ov</small></>
    : <>{player.value}<small>{selectedMetric?.unit}</small></>;

  return <section className="leaderboard-section section-shell" id="leaderboards">
    <div className="leaderboard-hero">
      <SectionHeading as="h1" title="Player leaderboards" description="Explore MVP points, best fielders and individual records by season and format." />
    </div>
    <div className="leaderboard-panel">
      <div className="leaderboard-panel__head"><div className="leaderboard-selects"><div className="format-pills"><button className={format === 'overall' ? 'is-selected' : ''} onClick={() => setFormat('overall')}>OVERALL</button><button className={format === 'ground' ? 'is-selected' : ''} onClick={() => setFormat('ground')}>OPEN GROUND</button><button className={format === 'turf' ? 'is-selected' : ''} onClick={() => setFormat('turf')}>TURF</button></div><label className="leaderboard-season">SEASON<select value={season} onChange={(event) => setSeason(event.target.value)}><option value="overall">ALL SEASONS</option>{seasonOptions.map((item) => <option value={item.season} key={item.season}>{item.season}</option>)}</select></label></div><span className="leaderboard-updated"><Activity size={14} /> MATCH-DERIVED RECORDS</span></div>
      <div className="metric-tabs">{metrics.map(({ id, label }) => <button key={id} aria-pressed={metric === id} className={metric === id ? 'metric-tab is-selected' : 'metric-tab'} onClick={() => selectMetric(id)}><span>{label}</span></button>)}</div>
      <div className="leaderboard-table-title"><div><Trophy size={19} aria-hidden="true" /><h2>{metric === 'mvp' ? 'MVP' : selectedMetric.label} leaderboard</h2></div><span>{ranked.length && !loading ? `${ranked.length} PLAYERS` : 'VERIFIED RECORDS'} · {season === 'overall' ? 'ALL SEASONS' : season}</span></div>
      {isAward && <AwardGuide key={metric} metric={metric} />}
      {isAward ? <AwardHead metric={metric} /> : <div className="leaderboard-table-head"><span>RANK / PLAYER</span><span>TEAM</span><span>MATCHES</span><span>{selectedMetric?.short || 'STAT'}</span></div>}
      <div className="leaderboard-rows">{loading ? <div className="empty-state">Loading verified records…</div> : error ? <div className="empty-state" role="alert">{error}</div> : <>
        {visible.map((player, index) => {
          const rank = index + 1;
          const team = player.team || teamMap.get(player.teamId);
          if (isAward) return <AwardRow key={metric + player.id} player={player} team={team} metric={metric} />;
          const initials = String(player.name || '').trim().split(/\s+/).map((name) => name[0]).join('').slice(0, 2);
          return <div className={`leaderboard-row leaderboard-row--rank-${rank} ${rank < 4 ? 'leaderboard-row--podium' : ''}`} key={player.id}>
            <div className="leader-player"><span className="leader-rank">{String(rank).padStart(2, '0')}</span>{team ? <TeamCardMark team={team} /> : <span className="leader-avatar">{initials}</span>}<span><strong>{player.name}</strong><small>{player.role || 'Player'} · {player.matches || 0} matches</small></span></div>
            <div className="leader-team">{team?.name || 'MPL'}</div>
            <span className="leader-matches">{player.matches ?? '—'}</span>
            <strong className="leader-value">{metricValue(player)}</strong>
          </div>;
        })}
        {ranked.length === 0 && <div className="empty-state">{metric === 'mvp' ? 'No scorecard data is available to calculate MVP points for this filter.' : metric === 'fielding' ? 'No verified catches, run-outs or stumpings are available for this filter.' : `No verified ${selectedMetric?.label.toLowerCase() || 'performance'} records are available for this filter.`}</div>}
      </>}</div>
      {ranked.length > 10 && !loading && !error && <button className="view-more leaderboard-more" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? 'SHOW LESS' : `SHOW MORE · ${ranked.length - 10} PLAYERS`} <ChevronDown size={15} className={showAll ? 'rotate-up' : ''} /></button>}
      <div className="leaderboard-foot"><span><Medal size={16} /> {showAll ? `ALL ${ranked.length} VALID RECORDS` : `TOP ${Math.min(10, ranked.length)} PERFORMERS`}</span><span>{isAward ? 'Select a player to see the points breakdown.' : 'Records are calculated from verified match scorecards.'}</span></div>
    </div>
  </section>;
}

function Registration({ site, teams }) {
  return <section className="registration-section section-shell" id="register">
    <EditionBanner format="ground" title={<>Ground <em>registration</em></>} registration />
    <div className="registration-main">
      <h2>Turf registration</h2>
      {site?.about && <p className="form-note">{site.about}</p>}
      {site ? <RegistrationForm open={site.registrationOpen} teams={teams} /> : <p role="status">Waiting for registration details…</p>}
    </div>
  </section>;
}

function AnalyticsPreferences() {
  const [open, setOpen] = useState(() => !analyticsChoice());
  const setChoice = value => {
    chooseAnalytics(value);
    setOpen(false);
  };
  return <>
    <button type="button" className="route-link" aria-expanded={open} onClick={() => setOpen(!open)}>Cookie settings</button>
    {open && <aside className="analytics-choice" aria-label="Analytics cookies">
      <p>Allow Google Analytics cookies to count visits to public MPL pages?</p>
      <button className="action" type="button" onClick={() => setChoice(false)}>Decline</button>
      <button className="action" type="button" onClick={() => setChoice(true)}>Allow</button>
    </aside>}
  </>;
}

function Footer({ site, onNavigate }) {
  const navigate = (event, path) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(path);
  };
  const socials = [
    ['instagram', 'Instagram', Instagram], ['youtube', 'YouTube', Youtube], ['whatsapp', 'WhatsApp', Users]
  ];
  return <footer className="league-footer">
    <div className="pavilion-width">
      <div className="league-footer__top">
        <a className="league-wordmark" href="/" onClick={(event) => navigate(event, '/')}>
          <img src="/assets/mpl-nav.webp" width="51" height="51" loading="lazy" alt="" /> Mahakal Premier League
        </a>
        <address>
          {site?.contactEmail && <a href={'mailto:' + site.contactEmail}><Mail size={17} />{site.contactEmail}</a>}
          {site?.contactPhone && <a href={'tel:' + site.contactPhone.replace(/[^\d+]/g, '')}><Phone size={17} />{site.contactPhone}</a>}
          {socials.map(([key, label, Icon]) => {
            const url = site?.socials?.[key];
            return /^https?:\/\//i.test(url) && <a key={key} href={url} target="_blank" rel="noopener noreferrer">
              <Icon size={17} />{label}<ArrowUpRight size={14} />
            </a>;
          })}
        </address>
      </div>
      {site?.tagline && <p className="league-footer__tagline">{site.tagline}</p>}
      <nav aria-label="Explore MPL">
        {pages.slice(1).map(({ label, path }) => <a key={path} href={path} onClick={event => navigate(event, path)}>{label}</a>)}
      </nav>
      <div className="league-footer__fine">
        <span>© {new Date().getFullYear()} Mahakal Premier League. All Rights Reserved.</span>
        {analyticsAvailable && <AnalyticsPreferences />}
        <a href="/admin" onClick={event => navigate(event, '/admin')}>Admin</a>
      </div>
    </div>
  </footer>;
}

function NotFound({ onNavigate }) {
  return <section className="not-found pavilion-width">
    <img src="/assets/mpl-crest.webp" width="112" height="108" alt="Mahakal Premier League" />
    <div className="not-found__score" aria-hidden="true">4<span />4</div>
    <h1><span className="visually-hidden">404 · </span>Looks like you’ve been <em>bowled out!</em></h1>
    <p>The page you’re looking for doesn’t exist or has been moved.</p>
    <div className="not-found__actions">
      <button className="action action--brass" onClick={() => onNavigate('/')}>Back to Home</button>
      <button className="action" onClick={() => onNavigate('/tournaments')}>Explore Matches <ArrowRight size={16} /></button>
    </div>
  </section>;
}

export default function App() {
  const { data, error, loading, retry, updateSponsors } = useLeagueData();
  const [login,setLogin] = useState(null);
  const [location, setLocation] = useState(() => window.location.pathname + window.location.search);
  const [missing, setMissing] = useState(() => document.getElementById('root').dataset.page === 'missing');
  const route = useMemo(() => missing ? { id: 'missing' } : resolvePage(location.split('?')[0]), [location, missing]);
  const page = route.id;
  const matchId = page === 'scorecard' ? route.matchId : null;
  useEffect(() => {
    // Keep a server-rendered scorecard title until the first live result arrives.
    if (matchId && hasCanonicalPath('/matches/' + encodeURIComponent(matchId))) return;
    updateMetadata(route);
  }, [route, matchId]);
  const [showTop, setShowTop] = useState(false);
  const matches = useMemo(() => newestFirst(data.matches), [data.matches]);
  const navigate = (path) => {
    // Keep the Google script out of the document that hosts organiser tools.
    if (analyticsAvailable && path.startsWith('/admin')) return window.location.assign(path);
    if (window.location.pathname + window.location.search + window.location.hash !== path) window.history.pushState({}, '', path);
    setMissing(false);
    setLocation(path.split('#')[0]);
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 700);
    window.addEventListener('scroll', onScroll, { passive: true }); return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    const onPopState = () => {
      setMissing(false);
      setLocation(window.location.pathname + window.location.search);
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Header page={page} onNavigate={navigate} />
    <main id="main-content" className={`site-page site-page--${page}`} tabIndex={-1}>
      {route.path && <ScoreBadge matches={matches} loading={loading} onNavigate={navigate} />}
      {page === 'home' ? <HomePage data={data} matches={matches} loading={loading} onNavigate={navigate} /> : <>
        {page === 'missing' && <NotFound onNavigate={navigate} />}
        {matchId && <MatchScorecard onMissing={() => setMissing(true)} key={matchId} matchId={matchId} data={data} onNavigate={navigate} />}
        {page === 'tournaments' && <section className="tournament-page section-shell">
          <header className="tournament-page__masthead"><h1>Match <em>centre</em></h1></header>
          <MatchCentre matches={matches} organiser={Boolean(login)} onNavigate={navigate} />
          <TournamentCards onNavigate={navigate} />
        </section>}
        {page === 'ground' && <LeagueHub onNavigate={navigate} data={data} loading={loading} initialFormat="ground" lockedFormat="ground" />}
        {page === 'turf' && <LeagueHub onNavigate={navigate} data={data} loading={loading} initialFormat="turf" lockedFormat="turf" />}
        {(page === 'teams' || page === 'players') && <TeamsDirectory key={location} data={data} loading={loading} activeTab={page} onNavigate={navigate} />}
        {page === 'leaderboards' && <Leaderboards location={location} onLocation={setLocation} teams={data.teams} tournaments={data.tournaments} results={data.results} />}
        {page === 'sponsors' && <SponsorsPage sponsors={data.sponsors} loading={loading} onUpdate={updateSponsors} />}
        {page === 'photo-admin' && <PlayerPhotoAdmin />}
        {page === 'scorer' && <Suspense fallback={<p>Loading scoring…</p>}><ScorerPage key={route.matchId} matchId={route.matchId} /></Suspense>}
        {page === 'admin' && <Suspense fallback={<p className="empty-state">Loading league admin…</p>}>
          <AdminPage data={data} refresh={retry} onUpdate={updateSponsors} login={login} setLogin={setLogin} />
        </Suspense>}
        {page === 'jerseys' && <KitRoom teams={data.teams} jerseys={data.jerseys} loading={loading} />}
        {page === 'auction' && <AuctionRoom />}
        {page === 'register' && <Registration site={data.site} teams={data.teams} />}
      </>}
      {!['missing', 'scorer', 'sponsors', 'leaderboards', 'jerseys', 'photo-admin', 'admin'].includes(page) && <MatchTicker matches={data.matches} onNavigate={navigate} />}
    </main>
    <Footer site={data.site} onNavigate={navigate} />
    {error && <div className="api-notice" role="alert"><span className="api-notice__dot" /><span>Live league information is temporarily unavailable.</span><button type="button" onClick={retry}>Try again</button></div>}
    {showTop && <button className="back-to-top" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })} aria-label="Back to top"><ChevronUp size={18} /></button>}
  </>;
}
