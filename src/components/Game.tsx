/** The whole app in two screens: the main menu, and Summit Peak. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { band } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useScreenTransition, type ScreenDirection } from './ScreenTransition';
import { giveWonLooks } from '@/lab/progress';
import type { CharacterName } from '@/types';
import { COLORS } from '@/utils/colors';
import { findCoopComeback } from '@/coop/seats';
import { LazyLabMode, LazySettingsSheet, LazyStyleStoreModal } from '@/utils/lazyRegistry';
import { LazyModalBoundary, LazyScreenBoundary, prefetchOnIdle } from '@/utils/lazySplit';
import { MS } from '@/utils/motion';
import {
  isCrazyGamesOfflineMode,
  markLoadingStopped,
  setGameplayActive,
} from '@/platform/crazygames';
import MainMenu from './MainMenu';

type Way = 'demo' | 'pick' | 'resume' | 'party';
interface Climb {
  way: Way;
  coopCode?: string;
  coopServer?: string;
  fighter?: CharacterName;
  instantMultiplayer?: boolean;
}

interface GameProps {
  /** From a party link. */
  initialCoopCode?: string;
  initialCoopServer?: string;
  initialFighter?: CharacterName;
  /** From CrazyGames `SDK.game.isInstantMultiplayer`. */
  initialInstantMultiplayer?: boolean;
}

const Game: React.FC<GameProps> = ({
  initialCoopCode,
  initialCoopServer,
  initialFighter,
  initialInstantMultiplayer = false,
}) => {
  const invite = (): Climb | null => {
    if (initialCoopCode) {
      return { way: 'party', coopCode: initialCoopCode, coopServer: initialCoopServer, fighter: initialFighter };
    }
    if (initialInstantMultiplayer && !isCrazyGamesOfflineMode()) {
      return {
        way: 'party',
        coopServer: initialCoopServer,
        fighter: initialFighter,
        instantMultiplayer: true,
      };
    }
    return null;
  };
  const [climb, setClimb] = useState<Climb | null>(invite);
  const answeredRef = useRef(initialCoopCode);
  const [options, setOptions] = useState<'never' | 'open' | 'closed'>('never');
  const [resets, setResets] = useState(0);
  const transition = useScreenTransition({ enterOnMount: false, axis: 'y', durationMs: MS.quick });

  // Signal CrazyGames `SDK.game.loadingStop()` once the initial screen mounts.
  useEffect(() => {
    markLoadingStopped();
  }, []);

  const go = useCallback((next: Climb | null, direction: ScreenDirection) => {
    if (typeof band?.cushion === 'function') band.cushion(3.2);
    transition.go(() => setClimb(next), direction);
  }, [transition]);
  const open = (way: Way) => go({ way, coopServer: initialCoopServer }, 1);

  // A party link opened while the app is already running.
  useEffect(() => {
    if (!initialCoopCode || answeredRef.current === initialCoopCode) return;
    answeredRef.current = initialCoopCode;
    go({ way: 'party', coopCode: initialCoopCode, coopServer: initialCoopServer, fighter: initialFighter }, 1);
  }, [go, initialCoopCode, initialCoopServer, initialFighter]);

  // Wins from before there were looks, or from a restored game, dress the wardrobe too.
  useEffect(() => { giveWonLooks(); }, [resets]);

  const atMenu = climb === null;
  useEffect(() => {
    if (atMenu) {
      setGameplayActive(false);
      answeredRef.current = undefined;
    }
  }, [atMenu]);

  useEffect(() => {
    if (!atMenu) return;
    return prefetchOnIdle([LazyLabMode.preload, LazySettingsSheet.preload, LazyStyleStoreModal.preload], 1800, 450);
  }, [atMenu]);

  useAndroidBackHandler(() => {
    if (options !== 'open') return false;
    setOptions('closed');
    return true;
  }, atMenu);

  const changed = () => setResets(n => n + 1);

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.screen, transition.style]} pointerEvents={transition.leaving ? 'none' : 'auto'}>
        {climb ? (
          <LazyScreenBoundary>
            <LazyLabMode key={`${climb.way}-${climb.coopCode ?? ''}`} onExit={() => go(null, -1)}
              demo={climb.way === 'demo'} resume={climb.way === 'resume'} party={climb.way === 'party'}
              instantMultiplayer={climb.instantMultiplayer}
              initialCoopCode={climb.coopCode} initialCoopServer={climb.coopServer} initialFighter={climb.fighter} />
          </LazyScreenBoundary>
        ) : (
          <>
            <MainMenu key={`menu-${resets}`} paused={options === 'open'}
              onDemo={() => open('demo')} onStart={() => open('pick')} onResume={() => open('resume')} onParty={() => go({ way: 'party', coopCode: findCoopComeback()?.code, coopServer: initialCoopServer }, 1)}
              onSelectOptions={() => setOptions('open')} />
            {options !== 'never' && (
              <LazyModalBoundary>
                <LazySettingsSheet visible={options === 'open'} onClose={() => setOptions('closed')}
                  onResetGame={changed} onSaveRestored={changed} onReplayWalkthrough={() => { setOptions('closed'); open('demo'); }} />
              </LazyModalBoundary>
            )}
          </>
        )}
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.paperBeige, overflow: 'hidden' },
  screen: { flex: 1 },
});

export default Game;
