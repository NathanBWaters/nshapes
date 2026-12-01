import "../global.css";
import { useEffect } from "react";
import { Platform } from "react-native";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TutorialProvider } from "@/context/TutorialContext";
import { KeywordProvider } from "@/context/KeywordContext";
import { WardrobeProvider } from "@/context/WardrobeContext";
import { SpotlightAppProvider } from "@/spotlight";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import KeywordTooltip from "@/components/KeywordTooltip";
import { StyleStoreHost } from "@/components/wardrobe/StyleStoreModal";
import { initAudio, preloadAllSounds } from "@/utils/sounds";
import { installPerfWatchdog } from "@/utils/perfWatchdog";
import { LevelProgressStorage } from "@/utils/storage";
import { useAppFonts } from "@/utils/fonts";
import { startAnalytics } from "@/analytics/posthog";

export default function RootLayout() {
  useAppFonts();

  // Initialize audio system, preload sounds, migrate old save data, and arm the perf watchdog
  useEffect(() => {
    const stopWatchdog = installPerfWatchdog();
    initAudio();
    preloadAllSounds();
    // Migrate old save format to new level-based system
    LevelProgressStorage.migrateFromOldSaveFormat();
    // Anonymous gameplay analytics (src/analytics): sends anything queued from last time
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

  return (
    <SafeAreaProvider>
      {Platform.OS === "web" && (
        <Head>
          <title>NShapes — Pattern-Matching Roguelike</title>
        </Head>
      )}
      <AppErrorBoundary>
        <WardrobeProvider hasGlobalHost>
          <KeywordProvider>
            <TutorialProvider>
              <SpotlightAppProvider>
                <Stack
                  screenOptions={{
                    headerShown: false,
                    title: "NShapes — Pattern-Matching Roguelike",
                  }}
                />
                <StatusBar style="dark" />
                <KeywordTooltip />
                <StyleStoreHost />
              </SpotlightAppProvider>
            </TutorialProvider>
          </KeywordProvider>
        </WardrobeProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}
