# The 15-second trailer

It opens on a live board. No logo, no fade, no story: whoever is watching understands "spot three cards, big things happen" in the first three seconds.

| Time | Shot | What you see |
|---|---|---|
| 0:00 – 0:03 | `lab-set` | Three cards are tapped, fly at the foe, and every weapon hops in turn while the number climbs |
| 0:03 – 0:05.5 | `lab-chest-reveal` | A treasure chest drops onto the board, shudders and bursts |
| 0:05.5 – 0:08.5 | `lab-finisher` | The blow that beats a foe, in slow motion, torn cards sailing past |
| 0:08.5 – 0:11.5 | `lab-win-prizes` | The top: a new style, a new hero, a new item |
| 0:11.5 – 0:15 | `public/og-hero.png` | The title card: **Play free in your browser · trioevo.com** |

## Make it

Needs `ffmpeg` and a running web build (`npm run web`).

```bash
for s in lab-set lab-chest-reveal lab-finisher lab-win-prizes; do npm run pr:clip -- $s --label trailer --slowmo-impact; done
node scripts/pr/build-trailer.mjs --dry-run
node scripts/pr/build-trailer.mjs --label trailer
```

It writes `public/media/gameplay-trailer-15s.mp4` (720×1280) and a muted loop, `gameplay-loop.webm`. `--aspect square` makes 1080×1080 for feeds.

## Before it goes out

- [ ] The first frame is moving gameplay.
- [ ] Shapes and colors are easy to tell apart on a small phone at half brightness.
- [ ] It makes sense with the sound off, and sounds clean on a phone speaker.
- [ ] The end card stays up for three seconds.
