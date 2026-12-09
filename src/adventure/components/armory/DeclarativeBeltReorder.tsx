/**
 * Declarative drag-to-reorder for Weapon Belt slots in Camp Armory & LevelPreview.
 *
 * Uses a pure coordinate mapper (`resolveReachableSlotIndex`) so pointer X
 * maps declaratively onto unlocked belt slots (`0 .. unlockedCount - 1`),
 * paired with a horizontal-only `PanResponder` threshold (`|dx| > 6` and
 * `|dx| > |dy| * 1.3`) so taps, double-taps, and vertical ScrollViews never misfire.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { SPRING } from '@/utils/motion';
import { UNDERSTUDY_ID } from '../../data/adventureWeapons';

export interface BeltSlotRect {
  x: number;
  width: number;
}

export interface BeltDragState {
  fromIndex: number;
  targetIndex: number;
}

export const BELT_DRAG_ACTIVATE_DX = 6;
export const BELT_DRAG_RATIO = 1.3;
export const BELT_DRAG_LIFT_SCALE = 1.07;

/**
 * Pure gesture activation predicate: only engage horizontal belt drag when
 * horizontal travel exceeds 6px and clearly beats vertical scroll intent.
 */
export function shouldActivateBeltDrag(
  dx: number,
  dy: number,
  enabled: boolean,
  unlockedCount: number
): boolean {
  if (!enabled || unlockedCount <= 1) return false;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  return absDx > BELT_DRAG_ACTIVATE_DX && absDx > absDy * BELT_DRAG_RATIO;
}

/**
 * Declaratively maps a dragged slot's center X onto the nearest reachable
 * unlocked belt slot (`0 .. unlockedCount - 1`), excluding locked milestones.
 */
export function resolveReachableSlotIndex(
  dragCenterX: number,
  slotRects: readonly BeltSlotRect[],
  unlockedCount: number,
  fallbackIndex: number
): number {
  if (unlockedCount <= 0) return 0;
  const clampedFallback = Math.max(0, Math.min(fallbackIndex, unlockedCount - 1));
  const maxReachable = Math.min(unlockedCount, slotRects.length);
  if (maxReachable <= 0 || !Number.isFinite(dragCenterX)) {
    return clampedFallback;
  }

  let bestIndex = clampedFallback < maxReachable ? clampedFallback : 0;
  let bestDist = Infinity;

  for (let i = 0; i < maxReachable; i++) {
    const rect = slotRects[i];
    if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.width)) continue;
    const center = rect.x + rect.width / 2;
    const dist = Math.abs(dragCenterX - center);
    if (dist < bestDist || (dist === bestDist && i === clampedFallback)) {
      bestDist = dist;
      bestIndex = i;
    }
  }

  return bestIndex;
}

/**
 * Simulates the dragged belt order and returns a live Understudy copy-partner
 * preview string while dragging across slots, or `null` when unaffected.
 */
export function resolveUnderstudyDragPreview(
  charms: readonly string[],
  dragState: BeltDragState | null,
  getWeaponName: (weaponId: string) => string | undefined,
  understudyId: string = UNDERSTUDY_ID
): string | null {
  if (!dragState || dragState.fromIndex === dragState.targetIndex) return null;
  if (
    dragState.fromIndex < 0 ||
    dragState.targetIndex < 0 ||
    dragState.fromIndex >= charms.length ||
    dragState.targetIndex >= charms.length
  ) {
    return null;
  }

  const simulated = [...charms];
  const [moved] = simulated.splice(dragState.fromIndex, 1);
  simulated.splice(dragState.targetIndex, 0, moved);

  const uIdx = simulated.indexOf(understudyId);
  if (uIdx < 0) return null;
  if (uIdx === 0) {
    return 'Preview: Slot 1 Understudy has no partner to its left';
  }
  const partnerName = getWeaponName(simulated[uIdx - 1]);
  if (!partnerName) return null;
  return `Preview: Slot ${uIdx + 1} Understudy ← WILL COPY ${partnerName}`;
}

export interface UseDeclarativeBeltDragOptions {
  unlockedCount: number;
  enabled: boolean;
  onReorder: (fromIndex: number, toIndex: number) => void;
}

export interface DeclarativeBeltDragController {
  dragState: BeltDragState | null;
  registerSlotLayout: (index: number, rect: BeltSlotRect) => void;
  beginDrag: (fromIndex: number) => void;
  updateDrag: (fromIndex: number, dx: number) => number;
  endDrag: (fromIndex: number, dx: number) => { reordered: boolean; targetIndex: number };
  cancelDrag: () => void;
}

