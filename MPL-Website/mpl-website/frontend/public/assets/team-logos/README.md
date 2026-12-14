# Team logo assets

The twelve named WebP crests in this folder use illustrated cricket mascots, the team's color, and the shared MPL black-and-gold shield style. The exact team name appears on each crest's ribbon.

`frontend/src/lib/team-logos.js` maps team names, short names, and ids to these assets.

Keep the full-size originals here. After an artwork change, run `node frontend/prepare-crests.mjs` from the application directory using Playwright Chromium. Commit the 128 px and 256 px WebP sizes alongside the originals. The same script derives `mpl-nav.webp` from the transparent Season 2 emblem. The 3D model always uses the original PNG.
