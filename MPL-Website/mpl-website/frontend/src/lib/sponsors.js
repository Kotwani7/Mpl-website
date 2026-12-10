const tiers = [
  ['title sponsor', 0],
  ['powered by sponsor', 1],
  ['gold sponsor', 2],
  ['silver sponsor', 3],
  ['associate sponsor', 4],
  ['official partner', 5]
];

export function isDemoSponsor(sponsor = {}) {
  return /^sample\b/i.test(sponsor.name || '')
    || /temporary sponsor preview|temporary campaign artwork/i.test(sponsor.tag || '');
}

export function sponsorTierRank(value = '') {
  const normalized = String(value).trim().toLowerCase().replace(/\s+/g, ' ');
  const found = tiers.find(([tier]) => normalized === tier || normalized.includes(tier.replace(' sponsor', '')));
  return found?.[1] ?? 6;
}

export function sortSponsors(sponsors = []) {
  return [...sponsors].sort((a, b) => {
    const demo = Number(isDemoSponsor(a)) - Number(isDemoSponsor(b));
    if (demo) return demo;
    const order = sponsorTierRank(a.tier) - sponsorTierRank(b.tier);
    if (order) return order;
    const displayOrder = Number(a.displayOrder || 0) - Number(b.displayOrder || 0);
    return displayOrder || String(a.name || '').localeCompare(String(b.name || ''));
  });
}

export function sponsorArtworkUrl(sponsor = {}) {
  if (sponsor.slideKind === 'banner') return sponsor.bannerImageUrl || sponsor.imageUrl || '';
  return sponsor.imageUrl || sponsor.bannerImageUrl || '';
}