/**
 * Coordinates slot layout rects, active drag target state, and reorder
 * commit/cancel callbacks across all unlocked Weapon Belt slots.
 */
export function useDeclarativeBeltDrag({
  unlockedCount,
  enabled,
  onReorder,
}: UseDeclarativeBeltDragOptions): DeclarativeBeltDragController {
  const [dragState, setDragState] = useState<BeltDragState | null>(null);
  const slotRectsRef = useRef<BeltSlotRect[]>([]);
  const dragStateRef = useRef<BeltDragState | null>(null);
  const optsRef = useRef({ unlockedCount, enabled, onReorder });

  useEffect(() => {
    optsRef.current = { unlockedCount, enabled, onReorder };
  }, [unlockedCount, enabled, onReorder]);

  useEffect(() => {
    if (!enabled || unlockedCount <= 1) {
      dragStateRef.current = null;
      setDragState(null);
    }
  }, [enabled, unlockedCount]);

  const registerSlotLayout = useCallback((index: number, rect: BeltSlotRect) => {
    if (index < 0) return;
    slotRectsRef.current[index] = { x: rect.x, width: rect.width };
  }, []);

  const commitDragState = useCallback((next: BeltDragState | null) => {
    const prev = dragStateRef.current;
    if (
      prev?.fromIndex === next?.fromIndex &&
      prev?.targetIndex === next?.targetIndex
    ) {
      return;
    }
    dragStateRef.current = next;
    setDragState(next);
  }, []);

  const resolveTargetForDelta = useCallback((fromIndex: number, dx: number): number => {
    const { unlockedCount: count } = optsRef.current;
    const origin = slotRectsRef.current[fromIndex];
    if (!origin || !Number.isFinite(origin.x) || !Number.isFinite(origin.width)) {
      return Math.max(0, Math.min(fromIndex, Math.max(0, count - 1)));
    }
    const dragCenterX = origin.x + origin.width / 2 + dx;
    return resolveReachableSlotIndex(dragCenterX, slotRectsRef.current, count, fromIndex);
  }, []);

  const beginDrag = useCallback(
    (fromIndex: number) => {
      if (!optsRef.current.enabled || optsRef.current.unlockedCount <= 1) return;
      commitDragState({ fromIndex, targetIndex: fromIndex });
    },
    [commitDragState]
  );

  const updateDrag = useCallback(
    (fromIndex: number, dx: number): number => {
      const targetIndex = resolveTargetForDelta(fromIndex, dx);
      commitDragState({ fromIndex, targetIndex });
      return targetIndex;
    },
    [commitDragState, resolveTargetForDelta]
  );

  const endDrag = useCallback(
    (fromIndex: number, dx: number): { reordered: boolean; targetIndex: number } => {
      const targetIndex = resolveTargetForDelta(fromIndex, dx);
      const { enabled: isEnabled, unlockedCount: count, onReorder: reorderFn } = optsRef.current;
      commitDragState(null);
      if (isEnabled && count > 1 && targetIndex !== fromIndex) {
        reorderFn(fromIndex, targetIndex);
        return { reordered: true, targetIndex };
      }
      return { reordered: false, targetIndex };
    },
    [commitDragState, resolveTargetForDelta]
  );

  const cancelDrag = useCallback(() => {
    commitDragState(null);
  }, [commitDragState]);

  return {
    dragState,
    registerSlotLayout,
    beginDrag,
    updateDrag,
    endDrag,
    cancelDrag,
  };
}

