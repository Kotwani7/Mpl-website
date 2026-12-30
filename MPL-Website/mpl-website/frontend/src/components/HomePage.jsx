import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Trophy } from 'lucide-react';
import { api } from '../lib/api';
import SponsorCarousel from './SponsorCarousel';
import RotatingMPLLogo from './RotatingMPLLogo';
import MatchGallery from './MatchGallery';
import { MatchCentre } from './LiveMatch';
import TeamCardMark from './TeamCardMark';
import { GroundFormLink, groundDates } from './TournamentEdition';
import { editions } from '../../../shared/editions.mjs';

function SeasonHero({ site, onNavigate }) {
  return <section className="season" aria-labelledby="league-name">
    <div className="season__photo" aria-hidden="true">
      <div className="season__scene">
        <img src="/assets/mpl-stadium-night.webp" width="2172" height="724" alt="" fetchpriority="high" />
        <svg viewBox="0 0 2172 724" className="season__bat" focusable="false">
          <g transform="matrix(1 -.055 -.67 1 1989 267)" textAnchor="middle" fill="#401c0c">
            <path d="M-74 -16H74M-84 133H84" stroke="currentColor" strokeWidth="3" />
            <text y="57" fontSize="80" fontWeight="900" textLength="168" lengthAdjust="spacingAndGlyphs">MPL</text>
            <text y="88" fontSize="27" fontWeight="bold" letterSpacing="2">Mahakal</text>
            <text y="116" fontSize="24" fontWeight="bold" textLength="175" lengthAdjust="spacingAndGlyphs">premier League</text>
          </g>
        </svg>
      </div>
    </div>
    <div className="season__inner pavilion-width">
      <RotatingMPLLogo />
      <div className="season__copy">
        <h1 id="league-name">Mahakal <span>Premier League</span></h1>
        <p className="season__edition">{[site?.season, site?.year].filter(Boolean).join('  ·  ') || 'Open Ground  ·  Turf'}</p>
        <div className="season__actions">
          <button className="action action--brass" onClick={() => onNavigate('/tournaments')}>
            <CalendarDays size={17} aria-hidden="true" /> Match centre
          </button>
          <button className="action" onClick={() => onNavigate('/teams')}>
            Meet the teams <ArrowRight size={16} aria-hidden="true" />
          </button>
          <a className="action" href="/jerseys#buy">Buy Jersey</a>
        </div>
      </div>
    </div>
  </section>;
}

function MatchHighlight({ matches, onNavigate }) {
  // Matches arrive newest first. Give a live game priority over the next fixture.
  const match = matches.find((item) => item.status === 'live')
    || matches.findLast((item) => item.status === 'scheduled')
    || matches[0];
  if (!match) return <button className="result-line" onClick={() => onNavigate('/tournaments')}>
    Open Ground &amp; Turf fixtures <ArrowRight size={16} />
  </button>;
  const label = match.status === 'live' ? 'Live' : match.status === 'completed' ? 'Result' : 'Next match';
  const date = new Date(match.date + 'T00:00:00');
  const dateText = Number.isNaN(+date) ? match.date : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return <button className="result-line" onClick={() => onNavigate('/matches/' + match.id)}>
    <span className="result-line__heading"><span>{label}</span> {[match.season, match.stage, dateText].filter(Boolean).join('  ·  ')}</span>
    <span className="result-line__scores">
      <TeamCardMark team={match.teamA} />
      <b>{match.teamA?.shortName || 'TBA'}</b>
      <strong>{match.scoreA || '–'}</strong>
      <small>vs</small>
      <TeamCardMark team={match.teamB} />
      <b>{match.teamB?.shortName || 'TBA'}</b>
      <strong>{match.scoreB || '–'}</strong>
    </span>
    <span className="result-line__summary">{match.result || [match.time, match.venue].filter(Boolean).join(' · ')}</span>
    <ArrowUpRight className="result-line__link" size={18} aria-hidden="true" />
  </button>;
}

