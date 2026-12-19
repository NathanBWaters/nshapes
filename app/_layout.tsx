import "../global.css";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WardrobeProvider, useWardrobe } from "@/context/WardrobeContext";
import { SpotlightAppProvider } from "@/spotlight";
import { EvoCounterExplainerProvider } from "@/adventure/components/EvoCounterExplainer";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { LazyModalBoundary } from "@/utils/lazySplit";
import { LazyStyleStoreModal } from "@/utils/lazyRegistry";
import { initAudio } from "@/utils/sounds";
import { installPerfWatchdog } from "@/utils/perfWatchdog";
import { useAppFonts } from "@/utils/fonts";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { startAnalytics } from "@/analytics/posthog";

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;

const DevFeedbackProvider: React.FC<{ children: React.ReactNode }> = IS_DEV
  ? (require("@/feedback/FeedbackContext") as typeof import("@/feedback/FeedbackContext")).FeedbackProvider
  : ({ children }) => <>{children}</>;

const DevRewardsStudioHost: React.FC = IS_DEV
  ? (require("@/dev/RewardsStudioHost") as typeof import("@/dev/RewardsStudioHost")).RewardsStudioHost
  : () => null;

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
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const stopWatchdog = installPerfWatchdog();
    initAudio();
    startAnalytics();
    return stopWatchdog;
  }, []);

  // Sync `--app-height` to the live mobile browser visual viewport and reset residual
  // viewport scroll offset on orientation/viewport resize so WebKit/Safari hit-testing
  // stays aligned with rendered buttons without `body { position: fixed }` or `-webkit-fill-available`.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const win = window;
    const vv = win.visualViewport;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const syncAppHeight = () => {
      const innerH = typeof win.innerHeight === "number" ? win.innerHeight : 0;
      const vvH = typeof vv?.height === "number" && vv.height > 0 ? vv.height : innerH;
      const vh = innerH > 0 ? Math.min(innerH, vvH) : vvH;
      if (vh > 0 && typeof document !== "undefined") {
        document.documentElement?.style?.setProperty("--app-height", `${Math.round(vh)}px`);
      }
    };
    const scrollTop = () => {
      if (typeof win.scrollTo === "function") win.scrollTo(0, 0);
    };
    const handleViewportChange = () => {
      syncAppHeight();
      scrollTop();
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        syncAppHeight();
        scrollTop();
      }, 120);
    };
    syncAppHeight();
    const hasWinListeners =
      typeof win.addEventListener === "function" &&
      typeof win.removeEventListener === "function";
    if (hasWinListeners) {
      win.addEventListener("resize", handleViewportChange, { passive: true });
      win.addEventListener("orientationchange", handleViewportChange, { passive: true });
    }
    const hasVvListeners =
      typeof vv?.addEventListener === "function" &&
      typeof vv?.removeEventListener === "function";
    if (hasVvListeners) {
      vv.addEventListener("resize", handleViewportChange, { passive: true });
    }
    return () => {
      if (hasWinListeners && typeof win.removeEventListener === "function") {
        win.removeEventListener("resize", handleViewportChange);
        win.removeEventListener("orientationchange", handleViewportChange);
      }
      if (hasVvListeners && typeof vv?.removeEventListener === "function") {
        vv.removeEventListener("resize", handleViewportChange);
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
            <DevFeedbackProvider>
              <EvoCounterExplainerProvider>
                <SpotlightAppProvider>
                  <Stack
                    screenOptions={{
                      headerShown: false,
                      title: "TrioEvo — Pattern-Matching Roguelike",
                      animation: reducedMotion ? "fade" : "fade_from_bottom",
                    }}
                  />
                  <StatusBar style="dark" />
                  <LazyStyleStoreHost />
                  <DevRewardsStudioHost />
                </SpotlightAppProvider>
              </EvoCounterExplainerProvider>
            </DevFeedbackProvider>
          </WardrobeProvider>
        </AppErrorBoundary>
      )}
    </SafeAreaProvider>
  );
}
