import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { COLORS, RADIUS } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { MONO_FONT } from '@/utils/fonts';
import { toFriendlyError } from '@/utils/friendlyError';

interface State { hasError: boolean; errorMessage: string; friendlyMessage: string; showDetails: boolean; copied: boolean; }
interface Props { children: React.ReactNode; }

const IS_DEV = typeof __DEV__ !== 'undefined' && Boolean(__DEV__);

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, errorMessage: '', friendlyMessage: '', showDetails: false, copied: false };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const errorMessage = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? 'Unknown error');
    const friendlyMessage = toFriendlyError(error, 'Something hiccuped — tap below to jump right back in!');
    return { hasError: true, errorMessage, friendlyMessage, showDetails: false, copied: false };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[AppErrorBoundary]', error, info?.componentStack);
  }

  private handleReset = () => { this.setState({ hasError: false, errorMessage: '', friendlyMessage: '', showDetails: false, copied: false }); };

  private handleToggleDetails = () => { this.setState(prev => ({ showDetails: !prev.showDetails })); };

  private handleReload = async () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) { window.location.reload(); return; }
      const Updates = await import('expo-updates');
      if (Updates && typeof Updates.reloadAsync === 'function') { await Updates.reloadAsync(); return; }
    } catch { /* Fallback to clearing boundary state */ }
    this.handleReset();
  };

  private handleCopy = async () => {
    if (await copyToClipboard(this.state.errorMessage || 'Unknown error')) this.setState({ copied: true });
  };

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <SafeAreaInsetsContext.Consumer>
        {(rawInsets) => {
          const insets = rawInsets ?? { top: 0, bottom: 0, left: 0, right: 0 };
          return (
            <View testID="app-error-boundary" style={[styles.root, {
              paddingTop: Math.max(20, insets.top + 12), paddingBottom: Math.max(20, insets.bottom + 12),
              paddingLeft: Math.max(20, insets.left + 12), paddingRight: Math.max(20, insets.right + 12),
            }]}>
              <View style={styles.card}>
                <Text style={styles.eyebrow}>TRIOEVO</Text>
                <Text style={styles.title}>Something hiccuped</Text>
                <Text style={styles.body}>
                  Your saved progress is safe on your device. Tap below to jump right back in!
                </Text>
                {IS_DEV && Boolean(this.state.errorMessage) && (
                  <View style={styles.detailsWrap}>
                    <Pressable
                      accessibilityRole="button"
                      testID="error-boundary-toggle-details"
                      onPress={this.handleToggleDetails}
                      style={({ pressed }) => [styles.detailsToggle, pressed && styles.pressed]}
                    >
                      <Text style={styles.detailsToggleText}>
                        {this.state.showDetails ? 'Hide technical details ▴' : 'Show technical details ▾'}
                      </Text>
                    </Pressable>
                    {this.state.showDetails && (
                      <ScrollView style={styles.errorBox} contentContainerStyle={styles.errorBoxContent} testID="error-boundary-details">
                        <Text style={styles.errorText} selectable>{this.state.errorMessage}</Text>
                      </ScrollView>
                    )}
                  </View>
                )}
                <View style={styles.actions}>
                  <Pressable accessibilityRole="button" testID="error-boundary-retry" onPress={this.handleReset}
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}>
                    <Text style={styles.primaryBtnText}>RETURN TO GAME</Text>
                  </Pressable>
                  <View style={styles.secondaryRow}>
                    <Pressable accessibilityRole="button" testID="error-boundary-reload" onPress={() => void this.handleReload()}
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}>
                      <Text style={styles.secondaryBtnText}>RELOAD APP</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" testID="error-boundary-copy" onPress={() => void this.handleCopy()}
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}>
                      <Text style={styles.secondaryBtnText}>{this.state.copied ? 'COPIED ✓' : 'COPY DETAILS'}</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>
          );
        }}
      </SafeAreaInsetsContext.Consumer>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 420, backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 22, gap: 12 },
  eyebrow: { fontSize: 11, fontWeight: '800', letterSpacing: 1.5, color: COLORS.logicTeal },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.deepOnyx },
  body: { fontSize: 14, lineHeight: 20, color: COLORS.slateCharcoal },
  detailsWrap: { gap: 6 },
  detailsToggle: { alignSelf: 'flex-start', paddingVertical: 4 },
  detailsToggleText: { fontSize: 12, fontWeight: '700', color: COLORS.logicTeal },
  errorBox: { maxHeight: 110, backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.button, borderWidth: 1, borderColor: '#D6D0C4' },
  errorBoxContent: { padding: 10 },
  errorText: { fontSize: 11, fontFamily: MONO_FONT, color: COLORS.slateCharcoal },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: { backgroundColor: COLORS.actionYellow, borderRadius: RADIUS.button, borderWidth: 2, borderColor: COLORS.slateCharcoal, paddingVertical: 13, alignItems: 'center' },
  primaryBtnText: { fontSize: 15, fontWeight: '800', color: COLORS.deepOnyx, letterSpacing: 0.6 },
  secondaryRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: { flex: 1, backgroundColor: COLORS.paperBeige, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: COLORS.slateCharcoal, paddingVertical: 10, alignItems: 'center' },
  secondaryBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.slateCharcoal, letterSpacing: 0.4 },
  pressed: { opacity: 0.85 },
});

export default AppErrorBoundary;
