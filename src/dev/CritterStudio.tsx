/**
 * Animation studio for every hero, foe and weapon (`/dev/fighters`).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { EnemyAvatar } from '@/components/enemies';
import { ALL_CUSTOM_ENEMY_RIG_NAMES } from '@/components/enemies/enemyRegistry';
import { FighterAvatar } from '@/components/fighters';
import { sfx } from '@/audio';
import { useWardrobe } from '@/context/WardrobeContext';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, RADIUS } from '@/utils/colors';
import { BTN_PRESS } from '@/utils/motion';
import {
  ENEMY_AMBIENT_MOODS, ENEMY_REACTION_TYPES,
  type EnemyAmbientMood, type EnemyReactionEvent, type EnemyReactionType, getEnemyHealthState,
} from '@/utils/enemyAnimations';
import {
  FIGHTER_AMBIENT_MOODS, FIGHTER_REACTION_TYPES,
  type FighterAmbientMood, type FighterReactionEvent, type FighterReactionType, getFighterHealthState,
} from '@/utils/fighterAnimations';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { registerInterval } from '@/utils/perfWatchdog';
import { TactilePressable } from '@/components/ui';

type StudioTab = 'fighters' | 'enemies';

const FIGHTER_REACTION_LABELS: Record<FighterReactionType, string> = {
  joy: 'Match Joy', ecstatic: 'Mega / 3x Streak', pain: 'Mistake Pain', relief: 'Shield Phew!',
  heal: 'Heal +♥', powerup: 'Level Up!', hint: 'Hint Aha!', pet: 'Pet Blush', dizzy_joy: '5x Zoomie!', entrance: 'Salute',
};
const ENEMY_REACTION_LABELS: Record<EnemyReactionType, string> = {
  pain: 'Match Hit!', crit_pain: 'Rainbow Crit!', taunt: 'Mistake Gloat', attack: 'Ability Attack!',
  regen: 'Regen +HP', poke: 'Tap Poke', rage_spin: '5x Rage!', entrance: 'Stomp In',
};
const FIGHTER_REACTIONS = FIGHTER_REACTION_TYPES.map(type => ({ type, label: FIGHTER_REACTION_LABELS[type] }));
const ENEMY_REACTIONS = ENEMY_REACTION_TYPES.map(type => ({ type, label: ENEMY_REACTION_LABELS[type] }));
const ENEMY_MOODS = ENEMY_AMBIENT_MOODS.filter(m => m !== 'defeat');
const HP_PRESETS = [
  { label: '4/4 Pristine', health: 4, maxHealth: 4 }, { label: '3/4 Scuffed', health: 3, maxHealth: 4 },
  { label: '2/4 Battered', health: 2, maxHealth: 4 }, { label: '1/4 Critical', health: 1, maxHealth: 4 },
  { label: '0/4 KO', health: 0, maxHealth: 4 },
];
const STUDIO_FIGHTER_FLOW: { mood: FighterAmbientMood; hpIdx: number; reaction?: FighterReactionType }[] = [
  { mood: 'idle', hpIdx: 0 }, { mood: 'curious', hpIdx: 0 }, { mood: 'anticipation', hpIdx: 0 },
  { mood: 'streak', hpIdx: 0, reaction: 'joy' }, { mood: 'streak', hpIdx: 0, reaction: 'ecstatic' },
  { mood: 'urgent', hpIdx: 1, reaction: 'pain' }, { mood: 'idle', hpIdx: 2, reaction: 'relief' },
  { mood: 'urgent', hpIdx: 3, reaction: 'heal' }, { mood: 'sleepy', hpIdx: 0 }, { mood: 'victory', hpIdx: 0, reaction: 'powerup' },
];
const STUDIO_ENEMY_FLOW: { mood: EnemyAmbientMood; hpIdx: number; reaction?: EnemyReactionType }[] = [
  { mood: 'menacing', hpIdx: 0, reaction: 'entrance' }, { mood: 'menacing', hpIdx: 1, reaction: 'pain' },
  { mood: 'enraged', hpIdx: 1, reaction: 'attack' }, { mood: 'victory', hpIdx: 1, reaction: 'taunt' },
  { mood: 'cornered', hpIdx: 2, reaction: 'crit_pain' }, { mood: 'cornered', hpIdx: 3, reaction: 'regen' },
  { mood: 'sleepy', hpIdx: 0 }, { mood: 'cornered', hpIdx: 4 },
];

const ChipBtn: React.FC<{ active: boolean; label: string; testID?: string; onPress: () => void }> = ({
  active, label, testID, onPress,
}) => (
  <TactilePressable testID={testID} translateY={BTN_PRESS.smallTranslateY} style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
    <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
  </TactilePressable>
);

const HpChips: React.FC<{ activeIdx: number; onSelect: (idx: number) => void; prefix: string }> = ({ activeIdx, onSelect, prefix }) => (
  <View style={styles.chipRow}>
    {HP_PRESETS.map((p, idx) => <ChipBtn key={p.label} testID={`${prefix}-${idx}`} active={activeIdx === idx} label={p.label} onPress={() => onSelect(idx)} />)}
  </View>
);

function ReactionRow<T extends string>({ items, onTrigger, prefix }: { items: readonly { type: T; label: string }[]; onTrigger: (t: T) => void; prefix: string }) {
  return (
    <View style={styles.chipRow}>
      {items.map(r => (
        <TactilePressable key={r.type} testID={`${prefix}-${r.type}`} translateY={BTN_PRESS.smallTranslateY} style={styles.reactionBtn} onPress={() => onTrigger(r.type)}>
          <Text style={styles.reactionBtnText}>{r.label}</Text>
        </TactilePressable>
      ))}
    </View>
  );
}

function MoodRow<T extends string>({ moods, active, onSelect, prefix }: { moods: readonly T[]; active: T; onSelect: (m: T) => void; prefix?: string }) {
  return (
    <View style={styles.chipRow}>
      {moods.map(m => <ChipBtn key={m} testID={prefix ? `${prefix}-${m}` : undefined} active={active === m} label={m} onPress={() => onSelect(m)} />)}
    </View>
  );
}

const SilhouetteStrip: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <View style={styles.panel} testID="studio-silhouette-strip">
    <Text style={styles.panelTitle}>{title}</Text>
    <View style={styles.silhouetteStripRow}>{children}</View>
  </View>
);

const CritterStudio: React.FC = () => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const { openStyleStore } = useWardrobe();
  const [tab, setTab] = useState<StudioTab>('fighters');
  const [hpPresetIndex, setHpPresetIndex] = useState(0);
  const [fighterMood, setFighterMood] = useState<FighterAmbientMood>('idle');
  const [fighterReaction, setFighterReaction] = useState<FighterReactionEvent | null>(null);
  const [enemyMood, setEnemyMood] = useState<EnemyAmbientMood>('menacing');
  const [enemyReaction, setEnemyReaction] = useState<EnemyReactionEvent | null>(null);
  const [enemyPage, setEnemyPage] = useState(0);
  const [autoCycle, setAutoCycle] = useState(false);
  const [effectsOff, setEffectsOff] = useState(false);
  const [silhouetteAudit, setSilhouetteAudit] = useState(false);
  const [enemyFacing, setEnemyFacing] = useState<'left' | 'front'>('left');
  const [streak, setStreak] = useState(0);
  const reactionIdRef = useRef(0);
  const stepRef = useRef(0);

  const hp = HP_PRESETS[hpPresetIndex];
  const healthState = tab === 'enemies' ? getEnemyHealthState(hp.health, hp.maxHealth) : getFighterHealthState(hp.health, hp.maxHealth);
  const ENEMIES_PER_PAGE = 18;
  const enemyPageCount = Math.ceil(ALL_CUSTOM_ENEMY_RIG_NAMES.length / ENEMIES_PER_PAGE);
  const visibleEnemies = useMemo(
    () => ALL_CUSTOM_ENEMY_RIG_NAMES.slice(enemyPage * ENEMIES_PER_PAGE, (enemyPage + 1) * ENEMIES_PER_PAGE),
    [enemyPage]
  );

  const triggerFighter = (type: FighterReactionType) => setFighterReaction({ type, id: ++reactionIdRef.current });
  const triggerEnemy = (type: EnemyReactionType) => setEnemyReaction({ type, id: ++reactionIdRef.current });

  useEffect(() => {
    if (!autoCycle || !appActive || reducedMotion) return;
    const unregister = registerInterval('CritterGallery:autoCycle');
    const iv = setInterval(() => {
      const idx = stepRef.current++;
      if (tab === 'fighters') {
        const next = STUDIO_FIGHTER_FLOW[idx % STUDIO_FIGHTER_FLOW.length];
        setFighterMood(next.mood); setHpPresetIndex(next.hpIdx);
        if (next.reaction) triggerFighter(next.reaction);
      } else if (tab === 'enemies') {
        const next = STUDIO_ENEMY_FLOW[idx % STUDIO_ENEMY_FLOW.length];
        setEnemyMood(next.mood); setHpPresetIndex(next.hpIdx);
        if (next.reaction) triggerEnemy(next.reaction);
      }
    }, 1150);
    return () => { clearInterval(iv); unregister(); };
  }, [autoCycle, appActive, reducedMotion, tab]);

  return (
    <View style={styles.container}>
      <View testID="studio-eyebrow" style={styles.eyebrow}>
        <Text style={styles.eyebrowText} numberOfLines={1}>ANIMATION &amp; RELIC STUDIO</Text>
        <View testID="studio-eyebrow-right" style={styles.eyebrowRight}>
          {tab === 'fighters' && (
            <TactilePressable testID="studio-open-style-store" translateY={BTN_PRESS.smallTranslateY} style={[styles.autoBtn, styles.styleStoreStudioBtn]} onPress={() => { sfx('click'); openStyleStore('orange_tabby'); }}>
              <Text style={styles.autoBtnText}>Style Store</Text>
            </TactilePressable>
          )}
            <TactilePressable translateY={BTN_PRESS.smallTranslateY} style={[styles.autoBtn, autoCycle && styles.autoBtnActive]} onPress={() => setAutoCycle(v => !v)}>
              <Text style={[styles.autoBtnText, autoCycle && styles.chipTextActive]}>{autoCycle ? '■ Stop Flow' : '▶ Auto-Flow'}</Text>
            </TactilePressable>
            <TactilePressable
              testID="studio-silhouette-toggle"
              translateY={BTN_PRESS.smallTranslateY}
              style={[styles.autoBtn, silhouetteAudit && styles.silhouetteBtnActive]}
              onPress={() => setSilhouetteAudit(v => !v)}
              accessibilityRole="switch" accessibilityState={{ checked: silhouetteAudit }} accessibilityLabel="Toggle solid-black Silhouette Audit"
            >
              <Text style={[styles.autoBtnText, silhouetteAudit && styles.chipTextActive]}>{silhouetteAudit ? 'Silhouette ON' : 'Silhouette Audit'}</Text>
            </TactilePressable>
            <TactilePressable testID="studio-effects-off" translateY={BTN_PRESS.smallTranslateY} style={[styles.autoBtn, effectsOff && styles.autoBtnActive]} onPress={() => setEffectsOff(v => !v)}>
              <Text style={[styles.autoBtnText, effectsOff && styles.chipTextActive]}>{effectsOff ? 'Effects off' : 'Effects on'}</Text>
            </TactilePressable>
            <Text style={styles.statePill}>{healthState.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.tabRow}>
        {([
          { id: 'fighters', label: `Fighters (${CHARACTERS.length})` },
          { id: 'enemies', label: `Enemies (${ALL_CUSTOM_ENEMY_RIG_NAMES.length})` },
        ] as const).map(t => (
          <TactilePressable key={t.id} testID={`studio-tab-${t.id}`} translateY={BTN_PRESS.smallTranslateY} style={[styles.tabBtn, tab === t.id && styles.tabBtnActive]} onPress={() => { setAutoCycle(false); setTab(t.id); }}>
            <Text style={[styles.tabBtnText, tab === t.id && styles.chipTextActive]}>{t.label}</Text>
          </TactilePressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {tab === 'fighters' && (
          <>
            {silhouetteAudit && (
              <SilhouetteStrip title="SOLID-BLACK SILHOUETTE AUDIT (36PX STAGE VS 80PX STUDIO)">
                {CHARACTERS.map((char, idx) => (
                  <View key={char.name} testID={`studio-silhouette-fighter-${idx}`} style={styles.silhouetteCell}>
                    <View style={styles.silhouettePair}>
                      <FighterAvatar character={char} size={36} health={hp.health} maxHealth={hp.maxHealth} mood={fighterMood} animate={false} silhouette testID={`studio-silhouette-36-${idx}`} />
                      <FighterAvatar character={char} size={80} health={hp.health} maxHealth={hp.maxHealth} mood={fighterMood} animate={false} silhouette testID={`studio-silhouette-80-${idx}`} />
                    </View>
                    <Text style={styles.fighterName}>{char.name}</Text>
                    <Text style={styles.petHint}>36px · 80px</Text>
                  </View>
                ))}
              </SilhouetteStrip>
            )}
            <View style={styles.grid}>
              {CHARACTERS.map((char, idx) => (
                <View key={char.name} testID={`studio-fighter-card-${idx}`} style={styles.fighterCard}>
                  <FighterAvatar character={char} size={96} health={hp.health} maxHealth={hp.maxHealth} mood={fighterMood} reaction={fighterReaction} streak={streak || (fighterMood === 'streak' ? 4 : 0)} quiet={effectsOff} silhouette={silhouetteAudit} framed interactive />
                  <Text style={styles.fighterName}>{char.name}</Text>
                  <Text style={styles.petHint}>{silhouetteAudit ? 'Solid #121212 silhouette' : 'Tap 1x or 5x to pet!'}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        {tab === 'enemies' && (
          <>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>ENEMY ROSTER PAGE {enemyPage + 1} / {enemyPageCount}</Text>
              <View style={styles.chipRow}>
                <ChipBtn testID="studio-facing-toggle" active={enemyFacing === 'left'} label={`Facing: ${enemyFacing === 'left' ? '3/4 Left (Battle)' : 'Front (Portrait)'}`} onPress={() => setEnemyFacing(f => (f === 'left' ? 'front' : 'left'))} />
                {Array.from({ length: enemyPageCount }, (_, idx) => <ChipBtn key={idx} active={enemyPage === idx} label={`Group ${idx + 1}`} onPress={() => setEnemyPage(idx)} />)}
              </View>
            </View>
            {silhouetteAudit && (
              <SilhouetteStrip title="ENEMY SOLID-BLACK SILHOUETTE AUDIT (36PX STAGE VS 80PX BOSS)">
                {visibleEnemies.slice(0, 6).map((enemyName, idx) => (
                  <View key={enemyName} testID={`studio-silhouette-enemy-${idx}`} style={styles.silhouetteCell}>
                    <View style={styles.silhouettePair}>
                      <EnemyAvatar enemy={enemyName} size={36} hp={hp.health} maxHp={hp.maxHealth} mood={enemyMood} facing={enemyFacing} animate={false} silhouette />
                      <EnemyAvatar enemy={enemyName} size={80} hp={hp.health} maxHp={hp.maxHealth} mood={enemyMood} facing={enemyFacing} animate={false} silhouette />
                    </View>
                    <Text style={styles.fighterName} numberOfLines={1}>{enemyName}</Text>
                    <Text style={styles.petHint}>36px · 80px</Text>
                  </View>
                ))}
              </SilhouetteStrip>
            )}
            <View style={styles.grid}>
              {visibleEnemies.map((enemyName, idx) => (
                <View key={enemyName} testID={`studio-enemy-card-${idx}`} style={styles.fighterCard}>
                  <EnemyAvatar enemy={enemyName} size={82} hp={hp.health} maxHp={hp.maxHealth} mood={enemyMood} reaction={enemyReaction} facing={enemyFacing} quiet={effectsOff} silhouette={silhouetteAudit} framed interactive />
                  <Text style={styles.fighterName}>{enemyName}</Text>
                  <Text style={styles.petHint}>{silhouetteAudit ? 'Solid #121212 silhouette' : 'Tap 1x or 5x to poke!'}</Text>
                </View>
              ))}
            </View>
          </>
        )}

          <>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>1. HEALTH &amp; PROGRESSIVE WEAR-AND-TEAR</Text>
              <HpChips activeIdx={hpPresetIndex} onSelect={setHpPresetIndex} prefix="studio-hp" />
            </View>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>{tab === 'fighters' ? '2. ONE-SHOT REACTIONS' : '2. COMBAT REACTIONS'}</Text>
              {tab === 'fighters' && (
                <View style={styles.chipRow}>
                  {[0, 1, 3, 5].map(n => <ChipBtn key={n} testID={`studio-streak-${n}`} active={streak === n} label={n === 0 ? 'No streak' : `Streak ${n}`} onPress={() => setStreak(n)} />)}
                </View>
              )}
              {tab === 'fighters'
                ? <ReactionRow items={FIGHTER_REACTIONS} onTrigger={triggerFighter} prefix="studio-fighter-react" />
                : <ReactionRow items={ENEMY_REACTIONS} onTrigger={triggerEnemy} prefix="studio-enemy-react" />}
            </View>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>3. CONTINUOUS AMBIENT MOODS</Text>
              {tab === 'fighters'
                ? <MoodRow moods={FIGHTER_AMBIENT_MOODS} active={fighterMood} onSelect={setFighterMood} prefix="studio-mood" />
                : <MoodRow moods={ENEMY_MOODS} active={enemyMood} onSelect={setEnemyMood} prefix="studio-mood" />}
            </View>
          </>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.paperBeige },
  eyebrow: { minHeight: 48, backgroundColor: COLORS.actionYellow, borderBottomWidth: 2, borderBottomColor: COLORS.slateCharcoal, paddingHorizontal: 12, paddingVertical: 6, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', rowGap: 6, columnGap: 8 },
  eyebrowText: { flexShrink: 1, fontSize: 14, fontWeight: '800', color: COLORS.slateCharcoal, letterSpacing: 1.4 },
  eyebrowRight: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 1, maxWidth: '100%', alignItems: 'center', rowGap: 6, columnGap: 6 },
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: COLORS.canvasWhite, borderBottomWidth: 1.5, borderBottomColor: COLORS.slateCharcoal },
  tabBtn: { flex: 1, paddingVertical: 7, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.paperBeige, alignItems: 'center' },
  tabBtnActive: { backgroundColor: COLORS.logicTeal },
  tabBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.slateCharcoal },
  autoBtn: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.canvasWhite },
  autoBtnActive: { backgroundColor: COLORS.logicTeal },
  styleStoreStudioBtn: { backgroundColor: COLORS.ivoryCard },
  silhouetteBtnActive: { backgroundColor: COLORS.deepOnyx },
  silhouetteStripRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  silhouetteCell: { backgroundColor: COLORS.ivoryCard, borderRadius: RADIUS.module, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', gap: 4, minWidth: 142 },
  silhouettePair: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  autoBtnText: { fontSize: 11, fontWeight: '800', color: COLORS.slateCharcoal },
  statePill: { fontSize: 11, fontWeight: '800', color: COLORS.canvasWhite, backgroundColor: COLORS.slateCharcoal, paddingHorizontal: 8, paddingVertical: 3, borderRadius: RADIUS.button },
  scrollContent: { padding: 16, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  fighterCard: { position: 'relative', width: '30%', minWidth: 104, paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center', gap: 5 },
  fighterName: { fontSize: 12, fontWeight: '800', color: COLORS.slateCharcoal, textAlign: 'center' },
  petHint: { fontSize: 10, color: COLORS.slateCharcoal, opacity: 0.65, textAlign: 'center' },
  panel: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, padding: 12, gap: 8 },
  panelTitle: { fontSize: 11, fontWeight: '800', color: COLORS.slateCharcoal, letterSpacing: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: RADIUS.button, borderWidth: 1, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.paperBeige },
  chipActive: { backgroundColor: COLORS.logicTeal },
  chipText: { fontSize: 11.5, fontWeight: '700', color: COLORS.slateCharcoal },
  chipTextActive: { color: COLORS.canvasWhite },
  reactionBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, backgroundColor: COLORS.actionYellow },
  reactionBtnText: { fontSize: 11.5, fontWeight: '800', color: COLORS.slateCharcoal },
});

export default CritterStudio;
