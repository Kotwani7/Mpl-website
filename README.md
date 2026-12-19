# Mahakal Premier League

A mobile-responsive league website with historical scorecards, teams, player leaderboards, 3D jerseys, an auction board, and a player registration page.

## Stack

- React and Vite frontend
- Node.js and Express API
- SQLite database seeded from the included Season 1 import

The application source is in [`MPL-Website/mpl-website`](MPL-Website/mpl-website). This source commit excludes the local scorecard PDFs, SQLite databases, backups, registration records, and redesign ZIPs from the workspace. The GitHub repository already contained `MPL-Website.zip`; the merge preserves that existing archive. A new, empty volume is initialised from the checked-in seed. Subsequent deployments reuse the volume.

## Run locally

Requirements: Node.js 22.16 or newer and npm.

```powershell
cd MPL-Website/mpl-website
npm install
if (-not (Test-Path -LiteralPath backend/.env)) { Copy-Item backend/.env.example backend/.env }
npm run dev
```

Open `http://localhost:5173`. The Vite development server proxies API calls to the local Express backend.

## Deploy

[Production](https://mahakalpremierleague.com) uses a Cloudflare Worker in front of one Railway service with a mounted volume. The service builds from the `codex/mpl-production` branch. Read the [operations guide](MPL-HANDOVER.md) before updating it, restoring backups or rotating organiser access.

## Project documentation

See [`MPL-Website/mpl-website/README.md`](MPL-Website/mpl-website/README.md) for API details, local development, data notes, and app features.