export interface DraggableBeltSlotProps {
  index: number;
  hasWeapon: boolean;
  enabled: boolean;
  unlockedCount: number;
  dragController: DeclarativeBeltDragController;
  /** Set true when a parent row wrapper already reports `registerSlotLayout` in belt coordinates. */
  skipLayoutMeasurement?: boolean;
  dropRingTestID?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Wraps an unlocked belt slot with horizontal PanResponder drag-reorder,
 * UI-thread `translateX` + `1.07x` lift, `SPRING.snappy` settle, and a
 * `#FFDE00` / `#0F766E` dashed magnetic target drop ring.
 */
export const DraggableBeltSlot: React.FC<DraggableBeltSlotProps> = ({
  index,
  hasWeapon,
  enabled,
  unlockedCount,
  dragController,
  skipLayoutMeasurement = false,
  dropRingTestID,
  style,
  children,
}) => {
  const reducedMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const dragging = useSharedValue(0);

  const cfgRef = useRef({
    index,
    hasWeapon,
    enabled,
    unlockedCount,
    reducedMotion,
    dragController,
  });

  useEffect(() => {
    cfgRef.current = {
      index,
      hasWeapon,
      enabled,
      unlockedCount,
      reducedMotion,
      dragController,
    };
  }, [index, hasWeapon, enabled, unlockedCount, reducedMotion, dragController]);

  useEffect(() => {
    if (!enabled || !hasWeapon) {
      cancelAnimation(dragX);
      cancelAnimation(dragging);
      dragX.value = 0;
      dragging.value = 0;
    }
  }, [enabled, hasWeapon, dragX, dragging]);

  useEffect(
    () => () => {
      cancelAnimation(dragX);
      cancelAnimation(dragging);
    },
    [dragX, dragging]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) => {
          const cfg = cfgRef.current;
          return shouldActivateBeltDrag(
            gesture.dx,
            gesture.dy,
            cfg.enabled && cfg.hasWeapon,
            cfg.unlockedCount
          );
        },
        onMoveShouldSetPanResponderCapture: (_evt, gesture) => {
          const cfg = cfgRef.current;
          return shouldActivateBeltDrag(
            gesture.dx,
            gesture.dy,
            cfg.enabled && cfg.hasWeapon,
            cfg.unlockedCount
          );
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const cfg = cfgRef.current;
          dragging.value = 1;
          cfg.dragController.beginDrag(cfg.index);
        },
        onPanResponderMove: (_evt, gesture) => {
          const cfg = cfgRef.current;
          dragX.value = gesture.dx;
          cfg.dragController.updateDrag(cfg.index, gesture.dx);
        },
        onPanResponderRelease: (_evt, gesture) => {
          const cfg = cfgRef.current;
          const res = cfg.dragController.endDrag(cfg.index, gesture.dx);
          if (res.reordered || cfg.reducedMotion) {
            cancelAnimation(dragX);
            cancelAnimation(dragging);
            dragX.value = 0;
            dragging.value = 0;
          } else {
            dragX.value = withSpring(0, SPRING.snappy);
            dragging.value = withSpring(0, SPRING.snappy);
          }
        },
        onPanResponderTerminate: () => {
          const cfg = cfgRef.current;
          cfg.dragController.cancelDrag();
          if (cfg.reducedMotion) {
            cancelAnimation(dragX);
            cancelAnimation(dragging);
            dragX.value = 0;
            dragging.value = 0;
          } else {
            dragX.value = withSpring(0, SPRING.snappy);
            dragging.value = withSpring(0, SPRING.snappy);
          }
        },
      }),
    [dragX, dragging]
  );

  const animStyle = useAnimatedStyle(() => {
    const liftScale = reducedMotion ? 1 : 1 + dragging.value * (BELT_DRAG_LIFT_SCALE - 1);
    return {
      transform: [{ translateX: dragX.value }, { scale: liftScale }],
    };
  });

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      if (skipLayoutMeasurement) return;
      const { x, width } = e.nativeEvent.layout;
      dragController.registerSlotLayout(index, { x, width });
    },
    [dragController, index, skipLayoutMeasurement]
  );

  const isDraggingSelf = dragController.dragState?.fromIndex === index;
  const isDropTarget = Boolean(
    dragController.dragState &&
      dragController.dragState.fromIndex !== dragController.dragState.targetIndex &&
      dragController.dragState.targetIndex === index
  );

  return (
    <Animated.View
      {...panResponder.panHandlers}
      onLayout={skipLayoutMeasurement ? undefined : handleLayout}
      style={[
        st.slotShell,
        isDropTarget && st.slotShellTarget,
        isDraggingSelf && st.slotShellDragging,
        style,
        animStyle,
      ]}
    >
      {children}
      {isDropTarget && (
        <View
          pointerEvents="none"
          testID={dropRingTestID ?? `belt-slot-drop-ring-${index}`}
          style={st.dropRing}
        />
      )}
    </Animated.View>
  );
};

const st = StyleSheet.create({
  slotShell: {
    position: 'relative',
    zIndex: 0,
  },
  slotShellTarget: {
    zIndex: 10,
  },
  slotShellDragging: {
    zIndex: 20,
    elevation: 10,
  },
  dropRing: {
    ...StyleSheet.absoluteFillObject,
    top: -3,
    right: -3,
    bottom: -3,
    left: -3,
    borderRadius: 12.5,
    borderWidth: 2.5,
    borderStyle: 'dashed',
    borderColor: PAPER.teal,
    backgroundColor: 'rgba(246, 202, 50, 0.30)',
    shadowColor: PAPER.gold,
    shadowOpacity: 0.65,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
});
