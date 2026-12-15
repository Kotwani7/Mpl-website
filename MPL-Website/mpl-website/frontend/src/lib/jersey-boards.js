// These files are full front-and-back design boards, shown alongside the 3D kit.
// Player-only labels were matched to the existing roster: JAY/Jayy Somai, KAMRA/Sachin Kamra,
// and SAHIL M./Sahil Multani. The black VASITA #22 board matches the existing DB XI preview.
const JERSEY_BOARDS = Object.freeze({
  's1-dbxi': {
    src: '/assets/jersey/teams/db-xi-vasita-22.jpg',
    name: 'VASITA', number: '22'
  },
  's1-sitaramxi': {
    src: '/assets/jersey/teams/sitaram-xi-mitra-25.jpg',
    name: 'MITRA', number: '25'
  },
  's1-shambhuxi': {
    src: '/assets/jersey/teams/shambhu-xi-bt-16.jpg',
    name: 'B.T.', number: '16', darkInk: true
  },
  's1-punjabititans': {
    src: '/assets/jersey/teams/punjabi-titans-jay-1008.jpg',
    name: 'JAY', number: '1008'
  },
  's1-chintamanixi': {
    src: '/assets/jersey/teams/chintamani-xi-vb-21.jpg',
    name: 'V.B.', number: '21'
  },
  's1-dardaxi': {
    src: '/assets/jersey/teams/darda-xi-icon.jpg',
    name: '', number: '', darkInk: true
  },
  's1-dariyashahknightriders': {
    src: '/assets/jersey/teams/dariyashah-knight-riders-achal-1.jpg',
    name: 'ACHAL', number: '1', darkInk: true
  },
  's1-theroyalwarriors': {
    src: '/assets/jersey/teams/the-royal-warriors-amit-7.jpg',
    name: 'AMIT', number: '7'
  },
  's1-nanyawarriors': {
    src: '/assets/jersey/teams/nanya-warriors-adi-12.jpg',
    name: 'ADI', number: '12'
  },
  's1-absrhinos': {
    src: '/assets/jersey/teams/abs-rhinos-kamra-23.jpg',
    name: 'KAMRA', number: '23', darkInk: true
  },
  's1-mokshasportsxi': {
    src: '/assets/jersey/teams/moksha-sports-xi-mohan-08.jpg',
    name: 'MOHAN', number: '08'
  },
  's1-akshuxi': {
    src: '/assets/jersey/teams/akshu-xi-sahil-m-10.jpg',
    name: 'SAHIL M.', number: '10'
  }
});

export function getJerseyBoard(team) {
  return team?.id ? JERSEY_BOARDS[team.id] || null : null;
}
