/**
 * Tactile Storybook UI controls, declarative field sliders, and shared styles
 * for all 6 Audio Studio tabs and SettingsSheet. Zero 3P slider dependencies.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder, StyleSheet, Text, TextInput, TouchableOpacity, View, type LayoutChangeEvent,
} from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AnimatedDisclosure, TactilePressable } from '@/adventure/components/ui';
import { DRUM_IDS, INSTRUMENT_IDS, INSTRUMENT_NAMES } from '@/audio/instruments';
import type { EvolutionGroove } from '@/audio/voices';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';

export const STUDIO_COLORS = {
  ink: COLORS.slateCharcoal, paper: COLORS.paperBeige, ivory: COLORS.ivoryCard,
  white: COLORS.canvasWhite, yellow: COLORS.actionYellow, teal: COLORS.tealSurface,
  tealLight: COLORS.logicTeal, red: COLORS.redSurface, orange: COLORS.orangeSurface,
  walnut: COLORS.walnutFrame, muted: '#6B655D', trackBg: '#E6DFD5', borderSoft: '#D4CCC0',
} as const;

export const STUDIO_WORLDS = [
  'title', 'story', 'map', 'camp', 'meadow', 'woods', 'canyon', 'peaks', 'summit', 'boss',
] as const;

export const pct = (v: number): string => `${Math.round(v * 100)}%`;
export const toDb = (lin: number): string => (lin <= 1e-6 ? '-inf' : (20 * Math.log10(lin)).toFixed(1));
export const fmtSignedSt = (v: number): string => (v > 0 ? `+${v} st` : `${v} st`);
export const fmtMult = (v: number): string => `${v.toFixed(2)}×`;

export const DUTY_OPTS = [
  { value: '0.125', label: '12.5%' }, { value: '0.25', label: '25%' },
  { value: '0.5', label: '50%' }, { value: '0.75', label: '75%' },
] as const;
export const INST_OPTS = INSTRUMENT_IDS.map((id) => ({ value: id, label: INSTRUMENT_NAMES[id] }));
export const DRUM_OPTS = [{ value: '', label: 'None' }, ...DRUM_IDS.map((id) => ({ value: id, label: id }))];
export const GROOVE_OPTS: readonly { value: EvolutionGroove; label: string }[] = [
  { value: 'fourFloor', label: 'fourFloor' }, { value: 'gallop', label: 'gallop' },
  { value: 'breakbeat', label: 'breakbeat' }, { value: 'march', label: 'march' },
];
export const TIER_OPTS = [
  { value: 'S', label: 'Tier S' }, { value: 'A', label: 'Tier A' },
  { value: 'B', label: 'Tier B' }, { value: 'C', label: 'Tier C' },
] as const;
export const FILTER_TYPE_OPTS = [
  { value: 'bandpass', label: 'bandpass' }, { value: 'lowpass', label: 'lowpass' }, { value: 'highpass', label: 'highpass' },
] as const;

export interface AudioSliderProps {
  label: string; value: number; min: number; max: number; step?: number;
  defaultValue?: number; unit?: string; format?: (val: number) => string;
  onChange: (val: number) => void; disabled?: boolean; compact?: boolean; testID?: string;
}

const snapStep = (val: number, min: number, max: number, step: number): number => {
  const clamped = Math.max(min, Math.min(max, val));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  const dec = Math.max(0, (String(step).split('.')[1] ?? '').length);
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(Math.min(4, dec)));
};

export const AudioSlider: React.FC<AudioSliderProps> = ({
  label, value, min, max, step = 0.01, defaultValue, unit = '', format,
  onChange, disabled = false, compact = false, testID,
}) => {
  const reducedMotion = useReducedMotion();
  const trackViewRef = useRef<View>(null);
  const geomRef = useRef({ w: 200, x: 0 });
  const draggingRef = useRef(false);
  const [trackW, setTrackW] = useState(200);
  const liveRef = useRef({ value, onChange, disabled, min, max, step });
  liveRef.current = { value, onChange, disabled, min, max, step };
  const [editing, setEditing] = useState(false);
  const [textVal, setTextVal] = useState('');

  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const thumbXTarget = Math.max(0, Math.min(trackW, ratio * trackW)) - 9;
  const isModified = defaultValue !== undefined && Math.abs(value - defaultValue) > Math.max(step * 0.4, 1e-4);
  const displayText = format ? format(value) : `${step >= 1 ? Math.round(value) : Number(value.toFixed(step < 0.01 ? 3 : 2))}${unit}`;

  const fillScale = useSharedValue(ratio);
  const thumbX = useSharedValue(thumbXTarget);
  const prevRatioRef = useRef(ratio);

  useEffect(() => {
    const ratioChanged = prevRatioRef.current !== ratio;
    prevRatioRef.current = ratio;
    if (draggingRef.current || reducedMotion || !ratioChanged) {
      cancelAnimation(fillScale); cancelAnimation(thumbX);
      fillScale.value = ratio;
      thumbX.value = thumbXTarget;
    } else {
      fillScale.value = withTiming(ratio, { duration: MS.feedback, easing: EASE.ui });
      thumbX.value = withTiming(thumbXTarget, { duration: MS.feedback, easing: EASE.ui });
    }
  }, [ratio, thumbXTarget, reducedMotion, fillScale, thumbX]);

  useEffect(() => () => { cancelAnimation(fillScale); cancelAnimation(thumbX); }, [fillScale, thumbX]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0.0001, fillScale.value) }] }));
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: thumbX.value }] }));

  const commitFromRatio = useCallback((r: number) => {
    const s = liveRef.current;
    if (s.disabled) return;
    const next = snapStep(s.min + Math.max(0, Math.min(1, r)) * (s.max - s.min), s.min, s.max, s.step);
    if (Math.abs(next - s.value) > 1e-6) {
      s.value = next;
      s.onChange(next);
    }
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !liveRef.current.disabled,
        onMoveShouldSetPanResponder: () => !liveRef.current.disabled,
        onPanResponderGrant: (evt) => {
          draggingRef.current = true;
          const { locationX, pageX } = evt.nativeEvent;
          geomRef.current.x = pageX - locationX;
          if (typeof trackViewRef.current?.measureInWindow === 'function') {
            trackViewRef.current.measureInWindow((x, _y, w) => {
              if (w > 0) {
                geomRef.current = { x, w };
                setTrackW(w);
                commitFromRatio((pageX - x) / w);
              } else {
                commitFromRatio(locationX / Math.max(1, geomRef.current.w));
              }
            });
          } else {
            commitFromRatio(locationX / Math.max(1, geomRef.current.w));
          }
        },
        onPanResponderMove: (evt) =>
          commitFromRatio((evt.nativeEvent.pageX - geomRef.current.x) / Math.max(1, geomRef.current.w)),
        onPanResponderRelease: () => { draggingRef.current = false; },
        onPanResponderTerminate: () => { draggingRef.current = false; },
      }),
    [commitFromRatio]
  );

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const w = Math.max(1, e.nativeEvent.layout.width);
    geomRef.current.w = w;
    setTrackW(w);
    trackViewRef.current?.measureInWindow?.((x, _y, mw) => {
      if (mw > 0) { geomRef.current = { x, w: mw }; setTrackW(mw); }
    });
  };

  const nudge = (dir: -1 | 1) => { if (!disabled) onChange(snapStep(value + dir * step, min, max, step)); };
  const commitEdit = () => {
    setEditing(false);
    const parsed = Number.parseFloat(textVal);
    if (Number.isFinite(parsed)) onChange(snapStep(parsed, min, max, step));
  };

  return (
    <View style={[st.sliderWrap, compact && st.sliderWrapCompact, disabled && st.disabled]} testID={testID}>
      <View style={st.sliderHeader}>
        <View style={st.sliderLabelRow}>
          {isModified && <View style={studioSt.modDot} />}
          <Text style={[st.sliderLabel, compact && st.sliderLabelCompact]} numberOfLines={1}>{label}</Text>
        </View>
        <View style={st.sliderValueRow}>
          {isModified && defaultValue !== undefined && (
            <TouchableOpacity testID={testID ? `${testID}-reset` : undefined} onPress={() => onChange(defaultValue)} style={st.miniResetBtn} accessibilityRole="button" accessibilityLabel={`Reset ${label} to default`}>
              <Text style={st.miniResetText}>RST</Text>
            </TouchableOpacity>
          )}
          {editing ? (
            <TextInput testID={testID ? `${testID}-input` : undefined} value={textVal} onChangeText={setTextVal} onBlur={commitEdit} onSubmitEditing={commitEdit} keyboardType="numeric" autoFocus selectTextOnFocus style={st.valueInput} />
          ) : (
            <TouchableOpacity testID={testID ? `${testID}-value` : undefined} onPress={() => { if (!disabled) { setTextVal(String(Number(value.toFixed(4)))); setEditing(true); } }} accessibilityRole="button" accessibilityLabel={`Edit ${label} value (${displayText})`}>
              <Text style={[st.sliderValue, isModified && st.sliderValueMod]}>{displayText}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
      <View style={st.sliderTrackRow}>
        <TactilePressable testID={testID ? `${testID}-dec` : undefined} onPress={() => nudge(-1)} disabled={disabled}
          pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
          style={st.nudgeBtn} accessibilityRole="button" accessibilityLabel={`Decrease ${label}`}>
          <Text style={st.nudgeText}>−</Text>
        </TactilePressable>
        <View ref={trackViewRef} onLayout={handleTrackLayout} style={st.trackTouchArea} accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text: displayText }} {...panResponder.panHandlers}>
          <View style={st.trackRail}><Animated.View style={[st.trackFill, isModified && st.trackFillMod, fillStyle]} /></View>
          <Animated.View pointerEvents="none" style={[st.thumb, isModified && st.thumbMod, thumbStyle]} />
        </View>
        <TactilePressable testID={testID ? `${testID}-inc` : undefined} onPress={() => nudge(1)} disabled={disabled}
          pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
          style={st.nudgeBtn} accessibilityRole="button" accessibilityLabel={`Increase ${label}`}>
          <Text style={st.nudgeText}>+</Text>
        </TactilePressable>
      </View>
    </View>
  );
};

export type NumericKey<T> = { [K in keyof T]-?: number extends NonNullable<T[K]> ? K : never }[keyof T] & string;

export interface SliderField<K extends string = string> {
  key: K; label: string; min: number; max: number; step?: number; unit?: string;
  format?: (val: number) => string; compact?: boolean; disabled?: boolean; testID?: string; fallback?: number;
}

export function FieldSliders<T extends object, K extends NumericKey<T>>({
  data, defaults, fields, compact, disabled, onField,
}: {
  data: T; defaults?: T; fields: readonly SliderField<K>[]; compact?: boolean; disabled?: boolean;
  onField: (key: K, val: number) => void;
}) {
  return (
    <>
      {fields.map((f) => (
        <AudioSlider
          key={f.key} testID={f.testID} label={f.label}
          value={(data[f.key] as number | undefined) ?? f.fallback ?? 0}
          min={f.min} max={f.max} step={f.step} unit={f.unit} format={f.format}
          compact={f.compact ?? compact} disabled={f.disabled ?? disabled}
          defaultValue={defaults ? ((defaults[f.key] as number | undefined) ?? f.fallback) : undefined}
          onChange={(v) => onField(f.key, v)}
        />
      ))}
    </>
  );
}

export const StudioChip: React.FC<{
  label: string; active?: boolean; accent?: 'ink' | 'teal' | 'yellow' | 'red';
  onPress: () => void; onLongPress?: () => void; small?: boolean; testID?: string;
}> = ({ label, active, accent = 'ink', onPress, onLongPress, small, testID }) => {
  const bg = accent === 'teal' ? STUDIO_COLORS.teal : accent === 'yellow' ? STUDIO_COLORS.yellow : accent === 'red' ? STUDIO_COLORS.red : STUDIO_COLORS.ink;
  return (
    <TactilePressable
      testID={testID} onPress={onPress} onLongPress={onLongPress}
      pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      accessibilityRole="button" accessibilityState={{ selected: Boolean(active) }}
      style={[st.chip, small && st.chipSmall, active && { backgroundColor: bg, borderColor: STUDIO_COLORS.ink }]}
    >
      <Text style={[st.chipText, small && st.chipTextSmall, active && { color: accent === 'yellow' ? STUDIO_COLORS.ink : STUDIO_COLORS.white }]} numberOfLines={1}>
        {label}
      </Text>
    </TactilePressable>
  );
};

export const ChipGroup: React.FC<{ heading: string; children: React.ReactNode }> = ({ heading, children }) => (
  <>
    <Text style={studioSt.subHeading}>{heading}</Text>
    <View style={studioSt.wrap}>{children}</View>
  </>
);

export const ToggleRow: React.FC<{
  label: string; subtitle?: string; value: boolean; onChange: (next: boolean) => void; modified?: boolean; testID?: string;
}> = ({ label, subtitle, value, onChange, modified, testID }) => (
  <View style={st.toggleRow}>
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={st.sliderLabelRow}>
        {modified && <View style={studioSt.modDot} />}
        <Text style={st.toggleLabel}>{label}</Text>
      </View>
      {subtitle ? <Text style={st.toggleSub}>{subtitle}</Text> : null}
    </View>
    <TactilePressable testID={testID} onPress={() => onChange(!value)} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      accessibilityRole="switch" accessibilityState={{ checked: value }} style={[st.togglePill, value ? st.togglePillOn : st.togglePillOff]}>
      <Text style={[st.togglePillText, value ? st.toggleTextOn : st.toggleTextOff]}>{value ? 'ON' : 'OFF'}</Text>
    </TactilePressable>
  </View>
);

export const GainToggleBlock: React.FC<{
  label: string; subtitle?: string; sliderLabel: string; enabled: boolean; gain: number; defaultGain: number;
  modified?: boolean; step?: number; bordered?: boolean; testID?: string;
  onToggle: (on: boolean) => void; onGain: (v: number) => void;
}> = ({ label, subtitle, sliderLabel, enabled, gain, defaultGain, modified, step = 0.05, bordered = true, testID, onToggle, onGain }) => {
  const inner = (
    <>
      <ToggleRow testID={testID} label={label} subtitle={subtitle} value={enabled} modified={modified} onChange={onToggle} />
      <AudioSlider compact label={sliderLabel} value={gain} min={0} max={2} step={step} format={pct} disabled={!enabled} defaultValue={defaultGain} onChange={onGain} />
    </>
  );
  return bordered ? <View style={studioSt.borderedRow}>{inner}</View> : inner;
};

export const SegmentedPicker: React.FC<{
  label: string; options: readonly { value: string; label: string }[]; value: string; onChange: (val: string) => void; testIDPrefix?: string;
}> = ({ label, options, value, onChange, testIDPrefix }) => (
  <View style={st.segWrap}>
    <Text style={st.segLabel}>{label}</Text>
    <View style={studioSt.wrap}>
      {options.map((opt) => (
        <StudioChip key={opt.value} testID={testIDPrefix ? `${testIDPrefix}-${opt.value}` : undefined} label={opt.label} active={opt.value === value} small onPress={() => onChange(opt.value)} />
      ))}
    </View>
  </View>
);

export const SectionCard: React.FC<{
  title: string; subtitle?: string; icon?: IconName; modified?: boolean; onReset?: () => void;
  collapsible?: boolean; defaultExpanded?: boolean; rightSlot?: React.ReactNode; children: React.ReactNode; testID?: string;
}> = ({ title, subtitle, icon, modified, onReset, collapsible = false, defaultExpanded = true, rightSlot, children, testID }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <View style={st.card} testID={testID}>
      <View style={st.cardHeader}>
        <TouchableOpacity disabled={!collapsible} onPress={() => setExpanded((v) => !v)} activeOpacity={collapsible ? 0.7 : 1} style={st.cardTitleTouch}>
          {icon ? <View style={st.cardIconBox}><Icon name={icon} size={16} color={STUDIO_COLORS.ink} noShadow /></View> : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={st.sliderLabelRow}>
              {modified && <View style={studioSt.modDot} />}
              <Text style={st.cardTitle} numberOfLines={1}>{title}</Text>
              {collapsible && <Text style={st.cardChevron}>{expanded ? '▾' : '▸'}</Text>}
            </View>
            {subtitle ? <Text style={studioSt.itemSub}>{subtitle}</Text> : null}
          </View>
        </TouchableOpacity>
        <View style={st.sliderValueRow}>
          {rightSlot}
          {onReset && modified ? (
            <TouchableOpacity onPress={onReset} style={st.cardResetBtn} accessibilityRole="button" accessibilityLabel={`Reset ${title}`}>
              <Text style={st.cardResetText}>RESET</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
      <AnimatedDisclosure visible={expanded}>
        <View style={{ gap: 6 }}>{children}</View>
      </AnimatedDisclosure>
    </View>
  );
};

export const StudioActionBtn: React.FC<{
  label: string; variant?: 'primary' | 'teal' | 'outline' | 'danger' | 'dangerOutline';
  disabled?: boolean; flex?: boolean; testID?: string; onPress: () => void;
}> = ({ label, variant = 'primary', disabled, flex, testID, onPress }) => {
  const bg = variant === 'primary' ? STUDIO_COLORS.yellow : variant === 'teal' ? STUDIO_COLORS.teal : variant === 'danger' ? STUDIO_COLORS.red : STUDIO_COLORS.white;
  const fg = variant === 'teal' || variant === 'danger' ? STUDIO_COLORS.white : variant === 'dangerOutline' ? STUDIO_COLORS.red : STUDIO_COLORS.ink;
  return (
    <TactilePressable
      testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button"
      pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      style={[st.actionBtn, flex && st.actionBtnFlex, { backgroundColor: bg }, variant === 'dangerOutline' && { borderColor: STUDIO_COLORS.red }, disabled && st.disabled]}
    >
      <Text style={[st.actionBtnText, { color: fg }]}>{label}</Text>
    </TactilePressable>
  );
};

export interface StepGrid16Props {
  label: string; pattern: string; tokens: readonly string[]; onChange: (next16: string) => void; testID?: string;
}

export const StepGrid16: React.FC<StepGrid16Props> = ({ label, pattern, tokens, onChange, testID }) => {
  const [brush, setBrush] = useState<string>(tokens[1] ?? tokens[0] ?? '.');
  const padded = useMemo(() => {
    const clean = pattern.replace(/\s+/g, '');
    return Array.from({ length: 16 }, (_, i) => clean[i] ?? '.');
  }, [pattern]);

  const setCell = (idx: number) => {
    const next = [...padded];
    next[idx] = next[idx] === brush ? '.' : brush;
    onChange(next.join(''));
  };
  const handleText = (raw: string) => {
    const clean = raw.replace(/\s+/g, '');
    const allowed = new Set(tokens);
    onChange(Array.from({ length: 16 }, (_, i) => (allowed.has(clean[i] ?? '.') ? (clean[i] ?? '.') : '.')).join(''));
  };

  return (
    <View style={st.gridWrap} testID={testID}>
      <View style={st.sliderHeader}>
        <Text style={st.segLabel}>{label}</Text>
        <TouchableOpacity onPress={() => onChange('................')} style={st.miniResetBtn}>
          <Text style={st.miniResetText}>CLEAR</Text>
        </TouchableOpacity>
      </View>
      <View style={st.paletteRow}>
        <Text style={st.paletteHint}>Brush:</Text>
        {tokens.map((tok) => (
          <TouchableOpacity key={tok} onPress={() => setBrush(tok)} style={[st.paletteBtn, brush === tok && st.paletteBtnActive]}>
            <Text style={st.paletteText}>{tok === '.' ? '·' : tok}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={st.stepRow}>
        {padded.map((ch, i) => {
          const active = ch !== '.';
          const isHold = ch === '-';
          return (
            <TouchableOpacity
              key={i} onPress={() => setCell(i)} accessibilityRole="button" accessibilityLabel={`${label} step ${i + 1}: ${ch}`}
              style={[st.stepCell, i % 4 === 0 && st.stepCellBeat, active && (isHold ? st.stepCellHold : st.stepCellActive)]}
            >
              <Text style={st.stepIndex}>{i + 1}</Text>
              <Text style={[st.stepChar, active && !isHold && st.toggleTextOn]}>{ch === '.' ? '·' : ch}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <TextInput value={padded.join('')} onChangeText={handleText} autoCapitalize="none" autoCorrect={false} style={st.rawPatternInput} accessibilityLabel={`${label} raw 16-step pattern`} />
    </View>
  );
};

export const studioSt = StyleSheet.create({
  col: { gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  list: { gap: 6 },
  actionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subPanel: { backgroundColor: STUDIO_COLORS.white, borderRadius: 10, borderWidth: 1.5, borderColor: STUDIO_COLORS.borderSoft, padding: 10, gap: 6 },
  borderedRow: { backgroundColor: STUDIO_COLORS.white, borderRadius: 8, borderWidth: 1, borderColor: STUDIO_COLORS.borderSoft, paddingHorizontal: 10, paddingVertical: 6 },
  subHeading: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: STUDIO_COLORS.muted, marginTop: 4 },
  searchInput: { fontFamily: BODY_FONT, fontSize: 13, color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, borderRadius: RADIUS.button, paddingHorizontal: 10, paddingVertical: 7 },
  itemCard: { backgroundColor: STUDIO_COLORS.white, borderRadius: 9, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, padding: 8, gap: 6 },
  mutedCard: { opacity: 0.65, backgroundColor: STUDIO_COLORS.paper },
  itemTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  itemName: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: STUDIO_COLORS.ink },
  itemSub: { fontFamily: BODY_FONT, fontSize: 11, color: STUDIO_COLORS.muted },
  btnCluster: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  editorBody: { borderTopWidth: 1, borderTopColor: STUDIO_COLORS.borderSoft, paddingTop: 6, gap: 5 },
  hintText: { fontFamily: BODY_FONT, fontSize: 11.5, color: STUDIO_COLORS.muted },
  monoBox: { fontFamily: MONO_FONT, fontSize: 11.5, lineHeight: 17, color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, borderRadius: 8, padding: 10 },
  modDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: STUDIO_COLORS.teal },
});

const st = StyleSheet.create({
  disabled: { opacity: 0.45 },
  sliderWrap: { gap: 4, paddingVertical: 4 },
  sliderWrapCompact: { gap: 2, paddingVertical: 2 },
  sliderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sliderLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1, minWidth: 0 },
  sliderLabel: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '700', color: STUDIO_COLORS.ink, flexShrink: 1 },
  sliderLabelCompact: { fontSize: 11.5 },
  sliderValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sliderValue: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'], fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.paper, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, borderWidth: 1, borderColor: STUDIO_COLORS.borderSoft },
  sliderValueMod: { borderColor: STUDIO_COLORS.teal, color: STUDIO_COLORS.teal },
  valueInput: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.teal, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1, minWidth: 58, textAlign: 'right' },
  miniResetBtn: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4, borderWidth: 1, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.paper },
  miniResetText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', color: STUDIO_COLORS.ink },
  sliderTrackRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nudgeBtn: { width: 28, height: 28, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, alignItems: 'center', justifyContent: 'center' },
  nudgeText: { fontFamily: MONO_FONT, fontSize: 14, fontWeight: '900', color: STUDIO_COLORS.ink, lineHeight: 16 },
  trackTouchArea: { flex: 1, height: 28, justifyContent: 'center', position: 'relative' },
  trackRail: { height: 9, borderRadius: 5, backgroundColor: STUDIO_COLORS.trackBg, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, overflow: 'hidden' },
  trackFill: { width: '100%', height: '100%', backgroundColor: STUDIO_COLORS.yellow, transformOrigin: 'left center' },
  trackFillMod: { backgroundColor: STUDIO_COLORS.tealLight },
  thumb: { position: 'absolute', left: 0, width: 18, height: 18, borderRadius: 9, backgroundColor: STUDIO_COLORS.white, borderWidth: 2, borderColor: STUDIO_COLORS.ink },
  thumbMod: { backgroundColor: STUDIO_COLORS.yellow },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white },
  chipSmall: { paddingHorizontal: 8, paddingVertical: 4, borderBottomWidth: 2 },
  chipText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: STUDIO_COLORS.ink },
  chipTextSmall: { fontSize: 11 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: STUDIO_COLORS.borderSoft },
  toggleLabel: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: STUDIO_COLORS.ink },
  toggleSub: { fontFamily: BODY_FONT, fontSize: 11, color: STUDIO_COLORS.muted, marginTop: 1 },
  togglePill: { minWidth: 54, paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: STUDIO_COLORS.ink, alignItems: 'center' },
  togglePillOn: { backgroundColor: STUDIO_COLORS.teal },
  togglePillOff: { backgroundColor: STUDIO_COLORS.paper },
  togglePillText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800' },
  toggleTextOn: { color: STUDIO_COLORS.white },
  toggleTextOff: { color: STUDIO_COLORS.ink },
  segWrap: { gap: 5, paddingVertical: 4 },
  segLabel: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: STUDIO_COLORS.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
  card: { backgroundColor: STUDIO_COLORS.ivory, borderRadius: RADIUS.module, borderWidth: 2, borderBottomWidth: 4, borderColor: STUDIO_COLORS.ink, padding: 12, gap: 8 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitleTouch: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  cardIconBox: { width: 28, height: 28, borderRadius: 7, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.paper, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: STUDIO_COLORS.ink, flexShrink: 1 },
  cardChevron: { fontFamily: MONO_FONT, fontSize: 13, fontWeight: '900', color: STUDIO_COLORS.muted },
  cardResetBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.paper },
  cardResetText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '800', color: STUDIO_COLORS.ink },
  actionBtn: { borderRadius: RADIUS.button, borderWidth: 2, borderBottomWidth: 4, borderColor: STUDIO_COLORS.ink, paddingVertical: 10, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  actionBtnFlex: { flex: 1, minWidth: 140 },
  actionBtnText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900' },
  gridWrap: { gap: 6, paddingVertical: 4 },
  paletteRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  paletteHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: STUDIO_COLORS.muted, marginRight: 2 },
  paletteBtn: { minWidth: 26, height: 24, paddingHorizontal: 6, borderRadius: 5, borderWidth: 1.5, borderColor: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, alignItems: 'center', justifyContent: 'center' },
  paletteBtnActive: { backgroundColor: STUDIO_COLORS.yellow },
  paletteText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: STUDIO_COLORS.ink },
  stepRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  stepCell: { width: '5.7%', minWidth: 30, height: 36, borderRadius: 5, borderWidth: 1.5, borderColor: STUDIO_COLORS.borderSoft, backgroundColor: STUDIO_COLORS.white, alignItems: 'center', justifyContent: 'center' },
  stepCellBeat: { borderColor: STUDIO_COLORS.ink },
  stepCellActive: { backgroundColor: STUDIO_COLORS.teal, borderColor: STUDIO_COLORS.ink },
  stepCellHold: { backgroundColor: STUDIO_COLORS.yellow, borderColor: STUDIO_COLORS.ink },
  stepIndex: { fontFamily: MONO_FONT, fontSize: 8.5, color: STUDIO_COLORS.muted },
  stepChar: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: STUDIO_COLORS.ink },
  rawPatternInput: { fontFamily: MONO_FONT, fontSize: 12, letterSpacing: 1.5, color: STUDIO_COLORS.ink, backgroundColor: STUDIO_COLORS.white, borderWidth: 1.5, borderColor: STUDIO_COLORS.borderSoft, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5 },
});
