/** Co-Op battle ally attack particle shots. */
import { findCards, playSetCards } from '../shot-kit.mjs';

const settleCoopFight = async (page, h) => {
  await h.until('game-board');
  await h.until('coop-ally-avatar');
  await h.until('adventure-run-enemy');
  await h.advance(500);
  const cards = await findCards(page, true);
  if (cards) await playSetCards(h, cards, 90, 1100);
};

const fireAlly = (page, payload) => page.evaluate(p => window.__trioevoCoopTrigger?.(p), payload);

const coopShot = (id, view, about, payload, frames = 48, actions) => ({
  id, about, path: `/dev/summit?view=${view}&seed=4242`,
  ready: (p, h) => h.until('dev-coop-fight-preview'),
  prepare: settleCoopFight,
  trigger: p => fireAlly(p, payload),
  frames,
  ...(actions ? { actions } : {}),
});

export default {
  'coop-ally-hit': coopShot('coop-ally-hit', 'coop-fight', 'Co-Op 2P: Sly Fox ally lands a weapon-boosted match (+42 dmg); particles fly from ally avatar at top into foe with zero board distraction', {
    amount: 42, allyPlayerId: 'ally-fox', allyName: 'Fox', vfxSource: 'weapon:prismatic-ray',
  }),
  'coop-ally-rainbow': coopShot('coop-ally-rainbow', 'coop-fight', 'Co-Op 2P: Sly Fox ally lands a Rainbow match (+65 dmg); prism-rainbow particles arc from ally avatar to foe with zero MegaFlash, shake, or board explosions', {
    amount: 65, isRainbow: true, isBig: true, allyPlayerId: 'ally-fox', allyName: 'Fox',
  }),
  'coop-squad-volley': coopShot('coop-squad-volley', 'coop-fight-3p', 'Co-Op 3P squad: Fox (Blast Powder) then Penguin (Snowball Rainbow) fire corresponding particle streams from each ally avatar at top into foe',
    { amount: 34, allyPlayerId: 'ally-fox', allyName: 'Fox', vfxSource: 'weapon:blast-powder' }, 56,
    [{ at: 10, do: p => fireAlly(p, { amount: 55, isRainbow: true, allyPlayerId: 'ally-penguin', allyName: 'Penguin', vfxSource: 'weapon:snowball' }) }],
  ),
};
