# MPL visual system

## Stadium Noir

Stadium Noir is the permanent public design. The navigation crest stays still. The hero uses the same transparent artwork on a rotating, bevelled gold rim. A separate text layer follows the bat in the existing stadium scene. The two earlier studies remain here as visual references.

| Theme | Design | Desktop | Phone |
| --- | --- | --- | --- |
| Stadium Noir | The gold crest sits beside the league name. Floodlights, a bat and a red ball frame the match links. | [1440 px](docs/previews/stadium-noir.jpg) | [390 px](docs/previews/stadium-noir-mobile.jpg) |
| Midnight Club | Navy and copper with a raised crest on the right and teal registration controls. | [1440 px](docs/previews/midnight-club.jpg) | [390 px](docs/previews/midnight-club-mobile.jpg) |
| Ivory Pavilion | A light match programme with burgundy type and a separate stadium photograph. | [1440 px](docs/previews/ivory-pavilion.jpg) | [390 px](docs/previews/ivory-pavilion-mobile.jpg) |

The screenshots use the current local league data. The first home section prioritises a live match, then the next scheduled fixture, then the latest result. Each crest links to the corresponding squad.

## Styling

Keep the palette and shared layout in `frontend/src/pavilion.css`. The entry stylesheet `frontend/src/reference-design.css` imports earlier page rules into the `components` cascade layer. Shared controls and the homepage use the same unlayered theme variables.

| Role | Token | Stadium Noir | Midnight Club | Ivory Pavilion |
| --- | --- | --- | --- | --- |
| Background | `--background-primary` | #111214 | #0C1927 | #F3EFE6 |
| Surface | `--surface-primary` | #1A1B1E | #142639 | #FAF8F3 |
| Primary text | `--text-primary` | #F5F1E9 | #F3F1E9 | #2D2020 |
| Secondary text | `--text-secondary` | #B9B8B7 | #B1C3D2 | #665A52 |
| Highlight | `--brass` | #EBC98B | #F2B98A | #812439 |
| Registration | `--red` | #981F30 | #245B59 | #812439 |

- Use `--lift` for raised actions and crest holders, `--well` for recessed controls and `--soft` for grouped content. Keep light on the upper left. Borders and visible focus outlines keep the controls legible without shadows.
- Keep display type in the Baskerville or Georgia family and use a system sans serif with tabular numerals for scores and controls. The interface makes no remote font request.
- On the Sponsors page, alternate the turning MPL crest and the next sponsor every two seconds, even for a single partner. The homepage strip advances directly between sponsors every four seconds. Reduced motion starts on a paused sponsor. Support pause, arrow keys and swipes. Only visible partners with artwork appear. Without them, the band keeps its height and announces that partners are pending.
- Load the 3D jersey automatically on the jersey route. Show only the model, its camera tools and the team, player name and number controls. Check automatic back view and print reset on both screen sizes. Each tournament format has an independent team row and a filtered directory link. Teams with both formats appear in both rows.

## Match days

- `frontend/src/match-day.css` extends the same tokens to the crest, bat lettering, gallery, sponsor editor and scorecards.
- Test phone menu links with touch in WebKit and Chromium.
- The desktop reference fixes the hero height at 504 px at 1440 px wide. The 390 px layout stacks the crest and name. Its stadium crop keeps the branded bat to the right of the crest.
- `RotatingMPLLogo.jsx` reserves the original 640 × 619 aspect ratio and renders the PNG first. `CrestCanvas.jsx` builds the edge geometry in memory. The vertical turn takes 12 seconds and stops offscreen, in a background tab or on request. Visitors can drag the artwork.
- The scorecard route uses the recorded sequence, including repeated appearances by the same team. Only the chosen innings is visible on screen. Printing includes every innings.
- Run the browser checks described in [README.md](README.md) after a layout change. Keep the six reference images unchanged.
