# SPEC: Field Day demo film (draft 1)

- **Format:** 1920×1080 at 30 fps, **120 s** long (hard cap 180 s). Built as HyperFrames HTML compositions, like the Glowline film.
- **Look:** the website's world, as a calm illustrated forecast.
  - Ground beige `#F3EBDF`, paper `#FBF6EE`, ink `#1F2A1F`, muted `#66695C`.
  - Hill green `#3E6B34`, sky `#8FB3C9`, sun `#FFC23D`. Agent colours: Chair `#3C7EA6`, Analyst `#3E6B34`, Examiner `#C4472F`.
  - Assets: `public/brand/hero-hills.webp` (painted hills, transparent sky), SVG clouds from `components/site/transitions.tsx`.
- **Type:** Big Shoulders Display (titles, uppercase, 800, 120 px) and Figtree (body 40 px, labels 28 px). No text under 28 px, at most 6 words a line.
- **Graphics:** a forecast card, storm clouds, a three-node agent flow, a closing review loop, a budget bar that splits into lines, dimension lines with end ticks, chapter strip "01 Brief · 02 Plan · 03 Review · 04 Signed off".
- **Footage:** screen recordings of the deployed app (see `SHOTLIST.md`) in a 760×860 frame with a 6 px corner radius and crop marks; the frame sits right (x 1000) or left (x 160) and alternates by chapter.
- **Motion:**
  - Words blur in (6 px → 0, 0.2 s, 80 ms apart); the wordmark builds letter by letter.
  - Frames reveal with an inset clip in 0.7 s, `expo.out`.
  - The sun is the carry-over element: it rises in the reveal, becomes the status dot in chapter 01, and returns as the forecast icon in the payoff.
  - Landed titles hold still.
- **Transitions:** clouds wipe between chapters (a cloud crosses the frame and reveals the next one); the payoff opens with the forecast card flipping.
- **BANNED:** dark backgrounds, neon or glow, purple/blue gradients, glass cards, three cards in a row, a docked corner logo, floating loops on titles, fake UI (all app shots are real).

| # | Scene | Time | Footage |
|---|---|---|---|
| 1 | Hook: forecast card | 0–6 | none |
| 2 | Tension: three storm clouds | 6–16 | none |
| 3 | Reveal: sunrise + wordmark | 16–26 | landing hero (2 s, slowed) |
| 4 | 01 Brief | 26–40 | form: click "Birthday party", edit notes |
| 5 | 02 Chair plans | 40–54 | agent room: brief + 3 steps |
| 6 | 03 Examiner pushes back | 54–76 | flagged → sent back → fixed (×1.5) |
| 7 | 04 Signed off | 76–94 | results tabs: schedule, budget, checklist, review log |
| 8 | Payoff: "Forecast: clear" | 94–104 | none (numbers count up) |
| 9 | Use it | 104–112 | Add to calendar, print preview, copy |
| 10 | End card | 112–120 | none |

**Music:** one calm acoustic bed that lifts at the reveal (16 s) and lands at the payoff (94 s), normalised to −16 LUFS. Whooshes only when a cloud wipes; a soft pop when each number lands.
