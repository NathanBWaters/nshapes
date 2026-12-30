import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import Game from "@/components/Game";
import { useWardrobe } from "@/context/WardrobeContext";
import {
  getCrazyGamesInviteParam,
  isCrazyGamesInstantMultiplayer,
  subscribeCrazyGamesJoinRoom,
} from "@/platform/crazygames";
import { COLORS } from "@/utils/colors";
import { parseShareLink, readRoomCode } from "@/utils/shareLink";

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
  const [liveCrazyGamesCoop, setLiveCrazyGamesCoop] = useState<string | undefined>(undefined);

  const rawStyle = firstParam(params.style)?.trim();
  useEffect(() => {
    if (!rawStyle || rawStyle === '0' || rawStyle.toLowerCase() === 'false') return;
    if (openedStyleFromUrlRef.current) return;
    openedStyleFromUrlRef.current = true;
    openStyleStore(rawStyle === '1' || rawStyle.toLowerCase() === 'true' ? undefined : rawStyle);
  }, [rawStyle, openStyleStore]);

  useEffect(() => {
    return subscribeCrazyGamesJoinRoom((inviteParams) => {
      const code = readRoomCode(inviteParams.coop ?? inviteParams.roomId ?? inviteParams.roomCode);
      if (code) setLiveCrazyGamesCoop(code);
    });
  }, []);

  const cgInviteCoop = readRoomCode(getCrazyGamesInviteParam("coop"));
  const instantMultiplayer = isCrazyGamesInstantMultiplayer();

  const parsed = parseShareLink({
    fighter: firstParam(params.fighter),
    coop: liveCrazyGamesCoop ?? firstParam(params.coop) ?? cgInviteCoop,
    coopServer: firstParam(params.coopServer) ?? firstParam(params.coopserver),
  });

  // Each full-screen mode & modal manages its own safe-area insets directly so
  // backdrops run edge-to-edge without double notch/home-bar padding.
  return (
    <View className="flex-1" style={{ backgroundColor: COLORS.paperBeige }}>
      <Game
        initialFighter={parsed.fighter}
        initialCoopCode={parsed.coop}
        initialCoopServer={parsed.coopServer}
        initialInstantMultiplayer={instantMultiplayer}
      />
    </View>
  );
}
