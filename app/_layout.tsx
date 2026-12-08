import "../global.css";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WardrobeProvider } from "@/context/WardrobeContext";
import { FeedbackProvider } from "@/feedback/FeedbackContext";
import { SpotlightAppProvider } from "@/spotlight";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import { StyleStoreHost } from "@/components/wardrobe/StyleStoreModal";
import { RewardsStudioHost } from "@/dev/RewardsStudioHost";
import { initAudio } from "@/utils/sounds";
import { installPerfWatchdog } from "@/utils/perfWatchdog";
import { useAppFonts } from "@/utils/fonts";
import { startAnalytics } from "@/analytics/posthog";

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
  // does not exist and Expo Web mounts client-side via createRoot (non-hydrating).
  // Render SEO <Head> metadata + a warm background shell during SSR so static HTML
  // never flashes wrong fresh-save UI or dead non-interactive buttons before JS boots.
  const isWebSsr = Platform.OS === "web" && typeof window === "undefined";

  return (
    <SafeAreaProvider>
      {Platform.OS === "web" && (
        <Head>
          <title>TrioEvo — Pattern-Matching Roguelike</title>
        </Head>
      )}
      {isWebSsr ? (
        <View style={{ flex: 1, backgroundColor: "#FDF6EC" }} />
      ) : (
        <AppErrorBoundary>
          <WardrobeProvider hasGlobalHost>
            <FeedbackProvider>
              <SpotlightAppProvider>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    title: "TrioEvo — Pattern-Matching Roguelike",
                  }}
                />
                <StatusBar style="dark" />
                <StyleStoreHost />
                <RewardsStudioHost />
              </SpotlightAppProvider>
            </FeedbackProvider>
          </WardrobeProvider>
        </AppErrorBoundary>
      )}
    </SafeAreaProvider>
  );
}
