// These files are full front-and-back design boards, shown alongside the 3D kit.
// Player-only labels were matched to the existing roster: JAY/Jayy Somai, KAMRA/Sachin Kamra,
// and SAHIL M./Sahil Multani. The black VASITA #22 board matches the existing DB XI preview.
const JERSEY_BOARDS = Object.freeze({
  's1-dbxi': {
    src: '/assets/jersey/teams/db-xi-vasita-22.jpg',
    caption: 'VASITA · #22'
  },
  's1-sitaramxi': {
    src: '/assets/jersey/teams/sitaram-xi-mitra-25.jpg',
    caption: 'MITRA · #25'
  },
  's1-shambhuxi': {
    src: '/assets/jersey/teams/shambhu-xi-bt-16.jpg',
    caption: 'B.T. · #16'
  },
  's1-punjabititans': {
    src: '/assets/jersey/teams/punjabi-titans-jay-1008.jpg',
    caption: 'JAY · #1008'
  },
  's1-chintamanixi': {
    src: '/assets/jersey/teams/chintamani-xi-vb-21.jpg',
    caption: 'V.B. · #21'
  },
  's1-dardaxi': {
    src: '/assets/jersey/teams/darda-xi-icon.jpg',
    caption: 'DARDA XI'
  },
  's1-dariyashahknightriders': {
    src: '/assets/jersey/teams/dariyashah-knight-riders-achal-1.jpg',
    caption: 'ACHAL · #1'
  },
  's1-theroyalwarriors': {
    src: '/assets/jersey/teams/the-royal-warriors-amit-7.jpg',
    caption: 'AMIT · #7'
  },
  's1-nanyawarriors': {
    src: '/assets/jersey/teams/nanya-warriors-adi-12.jpg',
    caption: 'ADI · #12'
  },
  's1-absrhinos': {
    src: '/assets/jersey/teams/abs-rhinos-kamra-23.jpg',
    caption: 'KAMRA · #23'
  },
  's1-mokshasportsxi': {
    src: '/assets/jersey/teams/moksha-sports-xi-mohan-08.jpg',
    caption: 'MOHAN · #08'
  },
  's1-akshuxi': {
    src: '/assets/jersey/teams/akshu-xi-sahil-m-10.jpg',
    caption: 'SAHIL M. · #10'
  }
});

export function getJerseyBoard(team) {
  return team?.id ? JERSEY_BOARDS[team.id] || null : null;
}
