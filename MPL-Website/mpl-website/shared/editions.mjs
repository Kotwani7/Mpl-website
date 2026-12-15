// Public announcements are keyed to a specific season. The tournament size
// is independent of how many squads have been published so far.
export const editions = {
  turf: {
    id: 's1-turf-2026', season: 'Season 1', format: 'Turf',
    teamCount: 12, overs: 8, venue: 'Seva Sadan Turf, Ulhasnagar',
    crest: '/assets/mpl-season-1-turf.webp'
  },
  ground: {
    id: 's2-ground-2027', season: 'Season 2', format: 'Open Ground',
    teamCount: 16, overs: 8, venue: 'Navy Ground, Ulhasnagar',
    startDate: '2027-02-17', endDate: '2027-02-21',
    crest: '/assets/mpl-season-2-ground.webp',
    registrationUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSchWel1b5I3G1FoRBPeEX0OAtLmttyMlbiPNGUyx6f60UDZwg/viewform?usp=publish-editor'
  }
};
