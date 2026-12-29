const brand = 'Mahakal Premier League';

export const pages = [
  ['home', '/', 'Home', '', 'Follow Mahakal Premier League cricket in Ulhasnagar. Find Open Ground and Turf fixtures, live scores, squads, player rankings and registration.'],
  ['tournaments', '/tournaments', 'Matches', 'Match Centre', 'Follow live scores, upcoming fixtures and completed MPL matches. Filter by season and format and open the full scorecard for each game.'],
  ['ground', '/ground', 'Open Ground', 'Open Ground Tournament', 'Explore MPL Open Ground cricket at Navy Ground, Ulhasnagar. Check the schedule, teams, players, standings and registration details.'],
  ['turf', '/turf', 'Turf', 'Turf Tournament', 'Browse MPL Turf fixtures, results, season tables and player squads from Seva Sadan Turf in Ulhasnagar.'],
  ['teams', '/teams', 'Teams', 'Teams', 'Meet the Mahakal Premier League teams, check captains and results, and open each Open Ground or Turf squad.'],
  ['players', '/players', 'Players', 'Players', 'Search the MPL player directory by name, team or tournament format and explore player profiles and match statistics.'],
  ['leaderboards', '/leaderboards', 'Leaderboards', 'MVP & Best Fielder Leaderboards', 'See Mahakal Premier League MVP and Best Fielder rankings, scoring breakdowns, runs, wickets and records by season and format.'],
  ['jerseys', '/jerseys', '3D Jerseys', '3D Team Jerseys', 'Rotate the official MPL team jerseys in 3D, explore each design and preview your name and number on the back.'],
  ['auction', '/auction', 'Auction', 'Player Auction', 'Follow MPL player nominations, winning bids, team purses and sold or unsold players in the league auction room.'],
  ['sponsors', '/sponsors', 'Sponsors', 'Official Sponsors', 'Discover the official sponsors and partners supporting Mahakal Premier League cricket in Ulhasnagar.'],
  ['register', '/register', 'Register', 'Player Registration', 'Find the MPL Open Ground registration form, tournament dates and venue, and check availability for Turf registration.']
].map(([id, path, label, title, description]) => ({
  id, path, label, title: title ? title + ' | ' + brand : brand + ' | Official Website', description
}));

const privatePages = {
  admin: ['League Admin', 'Sign in to manage MPL fixtures, squads, sponsors, registrations and jersey orders.'],
  'photo-admin': ['Manage Player Photos', 'Organisers can review and update player photos for the MPL directory.'],
  scorer: ['Match Scoring', 'Assigned scorers can record deliveries and update the live MPL scorecard.'],
  missing: ['Page Not Found', 'This MPL page could not be found. Return home or explore the match centre.']
};

export function resolvePage(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const normalized = path.toLowerCase();
  const entry = pages.find(item => item.path === normalized);
  if (entry) return entry;
  const match = path.match(/^\/(matches|score)\/([^/]+)$/i);
  if (match) {
    try {
      const matchId = decodeURIComponent(match[2]);
      if (matchId && !matchId.includes('/')) {
        return { id: match[1].toLowerCase() === 'score' ? 'scorer' : 'scorecard', matchId };
      }
    } catch { /* A malformed path is a missing page. */ }
  }
  if (normalized === '/admin/players') return { id: 'photo-admin' };
  if (normalized === '/admin') return { id: 'admin' };
  return { id: 'missing' };
}

export function metadata(page, match) {
  if (page.id === 'scorecard') {
    if (!match) return {
      title: 'Match Scorecard | ' + brand, description: 'View the MPL match scorecard and innings.',
      path: '/matches/' + encodeURIComponent(page.matchId)
    };
    const teams = match.teamA.name + ' v ' + match.teamB.name;
    const format = match.type === 'ground' ? 'Open Ground' : 'Turf';
    const fixture = [match.season, format, 'Match ' + match.matchNo].join(' ');
    return {
      path: '/matches/' + encodeURIComponent(match.id),
      title: [teams, match.stage, fixture].filter(Boolean).join(' · ') + ' | ' + brand,
      description: [teams + ' scorecard', fixture, match.date, match.scoreA, match.scoreB, match.result || match.venue]
        .filter(Boolean).join(' · ')
    };
  }
  if (page.path) return page;
  const [title, description] = privatePages[page.id];
  return { title: title + ' | ' + brand, description };
}
