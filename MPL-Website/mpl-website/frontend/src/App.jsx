import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowRight, ArrowUpRight, BarChart3, CalendarDays, ChevronDown, ChevronUp,
  ChevronRight, CircleDot, Clock3, Instagram, MapPin, Medal, Menu, Shield,
  Trophy, Users, X, Youtube
} from 'lucide-react';
import SectionHeading from './components/SectionHeading';
import PlayerProfile from './components/PlayerProfile';
import MatchScorecard from './components/MatchScorecard';
import TeamCardMark from './components/TeamCardMark';
import HomePage from './components/HomePage';
import SponsorsPage from './components/SponsorsPage';
import RegistrationForm from './components/RegistrationForm';
import AuctionRoom from './components/AuctionRoom';
import { api } from './lib/api';
import KitRoom from './components/KitRoom';

const metrics = [
  { id: 'mostRuns', label: 'Most Runs', short: 'RUNS', unit: 'runs' },
  { id: 'mostWickets', label: 'Most Wickets', short: 'WICKETS', unit: 'wkts' },
  { id: 'mostDotBalls', label: 'Most Dot Balls', short: 'DOT BALLS', unit: 'dots' },
  { id: 'mostSixes', label: 'Most Sixes', short: 'SIXES', unit: 'sixes' },
  { id: 'mostFours', label: 'Most Fours', short: 'FOURS', unit: 'fours' },
  { id: 'highestIndividualScore', label: 'Highest Score', short: 'HIGH SCORE', unit: 'runs' },
  { id: 'bestBowlingFigures', label: 'Best Bowling', short: 'BEST BOWLING', unit: 'wickets' },
  { id: 'mvp', label: 'MVP Points', short: 'MVP PTS', unit: 'pts' },
  { id: 'fielding', label: 'Fielding Points', short: 'FIELDING', unit: 'pts' }
];
const navItems = [
  { id: 'home', path: '/', label: 'Home' },
  { id: 'tournaments', path: '/tournaments', label: 'Matches' },
  { id: 'teams', path: '/teams', label: 'Teams' },
  { id: 'players', path: '/players', label: 'Players' },
  { id: 'leaderboards', path: '/leaderboards', label: 'Leaderboards' },
  { id: 'jerseys', path: '/jerseys', label: '3D Jerseys' },
  { id: 'auction', path: '/auction', label: 'Auction' },
  { id: 'sponsors', path: '/sponsors', label: 'Sponsors' },
  { id: 'register', path: '/register', label: 'Register' }
];


function pageFromPath(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (/^\/matches\/[^/]+$/.test(path)) return 'scorecard';
  return navItems.find((item) => item.path === path)?.id || ({ '/ground': 'ground', '/turf': 'turf' }[path]) || 'home';
}

