import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import Game from "@/components/Game";
import { useWardrobe } from "@/context/WardrobeContext";
import { COLORS } from "@/utils/colors";
import { parseShareUrlParams } from "@/adventure/dailySeed";

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

export default function Home() {
  const params = useLocalSearchParams<{
    fighter?: string;
    coop?: string;
    coopServer?: string;
    coopserver?: string;
    style?: string;
  }>();
  const { openStyleStore } = useWardrobe();
  const openedStyleFromUrlRef = useRef(false);

  const rawStyle = firstParam(params.style)?.trim();
  useEffect(() => {
    if (!rawStyle || rawStyle === '0' || rawStyle.toLowerCase() === 'false') return;
    if (openedStyleFromUrlRef.current) return;
    openedStyleFromUrlRef.current = true;
    openStyleStore(rawStyle === '1' || rawStyle.toLowerCase() === 'true' ? undefined : rawStyle);
  }, [rawStyle, openStyleStore]);

  const queryParts: string[] = [];
  for (const key of ['fighter', 'coop', 'coopServer', 'coopserver'] as const) {
    const val = firstParam(params[key]);
    if (val !== undefined) queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
  }
  const parsed = parseShareUrlParams(queryParts.join('&'));

  // Each full-screen mode & modal manages its own safe-area insets directly so
  // backdrops run edge-to-edge without double notch/home-bar padding.
  return (
    <View className="flex-1" style={{ backgroundColor: COLORS.paperBeige }}>
      <Game initialFighter={parsed.fighter} initialCoopCode={parsed.coop} initialCoopServer={parsed.coopServer} />
    </View>
  );
}
