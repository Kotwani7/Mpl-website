const TEAM_LOGO_ASSETS = Object.freeze({
  abs: '/assets/team-logos/abs.webp',
  axi: '/assets/team-logos/axi.webp',
  cxi: '/assets/team-logos/cxi.webp',
  dbxi: '/assets/team-logos/dbxi.webp',
  dxi: '/assets/team-logos/dxi.webp',
  dkr: '/assets/team-logos/dkr.webp',
  msx: '/assets/team-logos/msx.webp',
  nw: '/assets/team-logos/nw.webp',
  pt: '/assets/team-logos/pt.webp',
  sxi: '/assets/team-logos/sxi.webp',
  stxi: '/assets/team-logos/stxi.webp',
  trw: '/assets/team-logos/trw.webp',

  's1-absrhinos': '/assets/team-logos/abs.webp',
  's1-akshuxi': '/assets/team-logos/axi.webp',
  's1-chintamanixi': '/assets/team-logos/cxi.webp',
  's1-dbxi': '/assets/team-logos/dbxi.webp',
  's1-dardaxi': '/assets/team-logos/dxi.webp',
  's1-dariyashahknightriders': '/assets/team-logos/dkr.webp',
  's1-mokshasportsxi': '/assets/team-logos/msx.webp',
  's1-nanyawarriors': '/assets/team-logos/nw.webp',
  's1-punjabititans': '/assets/team-logos/pt.webp',
  's1-shambhuxi': '/assets/team-logos/sxi.webp',
  's1-sitaramxi': '/assets/team-logos/stxi.webp',
  's1-theroyalwarriors': '/assets/team-logos/trw.webp'
});

function normalizeTeamLogoKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function getTeamLogoSrc(team) {
  const mappedLogo = [team?.shortName, team?.name, team?.id]
    .map(normalizeTeamLogoKey)
    .map((key) => TEAM_LOGO_ASSETS[key])
    .find(Boolean);
  const storedLogo = typeof team?.logoUrl === 'string' ? team.logoUrl.trim() : '';
  return storedLogo || mappedLogo || '';
}
