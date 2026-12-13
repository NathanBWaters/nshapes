/** Reproducible PR & "Combo of the Day" showcase shots (`npm run pr:clip -- <shot> --slowmo-impact`). */
import { findCards, pickTwoCards, waitDirectFight } from '../shot-kit.mjs';

const triggerDebugControls = async (h, ids) => {
  await h.go('debug-drawer-toggle');
  await h.until('debug-drawer-panel');
  for (const id of ids) { await h.go(id); await h.advance(160); }
  await h.go('debug-drawer-toggle');
  await h.advance(240);
};

const buildPrShot = ({ id, about, path, debugControls = [], matchKind = 'any', frames = 180, actions }) => {
  let third = null;
  return {
    id, about, path,
    ready: (p, h) => h.until('run-foe-hp'),
    prepare: async (p, h) => {
      await waitDirectFight(h, 2800);
      if (debugControls.length) {
        await triggerDebugControls(h, debugControls);
        if (await h.present('evolution-cutin')) { await h.advance(300); await p.mouse.click(195, 300); await h.advance(250); }
      }
      const cards = (await findCards(p, matchKind)) ?? (await findCards(p, true));
      if (!cards) throw new Error(`No matching Set (${matchKind}) available for ${id}`);
      third = await pickTwoCards(h, cards, 220);
    },
    trigger: (p, h) => h.tap(third),
    frames,
    ...(actions ? { actions } : {}),
  };
};

export default {
  'pr:cascade': buildPrShot({
    id: 'pr:cascade',
    about: 'PR Showcase — Cluster Charge Evolution Cascade: Orange Tabby fires evolved Blast Powder + Flint Spark + Prismatic Ray + Echo Stone on 2-4',
    path: '/dev/adventure?save=maxed&level=2-4&fighter=Orange+Tabby&weapons=blast-powder,flint-spark,prismatic-ray,echo-stone&seed=4242&intro=false',
    debugControls: ['debug-trigger-evo'], matchKind: 'any', frames: 192,
  }),
  'pr:parry': buildPrShot({
    id: 'pr:parry',
    about: 'PR Showcase — Perfect Orange Counter-Parry: Crimson Ambush golden window shattered by an All-Orange Trio on 2-4',
    path: '/dev/adventure?save=maxed&level=2-4&fighter=Sly+Fox&weapons=blast-powder,war-drum,prismatic-ray&seed=4242&intro=false',
    debugControls: ['debug-parry-perfect'], matchKind: 'orange', frames: 168,
  }),
  'pr:rainbow': buildPrShot({
    id: 'pr:rainbow',
    about: 'PR Showcase — Rainbow Nova Sweep: Emperor Penguin lands an all-different Rainbow Set with Rainbow Charm + Blast Powder on 2-9',
    path: '/dev/adventure?save=maxed&level=2-9&fighter=Emperor+Penguin&weapons=rainbow-charm,blast-powder,prismatic-ray,chaos-shard&seed=4242&intro=false',
    matchKind: 'rainbow', frames: 180,
  }),
  'pr:boss-ko': buildPrShot({
    id: 'pr:boss-ko',
    about: 'PR Showcase — Boss Kill-Cam Knockout: Iron Shell (1-10) shattered in Clair-Obscur slow-mo finisher',
    path: '/dev/adventure?save=maxed&level=1-10&fighter=Orange+Tabby&weapons=blast-powder,prismatic-ray,echo-stone,war-drum&seed=4242&intro=false',
    debugControls: ['debug-foe-hp-1'], matchKind: 'any', frames: 210,
  }),
};
