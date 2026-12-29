/**
 * Dev-only collapsible Summit Peak QA Harness (`src/lab/LabDebugDrawer.tsx`).
 *
 * Mounted exclusively on `/dev/lab` (never imported in production screens).
 * Ported from Adventure Mode's `FightDebugDrawer.tsx` to let developers:
 *  - Shrink the live board straight down to 6 / 9 / 12 cards (`applyLabBoardShrink`)
 *  - Inject locks & card states on any slot (Frost, Crystal, Bomb, Spike, Orchard, Steel, Glass, Clear)
 *  - Freeze / step the fight clock (`tickLabFightEnemy`) and adjust Foe HP / Hearts
 *  - Hot-swap Weapons, Relics, and Crimson Dares
 *  - Copy deterministic state JSON or finalized `LabFightRecording` JSON to clipboard
 *
 * Perf & guardrail compliant: zero `useFrameCallback`, zero `AppState`, zero `setInterval`,
 * strictly registered `ICON_REGISTRY` icons, React Compiler friendly, cleans up timers on unmount.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { LAB_CRIMSON_DARES, LAB_RELICS, LAB_WEAPONS } from './catalog';
import {
  createLabFightRecorder,
  finalizeLabRecording,
  serializeLabRecording,
} from './replay';
import type { CrimsonDareId, LabFightState, LabRunState } from './types';

export type DebugCardInjectionKind =
  | 'frost'
  | 'crystal'
  | 'bomb'
  | 'spike'
  | 'orchard'
  | 'steel'
  | 'glass'
  | 'clear_locks';

export interface LabDebugActions {
  onShrinkBoard: (newSize: number) => void;
  onInjectCardState: (slot: number, kind: DebugCardInjectionKind) => void;
  onToggleFreezeClock: () => void;
  onStepClock: (deltaMs: number) => void;
  onSetFoeHp: (hp: number) => void;
  onSetHearts: (hearts: number) => void;
  onToggleWeapon: (weaponId: string) => void;
  onToggleRelic: (relicId: string) => void;
  onToggleDare: (dareId: CrimsonDareId) => void;
}

export interface LabDebugDrawerProps {
  run: LabRunState | null;
  fight: LabFightState | null;
  clockFrozen: boolean;
  actions: LabDebugActions;
  initialOpen?: boolean;
  testID?: string;
}

interface InjectionChip {
  kind: DebugCardInjectionKind;
  label: string;
  icon: IconName;
}

const INJECTION_CHIPS: readonly InjectionChip[] = [
  { kind: 'frost', label: 'Frost', icon: 'lorc/snowflake-1' },
  { kind: 'crystal', label: 'Crystal', icon: 'lorc/crystal-bars' },
  { kind: 'bomb', label: 'Bomb', icon: 'lorc/time-bomb' },
  { kind: 'spike', label: 'Spike', icon: 'lorc/spiked-halo' },
  { kind: 'orchard', label: 'Orchard', icon: 'delapouite/golden-egg' },
  { kind: 'steel', label: 'Steel', icon: 'lorc/anvil' },
  { kind: 'glass', label: 'Glass', icon: 'lorc/shattered-glass' },
  { kind: 'clear_locks', label: 'Clear Locks', icon: 'lorc/cross-mark' },
];

const SHRINK_SIZES = [6, 9, 12] as const;

export const LabDebugDrawer: React.FC<LabDebugDrawerProps> = ({
  run,
  fight,
  clockFrozen,
  actions,
  initialOpen = false,
  testID = 'lab-debug-drawer',
}) => {
  const [open, setOpen] = useState(initialOpen);
  const [slotIdx, setSlotIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [copiedKind, setCopiedKind] = useState<'state' | 'recording' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const boardLen = fight?.board.length ?? 0;
  const clampedSlot = boardLen > 0 ? Math.min(slotIdx, boardLen - 1) : 0;

  const filteredWeapons = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q
      ? LAB_WEAPONS.filter(w => w.name.toLowerCase().includes(q) || w.id.toLowerCase().includes(q))
      : LAB_WEAPONS
    ).slice(0, 10);
  }, [query]);

  const filteredRelics = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q
      ? LAB_RELICS.filter(r => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q))
      : LAB_RELICS
    ).slice(0, 10);
  }, [query]);

  const flashCopied = useCallback((kind: 'state' | 'recording') => {
    setCopiedKind(kind);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCopiedKind(null);
      timerRef.current = null;
    }, 1600);
  }, []);

  const handleCopyState = useCallback(() => {
    if (!run) return;
    const payload = JSON.stringify({ run, fight }, null, 2);
    void copyToClipboard(payload).then(ok => {
      if (ok) flashCopied('state');
    });
  }, [run, fight, flashCopied]);

  const handleCopyRecording = useCallback(() => {
    if (!run || !fight) return;
    const rec = createLabFightRecorder(run, fight);
    const finalized = finalizeLabRecording(rec, run, fight);
    void copyToClipboard(serializeLabRecording(finalized)).then(ok => {
      if (ok) flashCopied('recording');
    });
  }, [run, fight, flashCopied]);

  if (typeof __DEV__ !== 'undefined' && !__DEV__) return null;

  if (!open) {
    return (
      <View pointerEvents="box-none" style={s.fabWrap}>
        <Pressable
          testID={`${testID}-toggle`}
          accessibilityRole="button"
          accessibilityLabel="Open Summit Peak QA Debug Drawer"
          onPress={() => setOpen(true)}
          style={({ pressed }) => [s.fab, pressed && s.pressed]}
        >
          <Icon name="lorc/gear-hammer" size={16} color="#FFFDF7" />
          <Text style={s.fabText}>QA</Text>
        </Pressable>
      </View>
    );
  }

  const maxHp = Math.max(1, fight?.foeMaxHp ?? 100);
  const maxHearts = Math.max(1, run?.maxHearts ?? 8);
  const activeDares = new Set(run?.activeDares ?? []);
  const heldWeapons = new Set(run?.weapons ?? []);
  const heldRelics = new Set(run?.relics ?? []);

  return (
    <View pointerEvents="box-none" style={s.overlay} testID={testID}>
      <View style={s.panel}>
        <View style={s.header}>
          <View style={s.headerTitleRow}>
            <Icon name="lorc/gear-hammer" size={16} color="#4338CA" />
            <Text style={s.headerTitle}>Summit QA Drawer</Text>
            {fight && (
              <Text style={s.headerMeta}>
                F{fight.floor} · {fight.board.length}c · {Math.round(fight.foeHp)}/{Math.round(fight.foeMaxHp)}
              </Text>
            )}
          </View>
          <Pressable
            testID={`${testID}-close`}
            accessibilityRole="button"
            accessibilityLabel="Close QA Debug Drawer"
            onPress={() => setOpen(false)}
            style={({ pressed }) => [s.closeBtn, pressed && s.pressed]}
          >
            <Icon name="lorc/cross-mark" size={14} color="#4A3F35" />
          </Pressable>
        </View>

        <ScrollView style={s.scroll} contentContainerStyle={s.scrollBody} showsVerticalScrollIndicator={false}>
          {/* Board Size & Shrink */}
          <Text style={s.sectionTitle}>Board Shrink</Text>
          <View style={s.row}>
            {SHRINK_SIZES.map(sz => (
              <Pressable
                key={sz}
                testID={`${testID}-shrink-${sz}`}
                onPress={() => actions.onShrinkBoard(sz)}
                style={({ pressed }) => [s.chip, boardLen === sz && s.chipActive, pressed && s.pressed]}
              >
                <Icon name="delapouite/falling-blocks" size={13} color={boardLen === sz ? '#FFFDF7' : '#4A3F35'} />
                <Text style={[s.chipText, boardLen === sz && s.chipTextActive]}>{sz} cards</Text>
              </Pressable>
            ))}
          </View>

          {/* Slot Picker + Card State Injection */}
          <Text style={s.sectionTitle}>Inject State (Slot #{clampedSlot})</Text>
          <View style={s.row}>
            {Array.from({ length: Math.max(6, Math.min(18, boardLen || 6)) }, (_, i) => (
              <Pressable
                key={i}
                onPress={() => setSlotIdx(i)}
                style={[s.slotChip, clampedSlot === i && s.chipActive]}
              >
                <Text style={[s.slotChipText, clampedSlot === i && s.chipTextActive]}>{i}</Text>
              </Pressable>
            ))}
          </View>
          <View style={s.row}>
            {INJECTION_CHIPS.map(item => (
              <Pressable
                key={item.kind}
                testID={`${testID}-inject-${item.kind}`}
                onPress={() => actions.onInjectCardState(clampedSlot, item.kind)}
                style={({ pressed }) => [s.chip, pressed && s.pressed]}
              >
                <Icon name={item.icon} size={13} color="#4A3F35" />
                <Text style={s.chipText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          {/* Clock & Vitals */}
          <Text style={s.sectionTitle}>Clock & Vitals</Text>
          <View style={s.row}>
            <Pressable
              testID={`${testID}-freeze-clock`}
              onPress={actions.onToggleFreezeClock}
              style={({ pressed }) => [s.chip, clockFrozen && s.chipActive, pressed && s.pressed]}
            >
              <Icon name="lorc/hourglass" size={13} color={clockFrozen ? '#FFFDF7' : '#4A3F35'} />
              <Text style={[s.chipText, clockFrozen && s.chipTextActive]}>
                {clockFrozen ? 'Clock Frozen' : 'Freeze Clock'}
              </Text>
            </Pressable>
            <Pressable testID={`${testID}-step-5s`} onPress={() => actions.onStepClock(5_000)} style={s.chip}>
              <Text style={s.chipText}>+5s Tick</Text>
            </Pressable>
            <Pressable testID={`${testID}-step-15s`} onPress={() => actions.onStepClock(15_000)} style={s.chip}>
              <Text style={s.chipText}>+15s Tick</Text>
            </Pressable>
          </View>
          <View style={s.row}>
            <Pressable testID={`${testID}-hp-1`} onPress={() => actions.onSetFoeHp(1)} style={s.chip}>
              <Icon name="lorc/skull-crack" size={13} color="#4A3F35" />
              <Text style={s.chipText}>Foe 1 HP</Text>
            </Pressable>
            <Pressable onPress={() => actions.onSetFoeHp(Math.max(1, Math.floor(maxHp * 0.5)))} style={s.chip}>
              <Text style={s.chipText}>Foe 50%</Text>
            </Pressable>
            <Pressable onPress={() => actions.onSetHearts(1)} style={s.chip}>
              <Icon name="lorc/heart-inside" size={13} color="#DC2626" />
              <Text style={s.chipText}>1 Heart</Text>
            </Pressable>
            <Pressable onPress={() => actions.onSetHearts(maxHearts)} style={s.chip}>
              <Text style={s.chipText}>Full Hearts</Text>
            </Pressable>
          </View>

          {/* Crimson Dares */}
          <Text style={s.sectionTitle}>Crimson Dares</Text>
          <View style={s.row}>
            {LAB_CRIMSON_DARES.map(d => {
              const on = activeDares.has(d.id);
              return (
                <Pressable
                  key={d.id}
                  testID={`${testID}-dare-${d.id}`}
                  onPress={() => actions.onToggleDare(d.id)}
                  style={[s.chip, on && s.chipDanger]}
                >
                  <Text style={[s.chipText, on && s.chipTextActive]}>{d.name}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Hot-Swap Weapons & Relics */}
          <Text style={s.sectionTitle}>Hot-Swap Weapons & Relics</Text>
          <TextInput
            testID={`${testID}-search`}
            value={query}
            onChangeText={setQuery}
            placeholder="Filter weapons or relics..."
            placeholderTextColor="#8B7B6B"
            style={s.input}
          />
          <View style={s.row}>
            {filteredWeapons.map(w => {
              const on = heldWeapons.has(w.id);
              return (
                <Pressable
                  key={w.id}
                  onPress={() => actions.onToggleWeapon(w.id)}
                  style={[s.chip, on && s.chipActive]}
                >
                  <Icon name="lorc/crossed-swords" size={12} color={on ? '#FFFDF7' : '#4A3F35'} />
                  <Text style={[s.chipText, on && s.chipTextActive]}>{w.name}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={s.row}>
            {filteredRelics.map(r => {
              const on = heldRelics.has(r.id);
              return (
                <Pressable
                  key={r.id}
                  onPress={() => actions.onToggleRelic(r.id)}
                  style={[s.chip, on && s.chipActive]}
                >
                  <Icon name="lorc/fizzing-flask" size={12} color={on ? '#FFFDF7' : '#4A3F35'} />
                  <Text style={[s.chipText, on && s.chipTextActive]}>{r.name}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Deterministic Export */}
          <Text style={s.sectionTitle}>Deterministic Export</Text>
          <View style={s.row}>
            <Pressable
              testID={`${testID}-copy-state`}
              onPress={handleCopyState}
              style={({ pressed }) => [s.chip, copiedKind === 'state' && s.chipSuccess, pressed && s.pressed]}
            >
              <Icon
                name={copiedKind === 'state' ? 'lorc/checked-shield' : 'delapouite/scroll-quill'}
                size={13}
                color={copiedKind === 'state' ? '#15803D' : '#4A3F35'}
              />
              <Text style={s.chipText}>{copiedKind === 'state' ? 'Copied State!' : 'Copy State JSON'}</Text>
            </Pressable>
            <Pressable
              testID={`${testID}-copy-recording`}
              onPress={handleCopyRecording}
              style={({ pressed }) => [s.chip, copiedKind === 'recording' && s.chipSuccess, pressed && s.pressed]}
            >
              <Icon
                name={copiedKind === 'recording' ? 'lorc/checked-shield' : 'delapouite/scroll-quill'}
                size={13}
                color={copiedKind === 'recording' ? '#15803D' : '#4A3F35'}
              />
              <Text style={s.chipText}>
                {copiedKind === 'recording' ? 'Copied Recording!' : 'Copy Recording JSON'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  fabWrap: {
    position: 'absolute',
    right: 10,
    bottom: 14,
    zIndex: 999,
  },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(67, 56, 202, 0.92)',
    borderWidth: 1.5,
    borderColor: '#FFFDF7',
  },
  fabText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  overlay: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    left: 10,
    maxHeight: '72%',
    alignItems: 'flex-end',
    zIndex: 999,
  },
  panel: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '100%',
    backgroundColor: PAPER.cream ?? '#FDF7E7',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#4A3F35',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#F3E7CC',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(74, 63, 53, 0.2)',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  headerTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: '#2D241E',
  },
  headerMeta: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    color: '#6B5744',
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(74, 63, 53, 0.1)',
  },
  scroll: {
    maxHeight: 420,
  },
  scrollBody: {
    padding: 10,
    gap: 8,
  },
  sectionTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: '#6B5744',
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F5EBD4',
    borderWidth: 1,
    borderColor: 'rgba(74, 63, 53, 0.25)',
  },
  chipActive: {
    backgroundColor: '#4338CA',
    borderColor: '#312E81',
  },
  chipDanger: {
    backgroundColor: '#B91C1C',
    borderColor: '#7F1D1D',
  },
  chipSuccess: {
    backgroundColor: '#DCFCE7',
    borderColor: '#16A34A',
  },
  chipText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#2D241E',
  },
  chipTextActive: {
    color: '#FFFDF7',
  },
  slotChip: {
    minWidth: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
    backgroundColor: '#EFE4CA',
    borderWidth: 1,
    borderColor: 'rgba(74, 63, 53, 0.22)',
  },
  slotChipText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#2D241E',
  },
  input: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    color: '#2D241E',
    backgroundColor: '#FFFDF7',
    borderWidth: 1,
    borderColor: 'rgba(74, 63, 53, 0.3)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  pressed: {
    opacity: 0.78,
  },
});

export default LabDebugDrawer;
