import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type {
  ItemFeedbackEntry,
  ListItemFeedbackResponse,
  ListMyFeedbackResponse,
} from '../../../src/feedback/protocol';
import type { SocialProfileWithToken } from '../../../src/social/protocol';

const TEST_ADMIN_KEY = 'test-feedback-admin-key';

async function createProfile(displayName: string, fighter = 'Orange Tabby'): Promise<SocialProfileWithToken> {
  const res = await SELF.fetch('https://social.test/social/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, fighter }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { profile: SocialProfileWithToken };
  return data.profile;
}

describe('SocialHub Worker — Item Feedback (Weapons, Evolutions, Passives & Fighters)', () => {
  it('supports zero-login playerCode and bearer-authenticated feedback, upserts, aggregates, admin resolve, and re-opening', async () => {
    const nathan = await createProfile('Nathan', 'Sly Fox');

    // 1. Authenticated submit on an evolution with fight context
    const createRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId: 'mending-charm:sanctuary-pulse',
        targetName: 'Sanctuary Pulse',
        parentId: 'mending-charm',
        authorName: 'Nathan',
        verdict: 'needs_work',
        tags: ['hard_to_trigger', 'awesome_tradeoff'],
        note: 'Love the full-heart risk, make Parry window feel snappier.',
        copySnapshot: 'Parrying at full hearts costs 1 heart, adds 3 cards...',
        appVersion: '0.1.275',
        balanceEra: 'E39',
        fightContext: {
          mode: 'spire',
          floor: 7,
          act: 2,
          ascension: 5,
          fighter: 'Sly Fox',
          equippedWeapons: ['mending-charm', 'blast-powder'],
          damageDealt: 1420,
        },
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { entry: ItemFeedbackEntry; created: boolean };
    expect(created.created).toBe(true);
    expect(created.entry.verdict).toBe('needs_work');
    expect(created.entry.status).toBe('open');
    expect(created.entry.fightContext?.floor).toBe(7);

    // 2. Anonymous playerCode submit on the same evolution (zero login!)
    const anonRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId: 'mending-charm:sanctuary-pulse',
        targetName: 'Sanctuary Pulse',
        parentId: 'mending-charm',
        playerCode: 'MOM-70',
        authorName: 'Mom',
        verdict: 'love',
        tags: ['clear_first_read', 'great_fantasy'],
        note: 'Super clear!',
        appVersion: '0.1.275',
        balanceEra: 'E39',
      }),
    });
    expect(anonRes.status).toBe(201);

    // 3. Query global list + aggregates
    const listRes = await SELF.fetch('https://social.test/feedback?targetType=evolution&status=open');
    expect(listRes.status).toBe(200);
    const list = (await listRes.json()) as ListItemFeedbackResponse;
    expect(list.totalCount).toBe(2);
    expect(list.aggregates).toHaveLength(1);
    expect(list.aggregates[0].love).toBe(1);
    expect(list.aggregates[0].needsWork).toBe(1);

    // 4. Filter by author
    const nathanOnly = (await (
      await SELF.fetch('https://social.test/feedback?author=nathan')
    ).json()) as ListItemFeedbackResponse;
    expect(nathanOnly.entries).toHaveLength(1);
    expect(nathanOnly.entries[0].authorName).toBe('Nathan');

    // 5. Unauthorized PATCH is rejected
    const badPatch = await SELF.fetch(`https://social.test/feedback/${created.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': 'wrong' },
      body: JSON.stringify({ status: 'addressed', agentReply: 'Nope' }),
    });
    expect(badPatch.status).toBe(401);

    // 6. Authorized PATCH marks addressed with reply + version AND records Round 1 in Change Ledger
    const okPatch = await SELF.fetch(`https://social.test/feedback/${created.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'addressed',
        agentReply: 'Widened Parry forgiveness window and boosted Set gain to x1.45.',
        resolvedInVersion: '0.1.276',
      }),
    });
    expect(okPatch.status).toBe(200);
    const patched = (await okPatch.json()) as { entry: ItemFeedbackEntry };
    expect(patched.entry.status).toBe('addressed');
    expect(patched.entry.resolvedInVersion).toBe('0.1.276');
    expect(patched.entry.history).toHaveLength(1);
    expect(patched.entry.history?.[0].round).toBe(1);
    expect(patched.entry.history?.[0].note).toContain('full-heart risk');
    expect(patched.entry.history?.[0].agentReply).toContain('Parry');

    // 7. GET /feedback/mine shows the addressed update & ledger back on Nathan's phone
    const mineRes = await SELF.fetch('https://social.test/feedback/mine', {
      headers: { Authorization: `Bearer ${nathan.token}` },
    });
    expect(mineRes.status).toBe(200);
    const mine = (await mineRes.json()) as ListMyFeedbackResponse;
    expect(mine.entries).toHaveLength(1);
    expect(mine.entries[0].status).toBe('addressed');
    expect(mine.entries[0].agentReply).toContain('Parry');
    expect(mine.entries[0].history).toHaveLength(1);

    // 8. Nathan submits fresh Round 2 follow-up notes on the updated evolution -> preserves Round 1 in ledger!
    const reReview = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'evolution',
        targetId: 'mending-charm:sanctuary-pulse',
        verdict: 'love',
        tags: ['clear_first_read', 'awesome_tradeoff'],
        note: 'Feels awesome now!',
        appVersion: '0.1.276',
      }),
    });
    expect(reReview.status).toBe(200);
    const reData = (await reReview.json()) as { entry: ItemFeedbackEntry; created: boolean };
    expect(reData.created).toBe(false);
    expect(reData.entry.id).toBe(created.entry.id);
    expect(reData.entry.verdict).toBe('love');
    expect(reData.entry.status).toBe('open');
    expect(reData.entry.agentReply).toBeUndefined();
    expect(reData.entry.history).toHaveLength(1);
    expect(reData.entry.history?.[0].verdict).toBe('needs_work');
    expect(reData.entry.history?.[0].resolvedInVersion).toBe('0.1.276');

    // 8b. Resolving Round 2 appends Round 2 to the ledger (total 2 rounds) and re-patching is idempotent
    const patch2 = await SELF.fetch(`https://social.test/feedback/${created.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'addressed',
        agentReply: 'Locked in final tuning & logged in Learned Taste Log.',
        resolvedInVersion: '0.1.277',
      }),
    });
    expect(patch2.status).toBe(200);
    const patched2 = (await patch2.json()) as { entry: ItemFeedbackEntry };
    expect(patched2.entry.history).toHaveLength(2);
    expect(patched2.entry.history?.[1].round).toBe(2);
    expect(patched2.entry.history?.[1].note).toBe('Feels awesome now!');

    const patch2Again = await SELF.fetch(`https://social.test/feedback/${created.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'addressed',
        agentReply: 'Locked in final tuning & logged in Learned Taste Log (verified).',
        resolvedInVersion: '0.1.277',
      }),
    });
    expect(patch2Again.status).toBe(200);
    const patched2Again = (await patch2Again.json()) as { entry: ItemFeedbackEntry };
    expect(patched2Again.entry.history).toHaveLength(2);
    expect(patched2Again.entry.history?.[1].agentReply).toContain('(verified)');

    // 9. DELETE removes caller's own review cleanly
    const delRes = await SELF.fetch(
      `https://social.test/feedback/evolution/${encodeURIComponent('mending-charm:sanctuary-pulse')}?playerCode=MOM-70`,
      { method: 'DELETE' },
    );
    expect(delRes.status).toBe(200);
    expect(((await delRes.json()) as { removed: boolean }).removed).toBe(true);

    const momMine = (await (
      await SELF.fetch('https://social.test/feedback/mine?playerCode=MOM-70')
    ).json()) as ListMyFeedbackResponse;
    expect(momMine.entries).toHaveLength(0);
  });

  it('stores, filters, aggregates, and resolves weapon_fx and board_fx visual feedback with VFX tags and Change Ledger', async () => {
    const nathan = await createProfile('NathanVFX', 'Sly Fox');

    // 1. Submit Weapon FX visualization feedback with VFX-specific quick tags
    const weaponFxRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'weapon_fx',
        targetId: 'ice-block',
        targetName: 'Ice Block',
        parentId: 'ice-block',
        authorName: 'Nathan',
        verdict: 'needs_work',
        tags: ['fx_too_subtle', 'fx_weak_card_break', 'fx_great_particles'],
        note: 'Make the frost shatter cracks bigger and add punchier crystalline flash on break.',
        copySnapshot: 'Ice Block (Control) | Break: frost-shatter | Sig: frost-nova | Tether: beam',
        appVersion: '0.1.293',
        balanceEra: 'E44',
      }),
    });
    expect(weaponFxRes.status).toBe(201);
    const createdWeaponFx = (await weaponFxRes.json()) as { entry: ItemFeedbackEntry; created: boolean };
    expect(createdWeaponFx.created).toBe(true);
    expect(createdWeaponFx.entry.targetType).toBe('weapon_fx');
    expect(createdWeaponFx.entry.tags).toEqual(['fx_too_subtle', 'fx_weak_card_break', 'fx_great_particles']);

    // 2. Submit Board FX visualization feedback independently
    const boardFxRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'board_fx',
        targetId: 'hyper-cascade',
        targetName: 'Hyper-Cascade (8-Weapon Chain)',
        authorName: 'Nathan',
        verdict: 'love',
        tags: ['fx_hype_juice', 'fx_super_readable'],
        note: 'This cascade looks incredible on Twitch!',
        copySnapshot: 'Core Cascades: Hyper-Cascade | Break: prism-vaporise | Sig: prism-beam',
        appVersion: '0.1.293',
        balanceEra: 'E44',
      }),
    });
    expect(boardFxRes.status).toBe(201);

    // 3. Filter strictly by targetType=weapon_fx and targetType=board_fx
    const weaponFxList = (await (
      await SELF.fetch('https://social.test/feedback?targetType=weapon_fx&status=open')
    ).json()) as ListItemFeedbackResponse;
    expect(weaponFxList.entries).toHaveLength(1);
    expect(weaponFxList.entries[0].targetId).toBe('ice-block');
    expect(weaponFxList.aggregates[0].needsWork).toBe(1);
    expect(weaponFxList.aggregates[0].topTags).toContain('fx_weak_card_break');

    const boardFxList = (await (
      await SELF.fetch('https://social.test/feedback?targetType=board_fx&status=open')
    ).json()) as ListItemFeedbackResponse;
    expect(boardFxList.entries).toHaveLength(1);
    expect(boardFxList.entries[0].targetId).toBe('hyper-cascade');
    expect(boardFxList.aggregates[0].love).toBe(1);

    // 4. Resolve Weapon FX via admin PATCH -> writes permanent Change Ledger round
    const resolveRes = await SELF.fetch(`https://social.test/feedback/${createdWeaponFx.entry.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Key': TEST_ADMIN_KEY },
      body: JSON.stringify({
        status: 'addressed',
        agentReply: 'Increased frost-shatter fracture lines 1.4x and boosted crystalline flash contrast.',
        resolvedInVersion: '0.1.294',
      }),
    });
    expect(resolveRes.status).toBe(200);
    const resolved = (await resolveRes.json()) as { entry: ItemFeedbackEntry };
    expect(resolved.entry.status).toBe('addressed');
    expect(resolved.entry.history).toHaveLength(1);
    expect(resolved.entry.history?.[0].agentReply).toContain('frost-shatter');

    // 5. Submit Weapon SFX and Board SFX with explicit Song Context tracking!
    const weaponSfxRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'weapon_sfx',
        targetId: 'blast-powder',
        targetName: 'Blast Powder',
        parentId: 'blast-powder',
        authorName: 'Nathan',
        verdict: 'needs_work',
        tags: ['sfx_too_quiet', 'sfx_clashes_music'],
        note: 'Brass sting gets buried under the fuzz bass in Velvet Guillotine.',
        copySnapshot: 'Blast Powder SFX (Damage) | Voice: Brass (oct 2, role: heavy) | Drum: timpani',
        appVersion: '0.1.294',
        balanceEra: 'E44',
        fightContext: {
          songId: 'velvet-guillotine',
          songTitle: 'Velvet Guillotine',
          musicPlaying: true,
          sfxMode: 'Full Proc (Cue + Sting)',
        },
      }),
    });
    expect(weaponSfxRes.status).toBe(201);
    const createdSfx = (await weaponSfxRes.json()) as { entry: ItemFeedbackEntry; created: boolean };
    expect(createdSfx.entry.targetType).toBe('weapon_sfx');
    expect(createdSfx.entry.tags).toEqual(['sfx_too_quiet', 'sfx_clashes_music']);
    expect(createdSfx.entry.fightContext?.songId).toBe('velvet-guillotine');
    expect(createdSfx.entry.fightContext?.songTitle).toBe('Velvet Guillotine');
    expect(createdSfx.entry.fightContext?.musicPlaying).toBe(true);
    expect(createdSfx.entry.fightContext?.sfxMode).toBe('Full Proc (Cue + Sting)');

    const boardSfxRes = await SELF.fetch('https://social.test/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${nathan.token}`,
      },
      body: JSON.stringify({
        targetType: 'board_sfx',
        targetId: 'perfect_parry',
        targetName: 'Perfect Parry Stagger',
        authorName: 'Nathan',
        verdict: 'love',
        tags: ['sfx_fits_song', 'sfx_great_punch'],
        note: 'Sounds electric over Redline Interceptor!',
        copySnapshot: 'Payouts & Parries SFX: Perfect Parry Stagger | Cue: perfectParry',
        appVersion: '0.1.294',
        balanceEra: 'E44',
        fightContext: {
          songId: 'redline-interceptor',
          songTitle: 'Redline Interceptor',
          musicPlaying: true,
          sfxMode: 'Full Proc (Cue + Sting)',
        },
      }),
    });
    expect(boardSfxRes.status).toBe(201);

    const sfxList = (await (
      await SELF.fetch('https://social.test/feedback?targetType=weapon_sfx&status=open')
    ).json()) as ListItemFeedbackResponse;
    expect(sfxList.entries).toHaveLength(1);
    expect(sfxList.entries[0].fightContext?.songTitle).toBe('Velvet Guillotine');
  });
});
