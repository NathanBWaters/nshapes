# TrioEvo

Spot Sets of three cards, turn them into huge chains with the weapons and items you pick, and climb Summit Peak, alone or with up to 7 friends.

Built for iOS, Android and the web with Expo, React Native and Cloudflare Workers. One game: six floors with a Shop after each, 15 animal heroes, 38 weapons, 153 items, three difficulties, and endless floors after the top.

- **Play Free in Browser:** https://trioevo.com/
- **Official Guide & Primer:** https://trioevo.com/guide ([public/guide/index.html](./public/guide/index.html))
- **Community Discord:** https://discord.gg/JFkUmp54Sp
- **Contact:** nathan@trioevo.com

## Quick Start & Verification

```bash
npm install
npm run web                 # Start Expo web dev server
npm run build:web           # Export static web build
npm run verify:guardrails   # Typecheck, ESLint, icons, balance eras, store readiness, perf
npm run test:fast           # Run fast Jest test suite
npm test                    # Run full Jest test suite
npm run typecheck           # Run TypeScript check (tsc --noEmit)
npm run validate:icons      # Verify ICON_REGISTRY matches assets/icons SVG files
npm run lint                # Run ESLint
```

## Dev pages

Open `/dev` while developing. The most useful one is `/dev/lab`, which opens any moment of a climb: `?view=fight|shop|evo|victory|defeat|demo`. The rest are listed in [CLAUDE.md](./CLAUDE.md).

## Clips and playtesting

- **Guide & SEO Pages:** [public/guide/index.html](./public/guide/index.html) & [public/guide/styles.css](./public/guide/styles.css) (zero `/dojo` URLs; served on `https://trioevo.com/` via Cloudflare Workers with Static Assets)
- **Link picture (`1200×630`), what a chat shows for trioevo.com:** built from the game's own art at `/dev/link-card`; regenerate [public/link-card.jpg](./public/link-card.jpg) via `npm run store:link-card` (needs `npm run web`)
- **Clips:** `npm run pr:clip -- lab-set --slowmo-impact` captures any motion shot as a video.
- **10-Person Silent First-Timer Playtest Kit (Sakurai Ep. #246):** Protocol in [docs/playtest/silent-first-timer-protocol.md](./docs/playtest/silent-first-timer-protocol.md) · Printable sheet & triage scorecard in [docs/playtest/observation-sheet.md](./docs/playtest/observation-sheet.md)

## Fast-Iteration Git Policy

Nothing in this repository is live in production, so fast iteration takes priority. Whenever a task or fix is verified:

1. Increment the patch version in [package.json](./package.json) (`0.1.X` → `0.1.X+1`).
2. Commit the verified changes (include `(v0.1.Y)` in the commit subject).
3. Push to `origin/main` immediately—do not leave completed work uncommitted or wait to be asked to push.

## Documentation

- [AGENTS.md](./AGENTS.md) — Agent workflow & mandatory auto-commit/push rules
- [CLAUDE.md](./CLAUDE.md) — Architecture, game mechanics, testing, and rules
- [style_guide.md](./style_guide.md) — Visual design system and palette
- [docs/](./docs/) — heroes, sound, motion, balance, analytics, playtest kit, and the history of the old modes
