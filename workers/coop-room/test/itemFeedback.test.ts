import { describe, expect, it } from 'vitest';
import type { ListItemFeedbackResponse, ListMyFeedbackResponse } from '../../../src/feedback/protocol';
import { TEST_ADMIN_KEY, createProfile, execSocialSql, patchFeedback, socialFetch, socialJson, submitFeedback } from './testHarness';

describe('SocialHub Worker — Item Feedback (Weapons, Evolutions, Passives & Fighters)', () => {
  it('requires Bearer auth for feedback mutations, requires X-Admin-Key for GET /feedback, and blocks playerCode hijacking (#14)', async () => {
    const nathan = await createProfile('Nathan', 'Sly Fox');
    const mom = await createProfile('Mom', 'Corgi');
    const attacker = await createProfile('Attacker', 'Panda');
    const targetId = 'mending-charm:sanctuary-pulse';
    const baseEvo = { targetType: 'evolution', targetId, targetName: 'Sanctuary Pulse', parentId: 'mending-charm', appVersion: '0.1.275', balanceEra: 'E39' };

    // #14: Unauthenticated playerCode-only submissions, listing, and deletes are rejected with 401
    expect((await socialFetch('/feedback', {
      method: 'POST',
      body: { ...baseEvo, playerCode: 'MOM-70', authorName: 'Mom', verdict: 'love', tags: ['clear_first_read'], note: 'Unauth attempt' },
    })).status).toBe(401);
    expect((await socialFetch('/feedback/mine?playerCode=MOM-70')).status).toBe(401);
    expect((await socialFetch(`/feedback/evolution/${encodeURIComponent(targetId)}?playerCode=MOM-70`, { method: 'DELETE' })).status).toBe(401);
    expect((await socialFetch('/feedback?targetType=evolution&status=open')).status).toBe(401);
    expect((await socialFetch('/feedback?targetType=evolution&status=open', { adminKey: 'wrong-key' })).status).toBe(401);

    // Seed a legacy code:VICTIM row to verify an authenticated attacker passing victim's playerCode CANNOT adopt, read, or delete it
    await execSocialSql(
      'global-v1',
      `INSERT INTO item_feedback (id, target_type, target_id, target_name, parent_id, player_id, player_code, author_name, verdict, tags_json, note, copy_snapshot, app_version, balance_era, status, created_at, updated_at) VALUES ('fb_legacy_victim', 'evolution', ?, 'Sanctuary Pulse', 'mending-charm', 'code:VICTIM-1', 'VICTIM-1', 'Victim', 'love', '[]', 'Private victim note', '', '0.1.200', 'E39', 'open', 1700000000000, 1700000000000)`,
      targetId,
    );
    const attackerMine = await socialJson<ListMyFeedbackResponse>('/feedback/mine?playerCode=VICTIM-1', { token: attacker.token, status: 200 });
    expect(attackerMine.entries).toHaveLength(0);
    const attackerDel = await socialJson<{ removed: boolean }>(`/feedback/evolution/${encodeURIComponent(targetId)}?playerCode=VICTIM-1`, {
      method: 'DELETE', token: attacker.token, status: 200,
    });
    expect(attackerDel.removed).toBe(false);
    // Clean up legacy victim row so counts below stay exact
    await execSocialSql('global-v1', `DELETE FROM item_feedback WHERE id = 'fb_legacy_victim'`);

    const created = await submitFeedback({
      ...baseEvo, authorName: 'Nathan', verdict: 'needs_work', tags: ['hard_to_trigger', 'awesome_tradeoff'],
      note: 'Love the full-heart risk, make Parry window feel snappier.',
      copySnapshot: 'Parrying at full hearts costs 1 heart, adds 3 cards...',
      fightContext: { mode: 'spire', floor: 7, act: 2, ascension: 5, fighter: 'Sly Fox', equippedWeapons: ['mending-charm', 'blast-powder'], damageDealt: 1420 },
    }, { token: nathan.token });
    expect(created.created).toBe(true);
    expect(created.entry.verdict).toBe('needs_work');
    expect(created.entry.status).toBe('open');
    expect(created.entry.fightContext?.floor).toBe(7);

    await submitFeedback({
      ...baseEvo, authorName: 'Mom', verdict: 'love', tags: ['clear_first_read', 'great_fantasy'], note: 'Super clear!',
    }, { token: mom.token });

    const list = await socialJson<ListItemFeedbackResponse>('/feedback?targetType=evolution&status=open', {
      adminKey: TEST_ADMIN_KEY, status: 200,
    });
    expect(list.totalCount).toBe(2);
    expect(list.aggregates).toHaveLength(1);
    expect(list.aggregates[0].love).toBe(1);
    expect(list.aggregates[0].needsWork).toBe(1);
    const nathanOnly = await socialJson<ListItemFeedbackResponse>('/feedback?author=nathan', { adminKey: TEST_ADMIN_KEY, status: 200 });
    expect(nathanOnly.entries).toHaveLength(1);
    expect(nathanOnly.entries[0].authorName).toBe('Nathan');

    expect((await socialFetch(`/feedback/${created.entry.id}`, { method: 'PATCH', adminKey: 'wrong', body: { status: 'addressed', agentReply: 'Nope' } })).status).toBe(401);
    const patched = await patchFeedback(created.entry.id, {
      status: 'addressed', agentReply: 'Widened Parry forgiveness window and boosted Set gain to x1.45.', resolvedInVersion: '0.1.276',
    });
    expect(patched.entry.status).toBe('addressed');
    expect(patched.entry.resolvedInVersion).toBe('0.1.276');
    expect(patched.entry.history).toHaveLength(1);
    expect(patched.entry.history?.[0].round).toBe(1);
    expect(patched.entry.history?.[0].note).toContain('full-heart risk');
    expect(patched.entry.history?.[0].agentReply).toContain('Parry');

    const mine = await socialJson<ListMyFeedbackResponse>('/feedback/mine', { token: nathan.token, status: 200 });
    expect(mine.entries).toHaveLength(1);
    expect(mine.entries[0].status).toBe('addressed');
    expect(mine.entries[0].agentReply).toContain('Parry');
    expect(mine.entries[0].history).toHaveLength(1);

    const reData = await submitFeedback({
      targetType: 'evolution', targetId, verdict: 'love', tags: ['clear_first_read', 'awesome_tradeoff'], note: 'Feels awesome now!', appVersion: '0.1.276',
    }, { token: nathan.token, status: 200 });
    expect(reData.created).toBe(false);
    expect(reData.entry.id).toBe(created.entry.id);
    expect(reData.entry.verdict).toBe('love');
    expect(reData.entry.status).toBe('open');
    expect(reData.entry.agentReply).toBeUndefined();
    expect(reData.entry.history).toHaveLength(1);
    expect(reData.entry.history?.[0].verdict).toBe('needs_work');
    expect(reData.entry.history?.[0].resolvedInVersion).toBe('0.1.276');

    const patched2 = await patchFeedback(created.entry.id, {
      status: 'addressed', agentReply: 'Locked in final tuning & logged in Learned Taste Log.', resolvedInVersion: '0.1.277',
    });
    expect(patched2.entry.history).toHaveLength(2);
    expect(patched2.entry.history?.[1].round).toBe(2);
    expect(patched2.entry.history?.[1].note).toBe('Feels awesome now!');
    const patched2Again = await patchFeedback(created.entry.id, {
      status: 'addressed', agentReply: 'Locked in final tuning & logged in Learned Taste Log (verified).', resolvedInVersion: '0.1.277',
    });
    expect(patched2Again.entry.history).toHaveLength(2);
    expect(patched2Again.entry.history?.[1].agentReply).toContain('(verified)');

    const del = await socialJson<{ removed: boolean }>(`/feedback/evolution/${encodeURIComponent(targetId)}`, {
      method: 'DELETE', token: mom.token, status: 200,
    });
    expect(del.removed).toBe(true);
    expect((await socialJson<ListMyFeedbackResponse>('/feedback/mine', { token: mom.token })).entries).toHaveLength(0);
  });

  it('stores, filters, aggregates, and resolves weapon_fx and board_fx visual feedback with VFX tags and Change Ledger', async () => {
    const nathan = await createProfile('NathanVFX', 'Sly Fox');
    const fxBase = { authorName: 'Nathan', appVersion: '0.1.293', balanceEra: 'E44' };
    const sfxBase = { authorName: 'Nathan', appVersion: '0.1.294', balanceEra: 'E44' };
    const songCtx = (songId: string, songTitle: string) => ({ songId, songTitle, musicPlaying: true, sfxMode: 'Full Proc (Cue + Sting)' });

    const createdWeaponFx = await submitFeedback({
      ...fxBase, targetType: 'weapon_fx', targetId: 'ice-block', targetName: 'Ice Block', parentId: 'ice-block',
      verdict: 'needs_work', tags: ['fx_too_subtle', 'fx_weak_card_break', 'fx_great_particles'],
      note: 'Make the frost shatter cracks bigger and add punchier crystalline flash on break.',
      copySnapshot: 'Ice Block (Control) | Break: frost-shatter | Sig: frost-nova | Tether: beam',
    }, { token: nathan.token });
    expect(createdWeaponFx.created).toBe(true);
    expect(createdWeaponFx.entry.targetType).toBe('weapon_fx');
    expect(createdWeaponFx.entry.tags).toEqual(['fx_too_subtle', 'fx_weak_card_break', 'fx_great_particles']);

    await submitFeedback({
      ...fxBase, targetType: 'board_fx', targetId: 'hyper-cascade', targetName: 'Hyper-Cascade (8-Weapon Chain)',
      verdict: 'love', tags: ['fx_hype_juice', 'fx_super_readable'], note: 'This cascade looks incredible on Twitch!',
      copySnapshot: 'Core Cascades: Hyper-Cascade | Break: prism-vaporise | Sig: prism-beam',
    }, { token: nathan.token });

    const weaponFxList = await socialJson<ListItemFeedbackResponse>('/feedback?targetType=weapon_fx&status=open', { adminKey: TEST_ADMIN_KEY, status: 200 });
    expect(weaponFxList.entries).toHaveLength(1);
    expect(weaponFxList.entries[0].targetId).toBe('ice-block');
    expect(weaponFxList.aggregates[0].needsWork).toBe(1);
    expect(weaponFxList.aggregates[0].topTags).toContain('fx_weak_card_break');
    const boardFxList = await socialJson<ListItemFeedbackResponse>('/feedback?targetType=board_fx&status=open', { adminKey: TEST_ADMIN_KEY, status: 200 });
    expect(boardFxList.entries).toHaveLength(1);
    expect(boardFxList.entries[0].targetId).toBe('hyper-cascade');
    expect(boardFxList.aggregates[0].love).toBe(1);
    const resolved = await patchFeedback(createdWeaponFx.entry.id, {
      status: 'addressed', agentReply: 'Increased frost-shatter fracture lines 1.4x and boosted crystalline flash contrast.', resolvedInVersion: '0.1.294',
    });
    expect(resolved.entry.status).toBe('addressed');
    expect(resolved.entry.history).toHaveLength(1);
    expect(resolved.entry.history?.[0].agentReply).toContain('frost-shatter');

    const createdSfx = await submitFeedback({
      ...sfxBase, targetType: 'weapon_sfx', targetId: 'blast-powder', targetName: 'Blast Powder', parentId: 'blast-powder',
      verdict: 'needs_work', tags: ['sfx_too_quiet', 'sfx_clashes_music'],
      note: 'Brass sting gets buried under the fuzz bass in Velvet Guillotine.',
      copySnapshot: 'Blast Powder SFX (Damage) | Voice: Brass (oct 2, role: heavy) | Drum: timpani',
      fightContext: songCtx('velvet-guillotine', 'Velvet Guillotine'),
    }, { token: nathan.token });
    expect(createdSfx.entry.targetType).toBe('weapon_sfx');
    expect(createdSfx.entry.tags).toEqual(['sfx_too_quiet', 'sfx_clashes_music']);
    expect(createdSfx.entry.fightContext?.songId).toBe('velvet-guillotine');
    expect(createdSfx.entry.fightContext?.songTitle).toBe('Velvet Guillotine');
    expect(createdSfx.entry.fightContext?.musicPlaying).toBe(true);
    expect(createdSfx.entry.fightContext?.sfxMode).toBe('Full Proc (Cue + Sting)');

    await submitFeedback({
      ...sfxBase, targetType: 'board_sfx', targetId: 'perfect_parry', targetName: 'Perfect Counter Explosion',
      verdict: 'love', tags: ['sfx_fits_song', 'sfx_great_punch'], note: 'Sounds electric over Redline Interceptor!',
      copySnapshot: 'Payouts & Parries SFX: Perfect Counter Explosion | Cue: perfectParry',
      fightContext: songCtx('redline-interceptor', 'Redline Interceptor'),
    }, { token: nathan.token });
    const sfxList = await socialJson<ListItemFeedbackResponse>('/feedback?targetType=weapon_sfx&status=open', { adminKey: TEST_ADMIN_KEY, status: 200 });
    expect(sfxList.entries).toHaveLength(1);
    expect(sfxList.entries[0].fightContext?.songTitle).toBe('Velvet Guillotine');
  });
});