function useLeagueData() {
  const [data, setData] = useState({ site: null, sponsors: [], tournaments: [], teams: [], players: [], matches: [], jerseys: [] });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let alive = true;
    let timer = null;
    const load = async () => {
      let nextDelay = 30000;
      setError('');
      try {
        const [siteData, teams, players, matches, jerseys] = await Promise.all([
          api.site(), api.teams(), api.players(), api.matches(), api.jerseys()
        ]);
        if (alive) {
          setData({ site: siteData.site, sponsors: siteData.sponsors, tournaments: siteData.tournaments, teams, players, matches, jerseys });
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

  const saveJersey = (jersey) => setData((current) => ({ ...current, jerseys: [...current.jerseys.filter((item) => item.teamId !== jersey.teamId), jersey] }));
  const updateSponsors = (sponsors) => setData((current) => ({ ...current, sponsors }));
  return { data, error, loading, updateSponsors, retry: () => setRetryCount((value) => value + 1), saveJersey };
}

function Header({ page, onNavigate, registrationOpen }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef(null);
  const menuButtonRef = useRef(null);
  const menuPanelRef = useRef(null);
  const firstMenuLinkRef = useRef(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [page]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    firstMenuLinkRef.current?.focus();
    const closeOutside = (event) => {
      if (!headerRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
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
  const menuItems = navItems.filter((item) => item.id !== 'register');
  const isCurrent = (id) => id === page || (id === 'tournaments' && ['ground', 'turf', 'scorecard'].includes(page));
  return <header className="league-header">
    <div className="league-header__inner pavilion-width" ref={headerRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
    }}>
      <a className="league-wordmark" href="/" onClick={(event) => goTo(event, '/')} aria-label="MPL home">
        <img src="/assets/mpl-nav.webp" width="51" height="51" alt="" /> MPL
      </a>
      <nav className="league-nav" aria-label="Main navigation">
        {menuItems.map(({ id, label, path }) => <a key={id} href={path} aria-current={isCurrent(id) ? 'page' : undefined} onClick={(event) => goTo(event, path)}>{label}</a>)}
      </nav>
      <div className="league-header__actions">
        <a className="action action--red" href="/register" onClick={(event) => goTo(event, '/register')}>
          {registrationOpen === false ? 'Entry details' : 'Register'} <ArrowUpRight size={16} aria-hidden="true" />
        </a>
        <div className="site-menu-control">
          <button ref={menuButtonRef} className="site-menu-toggle" type="button" aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="site-menu-panel" onClick={() => setMenuOpen((open) => !open)}>
            {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
          <nav id="site-menu-panel" ref={menuPanelRef} className="site-menu-panel" aria-label="MPL destinations" hidden={!menuOpen} onKeyDown={moveMenuFocus}>
            <span className="site-menu-panel__title">Explore the league</span>
            <div className="site-menu-panel__links">{menuItems.map((item, index) => {
              const active = isCurrent(item.id);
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
      return <button className="match-ticker__match" key={match.id} type="button" onClick={() => onNavigate(resultPage)} aria-label={`View ${match.teamA?.name || 'Team A'} versus ${match.teamB?.name || 'Team B'} ${status.toLowerCase()}`}>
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

function TournamentCards({ tournaments = [], onNavigate, registrationOpen = true }) {
  const ground = tournaments.find((t) => t.type === 'ground');
  const turf = tournaments.find((t) => t.type === 'turf');
  const cards = [
    { type: 'ground', number: '01', title: 'OPEN GROUND', subtitle: 'THE CLASSIC FORMAT', desc: ground?.description || 'Full-ground cricket. Big boundaries. Bigger moments. Build your squad and compete for the title.', overs: ground?.overs, teamSize: ground?.teamSize || 'Squad size to be announced', venue: 'Outdoor grounds', style: 'ground' },
    { type: 'turf', number: '02', title: 'TURF LEAGUE', subtitle: 'THE FAST FORMAT', desc: turf?.description || 'Quick, intense and made for the turf. Short-format cricket where every delivery can change the game.', overs: turf?.overs, teamSize: turf?.teamSize || 'Squad size to be announced', venue: 'Turf arenas', style: 'turf' }
  ];
  return <div className="tournament-grid">{cards.map((card) => <article className={`tournament-card tournament-card--${card.style}`} key={card.type}>
    <div className="tournament-card__top"><span>FORMAT {card.number}</span><span className="status-pill"><i /> REGISTRATION {registrationOpen ? 'OPEN' : 'CLOSED'}</span></div>
    <div className="format-illustration"><div className="format-circle"><span>{card.overs ? `${card.overs}` : 'TBA'}</span><small>{card.overs ? 'OVERS' : 'FORMAT'}</small></div><div className="format-graphic"><span /><span /><span /></div></div>
    <span className="eyebrow">{card.subtitle}</span><h3>{card.title}</h3><p>{card.desc}</p>
    <div className="tournament-facts"><span><Clock3 size={15} /> {card.overs ? `${card.overs} overs` : 'Overs TBA'}</span><span><Users size={15} /> {card.teamSize}</span><span><MapPin size={15} /> {card.venue}</span></div>
    <button className="text-link" type="button" onClick={() => onNavigate(card.type === 'ground' ? '/ground' : '/turf')}>Explore this format <ArrowRight size={16} /></button>
  </article>)}</div>;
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

function PlayerCards({ players = [], teams = [], onSelect }) {
  const teamMap = new Map(teams.map((team) => [team.id, team]));
  return <div className="player-grid">{players.map((player) => {
    const team = teamMap.get(player.teamId);
    return <button className="player-card" key={player.id} onClick={(event) => onSelect(player, event.currentTarget)} aria-label={`View ${player.name} player profile`}>
      <div className="player-avatar" style={{ '--team-color': team?.color || '#e11d2e' }}>{player.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}</div>
      <div className="player-card__info">
        <strong>{player.name}</strong>
        <span className="player-team">{team && <TeamCardMark team={team} />}{team?.name || 'MPL Player'}</span>
        <small>{player.role}{player.jerseyNumber ? ' · #' + player.jerseyNumber : ''}</small>
      </div>
      <div className="player-mini-stats"><span><b>{player.runs}</b><small>RUNS</small></span><span><b>{player.wickets}</b><small>WKTS</small></span></div>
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
  const closePlayerProfile = () => {
    setSelectedPlayer(null);
    requestAnimationFrame(() => profileTriggerRef.current?.focus());
  };
  const teams = data.teams.filter((team) => format === 'overall' || team.type === format || team.type === 'both');
  const query = search.trim().toLowerCase();
  const players = data.players.filter((player) =>
    (format === 'overall' || player.type === format || player.type === 'both')
    && (teamFilter === 'all' || player.teamId === teamFilter)
    && player.name.toLowerCase().includes(query)
  );
  const formats = [{ id: 'overall', label: 'All formats' }, { id: 'ground', label: 'Open Ground' }, { id: 'turf', label: 'Turf' }];
  return <section className="roster-page section-shell" aria-labelledby="roster-title">
    <header className="roster-page__masthead"><div><span className="eyebrow">THE MPL CLUBHOUSE · {activeTab === 'teams' ? 'TEAM INDEX' : 'PLAYER INDEX'}</span><h1 id="roster-title">{activeTab === 'teams' ? <>Meet the <em>teams.</em></> : <>Meet the <em>players.</em></>}</h1><p>{activeTab === 'teams' ? 'Explore the MPL franchises and their season records.' : 'Browse player cards and open a profile for career figures.'}</p></div><div className="roster-count"><strong>{loading ? '—' : activeTab === 'teams' ? teams.length : players.length}</strong><span>{activeTab === 'teams' ? 'TEAMS' : 'PLAYER RECORDS'}<br />IN THIS VIEW</span></div></header>
    <nav className="roster-view-tabs" aria-label="Teams and players"><button type="button" aria-current={activeTab === 'teams' ? 'page' : undefined} className={activeTab === 'teams' ? 'is-active' : ''} onClick={() => onNavigate('/teams?format=' + format)}>Teams</button><button type="button" aria-current={activeTab === 'players' ? 'page' : undefined} className={activeTab === 'players' ? 'is-active' : ''} onClick={() => onNavigate('/players?format=' + format)}>Players</button></nav>
    <div className="roster-toolbar">
      <div className="roster-format-tabs" role="group" aria-label="Filter teams and players by format">
        {formats.map((item) => <button type="button" key={item.id} className={format === item.id ? 'is-active' : ''} aria-pressed={format === item.id} onClick={() => { setFormat(item.id); updateTeam('all', item.id); }}>{item.label}</button>)}
      </div>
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
    {activeTab === 'teams' ? <section className="roster-teams" aria-labelledby="roster-teams-title"><div className="roster-section-heading"><div><span className="eyebrow">FRANCHISE FILES</span><h2 id="roster-teams-title">Teams</h2></div><span>{teams.length} {teams.length === 1 ? 'TEAM' : 'TEAMS'}</span></div>{loading ? <div className="empty-state">Loading team records…</div> : teams.length ? <TeamCards teams={teams} onNavigate={onNavigate} /> : <p className="empty-state">No teams have been announced for this format.</p>}</section> : <section className="roster-players" aria-labelledby="roster-players-title"><div className="roster-section-heading"><div><span className="eyebrow">SQUAD DIRECTORY</span><h2 id="roster-players-title">Players</h2></div><span aria-live="polite">{players.length} {players.length === 1 ? 'PLAYER' : 'PLAYERS'}</span></div>{loading ? <div className="empty-state">Loading player records…</div> : players.length ? <PlayerCards players={players} teams={teams} onSelect={(player, trigger) => { profileTriggerRef.current = trigger; setSelectedPlayer(player); }} /> : <div className="empty-state">{query ? 'No matching players. Try another name or change the filters.' : 'No players have been announced for this selection.'}</div>}</section>}
    <PlayerProfile player={selectedPlayer} teams={data.teams} onClose={closePlayerProfile} />
  </section>;
}

function StandingsTable({ standings = [] }) {
  return <div className="table-wrap"><table className="standings-table"><thead><tr><th>POS</th><th>TEAM</th><th>PLAYED</th><th>W</th><th>L</th><th>PTS</th><th>NRR</th></tr></thead><tbody>{standings.map((team, index) => <tr key={team.id}><td><span className={`rank-number ${index === 0 ? 'rank-number--gold' : ''}`}>{String(team.rank || index + 1).padStart(2, '0')}</span></td><td><span className="table-team"><TeamCardMark team={team} />{team.name}</span></td><td>{team.played}</td><td>{team.won}</td><td>{team.lost}</td><td className="points-cell">{team.points}</td><td>{team.nrr == null ? '—' : Number(team.nrr).toFixed(2)}</td></tr>)}</tbody></table>{standings.length === 0 && <div className="empty-state">Season table records will appear when teams and results are added.</div>}</div>;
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
  const players = data.players.filter((player) => (player.type === format || player.type === 'both') && (!season || !player.sourceSeason || player.sourceSeason === season));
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
  }, [format, season]);

  const FormatIcon = format === 'ground' ? MapPin : Activity;
  return <section className={`league-section section-shell format-page format-page--${format}`} id="league">
    <header className="format-masthead"><div className="format-masthead__mark"><span>FORMAT</span><strong>{format === 'ground' ? '01' : '02'}</strong><FormatIcon size={21} /></div><div className="format-masthead__copy"><span className="eyebrow">{format === 'ground' ? 'OPEN GROUND SERIES' : 'TURF SERIES'} · {season || 'SEASON TO BE ANNOUNCED'}</span><h1>{format === 'ground' ? 'The open ground.' : 'Turf, under lights.'}</h1><p>{format === 'ground' ? 'Longer boundaries, full-size grounds and a season built around the big moments.' : 'Browse turf fixtures, match results and the season table.'}</p></div><div className="format-masthead__numbers"><div><strong>{matches.length}</strong><span>MATCHES</span></div><div><strong>{teams.length}</strong><span>TEAMS</span></div></div></header>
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
            {view === 'players' && (players.length ? <PlayerCards players={players} teams={teams} onSelect={setSelectedPlayer} /> : <p className="empty-state">Players to be announced.</p>)}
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

function Leaderboards({ teams, tournaments = [] }) {
  const [format, setFormat] = useState('overall');
  const [season, setSeason] = useState('overall');
  const [metric, setMetric] = useState('mostRuns');
  const [ranked, setRanked] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  const seasonOptions = [...new Map(tournaments.map((tournament) => [tournament.season, tournament])).values()].sort((a, b) => b.year - a.year);
  const selectedMetric = metrics.find((item) => item.id === metric);
  const teamMap = new Map(teams.map((team) => [team.id, team]));

  useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setShowAll(false);
    api.leaderboard(format, metric, season === 'overall' ? '' : season)
      .then((rows) => { if (active) setRanked(rows); })
      .catch((cause) => { if (active) { setRanked([]); setError(cause.message || 'Could not load leaderboard records.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [format, metric, season]);

  const visible = showAll ? ranked : ranked.slice(0, 10);
  const metricValue = (player) => metric === 'bestBowlingFigures'
    ? <>{player.value}/{player.runsConceded}<small> · {player.overs} ov</small></>
    : <>{player.value}<small>{selectedMetric?.unit}</small></>;

  return <section className="leaderboard-section section-shell" id="leaderboards">
    <div className="leaderboard-hero">
      <SectionHeading as="h1" title="Player leaderboards" description="Compare batting, bowling and fielding records by season and format." />
    </div>
    <div className="leaderboard-panel">
      <div className="leaderboard-panel__head"><div className="leaderboard-selects"><div className="format-pills"><button className={format === 'overall' ? 'is-selected' : ''} onClick={() => setFormat('overall')}>OVERALL</button><button className={format === 'ground' ? 'is-selected' : ''} onClick={() => setFormat('ground')}>OPEN GROUND</button><button className={format === 'turf' ? 'is-selected' : ''} onClick={() => setFormat('turf')}>TURF</button></div><label className="leaderboard-season">SEASON<select value={season} onChange={(event) => setSeason(event.target.value)}><option value="overall">ALL SEASONS</option>{seasonOptions.map((item) => <option value={item.season} key={item.season}>{item.season}</option>)}</select></label></div><span className="leaderboard-updated"><Activity size={14} /> MATCH-DERIVED RECORDS</span></div>
      <div className="metric-tabs">{metrics.map(({ id, label }) => <button key={id} aria-pressed={metric === id} className={metric === id ? 'metric-tab is-selected' : 'metric-tab'} onClick={() => setMetric(id)}><span>{label}</span></button>)}</div>
      <div className="leaderboard-table-title"><div><Trophy size={19} aria-hidden="true" /><h2>{selectedMetric?.label || 'PLAYER'} LEADERBOARD</h2></div><span>{ranked.length && !loading ? `${ranked.length} PLAYERS` : 'VERIFIED RECORDS'} · {season === 'overall' ? 'ALL SEASONS' : season}</span></div>
      <div className="leaderboard-table-head"><span>RANK / PLAYER</span><span>TEAM</span><span>MATCHES</span><span>{selectedMetric?.short || 'STAT'}</span></div>
      <div className="leaderboard-rows">{loading ? <div className="empty-state">Loading verified records…</div> : error ? <div className="empty-state" role="alert">{error}</div> : <>
        {visible.map((player, index) => {
          const rank = index + 1;
          const team = player.team || teamMap.get(player.teamId);
          const initials = String(player.name || '').trim().split(/\s+/).map((name) => name[0]).join('').slice(0, 2);
          return <div className={`leaderboard-row leaderboard-row--rank-${rank} ${rank < 4 ? 'leaderboard-row--podium' : ''}`} key={player.id}>
            <div className="leader-player"><span className="leader-rank">{String(rank).padStart(2, '0')}</span>{team ? <TeamCardMark team={team} /> : <span className="leader-avatar">{initials}</span>}<span><strong>{player.name}</strong><small>{metric === 'fielding' ? `${player.catches} catches · ${player.runOuts} run-outs · ${player.stumpings} stumpings` : `${player.role || 'Player'} · ${player.matches || 0} matches`}</small></span></div>
            <div className="leader-team">{team?.name || 'MPL'}</div>
            <span className="leader-matches">{player.matches ?? '—'}</span>
            <strong className="leader-value">{metricValue(player)}</strong>
          </div>;
        })}
        {ranked.length === 0 && <div className="empty-state">{metric === 'mvp' ? 'No scorecard data is available to calculate MVP points for this filter.' : metric === 'fielding' ? 'No verified catches, run-outs or stumpings are available for this filter.' : `No verified ${selectedMetric?.label.toLowerCase() || 'performance'} records are available for this filter.`}</div>}
      </>}</div>
      {ranked.length > 10 && !loading && !error && <button className="view-more leaderboard-more" type="button" onClick={() => setShowAll((value) => !value)}>{showAll ? 'SHOW LESS' : `SHOW MORE · ${ranked.length - 10} PLAYERS`} <ChevronDown size={15} className={showAll ? 'rotate-up' : ''} /></button>}
      <div className="leaderboard-foot"><span><Medal size={16} /> {showAll ? `ALL ${ranked.length} VALID RECORDS` : `TOP ${Math.min(10, ranked.length)} PERFORMERS`}</span><span>{metric === 'mvp' ? 'Runs ×1 · Fours ×7 · Sixes ×9 · Wickets ×25 · Maidens ×10' : metric === 'fielding' ? 'Catches + run-out participants + stumpings · 1 point each' : 'Records are calculated from verified match scorecards.'}</span></div>
    </div>
  </section>;
}

function Registration({ site, teams }) {
  return <section className="registration-section section-shell" id="register">
    <div className="registration-top"><div><span className="eyebrow"><i /> YOUR TURN TO PLAY</span><h1>STEP ONTO<br /><em>THE FIELD.</em></h1><p>Open to passionate players. Tell us how you play, choose your format and submit your interest. The MPL team will take it from there.</p><div className="registration-points"><span><CheckMark /> Open to all</span><span><CheckMark /> Ground + Turf</span><span><CheckMark /> Individual entries welcome</span></div></div>
      <div className="registration-seal"><img src="/assets/mpl-season-2-transparent.png" width="640" height="619" alt="MPL Season 2 crest" /><span>THE LEAGUE<br />CALLS YOU</span></div>
    </div>
    <div className="registration-main"><div className="registration-form-title"><span className="eyebrow">PLAYER ENTRY</span><h3>REGISTRATION <em>{!site ? 'STATUS' : site.registrationOpen ? 'FORM' : 'CLOSED'}</em></h3><p>{!site ? '' : site.registrationOpen ? 'Fields marked required must be completed.' : 'Entry dates and details will be announced here when registration opens.'}</p></div>{site ? <RegistrationForm open={site.registrationOpen} teams={teams} /> : <p role="status">Waiting for registration details…</p>}</div>
    <div className="contact-row"><div><span className="eyebrow">STAY IN THE LOOP</span><h3>FOLLOW THE <em>LEAGUE.</em></h3></div><div className="social-links">
      {site?.socials?.instagram && <a href={site.socials.instagram} target="_blank" rel="noreferrer"><Instagram size={17} /> Instagram <ArrowUpRight size={14} /></a>}
      {site?.socials?.youtube && <a href={site.socials.youtube} target="_blank" rel="noreferrer"><Youtube size={18} /> YouTube <ArrowUpRight size={14} /></a>}
      {site?.socials?.whatsapp && <a href={site.socials.whatsapp} target="_blank" rel="noreferrer"><Users size={17} /> WhatsApp <ArrowUpRight size={14} /></a>}
      {!site?.socials?.instagram && !site?.socials?.youtube && !site?.socials?.whatsapp && <span className="social-pending">Official social links will be announced here.</span>}
    </div></div>
  </section>;
}
function CheckMark() { return <span className="check-mark">✓</span>; }

function Footer({ site, onNavigate }) {
  const navigate = (event, path) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onNavigate(path); };
  return <footer className="league-footer">
    <div className="pavilion-width">
      <a className="league-wordmark" href="/" onClick={(event) => navigate(event, '/')}>
        <img src="/assets/mpl-nav.webp" width="51" height="51" loading="lazy" alt="" /> Mahakal Premier League
      </a>
      <nav aria-label="Explore MPL">
        {navItems.slice(1).map(({ label, path }) => <a key={path} href={path} onClick={(event) => navigate(event, path)}>{label}</a>)}
      </nav>
      <div className="league-footer__fine">
        <span>© {new Date().getFullYear()} Mahakal Premier League</span>
        {site?.contactEmail && <a href={'mailto:' + site.contactEmail}>{site.contactEmail}</a>}
        {site?.contactPhone && <a href={'tel:' + site.contactPhone}>{site.contactPhone}</a>}
        {site?.tagline && <span>{site.tagline}</span>}
      </div>
    </div>
  </footer>;
}

export default function App() {
  const { data, error, loading, retry, saveJersey, updateSponsors } = useLeagueData();
  const [location, setLocation] = useState(() => window.location.pathname + window.location.search);
  const page = pageFromPath(location.split('?')[0]);
  const matchId = page === 'scorecard' ? location.split('?')[0].split('/')[2] : null;
  useEffect(() => {
    if (!matchId) {
      const title = navItems.find((item) => item.id === page)?.label || (page === 'ground' ? 'Open Ground' : 'Turf');
      document.title = page === 'home' ? 'Mahakal Premier League | MPL' : title + ' | Mahakal Premier League';
    }
  }, [page, matchId]);
  const [showTop, setShowTop] = useState(false);
  const matches = useMemo(() => newestFirst(data.matches), [data.matches]);
  const navigate = (path) => {
    if (location !== path) window.history.pushState({}, '', path);
    setLocation(path);
    window.scrollTo({ top: 0, behavior: 'instant' });
    requestAnimationFrame(() => document.getElementById('main-content')?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 700);
    window.addEventListener('scroll', onScroll, { passive: true }); return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    const onPopState = () => {
      setLocation(window.location.pathname + window.location.search);
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <Header page={page} onNavigate={navigate} registrationOpen={data.site?.registrationOpen} />
    <main id="main-content" className={`site-page site-page--${page}`} tabIndex={-1}>
      {page === 'home' ? <HomePage data={data} matches={matches} loading={loading} onNavigate={navigate} /> : <>
        {matchId && <MatchScorecard key={matchId} matchId={matchId} data={data} onNavigate={navigate} />}
        {page === 'tournaments' && <section className="tournament-page section-shell"><header className="tournament-page__masthead"><div><span className="eyebrow">THE SEASON GUIDE · TWO FORMATS</span><h1>Choose your <em>ground.</em></h1><p>Pick the kind of cricket you want to play. Each format keeps its own fixtures, records and season table.</p></div><div className="tournament-page__seal"><Trophy size={28} /><strong>01<br /><small>LEAGUE</small></strong><span>·</span><strong>02<br /><small>FORMATS</small></strong></div></header><TournamentCards tournaments={data.tournaments} registrationOpen={data.site?.registrationOpen} onNavigate={navigate} /></section>}
        {page === 'ground' && <LeagueHub onNavigate={navigate} data={data} loading={loading} initialFormat="ground" lockedFormat="ground" />}
        {page === 'turf' && <LeagueHub onNavigate={navigate} data={data} loading={loading} initialFormat="turf" lockedFormat="turf" />}
        {(page === 'teams' || page === 'players') && <TeamsDirectory key={location} data={data} loading={loading} activeTab={page} onNavigate={navigate} />}
        {page === 'leaderboards' && <Leaderboards teams={data.teams} tournaments={data.tournaments} />}
        {page === 'sponsors' && <SponsorsPage sponsors={data.sponsors} onUpdate={updateSponsors} />}
        {page === 'jerseys' && <KitRoom registrationOpen={data.site?.registrationOpen} teams={data.teams} jerseys={data.jerseys} onJerseySaved={saveJersey} onNavigate={navigate} />}
        {page === 'auction' && <AuctionRoom />}
        {page === 'register' && <Registration site={data.site} teams={data.teams} />}
      </>}
      {page !== 'sponsors' && page !== 'leaderboards' && <MatchTicker matches={data.matches} onNavigate={navigate} />}
      <Footer site={data.site} onNavigate={navigate} />
    </main>
    {error && <div className="api-notice" role="alert"><span className="api-notice__dot" /><span>Live league information is temporarily unavailable.</span><button type="button" onClick={retry}>Try again</button></div>}
    {showTop && <button className="back-to-top" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })} aria-label="Back to top"><ChevronUp size={18} /></button>}
  </>;
}
