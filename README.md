# Mahakal Premier League

A mobile-responsive league website with historical scorecards, teams, player leaderboards, 3D jerseys, an auction board, and a player registration page.

## Stack

- React and Vite frontend
- Node.js and Express API
- SQLite database seeded from the included Season 1 import

The application source is in [`MPL-Website/mpl-website`](MPL-Website/mpl-website). This source commit excludes the local scorecard PDFs, SQLite databases, backups, registration records, and redesign ZIPs from the workspace. The GitHub repository already contained `MPL-Website.zip`; the merge preserves that existing archive. A new deployment creates its database from the checked-in seed JSON.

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

The [Render blueprint](render.yaml) keeps the existing free service in Singapore. Scores and administrative edits are temporary and reset when the service restarts. Google Pay setup, orders and receipt uploads stay closed until persistent storage is connected. **Download an encrypted backup after edits and before deploying.** See the [organiser handover](MPL-HANDOVER.md) for migration, rollback, Google Pay setup, Excel export and scoring.

The initial production database keeps Turf registration closed. Use the [league admin dashboard](https://mpl-website-73hr.onrender.com/admin) for organiser actions. The live host has a deployment-specific owner key verifier. An explicit `ADMIN_API_KEY` replaces it and other hosts need their own key. Never commit an admin key. The [admin guide](MPL-Website/mpl-website/README.md#league-admin) covers backup, restore and key rotation. For durable records and uploads use persistent storage.

## Project documentation

See [`MPL-Website/mpl-website/README.md`](MPL-Website/mpl-website/README.md) for API details, local development, data notes, and app features.
