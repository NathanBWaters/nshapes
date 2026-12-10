/**
 * Starfall Summit — Inline 6/6 Belt Swap Picker.
 *
 * Shown inline inside Rewards, Merchant Shop, Treasure Vault, and Mystery Events
 * when the player's 6-weapon belt is full and they choose to claim/buy a NEW
 * weapon. Strictly reuses `WeaponChip` (single weapon explainer guardrail!) and
 * preserves belt slot index for Understudy positioning.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StitchedButton, WashiTape } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { STAGGER } from '@/utils/motion';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WeaponChip } from '@/adventure/components/SharedCards';
import { spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireRun } from '../types';
import { SpireInlineDrawer, SpireStaggerItem } from './SpireMotion';

interface Props {
  visible?: boolean;
  run: SpireRun;
  incomingWeaponId: string;
  incomingLevel: number;
  price?: number;
  onConfirmSwap: (dropWeaponId: string) => void;
  onCancel: () => void;
  testIDPrefix: string;
}

const SpireSwapPicker: React.FC<Props> = ({
  visible = true,
  run,
  incomingWeaponId,
  incomingLevel,
  price,
  onConfirmSwap,
  onCancel,
  testIDPrefix,
}) => {
  const held = spireHeldWeapons(run);
  const incomingWeapon = getArmoryWeapon(incomingWeaponId);
  const incomingName = incomingWeapon?.name ?? incomingWeaponId;

  return (
    <SpireInlineDrawer visible={visible} style={st.drawerWrap} testID={`${testIDPrefix}-panel`}>
      <View style={st.tapeHost}>
        <WashiTape variant="gold" angle={-2} width={54} height={14} style={st.topTape} />
        <View style={st.panelPlate}>
          <NineSlicePlate
            source={NB3_HUB_ASSETS.cardCream}
            slice={NB3_HUB_SLICES.cardCream.slice}
            edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
          />
          <View style={st.panelInner}>
            <View style={st.headRow}>
              <Text style={st.title}>
                {`Belt Full (${run.weapons.length}/${MAX_SUMMIT_WEAPONS}) — Swap out which weapon?`}
              </Text>
              <StitchedButton
                testID={`${testIDPrefix}-cancel`}
                variant="cream"
                size="sm"
                label="Cancel"
                onPress={onCancel}
                accessibilityLabel="Cancel weapon swap"
              />
            </View>

            <View style={st.incomingRow}>
              <WeaponArtIcon
                weaponId={incomingWeaponId}
                fallbackIcon={incomingWeapon?.icon}
                size={24}
                testID={`${testIDPrefix}-incoming-art`}
              />
              <Text style={st.sub}>
                Equipping {incomingName} (Lv {incomingLevel})
                {price !== undefined ? ` for ${price}¢` : ''} · Keeps slot order
              </Text>
            </View>

            <View style={st.list}>
              {held.map((w, i) => {
                const lv = run.weaponLevels[w.id] ?? 1;
                return (
                  <SpireStaggerItem key={`${w.id}-${i}`} index={i} count={held.length} gapMs={STAGGER.card} distance={8}>
                    <View style={st.row}>
                      <View style={st.slotPill}>
                        <Text style={st.slotNum}>{i + 1}</Text>
                      </View>
                      <View style={st.chipWrap}>
                        <WeaponChip weapon={w} level={lv} />
                      </View>
                      <StitchedButton
                        testID={`${testIDPrefix}-drop-${w.id}`}
                        variant="gold"
                        size="sm"
                        label="Swap"
                        onPress={() => onConfirmSwap(w.id)}
                        accessibilityLabel={`Swap out ${w.name} for ${incomingName}`}
                      />
                    </View>
                  </SpireStaggerItem>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    </SpireInlineDrawer>
  );
};

const st = StyleSheet.create({
  drawerWrap: {
    width: '100%',
    maxWidth: '100%',
  },
  tapeHost: {
    position: 'relative',
    paddingTop: 6,
    width: '100%',
  },
  topTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 8,
  },
  panelPlate: {
    position: 'relative',
    borderRadius: 12,
    ...PAPER_SHADOW.sm,
  },
  panelInner: {
    padding: 13,
    gap: 8,
  },
  incomingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
    lineHeight: 16,
  },
  sub: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    lineHeight: 15,
  },
  list: {
    gap: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  slotPill: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: PAPER.kraftLight,
    borderWidth: 1,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotNum: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  chipWrap: {
    flex: 1,
    minWidth: 0,
  },
});

export default SpireSwapPicker;
