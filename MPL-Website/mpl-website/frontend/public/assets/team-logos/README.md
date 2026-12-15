# Team logo assets

The twelve named WebP crests in this folder use illustrated cricket mascots, the team's color, and the shared MPL black-and-gold shield style. The exact team name appears on each crest's ribbon.

`frontend/src/lib/team-logos.js` maps team names, short names, and ids to these assets.

The original 1024 px source files are preserved in Git at `16787a4`. Run `node frontend/prepare-crests.mjs` from the application directory with Playwright Chromium and Impact installed. Set `MPL_BROWSER=msedge` to use Edge. The script measures each name and follows the ribbon arc, then writes transparent WebP artwork at 1024, 512, 256 and 128 px. The league emblem is independent.