function TeamRail({ format, teams, onNavigate }) {
  const label = format === 'ground' ? 'Ground' : 'Turf';
  const heading = format + '-teams';
  const rail = useRef(null);
  const [overflow, setOverflow] = useState(false);
  useEffect(() => {
    const row = rail.current;
    if (!row) return;
    const resize = new ResizeObserver(() => setOverflow(row.scrollWidth > row.clientWidth + 1));
    resize.observe(row);
    return () => resize.disconnect();
  }, [teams.length]);
  function moveFocus(event) {
    const cards = rail.current.children;
    const index = Array.prototype.indexOf.call(cards, event.target);
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: cards.length - 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    cards[(target + cards.length) % cards.length].focus();
  }
  const scroll = (direction) => {
    const row = rail.current;
    const step = row.children[1]?.offsetLeft - row.children[0]?.offsetLeft || row.clientWidth;
    const atEnd = Math.ceil(row.scrollLeft + row.clientWidth) >= row.scrollWidth;
    if (direction > 0 && atEnd) row.scrollTo({ left: 0 });
    else if (direction < 0 && row.scrollLeft <= 1) row.scrollTo({ left: row.scrollWidth });
    else row.scrollBy({ left: direction * step * Math.max(1, Math.floor(row.clientWidth / step)) });
  };
  return <section className="franchises" aria-labelledby={heading}>
    <header className="pavilion-heading">
      <h2 id={heading}>{label} teams</h2>
      <button className="route-link" onClick={() => onNavigate('/teams?format=' + format)}>All teams <ArrowUpRight size={16} /></button>
      {teams.length > 1 && overflow && <div className="franchises__arrows">
        <button onClick={() => scroll(-1)} aria-label={'Previous ' + label + ' teams'}><ChevronLeft size={19} /></button>
        <button onClick={() => scroll(1)} aria-label={'Next ' + label + ' teams'}><ChevronRight size={19} /></button>
      </div>}
    </header>
    {teams.length ? <div className="franchises__rail" ref={rail} onKeyDown={moveFocus}>
      {teams.map((team) => <button key={team.id} className="franchise" aria-label={'View ' + team.name + ' squad'} onClick={() => onNavigate('/players?team=' + encodeURIComponent(team.id))}>
        <span className="franchise__crest"><TeamCardMark team={team} /></span>
        <span>{team.name}</span>
      </button>)}
    </div> : <p className="franchises__empty">{label} teams to be announced.</p>}
  </section>;
}

const categories = [
  ['Most runs', 'mostRuns'], ['Most wickets', 'mostWickets'], ['MVP', 'mvp'], ['Best fielder', 'fielding']
];

function Records({ results, onNavigate }) {
  const [summary, setSummary] = useState();
  useEffect(() => {
    let alive = true;
    api.leagueLeaders().then(rows => { if (alive) setSummary(rows); })
      .catch(() => { if (alive) setSummary(null); });
    return () => { alive = false; };
  }, [results]);
  const leaders = categories.map(([title, key]) => {
    const player = summary?.[key];
    if (!player) return null;
    const team = player.team;
    const award = key === 'mvp' || key === 'fielding';
    return <a key={key} className="record-row" href={'/leaderboards?metric=' + key}>
      <span>{title}</span>
      <strong>{player.name}</strong>
      <small>{team?.name || player.role}</small>
      <b>{Number(player.value).toLocaleString('en-IN')}{award && <small> pts</small>}</b>
    </a>;
  });
  return <section className="records" aria-labelledby="record-heading">
    <header className="pavilion-heading"><h2 id="record-heading">League leaders</h2>
      <button className="route-link" onClick={() => onNavigate('/leaderboards')}>Rankings <ArrowUpRight size={16} /></button>
    </header>
    {leaders.some(Boolean) ? leaders : <p>{summary === undefined ? 'Loading rankings…' :
      summary ? 'Player rankings follow the first results.' : 'Rankings temporarily unavailable.'}</p>}
  </section>;
}

export default function HomePage({ data, matches, loading, onNavigate }) {
  return <>
    <SeasonHero site={data.site} onNavigate={onNavigate} />
    <div className="pavilion-width league-home">
      <div className="league-band">
        <SponsorCarousel sponsors={data.sponsors} loading={loading} compact onNavigate={onNavigate} />
        <MatchCentre compact matches={matches} onNavigate={onNavigate} Highlight={MatchHighlight} />
      </div>
      {loading ? <p className="league-home__loading" role="status">Loading squads and results…</p> : <>
        {['turf', 'ground'].map(format => <TeamRail key={format} format={format} onNavigate={onNavigate}
          teams={data.teams.filter(team => team.type === format || team.type === 'both')} />)}
        <div className="league-home__lower">
          <Records results={data.results} onNavigate={onNavigate} />
          <section className="player-entry">
            <Trophy size={29} strokeWidth={1.5} aria-hidden="true" />
            <h2>Ground registration</h2>
            <p>{groundDates}<br />{editions.ground.venue}<br />{editions.ground.teamCount} teams · {editions.ground.overs} overs</p>
            <GroundFormLink />
          </section>
        </div>
        <MatchGallery />
      </>}
    </div>
  </>;
}
