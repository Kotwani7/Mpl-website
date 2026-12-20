export const sponsorTiers = ['Title Sponsor', 'Powered By Sponsor', 'Gold Sponsor',
  'Silver Sponsor', 'Associate Sponsor', 'Official Partner'];

export function isDemoSponsor(sponsor) {
  return sponsor.demo || sponsor.id?.startsWith('demo-sponsor-') || /^sample\b/i.test(sponsor.name)
    || /temporary sponsor preview|temporary campaign artwork/i.test(sponsor.tag || '');
}

export function sponsorTierRank(value) {
  const rank = sponsorTiers.findIndex((tier) => tier.toLowerCase() === value.toLowerCase());
  return rank < 0 ? sponsorTiers.length : rank;
}

export function officialSponsors(sponsors) {
  return sponsors.filter((item) => item.active !== false && !isDemoSponsor(item) && sponsorArtworkUrl(item))
    .sort((a, b) => a.displayOrder - b.displayOrder || sponsorTierRank(a.tier) - sponsorTierRank(b.tier) || a.name.localeCompare(b.name));
}

export function sponsorArtworkUrl(sponsor = {}) {
  if (sponsor.slideKind === 'banner') return sponsor.bannerImageUrl || sponsor.imageUrl || '';
  return sponsor.imageUrl || sponsor.bannerImageUrl || '';
}
