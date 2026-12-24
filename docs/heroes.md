# Heroes: painted paper puppets

The 15 playable heroes are paintings, cut into paper pieces and brought to life in code. They share the look of the alien standees: watercolour, brown ink, white die-cut edge.

Try them at `/dev/rig-studio` (`?stage=1&char=panda&mode=emote&clip=panda_topple` plays one act).

## Where things are

| File | What it holds |
|---|---|
| `scripts/art/heroes/` | The art pipeline: `heroes.json` (each hero's look), `concepts.py` and `layers.py` (Nano Banana 3), `slice.mjs` (cuts, places, pins) |
| `scripts/art/heroes/source/` | The original paintings (WebP; `dwebp in.webp -o out.png` before slicing) |
| `assets/heroes/<hero>/` | The painted pieces, each with a `-rim` copy for the white paper edge |
| `src/heroes/heroKits.generated.ts` | Where each piece sits and where it is pinned. Written by `slice.mjs`; never edit by hand |
| `src/heroes/faces.ts` | Each hero's face, measured on the painting, and the 23 expressions |
| `src/heroes/PaperFace.tsx` | Draws the face live, so eyes can look, blink and change |
| `src/heroes/souls.ts` | **Personality in numbers**: tempo, bounce, sway, tail, blink, and one line of who they are |
| `src/heroes/acts.ts` | **Personality in actions**: what each hero does when left alone, and how they celebrate |
| `src/heroes/clips.ts` | `act()`, the way to write a performance, and the shared reactions |
| `src/heroes/engine.ts` | Turns all of that into one pose per frame |
| `src/heroes/PaperHero.tsx` | The puppet itself; the game uses it as `SkeletalRigRenderer` |
| `src/heroes/sockets.ts` | Where hats, glasses and the rest are worn on each painted body |
| `src/heroes/wardrobe.ts` | How everything that can be worn is put together: size, layers, what moves |

## Write a new act

```ts
act('panda_tum', 2000, 'pet_blush', [
  [240, 'easeInOut', { armL: -58, armR: 58, head: [0, 2, 0] }],      // at 240 ms: hands on belly
  [1160, 'easeInOut', { torso: [0, 0, 0, 1.1, 0.97], emo: 'heal_bliss', fx: 'heart_pop' }],
])
```

* Times are milliseconds. Bones are `[x, y, turn, width, height]`; leave off what stays put.
* `arms: 150` throws both arms up. A single left arm lifts with a plus, a right arm with a minus; the opposite sign folds it over the belly or face.
* `turn: 4` is one full spin of the paper card; its cardboard back shows on the way round.
* `emo` changes the face mid-act (it hides behind a blink). `yaw` turns the head, −1 to 1.
* Everything returns to rest by itself at the end.

Good acts have a small story: a plan, a surprise, a reaction. The tiger roars, then gets shy about it.

## How a frame is made

1. **Posture**: how the current emotion is carried.
2. **Life**: breath, sway, looking around, blinks.
3. **Performance**: the act, reaction or emote on top. When it starts, ends or is cut short, the old pose is carried into the new one, so nothing snaps.
4. **Follow-through**: ears, tail, hat, cape, scarf and arms trail behind on springs.

## Battery

* At rest a hero moves at 20 fps (15 when small); a performance runs at 60.
* Left alone, a hero performs less and less often. Any reaction or tap wakes them up again.
* `animate={false}` uses no animation hooks at all; `lightweight` only breathes. Use them for lists.
* Only a change of expression may cause a layout. `e2e/battery-budget.spec.ts` checks all of this.

## Add a hero

1. Add their look to `scripts/art/heroes/heroes.json`, then run `concepts.py`, `layers.py` and `slice.mjs`.
2. Measure the face on the painting and add it to `faces.ts`.
3. Give them a row in `souls.ts` and at least three acts in `acts.ts`.
4. Run `npx jest __tests__/paperHeroes.test.tsx`: it checks the kit, the face, the personality and the motion.

## The wardrobe

All 149 ordinary items are paintings too, each in three or four colours. The first colour is painted; the others are dyed from it, so light, shade and ink stay the same.

| File | What it holds |
|---|---|
| `scripts/art/heroes/wardrobe.json` | Each item's pieces and what they look like, in words |
| `scripts/art/heroes/wardrobe.py` | Paints them (Nano Banana 3), with a flat drawing of the item as the guide |
| `scripts/art/heroes/wardrobe.mjs` | Cuts, places and dyes them: `node scripts/art/heroes/wardrobe.mjs [items]` |
| `scripts/art/heroes/wardrobeFit.json` | Nudges by hand (`w`, `at`, `size`, `by`) for the few that do not land right |
| `scripts/art/heroes/source/wardrobe/` | `drawings/<item>-<piece>-<colour>.webp`, the guides, and `paint/`, the paintings |
| `src/rig/cosmetics/*.ts` | Name, slot, line of text and colours of each item. No drawing |

The guide does three jobs: it shows the painter the item, its box says where the piece sits (in hero units, on the Orange Tabby), and its colours say what turns into what in each dye. So a new colour needs a guide in that colour.

To repaint an item: change its words in `wardrobe.json`, run `wardrobe.py` for it, then `wardrobe.mjs`. Look at it on every hero (`/dev/living-items?only=royal_crown&cast=1&still=1`), in every colour (`&dye=1`), and as a store picture (`?slot=hat&thumbs=1`).

To make a piece move, give it a row in `LIFE` in `src/heroes/wardrobe.ts`. Pieces named `wing`, `rocket`, `tail`, `glass`, `lamp`, `strap` or `flame` are painted once and worn on both sides; `front` rides on the neck, `sleeve` on the arms, `back` behind the hero. Capture `wardrobe-hats` or `wardrobe-kit` and read the frames.

`__tests__/heroWardrobe.test.tsx` fails for an item without a painting, or a colour that looks like the first one.

## Living items

Twenty-four painted things to wear that have a life of their own: a fish that leaps out of its bowl, a teapot that blows its lid, a ferret that will not wake up. They idle by themselves, and join in when the hero does something. See them all at `/dev/living-items` (tap one to set it off; `?hero=panda`, `?only=teapot_hat,angry_goose`, `?thumbs=1`).

To add one:

1. Describe its pieces in `scripts/art/heroes/items.json`, paint them with `items.py`, set their widths in `itemSizes.json`, cut them with `items.mjs`.
2. Add a row to `LIVING` in `src/heroes/living.ts`: its slot, its layers from back to front, how each one idles (`sway`, `bob`, `swim`, `orbit`, `rise`, `fall`…) and what it does when it is kicked (`hop`, `flip`, `pop`, `grow`…). One joke per item, told by one moving piece.
3. Give it a name and one line in `src/rig/cosmetics/living.ts`. It is then in the Style Store. Put it in a look in `src/lab/looks.ts`, so that somebody can win it.
4. Capture `living-hats` or `living-kit` (add its id to the shot) and read the frames.

## Looks

Every hero has three looks, one per difficulty (`src/lab/looks.ts`, all of them at `/dev/looks`). Winning brings the look of that difficulty and the easier ones. Every style that is not free from the start is in exactly one look, and a test fails when one is left out or is in two. The first piece is the star of the look: only a win brings it. A climb that fell on floor 3 or higher brings home one of the other pieces, once per climb (`src/lab/souvenirs.ts`).

A good look is one joke the hero is in on (a pig with breakfast on its face), and its pieces sit in different places, so that "Wear it all" shows them all. Where two want the same place, the first one is worn.

## Coats and eyes

Every hero has three more coats, and anyone can have any of seven eye colours. Both are free, chosen in the Style Store and saved in the hero's loadout (`coat`, `iris`; left out when natural).

Coats are dyed, not painted again: `scripts/art/heroes/coats.json` lists `[from, to]` colours and `node scripts/art/heroes/coats.mjs dye <hero>` recolours the painted pieces, keeping their light, shade and ink. `coats.mjs palette <hero>` prints the colours to dye from, and `/dev/living-items?coats=1` shows every hero in every coat. List the white fur too (from and to the same), or it picks up colour from its neighbours.
