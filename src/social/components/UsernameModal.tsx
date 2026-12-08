/**
 * Shared Global Username Onboarding & Edit Modal (`UsernameModal`).
 *
 * Accessible from Leaderboards, Settings, and post-battle results with zero
 * login wall across Web, iOS, and Android. Validates via `validateUsername`
 * (same rules enforced by the Cloudflare Worker) and calls `updateSocialUsername`
 * so renaming immediately updates all past & future leaderboard entries and
 * shared replays via SQLite JOIN.
 */
import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  PaperTextureLayer,
  ScallopedHeader,
  StitchedButton,
} from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import { INK } from '@/adventure/components/ui';
import { updateSocialUsername } from '../client';
import { useSocialProfile } from '../profile';
import { formatFriendCodeDisplay, type SocialProfileWithToken } from '../protocol';
import {
  USERNAME_MAX_LEN,
  USERNAME_MIN_LEN,
  validateUsername,
} from '../username';

export interface UsernameModalProps {
  visible: boolean;
  /** Optional fighter species to preview (defaults to profile.fighter or Orange Tabby). */
  fighter?: CharacterName | string | null;
  /** Optional custom heading override (e.g. "Claim Your Username"). */
  title?: string;
  serverBaseUrl?: string | null;
  onSaved?: (profile: SocialProfileWithToken, synced: boolean) => void;
  onClose: () => void;
  testID?: string;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const FALLBACK_INSETS_CTX = React.createContext(NO_INSETS);

const UsernameModal: React.FC<UsernameModalProps> = ({
  visible,
  fighter,
  title,
  serverBaseUrl,
  onSaved,
  onClose,
  testID = 'username-modal',
}) => {
  const insets = useContext(SafeAreaInsetsContext ?? FALLBACK_INSETS_CTX) ?? NO_INSETS;
  const profile = useSocialProfile();
  const hasCustomName = Boolean(profile?.hasCustomName);

  const [draft, setDraft] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setDraft(profile?.hasCustomName ? profile.displayName : '');
    setTouched(false);
    setSaving(false);
    setServerError(null);
  }, [visible, profile?.displayName, profile?.hasCustomName]);

  const previewFighter = (fighter || profile?.fighter || 'Orange Tabby') as CharacterName;
  const normalizedPreview = useMemo(() => draft.trim().replace(/\s+/g, ' '), [draft]);
  const validation = useMemo(() => validateUsername(draft), [draft]);

  const showValidationError =
    !validation.ok &&
    (touched ||
      (normalizedPreview.length > 0 &&
        validation.reason !== 'too_short'));

  const errorMessage = serverError ?? (showValidationError && !validation.ok ? validation.message : null);
  const canSubmit = !saving && validation.ok;

  const handleSave = useCallback(async () => {
    setTouched(true);
    setServerError(null);
    const check = validateUsername(draft);
    if (!check.ok) {
      return;
    }
    setSaving(true);
    const res = await updateSocialUsername(check.normalized, {
      fighter: previewFighter,
      serverBaseUrl,
    });
    setSaving(false);
    if (!res.ok) {
      setServerError(res.error);
      return;
    }
    sfx('confirm');
    onSaved?.(res.profile, res.synced);
    onClose();
  }, [draft, previewFighter, serverBaseUrl, onSaved, onClose]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 24,
  });
  if (!rendered) return null;

  const modalTitle = title ?? (hasCustomName ? 'Edit Username' : 'Set Your Username');
  const displayPreviewName =
    normalizedPreview.length > 0
      ? normalizedPreview
      : profile?.displayName ?? 'Your Name';
  const shortTag = profile?.friendCode ? `#${profile.friendCode.slice(0, 3)}` : null;

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={saving ? undefined : onClose}
      testID={testID}
    >
      <KeyboardAvoidingView
        style={[
          st.backdrop,
          {
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8),
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.scrim, backdropStyle]} />
        <Animated.View style={[st.cardWrap, panelStyle]}>
          <CorrugatedFrame
            framePadding={7}
            corrugatedDepth={6}
            innerTone="cream"
            stitched
            showStackedPages={false}
            style={st.frameOuter}
            innerStyle={st.frameInner}
          >
            <PaperTextureLayer tone="cream" opacity={0.55} />
            <ScallopedHeader
              tone="gold"
              title=""
              closeTestID="username-modal-close"
              onClose={() => {
                if (saving) return;
                sfx('click');
                onClose();
              }}
              leftSlot={
                <View style={st.headerLeft}>
                  <View style={st.headerIcon}>
                    <Icon name="delapouite/scroll-quill" size={18} color={PAPER.ink} noShadow />
                  </View>
                  <View style={st.headerCopy}>
                    <Text style={st.eyebrow}>LEADERBOARD IDENTITY</Text>
                    <Text style={st.title} numberOfLines={1} testID="username-modal-title">
                      {modalTitle}
                    </Text>
                  </View>
                </View>
              }
            />

          <Animated.View style={[st.body, contentStyle]}>
            {/* Live Leaderboard Preview Chip */}
            <View style={[st.previewCard, PAPER_SHADOW.sm]} testID="username-modal-preview">
              <View pointerEvents="none" style={st.previewStitch} />
              <FighterAvatar
                character={previewFighter}
                size={44}
                animate={false}
                closeup="face"
                showStandeeBase={false}
              />
              <View style={st.previewTextCol}>
                <View style={st.previewNameRow}>
                  <Text
                    style={[
                      st.previewName,
                      normalizedPreview.length === 0 && !hasCustomName && st.previewNamePlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {displayPreviewName}
                  </Text>
                  <View style={st.youPill}>
                    <Text style={st.youPillText}>YOU</Text>
                  </View>
                </View>
                <View style={st.previewMetaRow}>
                  <Text style={st.previewSub} numberOfLines={1}>
                    {previewFighter}
                  </Text>
                  {shortTag && (
                    <Text style={st.previewTag} numberOfLines={1}>
                      {formatFriendCodeDisplay(profile!.friendCode)}
                    </Text>
                  )}
                </View>
              </View>
            </View>

            {/* Input + Live Character Counter */}
            <View style={st.fieldBlock}>
              <View style={st.labelRow}>
                <Text style={st.fieldLabel}>USERNAME</Text>
                <Text
                  testID="username-modal-counter"
                  style={[
                    st.counter,
                    normalizedPreview.length > USERNAME_MAX_LEN && st.counterWarn,
                  ]}
                >
                  {normalizedPreview.length} / {USERNAME_MAX_LEN}
                </Text>
              </View>
              <TextInput
                testID="username-modal-input"
                value={draft}
                onChangeText={next => {
                  setDraft(next);
                  if (serverError) setServerError(null);
                }}
                onBlur={() => setTouched(true)}
                maxLength={USERNAME_MAX_LEN}
                placeholder={profile?.displayName ? `e.g. ${profile.displayName}` : 'Enter your name'}
                placeholderTextColor="#9A9186"
                autoCapitalize="words"
                autoCorrect={false}
                returnKeyType="done"
                editable={!saving}
                autoFocus
                onSubmitEditing={() => {
                  if (canSubmit) void handleSave();
                }}
                style={[
                  st.input,
                  errorMessage ? st.inputError : validation.ok ? st.inputValid : null,
                ]}
                accessibilityLabel="Leaderboard username"
              />

              {errorMessage ? (
                <View style={st.feedbackRow} testID="username-modal-error">
                  <Icon name="lorc/laser-warning" size={14} color={COLORS.redSurface} noShadow />
                  <Text style={st.errorText}>{errorMessage}</Text>
                </View>
              ) : (
                <View style={st.feedbackRow}>
                  <Icon
                    name="lorc/checked-shield"
                    size={14}
                    color={validation.ok ? COLORS.tealSurface : '#78716C'}
                    noShadow
                  />
                  <Text style={[st.hintText, validation.ok && st.hintTextValid]}>
                    {validation.ok
                      ? 'Looks great! Ready to save.'
                      : `${USERNAME_MIN_LEN}–${USERNAME_MAX_LEN} characters · letters, numbers, spaces, or _ - . '`}
                  </Text>
                </View>
              )}
            </View>

            {/* Global Propagation Reassurance */}
            <View style={st.infoBox}>
              <Icon name="lorc/trophy" size={15} color="#92400E" noShadow />
              <Text style={st.infoText}>
                Updating your username updates all of your past and future leaderboard entries and shared replays.
              </Text>
            </View>

            {/* Actions */}
            <View style={st.actionsRow}>
              <StitchedButton
                testID="username-modal-cancel"
                variant="cream"
                size="md"
                disabled={saving}
                label="Cancel"
                accessibilityLabel="Cancel"
                onPress={() => {
                  sfx('click');
                  onClose();
                }}
              />
              <View style={st.saveBtnWrap}>
                <StitchedButton
                  testID="username-modal-save"
                  variant="gold"
                  size="md"
                  fullWidth
                  disabled={!canSubmit}
                  accessibilityLabel="Save Username"
                  onPress={() => void handleSave()}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color={INK} />
                  ) : (
                    <View style={st.saveBtnRow}>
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
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  scrim: {
    backgroundColor: 'rgba(24, 18, 14, 0.74)',
  },
  cardWrap: {
    width: '100%',
    maxWidth: 428,
  },
  frameOuter: {
    width: '100%',
  },
  frameInner: {
    overflow: 'hidden',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 280,
  },
  headerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: {
    flexShrink: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#6E5015',
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    color: PAPER.ink,
  },
  body: {
    padding: 14,
    gap: 12,
  },
  previewCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#D1C0A5',
    backgroundColor: PAPER.creamDeep,
  },
  previewStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  previewTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  previewNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  previewNamePlaceholder: {
    opacity: 0.6,
  },
  youPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.tealSurface,
    borderWidth: 1.5,
    borderColor: INK,
  },
  youPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.5,
  },
  previewMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  previewSub: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
    flexShrink: 1,
  },
  previewTag: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#78716C',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  fieldBlock: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: INK,
  },
  counter: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  counterWarn: {
    color: COLORS.redSurface,
  },
  input: {
    minHeight: 46,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 2,
    borderColor: INK,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: BODY_FONT,
    fontSize: 15,
    fontWeight: '800',
    color: INK,
  },
  inputError: {
    borderColor: COLORS.redSurface,
    backgroundColor: '#FEF2F2',
  },
  inputValid: {
    borderColor: COLORS.tealSurface,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 18,
  },
  hintText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
    lineHeight: 16,
  },
  hintTextValid: {
    color: COLORS.tealSurface,
  },
  errorText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.redSurface,
    lineHeight: 16,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E5C453',
    backgroundColor: '#FFFBEB',
  },
  infoText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#78350F',
    lineHeight: 17,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  saveBtnWrap: {
    flex: 1,
  },
  saveBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  saveBtnText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: PAPER.ink,
  },
});

export default UsernameModal;
