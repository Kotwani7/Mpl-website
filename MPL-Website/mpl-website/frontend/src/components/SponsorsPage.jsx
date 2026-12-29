import { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import SectionHeading from './SectionHeading';
import SponsorArtwork from './SponsorArtwork';
import SponsorCarousel from './SponsorCarousel';
import SponsorManager from './SponsorManager';
import { officialSponsors as getOfficialSponsors, sponsorTierRank } from '../lib/sponsors';

export default function SponsorsPage({ sponsors = [], loading, onUpdate }) {
  const officialSponsors = useMemo(() => getOfficialSponsors(sponsors), [sponsors]);
  const groups = useMemo(() => {
    const byTier = new Map();
    officialSponsors.forEach((sponsor) => {
      const tier = String(sponsor.tier || '').trim() || 'Partners';
      if (!byTier.has(tier)) byTier.set(tier, []);
      byTier.get(tier).push(sponsor);
    });
    return [...byTier.entries()].sort((a, b) => sponsorTierRank(a[0]) - sponsorTierRank(b[0]) || a[0].localeCompare(b[0]));
  }, [officialSponsors]);

  return <section className="sponsors-page section-shell">
    <header className="sponsors-page__heading">
      <SectionHeading as="h1" title={<>Our <em>sponsors</em></>} description="The partners behind Mahakal Premier League." />
    </header>
    <SponsorCarousel sponsors={officialSponsors} loading={loading} />
    {officialSponsors.length > 1 && <div className="sponsors-directory">
      {groups.map(([tier, entries]) => <section className="sponsors-directory__group" key={tier} aria-labelledby={'sponsor-tier-' + tier.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
        <h2 id={'sponsor-tier-' + tier.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>{tier}</h2>
        <div className="sponsors-directory__items">{entries.map((item) => <article className="sponsor-directory-item" key={item.id}>
          <SponsorArtwork sponsor={item} className="sponsor-directory-item__image" />
          <div className="sponsor-directory-item__copy">
            <h3>{item.name}</h3>
            {item.linkUrl && <a className="sponsor-website" href={item.linkUrl} target="_blank" rel="noreferrer" aria-label={'Visit ' + item.name + ' website'}>Visit website <ArrowUpRight size={16} aria-hidden="true" /></a>}
          </div>
        </article>)}</div>
      </section>)}
    </div>}
    <SponsorManager onUpdate={onUpdate} />
  </section>;
}
