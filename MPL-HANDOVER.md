# MPL maintenance and deployment

[Website](https://mahakalpremierleague.com) · [Admin](https://mahakalpremierleague.com/admin) · [Health](https://mahakalpremierleague.com/api/health) · [Railway](https://railway.com/project/ff73ca38-88f7-4c22-ae0a-c5db23d80ede)

## Releases

- Keep a single Railway replica in Singapore. The production source is [codex/mpl-production](https://github.com/Kotwani7/Mpl-website/tree/codex/mpl-production), rooted at `MPL-Website/mpl-website`. Keep main untouched until the previous service is retired.
- For [automatic releases](https://docs.railway.com/deployments/github-autodeploys), the Railway GitHub App needs access to `Kotwani7/Mpl-website`. In the production service's Settings → Source, confirm that the branch is `codex/mpl-production` and autodeploy is enabled. Verify each push by matching its commit ID against the successful Railway deployment. If GitHub permissions are missing, explicitly deploy that branch through Railway's source connection. Avoid “Deploy Latest Commit” when the branch selector is empty because this can deploy main.
- Before pushing, run `npm ci --include=dev`, `npm run build`, `npm test`, `npm run test:e2e` and `npm run db:check` from that directory. Take an encrypted backup before each release. Deploy outside matches because the volume can only attach to one instance at a time.
- Railway builds with `npm run build` and starts `node backend/src/server.js`. The same build serves the site and API. From the pushed checkout, run `npm run verify:live -- $(git rev-parse HEAD)` after each deployment. This compares the live health endpoint's `X-MPL-Revision` header with the expected Git commit and checks redirects, public pages, access controls and the live stream. For a routine check without a specific commit, use `npm run verify:live`. Compare team, player and match totals with the last backup. Check a scorecard and admin sign-in.
- The Cloudflare Worker forwards requests to the Railway HTTPS service and caches public assets. App releases need no Worker release. For changes to the proxy itself, run `npx wrangler deploy -c edge/wrangler.jsonc --keep-vars` after signing in. Set the same random `MPL_PROXY_KEY` in both providers' secret stores. Never include keys in Git or a Vite variable.
- Keep `NODE_ENV=production`, `PUBLIC_ORIGIN=https://mahakalpremierleague.com`, the approved HTTPS origins in `FRONTEND_ORIGIN`, and a random 32-byte `ADMIN_API_KEY` in Railway. Keep `VITE_API_BASE_URL` unset. The browser sends organiser and scorer keys as headers and uses no authentication cookies.
- Mount **mpl-data** at `/data`, set `MPL_STORAGE=persistent`, `MPL_DATA_DIR=/data/database` and `MPL_UPLOADS_DIR=/data/uploads`. Never replace or detach the volume for a release. Admin artwork is under uploads. Original jersey sources, private receipts, scores, orders and player data live in SQLite. Built-in kits, crests, archive photos and partner logos are versioned in Git. Ground registration names and photos also rely on the published Google Sheet.

## Search and Analytics

- The canonical site is [https://mahakalpremierleague.com/](https://mahakalpremierleague.com/). Its [sitemap](https://mahakalpremierleague.com/sitemap.xml) includes each public page and every non-draft scorecard. Keep the sitemap address in [robots.txt](https://mahakalpremierleague.com/robots.txt). Admin, scoring tools, missing pages and alternate hosts stay out of the index.
- In Railway, set `GOOGLE_SITE_VERIFICATION` and, if Bing uses HTML verification, `BING_SITE_VERIFICATION` to the corresponding meta tag content. Keep the verification in place after approval. For IndexNow use a random `INDEXNOW_KEY` in the service variables. The service answers the matching root text file request. Keep the key and file name out of Git.
- Set `GA4_MEASUREMENT_ID` to the measurement ID of the Mahakal Premier League Web stream. Keep enhanced measurement off. The app sends a single page view per public route after consent, using the canonical URL without query strings or fragments. Visitors can change their choice under Cookie settings in the footer. Test with a fresh browser and check Analytics Realtime after choosing Allow.
- The score badge uses the match feed. It links to the newest live game, then the latest completed match when play ends. The badge is hidden on scorecards, private pages and when there are only scheduled matches.

## Budget and DNS

- [Railway Free](https://docs.railway.com/pricing/free-plan) costs $0. The unpaid 30-day trial has $5 in credits, then Free includes $5 of usage per month across CPU, memory, storage and traffic. At the limit, service stops until reset. The container can sleep after 5–10 minutes of inactivity, so check the homepage and a scorecard before each match. Review usage weekly. Monitor the 500 MB disk, especially when adding receipts or artwork. There is no automatic failover.
- [Cloudflare Workers Free](https://developers.cloudflare.com/workers/platform/limits/) costs $0 and allows 100,000 requests per day across the account. Check usage before tournament days. Domain renewal stays with GoDaddy and is separate.
- At GoDaddy keep nameservers `maisie.ns.cloudflare.com` and `sam.ns.cloudflare.com`. Cloudflare handles [certificate renewal](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/enable-universal-ssl/). Preserve the DNS-only `_dmarc` TXT and `_domainconnect` CNAME. There were no MX records at cutover.
- Both web records must stay proxied. The Worker `mahakal-premier-league` handles `mahakalpremierleague.com/*` and `www.mahakalpremierleague.com/*`, redirects www and HTTP to the HTTPS apex with status 308, and fetches `https://mpl-production-7f18df0d.up.railway.app`. Never pin the IPs returned by a public DNS lookup. If rebuilding the zone, use Cloudflare's [reserved placeholder](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-dns-records/) for the Worker.

| Name | Type | Imported values at cutover | Value for a fresh zone | Proxy | TTL |
| --- | --- | --- | --- | --- | --- |
| `@` | A | `13.248.243.5`, `76.223.105.230` | `192.0.2.0` | Proxied | Auto |
| `www` | CNAME | `mahakalpremierleague.com` | `mahakalpremierleague.com` | Proxied | Auto |

The two imported A records are former parking addresses. The Worker intercepts requests before they reach those addresses. If your DNS lookup returns either parking address directly, wait for that resolver to refresh before signing in. The correct public answers are Cloudflare edge addresses and may change.

### Why this setup

Railway keeps the Express server, SQLite transactions, live score stream and filesystem uploads together. Cloudflare provides DNS, TLS and public asset caching. A Workers-only app or [Supabase](https://supabase.com/pricing) would require replacing the current SQLite and filesystem storage. [Vercel Functions](https://vercel.com/docs/functions/limitations) and [Netlify Functions](https://docs.netlify.com/build/functions/configuration/) have request limits below the app's 38 MB jersey and 48 MB backup uploads. An always-on [VPS](https://www.digitalocean.com/pricing/droplets) would add a monthly bill, patching and server maintenance.

## Backups and rollback

1. After edits and each match, use **Admin → Backups** to download a fresh encrypted .mpl file. Store it off-site with the corresponding key held separately. Rotate keys only after saving the previous backup and key. Back up again with the new key. The encrypted archive includes referenced uploads, private receipts and original jersey designs. Limits are 48 MB compressed and 96 MB unpacked. For larger collections use the SQLite backup command and copy the uploads directory as a pair to encrypted storage. A backup on the same volume alone cannot protect against disk loss.
2. Test restores on an isolated copy with the matching key. Check SQLite integrity, foreign keys, counts and images. A restore replaces all records. Keep payment settings empty until the organiser is ready to accept orders.
3. For a bad release pause writes and take a fresh snapshot. Redeploy the last working Railway release with the same volume, or revert the broken commit on the deployment branch. Roll back a proxy change from Cloudflare's Worker versions. For schema issues, recover the matching database and uploads on an isolated volume first. Preserve and reconcile any newer writes before switching. Never replace SQLite while running or mix WAL files from different backups.
4. Keep the previous service intact until the domain, HTTPS, data, uploads and DNS have passed verification and the owner approves removal. Its old address can serve as a temporary read-only reference. The previous GoDaddy nameservers were ns21.domaincontrol.com and ns22.domaincontrol.com. Returning to those nameservers alone restores the former parked site, not the league. Recheck email records before any DNS rollback.

## Jersey sales after connecting storage

1. Open **League admin → Jersey Orders → Google Pay settings**. Enter the actual INR price, recipient name, optional UPI ID and a clean JPG, PNG or WebP image of your Google Pay receiving QR. Save and check the displayed QR and recipient. Use a payment QR without a conflicting fixed amount. Changing the price in MPL does not rewrite the QR.
2. Visit **Buy Jersey** and verify the details on a second device before circulating the link. Close orders removes the current payment settings. The native form keeps delivery name separate from the printable name. For replacement 3D artwork, upload blank personalisation areas with no preprinted ICON, name or number.
3. The form requires a screenshot up to 5 MB. Orders start Pending. Under **View receipt**, reconcile the actual payment against your account, select Verified, Rejected or Pending, and enter reviewer and reason. Every decision is logged. A screenshot by itself never verifies payment.
4. Apply search, team, size, status or inclusive IST dates, then choose **Export Excel** for those rows. Clear filters or choose **Export all** for the full list. Keep the workbook private. Receipt links open the admin login and never carry the key. The workbook is generated on demand from the database.

## First live match

1. Sign in at **League admin → Live scoring → Start Live Match**. Select an existing scheduled fixture or New fixture. Signed-in organisers can also start from Match Centre. Select the season and format. The included teams are Turf teams. Add Ground teams under Teams first. The Ground registration Google Form remains separate.
2. Enter stage, venue, date and time in IST, ball type and officials. Review overs, players per side, wicket limit, balls per over, bowling limit, opening powerplay, free hits, reserve replacements and tie-break. The fallback is eight overs. The form starts with eight players, seven wickets and six balls per over. Adjust these to the competition rules before play.
3. Choose both teams. Fill from roster, remove surplus names, select other MPL players or register a missing player. Set each captain and keeper. A draft stays private. Schedule fixture lists it publicly. Use Continue setup to reopen either.
4. Enter toss and decision, select two openers and the opposing bowler, then **Check setup → Go Live**. Share the public scorecard link. Under **Assign scorer and review history** enter the scorer name and generate the key. Give that scorer only their `/score/<match-id>` link and separate match key. Replacing or revoking it invalidates the old key. After a refresh use **Resume Scoring** or sign in on the assigned link.
5. Tap the run buttons for ordinary deliveries. Four and six mean boundaries. Use More for completed runs, short runs or overthrows. Extra and wicket sheets show credits before saving. Choose the next bowler and new innings openers when prompted. Match controls include pauses, replacements, penalties and umpire-provided revisions. MPL does not calculate DLS.
6. Wait for Saved. After disconnect, check the latest entries and retry the same ID or discard the unconfirmed entry. On a conflict review the newer score before re-entering anything. Undo crosses overs and innings. Tap a delivery, enter a reason, preview and confirm. If later events cannot stand, explicitly remove them and score them again. Original entries remain in the audit history.
7. Review the outcome and margin, choose player of the match, then confirm publication. Published games lock for scorers. An organiser can preview an audited edit or reopen with a reason. Reopening withdraws the result from the standings until republished. Regulation innings count for rankings. Super Overs remain on the scorecard.

## Code and local checks

The implementation is in [the application](MPL-Website/mpl-website). The shared engine is in `shared/scoring.mjs`. Server routes, SQLite schema, store, environment and encrypted backups are in `backend/src`. The React changes cover App, HomePage, MatchScorecard, LiveMatch, ScoringAdmin, AdminPage, Orders, KitRoom, JerseyViewer, jersey-print, the crest and sponsor components. Styles are in `live.css`, `operations.css` and `match-day.css`. The three local wordmarks live in `frontend/public/assets/partners`.

Under Sponsors use Organiser access or the admin Sponsors tab. Select a fictional demo, change the name and tier, upload approved artwork, set display order and visibility, then save. Active real artwork takes priority. Hiding or deleting entries does not seed them again.

From the application directory run `npm ci --include=dev`, `npm run build`, `npm test`, `npm run test:e2e` and `npm run db:check`. Playwright uses Chromium by default. Set `MPL_BROWSER=msedge` to use installed Edge. The test servers use disposable storage. For a local production preview set `NODE_ENV=production` and a private local key in `backend/.env`, run `npm start` and open [localhost:4000](http://localhost:4000). Keep an existing `.env` intact.
