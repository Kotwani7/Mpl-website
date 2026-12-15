import { ArrowRight, ArrowUpRight, CalendarDays, MapPin, Users } from 'lucide-react';
import { editions } from '../../../shared/editions.mjs';

const { ground } = editions;
export const groundDates = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
}).formatRange(new Date(ground.startDate), new Date(ground.endDate));

export function GroundFormLink({ children = 'Register for Ground' }) {
  return <a className="action action--red" href={ground.registrationUrl} target="_blank" rel="noopener noreferrer">
    {children} <ArrowUpRight size={16} aria-hidden="true" />
  </a>;
}

function EditionFacts({ edition }) {
  return <div className="edition-facts">
    <span><CalendarDays size={16} aria-hidden="true" />{edition.season}{edition === ground && ' · ' + groundDates}</span>
    <span><MapPin size={16} aria-hidden="true" />{edition.venue}</span>
    <span><Users size={16} aria-hidden="true" />{edition.teamCount} teams · {edition.overs} overs</span>
  </div>;
}

function EditionCrest({ edition }) {
  return <img className="edition-crest" src={edition.crest} width="144" height="144"
    alt={'MPL ' + edition.season + ' ' + edition.format + ' crest'} />;
}

export function EditionBanner({ format, title, titleId, registration = false }) {
  const edition = editions[format];
  return <header className="edition-banner">
    <EditionCrest edition={edition} />
    <div>
      <h1 id={titleId}>{title}</h1>
      <EditionFacts edition={edition} />
    </div>
    {edition === ground && <div className="edition-entry">
      <GroundFormLink>{registration ? 'Open Google Form' : 'Register for Ground'}</GroundFormLink>
      {registration && <small>Sign in with Google to complete the form.</small>}
    </div>}
  </header>;
}

export function TournamentCards({ onNavigate }) {
  return <div className="tournament-grid">
    {['ground', 'turf'].map(format => {
      const edition = editions[format];
      return <article className="tournament-card" key={format}>
        <EditionCrest edition={edition} />
        <div>
          <h2>{edition.format}</h2>
          <EditionFacts edition={edition} />
        </div>
        <div className="edition-links">
          {edition === ground && <GroundFormLink />}
          <button type="button" className="route-link" onClick={() => onNavigate('/' + format)}>
            {format === 'ground' ? 'Ground fixtures' : 'Turf results'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </article>;
    })}
  </div>;
}
