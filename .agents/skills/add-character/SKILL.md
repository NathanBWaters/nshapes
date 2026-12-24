---
name: add-character
description: >-
  Playbook for adding a new playable hero to TrioEvo, from idea to shipped CI:
  the roster, the passive, the signature item, the painted paper puppet, the
  voice, the balance bot and the checks. Use whenever adding, renaming or
  auditing a hero.
---

# Add a hero

A hero is one idea you can say in a sentence, a painting with a personality, and an item that makes you want to play them again.

**Art, face, personality and motion:** follow "Add a hero" in [docs/heroes.md](../../../docs/heroes.md) and [character-art-rig](../character-art-rig/SKILL.md). This page covers everything else.

## 1. The passive

- One passive per hero, one thing, easy to read on the first try. The rules for wording and payoff are in [weapon-craft](../weapon-craft/SKILL.md).
- It should ask the player to look for something on the board that no other hero looks for.
- A cost is good. Bookkeeping is not.

## 2. Where a hero lives

`CharacterName` comes from the roster, so typecheck finds most of these. The ones marked ⚠ fail silently.

| File | What to add |
|---|---|
| `src/utils/fighterRoster.ts` | The name in `CANONICAL_FIGHTER_LIST` and the short name. Old names go in `LEGACY_FIGHTER_NAME_MAP`. Types, save migration and the co-op name check all read from here |
| `src/utils/gameDefinitions.ts` | Name and icon |
| `src/lab/catalog.ts` | The row in `LAB_FIGHTER_PASSIVES`, and the signature item (`signatureOf`) in `LAB_RELICS` |
| `src/lab/engine.ts` | ⚠ What the passive does. All randomness goes through the run's own dice, or resumed and co-op climbs drift apart |
| `src/lab/signatures.ts` | ⚠ Whether they start open or locked, who opens them (`LAB_FRIEND_OF`) and their item (`LAB_SIGNATURE_ITEM`) |
| `src/lab/itemBullets.ts` | The short lines on the hero card |
| `src/lab/labDopamine.ts`, `src/fx/coopAllyVolley.ts` | How their hits look, here and on a friend's screen |
| `src/lab/balance/simBot.ts` | ⚠ How the bot plays them. Without this the balance numbers mean nothing |
| `src/rig/types.ts`, `src/rig/characters/` | Their id and rig profile |
| `src/components/fighters/fighterRegistry.tsx` | Size, weight class and idle rhythm |
| `src/audio/types.ts`, `defaults.ts`, `fighterVoices.ts` | A voice nobody else has, at or below 2400 Hz |

## 3. The signature item

Winning a summit as a hero opens a friend and that hero's item. It is Rare or Legendary, it feels like a new way to play that hero, and it lifts their clear rate by roughly 7 to 30 points on Challenging. `__tests__/labSignatures.test.ts` checks that every hero has one and that it fires.

## 4. Check it

```bash
npx jest --watchAll=false __tests__/labSignatures.test.ts __tests__/paperHeroes.test.tsx __tests__/fighters.test.tsx
npm run balance:summit-peak
npm run balance:era:record -- --summary "Add <hero>"
npm run verify:guardrails && npm run test:fast
npm run test:e2e:summit && npm run test:e2e:layout
npm run test:e2e:coop
```

Then look at them: `/dev/rig-studio?tab=bare_roster`, `/dev/living-items?only=royal_crown&cast=1&still=1`, and a real fight at `/dev/lab?view=fight&floor=4&fighter=<name>`.

The co-op worker checks names against the same roster, so deploy it together with the game.
