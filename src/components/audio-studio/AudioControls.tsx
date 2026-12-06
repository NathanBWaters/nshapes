/**
 * Tactile Storybook UI controls shared across all 7 Audio Studio tabs and SettingsSheet.
 * Zero 3P slider dependencies — works seamlessly on Web (mouse + touch) and iOS/Android.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { COLORS, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';

export const STUDIO_COLORS = {
  ink: COLORS.slateCharcoal,
  paper: COLORS.paperBeige,
  ivory: COLORS.ivoryCard,
  white: COLORS.canvasWhite,
  yellow: COLORS.actionYellow,
  teal: COLORS.tealSurface,
  tealLight: COLORS.logicTeal,
  red: COLORS.redSurface,
  orange: COLORS.orangeSurface,
  walnut: COLORS.walnutFrame,
  muted: '#6B655D',
  trackBg: '#E6DFD5',
  borderSoft: '#D4CCC0',
} as const;

// ─── Tactile Cross-Platform Slider ──────────────────────────────────────────

export interface AudioSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  unit?: string;
  format?: (val: number) => string;
  onChange: (val: number) => void;
  disabled?: boolean;
  compact?: boolean;
  testID?: string;
}

const snapStep = (val: number, min: number, max: number, step: number): number => {
  const clamped = Math.max(min, Math.min(max, val));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  const decimals = Math.max(0, (String(step).split('.')[1] ?? '').length);
  return Number(Math.max(min, Math.min(max, snapped)).toFixed(Math.min(4, decimals)));
};

export const AudioSlider: React.FC<AudioSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  defaultValue,
  unit = '',
  format,
  onChange,
  disabled = false,
  compact = false,
  testID,
}) => {
  const trackWidthRef = useRef(200);
  const trackXRef = useRef(0);
  const trackViewRef = useRef<View>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const boundsRef = useRef({ min, max, step });
  boundsRef.current = { min, max, step };
  const [editing, setEditing] = useState(false);
  const [textVal, setTextVal] = useState('');

  const ratio = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const isModified = defaultValue !== undefined && Math.abs(value - defaultValue) > Math.max(step * 0.4, 1e-4);

  const displayText = format
    ? format(value)
    : `${step >= 1 ? Math.round(value) : Number(value.toFixed(step < 0.01 ? 3 : 2))}${unit}`;

  const commitFromRatio = useCallback((r: number) => {
    if (disabledRef.current) return;
    const { min: lo, max: hi, step: stp } = boundsRef.current;
    const next = snapStep(lo + Math.max(0, Math.min(1, r)) * (hi - lo), lo, hi, stp);
    if (Math.abs(next - valueRef.current) > 1e-6) {
      valueRef.current = next;
      onChangeRef.current(next);
    }
  }, []);

  const commitFromPageX = useCallback(
    (pageX: number) => {
      const w = Math.max(1, trackWidthRef.current);
      commitFromRatio((pageX - trackXRef.current) / w);
    },
    [commitFromRatio]
  );

  // Stable PanResponder (never torn down mid-drag when `value` updates)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabledRef.current,
        onMoveShouldSetPanResponder: () => !disabledRef.current,
        onPanResponderGrant: (evt) => {
          const { locationX, pageX } = evt.nativeEvent;
          // Establish immediate origin fallback in case measureInWindow resolves asynchronously
          trackXRef.current = pageX - locationX;
          if (trackViewRef.current && typeof trackViewRef.current.measureInWindow === 'function') {
            trackViewRef.current.measureInWindow((x, _y, w) => {
              if (w > 0) {
                trackXRef.current = x;
                trackWidthRef.current = w;
                commitFromRatio((pageX - x) / w);
              } else {
                commitFromRatio(locationX / Math.max(1, trackWidthRef.current));
              }
            });
          } else {
            commitFromRatio(locationX / Math.max(1, trackWidthRef.current));
          }
        },
        onPanResponderMove: (evt) => {
          commitFromPageX(evt.nativeEvent.pageX);
        },
      }),
    [commitFromRatio, commitFromPageX]
  );

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    trackWidthRef.current = Math.max(1, e.nativeEvent.layout.width);
    if (trackViewRef.current && typeof trackViewRef.current.measureInWindow === 'function') {
      trackViewRef.current.measureInWindow((x, _y, w) => {
        if (w > 0) {
          trackXRef.current = x;
          trackWidthRef.current = w;
        }
      });
    }
  };

  const nudge = (dir: -1 | 1) => {
    if (disabled) return;
    onChange(snapStep(value + dir * step, min, max, step));
  };

  const startEditing = () => {
    if (disabled) return;
    setTextVal(String(Number(value.toFixed(4))));
    setEditing(true);
  };

  const commitEdit = () => {
    setEditing(false);
    const parsed = Number.parseFloat(textVal);
    if (Number.isFinite(parsed)) {
      onChange(snapStep(parsed, min, max, step));
    }
  };

  return (
    <View style={[st.sliderWrap, compact && st.sliderWrapCompact, disabled && st.disabled]} testID={testID}>
      <View style={st.sliderHeader}>
        <View style={st.sliderLabelRow}>
          {isModified && <View style={st.modifiedDot} />}
          <Text style={[st.sliderLabel, compact && st.sliderLabelCompact]} numberOfLines={1}>
            {label}
          </Text>
        </View>
        <View style={st.sliderValueRow}>
          {isModified && defaultValue !== undefined && (
            <TouchableOpacity
              testID={testID ? `${testID}-reset` : undefined}
              onPress={() => onChange(defaultValue)}
              style={st.miniResetBtn}
              accessibilityRole="button"
              accessibilityLabel={`Reset ${label} to default`}
            >
              <Text style={st.miniResetText}>RST</Text>
            </TouchableOpacity>
          )}
          {editing ? (
            <TextInput
              testID={testID ? `${testID}-input` : undefined}
              value={textVal}
              onChangeText={setTextVal}
              onBlur={commitEdit}
              onSubmitEditing={commitEdit}
              keyboardType="numeric"
              autoFocus
              selectTextOnFocus
              style={st.valueInput}
            />
          ) : (
            <TouchableOpacity
              testID={testID ? `${testID}-value` : undefined}
              onPress={startEditing}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${label} value (${displayText})`}
            >
              <Text style={[st.sliderValue, isModified && st.sliderValueMod]}>{displayText}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={st.sliderTrackRow}>
        <TouchableOpacity
          testID={testID ? `${testID}-dec` : undefined}
          onPress={() => nudge(-1)}
          disabled={disabled}
          style={st.nudgeBtn}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
        >
          <Text style={st.nudgeText}>−</Text>
        </TouchableOpacity>

        <View
          ref={trackViewRef}
          onLayout={handleTrackLayout}
          style={st.trackTouchArea}
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ min, max, now: value, text: displayText }}
          {...panResponder.panHandlers}
        >
          <View style={st.trackRail}>
            <View
              style={[
                st.trackFill,
                { width: `${Math.round(ratio * 1000) / 10}%` },
                isModified && st.trackFillMod,
              ]}
            />
          </View>
          <View
            pointerEvents="none"
            style={[
              st.thumb,
              { left: `${Math.round(ratio * 1000) / 10}%` },
              isModified && st.thumbMod,
            ]}
          />
        </View>

        <TouchableOpacity
          testID={testID ? `${testID}-inc` : undefined}
          onPress={() => nudge(1)}
          disabled={disabled}
          style={st.nudgeBtn}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
        >
          <Text style={st.nudgeText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

// ─── Buttons, Toggles & Chips ───────────────────────────────────────────────

export const StudioChip: React.FC<{
  label: string;
  active?: boolean;
  accent?: 'ink' | 'teal' | 'yellow' | 'red';
  onPress: () => void;
  onLongPress?: () => void;
  small?: boolean;
  testID?: string;
}> = ({ label, active, accent = 'ink', onPress, onLongPress, small, testID }) => {
  const bgActive =
    accent === 'teal'
      ? STUDIO_COLORS.teal
      : accent === 'yellow'
        ? STUDIO_COLORS.yellow
        : accent === 'red'
          ? STUDIO_COLORS.red
          : STUDIO_COLORS.ink;
  const textActive = accent === 'yellow' ? STUDIO_COLORS.ink : STUDIO_COLORS.white;
  return (
    <TouchableOpacity
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
      style={[
        st.chip,
        small && st.chipSmall,
        active && { backgroundColor: bgActive, borderColor: STUDIO_COLORS.ink },
      ]}
    >
      <Text
        style={[
          st.chipText,
          small && st.chipTextSmall,
          active && { color: textActive },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
};

export const ToggleRow: React.FC<{
  label: string;
  subtitle?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  modified?: boolean;
  testID?: string;
}> = ({ label, subtitle, value, onChange, modified, testID }) => (
  <View style={st.toggleRow}>
    <View style={{ flex: 1, minWidth: 0 }}>
      <View style={st.sliderLabelRow}>
        {modified && <View style={st.modifiedDot} />}
        <Text style={st.toggleLabel}>{label}</Text>
      </View>
      {subtitle ? <Text style={st.toggleSub}>{subtitle}</Text> : null}
    </View>
    <TouchableOpacity
      testID={testID}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      style={[st.togglePill, value ? st.togglePillOn : st.togglePillOff]}
    >
      <Text style={[st.togglePillText, value ? st.toggleTextOn : st.toggleTextOff]}>
        {value ? 'ON' : 'OFF'}
      </Text>
    </TouchableOpacity>
  </View>
);

export const SegmentedPicker: React.FC<{
  label: string;
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (val: string) => void;
  testIDPrefix?: string;
}> = ({ label, options, value, onChange, testIDPrefix }) => (
  <View style={st.segWrap}>
    <Text style={st.segLabel}>{label}</Text>
    <View style={st.chipWrap}>
      {options.map((opt) => (
        <StudioChip
          key={opt.value}
          testID={testIDPrefix ? `${testIDPrefix}-${opt.value}` : undefined}
          label={opt.label}
          active={opt.value === value}
          small
          onPress={() => onChange(opt.value)}
        />
      ))}
    </View>
  </View>
);

export const SectionCard: React.FC<{
  title: string;
  subtitle?: string;
  icon?: IconName;
  modified?: boolean;
  onReset?: () => void;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  testID?: string;
}> = ({
  title,
  subtitle,
  icon,
  modified,
  onReset,
  collapsible = false,
  defaultExpanded = true,
  rightSlot,
  children,
  testID,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <View style={st.card} testID={testID}>
      <View style={st.cardHeader}>
        <TouchableOpacity
          disabled={!collapsible}
          onPress={() => setExpanded((v) => !v)}
          activeOpacity={collapsible ? 0.7 : 1}
          style={st.cardTitleTouch}
        >
          {icon ? (
            <View style={st.cardIconBox}>
              <Icon name={icon} size={16} color={STUDIO_COLORS.ink} noShadow />
            </View>
          ) : null}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={st.sliderLabelRow}>
              {modified && <View style={st.modifiedDot} />}
              <Text style={st.cardTitle} numberOfLines={1}>
                {title}
              </Text>
              {collapsible && (
                <Text style={st.cardChevron}>{expanded ? '▾' : '▸'}</Text>
              )}
            </View>
            {subtitle ? <Text style={st.cardSubtitle}>{subtitle}</Text> : null}
          </View>
        </TouchableOpacity>

        <View style={st.cardHeaderActions}>
          {rightSlot}
          {onReset && modified ? (
            <TouchableOpacity
              onPress={onReset}
              style={st.cardResetBtn}
              accessibilityRole="button"
              accessibilityLabel={`Reset ${title}`}
            >
              <Text style={st.cardResetText}>RESET</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {expanded ? <View style={st.cardBody}>{children}</View> : null}
    </View>
  );
};

// ─── Interactive Visual 16-Step Pattern Grid ────────────────────────────────

export interface StepGrid16Props {
  label: string;
  pattern: string;
  tokens: readonly string[];
  onChange: (next16: string) => void;
  testID?: string;
}

export const StepGrid16: React.FC<StepGrid16Props> = ({
  label,
  pattern,
  tokens,
  onChange,
  testID,
}) => {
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
    let out = '';
    for (let i = 0; i < 16; i++) {
      const ch = clean[i] ?? '.';
      out += allowed.has(ch) ? ch : '.';
    }
    onChange(out);
  };

  return (
    <View style={st.gridWrap} testID={testID}>
      <View style={st.gridHeaderRow}>
        <Text style={st.segLabel}>{label}</Text>
        <TouchableOpacity onPress={() => onChange('................')} style={st.miniResetBtn}>
          <Text style={st.miniResetText}>CLEAR</Text>
        </TouchableOpacity>
      </View>

      <View style={st.paletteRow}>
        <Text style={st.paletteHint}>Brush:</Text>
        {tokens.map((tok) => (
          <TouchableOpacity
            key={tok}
            onPress={() => setBrush(tok)}
            style={[st.paletteBtn, brush === tok && st.paletteBtnActive]}
          >
            <Text style={[st.paletteText, brush === tok && st.paletteTextActive]}>
              {tok === '.' ? '·' : tok}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={st.stepRow}>
        {padded.map((ch, i) => {
          const active = ch !== '.';
          const isHold = ch === '-';
          const isBeat = i % 4 === 0;
          return (
            <TouchableOpacity
              key={i}
              onPress={() => setCell(i)}
              style={[
                st.stepCell,
                isBeat && st.stepCellBeat,
                active && (isHold ? st.stepCellHold : st.stepCellActive),
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${label} step ${i + 1}: ${ch}`}
            >
              <Text style={st.stepIndex}>{i + 1}</Text>
              <Text style={[st.stepChar, active && !isHold && st.stepCharActive]}>
                {ch === '.' ? '·' : ch}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TextInput
        value={padded.join('')}
        onChangeText={handleText}
        autoCapitalize="none"
        autoCorrect={false}
        style={st.rawPatternInput}
        accessibilityLabel={`${label} raw 16-step pattern`}
      />
    </View>
  );
};

// ─── Styles ─────────────────────────────────────────────────────────────────

const st = StyleSheet.create({
  disabled: { opacity: 0.45 },
  sliderWrap: { gap: 4, paddingVertical: 4 },
  sliderWrapCompact: { gap: 2, paddingVertical: 2 },
  sliderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
  },
  modifiedDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: STUDIO_COLORS.teal,
  },
  sliderLabel: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
    flexShrink: 1,
  },
  sliderLabelCompact: { fontSize: 11.5 },
  sliderValueRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sliderValue: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 12,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.borderSoft,
  },
  sliderValueMod: {
    borderColor: STUDIO_COLORS.teal,
    color: STUDIO_COLORS.teal,
  },
  valueInput: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.teal,
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1,
    minWidth: 58,
    textAlign: 'right',
  },
  miniResetBtn: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
  },
  miniResetText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  sliderTrackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  nudgeBtn: {
    width: 28,
    height: 28,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nudgeText: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
    lineHeight: 16,
  },
  trackTouchArea: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  trackRail: {
    height: 9,
    borderRadius: 5,
    backgroundColor: STUDIO_COLORS.trackBg,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: STUDIO_COLORS.yellow,
  },
  trackFillMod: {
    backgroundColor: STUDIO_COLORS.tealLight,
  },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    marginLeft: -9,
    borderRadius: 9,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 2,
    borderColor: STUDIO_COLORS.ink,
  },
  thumbMod: {
    backgroundColor: STUDIO_COLORS.yellow,
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
  },
  chipSmall: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderBottomWidth: 2,
  },
  chipText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
  },
  chipTextSmall: { fontSize: 11 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 5,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: STUDIO_COLORS.borderSoft,
  },
  toggleLabel: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: STUDIO_COLORS.ink,
  },
  toggleSub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    color: STUDIO_COLORS.muted,
    marginTop: 1,
  },
  togglePill: {
    minWidth: 54,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: STUDIO_COLORS.ink,
    alignItems: 'center',
  },
  togglePillOn: { backgroundColor: STUDIO_COLORS.teal },
  togglePillOff: { backgroundColor: STUDIO_COLORS.paper },
  togglePillText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800' },
  toggleTextOn: { color: STUDIO_COLORS.white },
  toggleTextOff: { color: STUDIO_COLORS.ink },
  segWrap: { gap: 5, paddingVertical: 4 },
  segLabel: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: STUDIO_COLORS.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  card: {
    backgroundColor: STUDIO_COLORS.ivory,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: STUDIO_COLORS.ink,
    padding: 12,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitleTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  cardIconBox: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
    flexShrink: 1,
  },
  cardChevron: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: STUDIO_COLORS.muted,
  },
  cardSubtitle: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    color: STUDIO_COLORS.muted,
  },
  cardHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardResetBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.paper,
  },
  cardResetText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  cardBody: { gap: 6 },
  gridWrap: { gap: 6, paddingVertical: 4 },
  gridHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  paletteHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: STUDIO_COLORS.muted,
    marginRight: 2,
  },
  paletteBtn: {
    minWidth: 26,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paletteBtnActive: { backgroundColor: STUDIO_COLORS.yellow },
  paletteText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: STUDIO_COLORS.ink,
  },
  paletteTextActive: { color: STUDIO_COLORS.ink },
  stepRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
  },
  stepCell: {
    width: '5.7%',
    minWidth: 30,
    height: 36,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    backgroundColor: STUDIO_COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCellBeat: { borderColor: STUDIO_COLORS.ink },
  stepCellActive: { backgroundColor: STUDIO_COLORS.teal, borderColor: STUDIO_COLORS.ink },
  stepCellHold: { backgroundColor: STUDIO_COLORS.yellow, borderColor: STUDIO_COLORS.ink },
  stepIndex: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    color: STUDIO_COLORS.muted,
  },
  stepChar: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: STUDIO_COLORS.ink,
  },
  stepCharActive: { color: STUDIO_COLORS.white },
  rawPatternInput: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    letterSpacing: 1.5,
    color: STUDIO_COLORS.ink,
    backgroundColor: STUDIO_COLORS.white,
    borderWidth: 1.5,
    borderColor: STUDIO_COLORS.borderSoft,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
});
