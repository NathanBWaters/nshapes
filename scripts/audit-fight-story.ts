#!/usr/bin/env npx tsx
/**
 * Does the fight tell its own story? (`npm run audit:story`)
 *
 * Gives every hero, weapon (plain, evolved A and B), union, item and deck card to a bot, plays real Sets with it, and asks:
 *   seat   how often it is seen above the big number when it worked
 *   said   what it says there (nothing said and nothing shown under the number = the player learns nothing)
 *   sound  which sounds it makes
 *   off    Sets whose reasons do not multiply up to the hit: one is missing
 *   hidden Sets where the same Set without it would have ended differently, and it was never shown
 *
 * Usage: npx tsx scripts/audit-fight-story.ts [--sets 240] [--only relic:glass-furnace] [--bad]
 */
import Module from 'module';

const mod = Module as unknown as { _load: (r: string, p: NodeModule | null, m: boolean) => unknown };
const load = mod._load;
mod._load = function patched(request, parent, isMain) {
  if (request === 'react-native') return { Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default }, AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) } };
  if (request === 'react-native-reanimated') return { Easing: { bezier: () => (t: number) => t, linear: (t: number) => t }, ReduceMotion: { Never: 'never', Always: 'always', System: 'system' } };
  if (request === 'react-native-mmkv') { class M { getString() { return undefined; } set() {} remove() {} delete() {} } return { createMMKV: () => new M(), MMKV: M }; }
  return load.call(this, request, parent, isMain);
};

const arg = (name: string): string | undefined => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const { auditStory, storySubjects } = await import('../src/lab/balance/storyAudit');
  const only = arg('only');
  const sets = Number(arg('sets') ?? 240);
  const bad = process.argv.includes('--bad');
  /** `--part 2/4`: every fourth one, so that four of these can run side by side. */
  const [part, of] = (arg('part') ?? '1/1').split('/').map(Number);
  const rows = storySubjects().filter(s => !only || s.id.includes(only)).filter((_, i) => i % of === part - 1).map(s => auditStory(s, sets));
  let shown = 0;
  for (const r of rows) {
    const problem = r.hidden > 0.05 || r.mute.length > 0 || r.seat === 0 || r.off > 0;
    if (bad && !problem) continue;
    shown += 1;
    console.log(`${problem ? '✗' : '✓'} ${r.id.padEnd(38)} seat ${(r.seat * 100).toFixed(0).padStart(3)}%  hidden ${(r.hidden * 100).toFixed(0).padStart(3)}%  sounds ${r.sounds.join(',') || '-'}`);
    if (r.said.length) console.log(`     says: ${r.said.join(' | ')}`);
    if (r.off > 0) console.log(`     OFF in ${(r.off * 100).toFixed(0)}%: ${r.examples.join(' || ')}`);
    if (r.mute.length) console.log(`     MUTE: ${r.mute.join(' | ')}`);
  }
  console.log(`\n${shown} shown of ${rows.length}. Never seated: ${rows.filter(r => r.seat === 0).length}. Hidden in >5% of Sets: ${rows.filter(r => r.hidden > 0.05).length}. With mute steps: ${rows.filter(r => r.mute.length).length}. Parts that do not add up: ${rows.filter(r => r.off > 0).length}. Most seats: ${Math.max(...rows.map(r => r.seats))}.`);
}
void main();
