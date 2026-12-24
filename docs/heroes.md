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
