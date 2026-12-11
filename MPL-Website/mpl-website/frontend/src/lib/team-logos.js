const TEAM_LOGO_ASSETS = Object.freeze({
  // Add user-supplied logos here using the normalized team short name as the key.
  // Example: sxi: '/assets/team-logos/sxi.webp'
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
  return mappedLogo || storedLogo || '';
}
