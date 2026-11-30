import React, { useEffect, useRef } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import Game from "@/components/Game";
import { useWardrobe } from "@/context/WardrobeContext";
import { COLORS } from "@/utils/colors";
import { FIGHTERS } from "@/adventure/data/fighters";
import { LEVELS } from "@/adventure/data/levels";
import { isValidDateKey, normalizeCoopRoomCode, parseNumericSeed } from "@/adventure/dailySeed";
import { normalizeFriendCode, normalizeReplayId } from "@/social/protocol";
import { STARTER_DECK_BY_ID, normalizeSeed } from "@/prism";
import type { StarterDeckId } from "@/prism";
import type { CharacterName } from "@/types";
import { LabsStorage } from "@/utils/freePlayStorage";

const firstParam = (val?: string | string[]): string | undefined =>
  Array.isArray(val) ? val[0] : val;

const VALID_LEVEL_IDS = new Set(LEVELS.map(l => l.id));
const FIGHTER_NAMES: readonly CharacterName[] = FIGHTERS.map(f => f.name);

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

  const isAutoPlayer = firstParam(params.autoplayer) === 'true';
  const rawLabs = firstParam(params.labs)?.toLowerCase();
  const urlLabsEnabled = rawLabs === '1' || rawLabs === 'true';
  const labsEnabled = LabsStorage.isEnabled(urlLabsEnabled);

  const initialCoopCode = normalizeCoopRoomCode(firstParam(params.coop));
  const initialCoopServer = (
    firstParam(params.coopServer) ?? firstParam(params.coopserver)
  )?.trim() || undefined;
  const initialFriendCode = normalizeFriendCode(firstParam(params.friend));
  const initialReplayId = normalizeReplayId(firstParam(params.replay) ?? firstParam(params.r));

  const rawMode = firstParam(params.mode)?.toLowerCase();
  const initialMode =
    rawMode === 'prism' && labsEnabled
      ? ('prism' as const)
      : rawMode === 'summit' || rawMode === 'spire' || (!rawMode && Boolean(initialCoopCode))
        ? ('summit' as const)
        : rawMode === 'adventure'
          ? ('adventure' as const)
          : rawMode === 'freeplay' || rawMode === 'free_play'
            ? ('freeplay' as const)
            : undefined;

  const rawSeed = firstParam(params.seed);
  const initialSeed = rawSeed ? normalizeSeed(rawSeed) || undefined : undefined;
  const initialNumericSeed = parseNumericSeed(rawSeed);

  const rawDaily = firstParam(params.daily);
  const initialDaily = Boolean(
    rawDaily && rawDaily !== '0' && rawDaily.toLowerCase() !== 'false'
  );
  const initialDailyDate =
    rawDaily && isValidDateKey(rawDaily) ? rawDaily.trim() : undefined;

  const rawDeck = firstParam(params.deck) as StarterDeckId | undefined;
  const initialDeckId = rawDeck && rawDeck in STARTER_DECK_BY_ID ? rawDeck : undefined;

  const rawLevel = firstParam(params.level)?.trim();
  const initialLevelId = rawLevel && VALID_LEVEL_IDS.has(rawLevel) ? rawLevel : undefined;

  const rawFighter = firstParam(params.fighter)?.trim().toLowerCase();
  const initialFighter = rawFighter
    ? FIGHTER_NAMES.find(n => n.toLowerCase() === rawFighter)
    : undefined;

  const rawAsc = firstParam(params.asc)?.trim();
  const initialAscension =
    rawAsc && /^\d+$/.test(rawAsc)
      ? Math.max(0, Math.min(20, Number.parseInt(rawAsc, 10)))
      : undefined;

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: COLORS.paperBeige }}>
      <View className="flex-1">
        <Game
          autoPlayer={isAutoPlayer}
          labsEnabled={labsEnabled}
          initialMode={initialMode}
          initialSeed={initialSeed}
          initialNumericSeed={initialNumericSeed}
          initialDaily={initialDaily}
          initialDailyDate={initialDailyDate}
          initialDeckId={initialDeckId}
          initialLevelId={initialLevelId}
          initialFighter={initialFighter}
          initialAscension={initialAscension}
          initialCoopCode={initialCoopCode}
          initialCoopServer={initialCoopServer}
          initialFriendCode={initialFriendCode}
          initialReplayId={initialReplayId}
        />
      </View>
    </SafeAreaView>
  );
}
