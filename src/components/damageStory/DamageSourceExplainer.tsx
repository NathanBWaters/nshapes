/**
 * One damage source, explained in place under its row in the damage story: its picture, what it does
 * (the mode's own bullets) and what it did this time.
 */
import React from 'react';
import { StyleSheet,Text,View } from 'react-native';
import Icon,{ type IconName } from '@/components/Icon';
import { ItemArtIcon, PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft';
import { COLORS,PAPER,PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT,DISPLAY_FONT } from '@/utils/fonts';
import { scaleText,useTextScale } from '@/utils/textSizeStorage';
import { INK } from '@/components/ui';
import { CreamPanel } from './shared';

export interface DamageSourceExplainerProps {
  sourceId: string; name: string; icon: IconName; color: string;
  /** Drawn instead of the plain icon when the source is a weapon. */
  weaponId?: string;
  artWeaponId?: string;
  itemArtId?: string;
  passiveArtId?: string;
  label: string; badge?: string; subtitle?: string; body?: React.ReactNode;
  result: { text: string; share: number }; scopeLabel: string;
}

const DamageSourceExplainer: React.FC<DamageSourceExplainerProps> = ({
  sourceId, name, icon, color, weaponId, artWeaponId, itemArtId, passiveArtId, label, badge, subtitle, body, result, scopeLabel,
}) => {
  const textScale = useTextScale();
  const displayWeaponId = artWeaponId ?? weaponId;
  return (
    <CreamPanel borderColor={PAPER.kraftRim} style={st.cardOuter} contentStyle={st.card} testID={`damage-source-explainer-${sourceId}`}>
      <View style={st.head}>
        <View style={[st.medallion, { backgroundColor: /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}1F` : COLORS.paperBeige, borderColor: color }]}>
          {itemArtId
            ? <ItemArtIcon itemId={itemArtId} fallbackIcon={icon} size={30} color={color} />
            : displayWeaponId
              ? <WeaponArtIcon weaponId={displayWeaponId} fallbackIcon={icon} size={30} />
              : passiveArtId
                ? <PassiveArtIcon passiveId={passiveArtId} fallbackIcon={icon} size={30} color={color} />
                : <Icon name={icon} size={24} color={color} />}
        </View>
        <View style={st.titleBlock}>
          <View style={st.nameRow}>
            <Text style={[st.name, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{name}</Text>
            {badge && <Text style={[st.badge, { fontSize: scaleText(11, textScale) }]}>{badge}</Text>}
          </View>
          <View style={st.tags}>
            <View style={[st.kind, { backgroundColor: color }]}><Text style={[st.kindText, { fontSize: scaleText(11, textScale) }]}>{label}</Text></View>
            {!!subtitle && <Text style={[st.subtitle, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{subtitle}</Text>}
          </View>
        </View>
      </View>
      {body ? <View style={st.body}>{body}</View> : null}
      <View style={st.result} testID={`damage-source-result-${sourceId}`}>
        <Text style={[st.resultLabel, { fontSize: scaleText(11, textScale) }]}>{scopeLabel}</Text>
        <Text style={[st.resultText, { fontSize: scaleText(13.5, textScale) }]}>{result.text}</Text>
        {result.share > 0 && (
          <View style={st.track}><View style={[st.bar, { width: `${Math.max(3, Math.min(100, result.share * 100))}%`, backgroundColor: color }]} /></View>
        )}
      </View>
    </CreamPanel>
  );
};

const st = StyleSheet.create({
  cardOuter: { width: '100%', maxWidth: '100%' },
  card: { padding: 12, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  medallion: { width: 44, height: 44, borderRadius: 11, borderWidth: 2, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...PAPER_SHADOW.sm },
  titleBlock: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK },
  badge: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: PAPER.goldEdge, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden', flexShrink: 0 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  kind: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, flexShrink: 0 },
  kindText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: COLORS.canvasWhite },
  subtitle: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  body: { marginTop: 10 },
  result: { marginTop: 8, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.2, borderStyle: 'dashed', borderColor: PAPER.kraftDark, padding: 9, gap: 3 },
  resultLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkSoft },
  resultText: { fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '700', color: INK, flexShrink: 1 },
  track: { height: 7, borderRadius: 999, backgroundColor: PAPER.creamMuted, borderWidth: 0.75, borderColor: '#D6C5AA', overflow: 'hidden', marginTop: 3 },
  bar: { height: 7, borderRadius: 999, backgroundColor: '#eb6834' },
});

export default DamageSourceExplainer;
