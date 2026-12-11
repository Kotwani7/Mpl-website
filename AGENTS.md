# Repository Guidelines

> Whatever action you can do yourself, please do yourself. This includes starting the apps and verification.

## Project Structure

The runnable application is in `MPL-Website/mpl-website/` (the repository root also contains deployment configuration and documentation). The frontend is in `frontend/`: React entry points and pages are in `src/`, reusable UI in `src/components/`, helpers in `src/lib/`, and static files in `public/`. The backend is in `backend/`: Express code in `src/`, database utilities in `scripts/`, and seed data in `data/`. Keep runtime databases, uploads, local environment files, and backups out of commits. Frontend design guidance is available in `.agents/skills/`.

## Development and Build Commands

Run commands from `MPL-Website/mpl-website/` with Node.js 22.16+ and npm:

- `npm install` installs workspace dependencies.
- `npm run dev` starts the Vite frontend and Express API for local development.
- `npm run build` creates the production frontend bundle in `frontend/dist/`.
- `npm start` starts the production API and serves the built site.
- `npm run db:check` validates the local SQLite database; `npm run db:backup` creates a database backup.

Copy `backend/.env.example` to `backend/.env` for local configuration. Never commit secrets; set production values in the hosting dashboard.

## Style and Changes

Use the existing JavaScript ES module style and follow nearby code patterns. React components use PascalCase names; CSS classes use the existing BEM-like naming (for example, `.match-card__title`). Keep responsive behavior, keyboard focus, and readable contrast in mind. There is no configured formatter or linter, so keep edits focused and consistent with adjacent files.

## Testing and Verification

No automated test framework or `test` script is currently configured. Before proposing a change, run `npm run build`; for database or API changes, also run `npm run db:check` and verify the affected flow locally.

## Commits and Pull Requests

Recent commits use short, imperative summaries (for example, `Improve match centre labels`). Use the same style. Pull requests should describe the user-visible change, note relevant checks, link an issue when one exists, and include screenshots for visual changes at desktop and mobile sizes. Call out data migrations or configuration changes explicitly.
