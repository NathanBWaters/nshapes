import "../global.css";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WardrobeProvider, useWardrobe } from "@/context/WardrobeContext";
import { FeedbackProvider } from "@/feedback/FeedbackContext";
import { SpotlightAppProvider } from "@/spotlight";
import { EvoCounterExplainerProvider } from "@/adventure/components/EvoCounterExplainer";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import { RewardsStudioHost } from "@/dev/RewardsStudioHost";
import { LazyModalBoundary } from "@/utils/lazySplit";
import { LazyStyleStoreModal } from "@/utils/lazyRegistry";
import { initAudio } from "@/utils/sounds";
import { installPerfWatchdog } from "@/utils/perfWatchdog";
import { useAppFonts } from "@/utils/fonts";
import { startAnalytics } from "@/analytics/posthog";

function LazyStyleStoreHost() {
  const { isStoreOpen, storeCharacter, closeStyleStore } = useWardrobe();
  const [hasOpened, setHasOpened] = useState(isStoreOpen);

  if (isStoreOpen && !hasOpened) {
    setHasOpened(true);
  }
  if (!hasOpened) return null;

  return (
    <LazyModalBoundary>
      <LazyStyleStoreModal
        visible={isStoreOpen}
        onClose={closeStyleStore}
        initialCharacter={storeCharacter}
      />
    </LazyModalBoundary>
  );
}

export default function RootLayout() {
  useAppFonts();

  useEffect(() => {
    const stopWatchdog = installPerfWatchdog();
    initAudio();
    startAnalytics();
    return stopWatchdog;
  }, []);

  // Reset residual viewport scroll offset on mobile web orientation/viewport resize
  // so WebKit/Safari hit-testing stays aligned with rendered buttons after rotation.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const win = window;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const scrollTop = () => {
      if (typeof win.scrollTo === "function") win.scrollTo(0, 0);
    };
    const resetScroll = () => {
      scrollTop();
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        scrollTop();
      }, 120);
    };
    const hasWinListeners =
      typeof win.addEventListener === "function" &&
      typeof win.removeEventListener === "function";
    if (hasWinListeners) {
      win.addEventListener("orientationchange", resetScroll, { passive: true });
    }
    const vv = win.visualViewport;
    const hasVvListeners =
      typeof vv?.addEventListener === "function" &&
      typeof vv?.removeEventListener === "function";
    if (hasVvListeners) {
      vv.addEventListener("resize", resetScroll, { passive: true });
    }
    return () => {
      if (hasWinListeners && typeof win.removeEventListener === "function") {
        win.removeEventListener("orientationchange", resetScroll);
      }
      if (hasVvListeners && typeof vv?.removeEventListener === "function") {
        vv.removeEventListener("resize", resetScroll);
      }
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, []);

  // Expo Router static web export renders HTML in Node where localStorage/MMKV
  // does not exist, then hydrates via `hydrateRoot` (`__EXPO_ROUTER_HYDRATE__=true`).
  // Match the SSR warm shell on hydration Pass 1 (zero React #418 hydration error!)
  // then immediately mount the live client tree on commit. On native, Jest, and dev
  // (`__EXPO_ROUTER_HYDRATE__` unset), `clientReady` starts `true` synchronously.
  const [clientReady, setClientReady] = useState(
    () =>
      Platform.OS !== "web" ||
      (typeof window !== "undefined" &&
        !(globalThis as { __EXPO_ROUTER_HYDRATE__?: unknown })
          .__EXPO_ROUTER_HYDRATE__)
  );
  useEffect(() => {
    if (!clientReady) setClientReady(true);
  }, [clientReady]);

  return (
    <SafeAreaProvider>
      {Platform.OS === "web" && (
        <Head>
          <title>TrioEvo — Pattern-Matching Roguelike</title>
        </Head>
      )}
      {!clientReady ? (
        <View style={{ flex: 1, backgroundColor: "#FDF6EC" }} />
      ) : (
        <AppErrorBoundary>
          <WardrobeProvider hasGlobalHost>
            <FeedbackProvider>
              <EvoCounterExplainerProvider>
                <SpotlightAppProvider>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      title: "TrioEvo — Pattern-Matching Roguelike",
                    }}
                  />
                  <StatusBar style="dark" />
                  <LazyStyleStoreHost />
                  <RewardsStudioHost />
                </SpotlightAppProvider>
              </EvoCounterExplainerProvider>
            </FeedbackProvider>
          </WardrobeProvider>
        </AppErrorBoundary>
      )}
    </SafeAreaProvider>
  );
}
