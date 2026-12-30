import "../global.css";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Stack } from "expo-router";
import Head from "expo-router/head";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WardrobeProvider, useWardrobe } from "@/context/WardrobeContext";
import { SpotlightAppProvider } from "@/spotlight";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { LazyModalBoundary } from "@/utils/lazySplit";
import { LazyStyleStoreModal } from "@/utils/lazyRegistry";
import { initAudio } from "@/utils/sounds";
import { installPerfWatchdog } from "@/utils/perfWatchdog";
import { useAppFonts } from "@/utils/fonts";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { startAnalytics } from "@/analytics/posthog";
import { initCrazyGamesSdk, isCrazyGamesBuild } from "@/platform/crazygames";

const BLOCKED_SCROLL_KEYS = new Set([
  " ",
  "Spacebar",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!target || typeof (target as { tagName?: unknown }).tagName !== "string") return false;
  const el = target as HTMLElement;
  const tag = el.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el.isContentEditable);
};

const isInsideScrollableContainer = (target: EventTarget | null): boolean => {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof window.getComputedStyle !== "function") {
    return false;
  }
  let node = target as HTMLElement | null;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.nodeType === 1) {
      const cs = window.getComputedStyle(node);
      const oy = cs.overflowY;
      const ox = cs.overflowX;
      if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight + 1) return true;
      if ((ox === "auto" || ox === "scroll") && node.scrollWidth > node.clientWidth + 1) return true;
    }
    node = node.parentElement;
  }
  return false;
};

const IS_DEV = typeof __DEV__ !== "undefined" && __DEV__;

const DevFeedbackProvider: React.FC<{ children: React.ReactNode }> = IS_DEV
  ? (require("@/feedback/FeedbackContext") as typeof import("@/feedback/FeedbackContext")).FeedbackProvider
  : ({ children }) => <>{children}</>;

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

  // Web UX compliance guards: prevent Space/Arrow browser page scrolling,
  // right-click context menu, and outer-page wheel scrolling outside scrollable containers.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || typeof document === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!BLOCKED_SCROLL_KEYS.has(e.key)) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };
    const handleContextMenu = (e: MouseEvent) => {
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
    };
    const handleWheel = (e: WheelEvent) => {
      if (isInsideScrollableContainer(e.target)) return;
      e.preventDefault();
    };
    const hasWin = typeof window.addEventListener === "function" && typeof window.removeEventListener === "function";
    const hasDoc = typeof document.addEventListener === "function" && typeof document.removeEventListener === "function";
    const blockContextMenu = isCrazyGamesBuild();
    if (hasWin) {
      window.addEventListener("keydown", handleKeyDown, { passive: false });
      window.addEventListener("wheel", handleWheel, { passive: false });
    }
    if (hasDoc && blockContextMenu) {
      document.addEventListener("contextmenu", handleContextMenu);
    }
    return () => {
      if (hasWin) {
        window.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("wheel", handleWheel);
      }
      if (hasDoc && blockContextMenu) {
        document.removeEventListener("contextmenu", handleContextMenu);
      }
    };
  }, []);

  // Expo Router static web export renders HTML in Node where localStorage/MMKV
  // does not exist, then hydrates via `hydrateRoot` (`__EXPO_ROUTER_HYDRATE__=true`).
  // Match the SSR warm shell on hydration Pass 1 (zero React #418 hydration error!)
  // then immediately mount the live client tree on commit. On CrazyGames web builds,
  // await `initCrazyGamesSdk()` first so cloud saves hydrate before mounting Game.
  const needsCrazyGamesBoot = Platform.OS === "web" && isCrazyGamesBuild();
  const [clientReady, setClientReady] = useState(
    () =>
      !needsCrazyGamesBoot &&
      (Platform.OS !== "web" ||
        (typeof window !== "undefined" &&
          !(globalThis as { __EXPO_ROUTER_HYDRATE__?: unknown })
            .__EXPO_ROUTER_HYDRATE__))
  );
  useEffect(() => {
    if (clientReady) return;
    if (!needsCrazyGamesBoot) {
      setClientReady(true);
      return;
    }
    let cancelled = false;
    void initCrazyGamesSdk().finally(() => {
      if (!cancelled) setClientReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [clientReady, needsCrazyGamesBoot]);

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
              </SpotlightAppProvider>
            </DevFeedbackProvider>
          </WardrobeProvider>
        </AppErrorBoundary>
      )}
    </SafeAreaProvider>
  );
}
