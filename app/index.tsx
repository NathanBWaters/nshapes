import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import Game from "@/components/Game";
import { useWardrobe } from "@/context/WardrobeContext";
import { COLORS } from "@/utils/colors";
import { LEVELS } from "@/adventure/data/levels";
import { parseShareUrlParams } from "@/adventure/dailySeed";
import { STARTER_DECK_BY_ID } from "@/prism";
import type { StarterDeckId } from "@/prism";
import { LabsStorage } from "@/utils/freePlayStorage";

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

const VALID_LEVEL_IDS = new Set(LEVELS.map(l => l.id));

export default function Home() {
  const params = useLocalSearchParams<{
    autoplayer?: string;
    labs?: string;
    mode?: string;
    seed?: string;
    daily?: string;
    deck?: string;
    level?: string;
    fighter?: string;
    asc?: string;
    coop?: string;
    coopServer?: string;
    coopserver?: string;
    style?: string;
    friend?: string;
    replay?: string;
    r?: string;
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
  for (const key of ['mode', 'seed', 'daily', 'deck', 'level', 'fighter', 'asc', 'coop', 'coopServer', 'coopserver', 'friend', 'replay', 'r'] as const) {
    const val = firstParam(params[key]);
    if (val !== undefined) queryParts.push(`${encodeURIComponent(key)}=${encodeURIComponent(val)}`);
  }
  const parsed = parseShareUrlParams(queryParts.join('&'));

  const isAutoPlayer = firstParam(params.autoplayer) === 'true';
  const rawLabs = firstParam(params.labs)?.toLowerCase();
  const labsEnabled = LabsStorage.isEnabled(rawLabs === '1' || rawLabs === 'true');

  const initialLevelId =
    parsed.levelId && VALID_LEVEL_IDS.has(parsed.levelId) ? parsed.levelId : undefined;
  const initialMode =
    parsed.mode === 'prism' && !labsEnabled
      ? undefined
      : parsed.mode ?? (parsed.coop ? (initialLevelId ? 'adventure' : 'summit') : undefined);
  const initialDeckId =
    parsed.deckId && parsed.deckId in STARTER_DECK_BY_ID
      ? (parsed.deckId as StarterDeckId)
      : undefined;

  // Each full-screen mode & modal manages its own safe-area insets directly so
  // biome/battle backdrops run edge-to-edge without double notch/home-bar padding.
  return (
    <View className="flex-1" style={{ backgroundColor: COLORS.paperBeige }}>
      <Game
        autoPlayer={isAutoPlayer}
        labsEnabled={labsEnabled}
        initialMode={initialMode}
        initialSeed={parsed.seedRaw}
        initialNumericSeed={parsed.seedNumeric}
        initialDaily={Boolean(parsed.daily)}
        initialDailyDate={parsed.dailyDate}
        initialDeckId={initialDeckId}
        initialLevelId={initialLevelId}
        initialFighter={parsed.fighter}
        initialAscension={parsed.ascension}
        initialCoopCode={parsed.coop}
        initialCoopServer={parsed.coopServer}
        initialFriendCode={parsed.friend}
        initialReplayId={parsed.replay}
      />
    </View>
  );
}
