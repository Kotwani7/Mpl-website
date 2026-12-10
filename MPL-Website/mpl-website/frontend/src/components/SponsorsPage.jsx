import { useMemo } from 'react';
import SectionHeading from './SectionHeading';
import SponsorArtwork from './SponsorArtwork';
import SponsorCarousel from './SponsorCarousel';
import { isDemoSponsor, sortSponsors, sponsorTierRank } from '../lib/sponsors';

export default function SponsorsPage({ sponsors = [] }) {
  const ordered = useMemo(() => sortSponsors(sponsors), [sponsors]);
  const officialSponsors = ordered.filter((sponsor) => !isDemoSponsor(sponsor));
  const demoSponsors = ordered.filter(isDemoSponsor);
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
      <SectionHeading as="h1" title={<>OUR <em>SPONSORS.</em></>} description="The partners behind Mahakal Premier League." />
    </header>
    <SponsorCarousel sponsors={ordered} />
    {officialSponsors.length > 0 ? <div className="sponsors-directory">
      {groups.map(([tier, entries]) => <section className="sponsors-directory__group" key={tier} aria-labelledby={'sponsor-tier-' + tier.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
        <h2 id={'sponsor-tier-' + tier.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>{tier}</h2>
        <div className="sponsors-directory__items">{entries.map((item) => <article className="sponsor-directory-item" key={item.id}>
          <SponsorArtwork sponsor={item} className="sponsor-directory-item__image" />
          <div className="sponsor-directory-item__copy"><h3>{item.name}</h3>{item.tier && <span>{item.tier}</span>}</div>
          {item.linkUrl && <a href={item.linkUrl} target="_blank" rel="noreferrer" aria-label={'Visit ' + item.name + ' website'}><span>VISIT</span><Handshake size={15} aria-hidden="true" /></a>}
        </article>)}</div>
      </section>)}
    </div> : null}
    {demoSponsors.length > 0 && <section className="sponsors-demo" aria-labelledby="sponsors-demo-title">
      <h2 id="sponsors-demo-title">Temporary sponsor previews</h2>
      <div className="sponsors-demo__items">{demoSponsors.map((item) => <article className="sponsor-directory-item sponsor-directory-item--demo" key={item.id}>
        <SponsorArtwork sponsor={item} className="sponsor-directory-item__image" />
        <div className="sponsor-directory-item__copy"><h3>{item.name}</h3><span>Replace with approved sponsor artwork</span></div>
      </article>)}</div>
    </section>}
  </section>;
}
