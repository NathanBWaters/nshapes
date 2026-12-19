/**
 * Shared Global Username Onboarding & Edit Modal (`UsernameModal`).
 */
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperTextureLayer, ScallopedHeader, StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, SHAKE, geometricShakeKeyframes } from '@/utils/motion';
import { sfx } from '@/audio';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { INK } from '@/adventure/components/ui';
import { updateSocialUsername } from '../client';
import { useSocialProfile } from '../profile';
import { formatFriendCodeDisplay, type SocialProfileWithToken } from '../protocol';
import { USERNAME_MAX_LEN, USERNAME_MIN_LEN, validateUsername } from '../username';
import { FaceAvatar, NO_INSETS, safeBackdropPadding, socialStyles } from './socialUi';

export interface UsernameModalProps {
  visible: boolean; fighter?: CharacterName | string | null; title?: string;
  serverBaseUrl?: string | null; onSaved?: (profile: SocialProfileWithToken, synced: boolean) => void;
  onClose: () => void; testID?: string;
}

const FALLBACK_INSETS_CTX = React.createContext(NO_INSETS);

const UsernameModal: React.FC<UsernameModalProps> = ({
  visible, fighter, title, serverBaseUrl, onSaved, onClose, testID = 'username-modal',
}) => {
  const insets = useContext(SafeAreaInsetsContext ?? FALLBACK_INSETS_CTX) ?? NO_INSETS;
  const reducedMotion = useReducedMotion();
  const profile = useSocialProfile();
  const hasCustomName = Boolean(profile?.hasCustomName);

  const [draft, setDraft] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const shakeX = useSharedValue(0);

  useEffect(() => () => cancelAnimation(shakeX), [shakeX]);

  const triggerRefusalShake = useCallback(() => {
    sfx('back');
    if (reducedMotion) return;
    cancelAnimation(shakeX);
    const legs = geometricShakeKeyframes(7, 4, SHAKE.decay, 1);
    shakeX.value = withSequence(
      ...legs.map((x, idx) =>
        withTiming(x, {
          duration: idx === 0 ? SHAKE.firstLegMs : idx === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs,
          easing: idx === legs.length - 1 ? EASE.enter : EASE.ui,
        }),
      ),
    );
  }, [reducedMotion, shakeX]);

  useEffect(() => {
    if (!visible) return;
    setDraft(profile?.hasCustomName ? profile.displayName : '');
    setTouched(false);
    setSaving(false);
    setServerError(null);
    cancelAnimation(shakeX);
    shakeX.value = 0;
  }, [visible, profile?.displayName, profile?.hasCustomName, shakeX]);

  const previewFighter = (fighter || profile?.fighter || 'Orange Tabby') as CharacterName;
  const normalizedPreview = useMemo(() => draft.trim().replace(/\s+/g, ' '), [draft]);
  const validation = useMemo(() => validateUsername(draft), [draft]);
  const errorMessage = serverError ?? (!validation.ok && (touched || (normalizedPreview.length > 0 && validation.reason !== 'too_short')) ? validation.message : null);
  const canSubmit = !saving && validation.ok;

  const handleSave = useCallback(async () => {
    setTouched(true);
    setServerError(null);
    const check = validateUsername(draft);
    if (!check.ok) { triggerRefusalShake(); return; }
    setSaving(true);
    const res = await updateSocialUsername(check.normalized, { fighter: previewFighter, serverBaseUrl });
    setSaving(false);
    if (!res.ok) { setServerError(res.error); triggerRefusalShake(); return; }
    sfx('confirm');
    onSaved?.(res.profile, res.synced);
    onClose();
  }, [draft, previewFighter, serverBaseUrl, onSaved, onClose, triggerRefusalShake]);

  const inputShakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, { travelY: 24 });
  if (!rendered) return null;

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={saving ? undefined : onClose} testID={testID}>
      <KeyboardAvoidingView style={[socialStyles.backdrop, safeBackdropPadding(insets)]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, socialStyles.scrim, backdropStyle]} />
        <Animated.View style={[st.cardWrap, panelStyle]}>
          <CorrugatedFrame framePadding={7} corrugatedDepth={6} innerTone="cream" stitched showStackedPages={false} style={socialStyles.fullWidth} innerStyle={{ overflow: 'hidden' }}>
            <PaperTextureLayer tone="cream" opacity={0.55} />
            <ScallopedHeader
              tone="gold" title="" closeTestID="username-modal-close"
              onClose={() => { if (!saving) { sfx('click'); onClose(); } }}
              leftSlot={
                <View style={st.headerLeft}>
                  <View style={st.headerIcon}><Icon name="delapouite/scroll-quill" size={18} color={PAPER.ink} noShadow /></View>
                  <View style={st.headerCopy}>
                    <Text style={st.eyebrow}>LEADERBOARD IDENTITY</Text>
                    <Text style={st.title} numberOfLines={1} testID="username-modal-title">{title ?? (hasCustomName ? 'Edit Username' : 'Set Your Username')}</Text>
                  </View>
                </View>
              }
            />

            <Animated.View style={[st.body, contentStyle]}>
              <View style={[st.previewCard, PAPER_SHADOW.sm]} testID="username-modal-preview">
                <View pointerEvents="none" style={st.previewStitch} />
                <LivingBreath seedKey={`username-preview-${previewFighter}`} size={44} amplitude={0.022} active={visible && !closing}>
                  <FaceAvatar character={previewFighter} size={44} />
                </LivingBreath>
                <View style={[socialStyles.flex1Min0, { gap: 3 }]}>
                  <View style={st.rowGap6}>
                    <Text style={[st.previewName, !normalizedPreview && !hasCustomName && { opacity: 0.6 }]} numberOfLines={1}>
                      {normalizedPreview || profile?.displayName || 'Your Name'}
                    </Text>
                    <View style={socialStyles.youPill}><Text style={socialStyles.youPillText}>YOU</Text></View>
                  </View>
                  <View style={st.betweenRow}>
                    <Text style={st.previewSub} numberOfLines={1}>{previewFighter}</Text>
                    {profile?.friendCode ? <Text style={st.previewTag} numberOfLines={1}>{formatFriendCodeDisplay(profile.friendCode)}</Text> : null}
                  </View>
                </View>
              </View>

              <View style={{ gap: 6 }}>
                <View style={st.betweenRow}>
                  <Text style={st.fieldLabel}>USERNAME</Text>
                  <Text testID="username-modal-counter" style={[st.counter, normalizedPreview.length > USERNAME_MAX_LEN && { color: COLORS.redSurface }]}>
                    {normalizedPreview.length} / {USERNAME_MAX_LEN}
                  </Text>
                </View>
                <Animated.View style={inputShakeStyle}>
                  <TextInput
                    testID="username-modal-input" value={draft} maxLength={USERNAME_MAX_LEN} editable={!saving} autoFocus
                    onChangeText={next => { setDraft(next); if (serverError) setServerError(null); }}
                    onBlur={() => setTouched(true)} onSubmitEditing={() => { if (!saving) void handleSave(); }}
                    placeholder={profile?.displayName ? `e.g. ${profile.displayName}` : 'Enter your name'}
                    placeholderTextColor="#9A9186" autoCapitalize="words" autoCorrect={false} returnKeyType="done"
                    style={[st.input, errorMessage ? st.inputError : validation.ok ? st.inputValid : null]}
                    accessibilityLabel="Leaderboard username"
                  />
                </Animated.View>

                <View style={st.feedbackRow} testID={errorMessage ? 'username-modal-error' : undefined}>
                  <Icon name={errorMessage ? 'lorc/laser-warning' : 'lorc/checked-shield'} size={14} color={errorMessage ? COLORS.redSurface : validation.ok ? COLORS.tealSurface : '#78716C'} noShadow />
                  <Text style={errorMessage ? st.errorText : [st.hintText, validation.ok && { color: COLORS.tealSurface }]}>
                    {errorMessage ?? (validation.ok ? 'Looks great! Ready to save.' : `${USERNAME_MIN_LEN}–${USERNAME_MAX_LEN} characters · letters, numbers, spaces, or _ - . '`)}
                  </Text>
                </View>
              </View>

              <View style={st.infoBox}>
                <Icon name="lorc/trophy" size={15} color="#92400E" noShadow />
                <Text style={st.infoText}>Updating your username updates all of your past and future leaderboard entries and shared replays.</Text>
              </View>

              <View style={st.actionsRow}>
                <StitchedButton testID="username-modal-cancel" variant="cream" size="md" disabled={saving} label="Cancel" accessibilityLabel="Cancel" onPress={() => { sfx('click'); onClose(); }} />
                <View style={socialStyles.flex1}>
                  <StitchedButton testID="username-modal-save" variant="gold" size="md" fullWidth disabled={!canSubmit} accessibilityLabel="Save Username" onPress={() => void handleSave()}>
                    {saving ? <ActivityIndicator size="small" color={INK} /> : (
                      <View style={st.rowGap6}>
                        <Icon name="delapouite/scroll-quill" size={15} color={PAPER.ink} noShadow />
                        <Text style={st.saveBtnText}>Save Username</Text>
                      </View>
                    )}
                  </StitchedButton>
                </View>
              </View>
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </KeyboardAvoidingView>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  cardWrap: { width: '100%', maxWidth: 428 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 280 },
  headerIcon: { width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: PAPER.goldEdge, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flexShrink: 1, minWidth: 0 },
  eyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9, color: '#6E5015' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', color: PAPER.ink },
  body: { padding: 14, gap: 12 },
  previewCard: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#D1C0A5', backgroundColor: PAPER.creamDeep },
  previewStitch: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
  rowGap6: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  betweenRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  previewName: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: INK, flexShrink: 1 },
  previewSub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: '#57534E', flexShrink: 1 },
  previewTag: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '800', color: '#78716C', fontVariant: ['tabular-nums'], flexShrink: 1 },
  fieldLabel: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 0.9, color: INK },
  counter: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '800', color: '#57534E', fontVariant: ['tabular-nums'] },
  input: { minHeight: 46, backgroundColor: COLORS.canvasWhite, borderWidth: 2, borderColor: INK, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontFamily: BODY_FONT, fontSize: 15, fontWeight: '800', color: INK },
  inputError: { borderColor: COLORS.redSurface, backgroundColor: '#FEF2F2' },
  inputValid: { borderColor: COLORS.tealSurface },
  feedbackRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 18 },
  hintText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: '#57534E', lineHeight: 16 },
  errorText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: COLORS.redSurface, lineHeight: 16 },
  infoBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: '#E5C453', backgroundColor: '#FFFBEB' },
  infoText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: '#78350F', lineHeight: 17 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  saveBtnText: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
});

export default UsernameModal;
