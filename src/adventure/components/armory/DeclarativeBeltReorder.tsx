/**
 * Declarative drag-to-reorder for Weapon Belt slots in Camp Armory & LevelPreview.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, exitMs, reducedFadeMs, stayTiming } from '@/utils/motion';
import { UNDERSTUDY_ID } from '../../data/adventureWeapons';

export interface BeltSlotRect { x: number; width: number; }
export interface BeltDragState { fromIndex: number; targetIndex: number; }

export const BELT_DRAG_ACTIVATE_DX = 6;
export const BELT_DRAG_RATIO = 1.3;
export const BELT_DRAG_LIFT_SCALE = SCALE.pop;

export function shouldActivateBeltDrag(dx: number, dy: number, enabled: boolean, unlockedCount: number): boolean {
  if (!enabled || unlockedCount <= 1) return false;
  const absDx = Math.abs(dx);
  return absDx > BELT_DRAG_ACTIVATE_DX && absDx > Math.abs(dy) * BELT_DRAG_RATIO;
}

export function resolveReachableSlotIndex(
  dragCenterX: number,
  slotRects: readonly BeltSlotRect[],
  unlockedCount: number,
  fallbackIndex: number
): number {
  if (unlockedCount <= 0) return 0;
  const clampedFallback = Math.max(0, Math.min(fallbackIndex, unlockedCount - 1));
  const maxReachable = Math.min(unlockedCount, slotRects.length);
  if (maxReachable <= 0 || !Number.isFinite(dragCenterX)) return clampedFallback;

  let bestIndex = clampedFallback < maxReachable ? clampedFallback : 0;
  let bestDist = Infinity;
  for (let i = 0; i < maxReachable; i++) {
    const rect = slotRects[i];
    if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.width)) continue;
    const dist = Math.abs(dragCenterX - (rect.x + rect.width / 2));
    if (dist < bestDist || (dist === bestDist && i === clampedFallback)) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function resolveUnderstudyDragPreview(
  charms: readonly string[],
  dragState: BeltDragState | null,
  getWeaponName: (weaponId: string) => string | undefined,
  understudyId: string = UNDERSTUDY_ID
): string | null {
  if (!dragState || dragState.fromIndex === dragState.targetIndex) return null;
  if (dragState.fromIndex < 0 || dragState.targetIndex < 0 || dragState.fromIndex >= charms.length || dragState.targetIndex >= charms.length) {
    return null;
  }
  const simulated = [...charms];
  const [moved] = simulated.splice(dragState.fromIndex, 1);
  simulated.splice(dragState.targetIndex, 0, moved);
  const uIdx = simulated.indexOf(understudyId);
  if (uIdx < 0) return null;
  if (uIdx === 0) return 'Preview: Slot 1 Understudy has no partner to its left';
  const partnerName = getWeaponName(simulated[uIdx - 1]);
  return partnerName ? `Preview: Slot ${uIdx + 1} Understudy ← WILL COPY ${partnerName}` : null;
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

export function useDeclarativeBeltDrag({
  unlockedCount, enabled, onReorder,
}: UseDeclarativeBeltDragOptions): DeclarativeBeltDragController {
  const [dragState, setDragState] = useState<BeltDragState | null>(null);
  const slotRectsRef = useRef<BeltSlotRect[]>([]);
  const dragStateRef = useRef<BeltDragState | null>(null);
  const optsRef = useRef({ unlockedCount, enabled, onReorder });

  useEffect(() => { optsRef.current = { unlockedCount, enabled, onReorder }; }, [unlockedCount, enabled, onReorder]);
  useEffect(() => {
    if (!enabled || unlockedCount <= 1) { dragStateRef.current = null; setDragState(null); }
  }, [enabled, unlockedCount]);

  const registerSlotLayout = useCallback((index: number, rect: BeltSlotRect) => {
    if (index >= 0) slotRectsRef.current[index] = { x: rect.x, width: rect.width };
  }, []);

  const commitDragState = useCallback((next: BeltDragState | null) => {
    const prev = dragStateRef.current;
    if (prev?.fromIndex === next?.fromIndex && prev?.targetIndex === next?.targetIndex) return;
    dragStateRef.current = next;
    setDragState(next);
  }, []);

  const resolveTargetForDelta = useCallback((fromIndex: number, dx: number): number => {
    const { unlockedCount: count } = optsRef.current;
    const origin = slotRectsRef.current[fromIndex];
    if (!origin || !Number.isFinite(origin.x) || !Number.isFinite(origin.width)) {
      return Math.max(0, Math.min(fromIndex, Math.max(0, count - 1)));
    }
    return resolveReachableSlotIndex(origin.x + origin.width / 2 + dx, slotRectsRef.current, count, fromIndex);
  }, []);

  const beginDrag = useCallback((fromIndex: number) => {
    if (!optsRef.current.enabled || optsRef.current.unlockedCount <= 1) return;
    commitDragState({ fromIndex, targetIndex: fromIndex });
  }, [commitDragState]);

  const updateDrag = useCallback((fromIndex: number, dx: number): number => {
    const targetIndex = resolveTargetForDelta(fromIndex, dx);
    commitDragState({ fromIndex, targetIndex });
    return targetIndex;
  }, [commitDragState, resolveTargetForDelta]);

  const endDrag = useCallback((fromIndex: number, dx: number): { reordered: boolean; targetIndex: number } => {
    const targetIndex = resolveTargetForDelta(fromIndex, dx);
    const { enabled: isEnabled, unlockedCount: count, onReorder: reorderFn } = optsRef.current;
    commitDragState(null);
    if (isEnabled && count > 1 && targetIndex !== fromIndex) {
      reorderFn(fromIndex, targetIndex);
      return { reordered: true, targetIndex };
    }
    return { reordered: false, targetIndex };
  }, [commitDragState, resolveTargetForDelta]);

  const cancelDrag = useCallback(() => commitDragState(null), [commitDragState]);

  return { dragState, registerSlotLayout, beginDrag, updateDrag, endDrag, cancelDrag };
}

export interface DraggableBeltSlotProps {
  index: number;
  hasWeapon: boolean;
  enabled: boolean;
  unlockedCount: number;
  dragController: DeclarativeBeltDragController;
  skipLayoutMeasurement?: boolean;
  dropRingTestID?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const DraggableBeltSlot: React.FC<DraggableBeltSlotProps> = ({
  index, hasWeapon, enabled, unlockedCount, dragController,
  skipLayoutMeasurement = false, dropRingTestID, style, children,
}) => {
  const reducedMotion = useReducedMotion();
  const dragX = useSharedValue(0);
  const dragging = useSharedValue(0);
  const shiftX = useSharedValue(0);
  const ringP = useSharedValue(0);
  const slotWidthRef = useRef(50);
  const cfgRef = useRef({ index, hasWeapon, enabled, unlockedCount, reducedMotion, dragController });

  useEffect(() => {
    cfgRef.current = { index, hasWeapon, enabled, unlockedCount, reducedMotion, dragController };
  }, [index, hasWeapon, enabled, unlockedCount, reducedMotion, dragController]);

  useEffect(() => {
    if (!enabled || !hasWeapon) {
      cancelAnimation(dragX); cancelAnimation(dragging);
      dragX.value = 0; dragging.value = 0;
    }
  }, [enabled, hasWeapon, dragX, dragging]);

  useEffect(() => () => {
    cancelAnimation(dragX); cancelAnimation(dragging); cancelAnimation(shiftX); cancelAnimation(ringP);
  }, [dragX, dragging, shiftX, ringP]);

  const ds = dragController.dragState;
  const isDraggingSelf = ds?.fromIndex === index;
  const isDropTarget = Boolean(ds && ds.fromIndex !== ds.targetIndex && ds.targetIndex === index);

  // Smooth magnetic shift for sibling slots caught between drag origin and hovered target.
  useEffect(() => {
    let targetShift = 0;
    if (!reducedMotion && ds && !isDraggingSelf && ds.fromIndex !== ds.targetIndex) {
      const nudgePx = Math.min(10, Math.round(slotWidthRef.current * 0.16));
      if (ds.fromIndex < ds.targetIndex && index > ds.fromIndex && index <= ds.targetIndex) {
        targetShift = -nudgePx;
      } else if (ds.fromIndex > ds.targetIndex && index >= ds.targetIndex && index < ds.fromIndex) {
        targetShift = nudgePx;
      }
    }
    if (reducedMotion) {
      cancelAnimation(shiftX);
      shiftX.value = 0;
    } else {
      shiftX.value = withSpring(targetShift, SPRING.snappy);
    }
  }, [ds, index, isDraggingSelf, reducedMotion, shiftX]);

  // Smooth fade + subtle magnetic scale on the drop target highlight ring.
  useEffect(() => {
    cancelAnimation(ringP);
    if (isDropTarget) {
      ringP.value = stayTiming(1, {
        duration: reducedMotion ? reducedFadeMs(MS.feedback) : MS.feedback,
        easing: EASE.enterSoft,
      });
    } else {
      ringP.value = stayTiming(0, {
        duration: reducedMotion ? reducedFadeMs(exitMs(MS.feedback)) : exitMs(MS.feedback),
        easing: EASE.exitSoft,
      });
    }
  }, [isDropTarget, reducedMotion, ringP]);

  const panResponder = useMemo(() => {
    const shouldClaim = (_evt: unknown, g: { dx: number; dy: number }) => {
      const cfg = cfgRef.current;
      return shouldActivateBeltDrag(g.dx, g.dy, cfg.enabled && cfg.hasWeapon, cfg.unlockedCount);
    };
    const settle = (reordered: boolean, reduced: boolean) => {
      if (reduced) {
        cancelAnimation(dragX); cancelAnimation(dragging);
        dragX.value = 0; dragging.value = 0;
        return;
      }
      if (reordered) {
        // Slot index just committed; reset horizontal offset immediately while letting lift settle cleanly.
        cancelAnimation(dragX);
        dragX.value = 0;
        dragging.value = withSpring(0, SPRING.snappy);
      } else {
        dragX.value = withSpring(0, SPRING.snappy);
        dragging.value = withSpring(0, SPRING.snappy);
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: shouldClaim,
      onMoveShouldSetPanResponderCapture: shouldClaim,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const cfg = cfgRef.current;
        dragging.value = cfg.reducedMotion
          ? 1
          : withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
        cfg.dragController.beginDrag(cfg.index);
      },
      onPanResponderMove: (_evt, g) => {
        const cfg = cfgRef.current;
        dragX.value = g.dx;
        cfg.dragController.updateDrag(cfg.index, g.dx);
      },
      onPanResponderRelease: (_evt, g) => {
        const cfg = cfgRef.current;
        const res = cfg.dragController.endDrag(cfg.index, g.dx);
        settle(res.reordered, cfg.reducedMotion);
      },
      onPanResponderTerminate: () => {
        const cfg = cfgRef.current;
        cfg.dragController.cancelDrag();
        settle(false, cfg.reducedMotion);
      },
    });
  }, [dragX, dragging]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: dragX.value + shiftX.value },
      { scale: reducedMotion ? 1 : 1 + dragging.value * (BELT_DRAG_LIFT_SCALE - 1) },
    ],
  }));

  const dropRingAnimStyle = useAnimatedStyle(() => ({
    opacity: ringP.value,
    transform: [{ scale: reducedMotion ? 1 : 0.92 + ringP.value * 0.08 }],
  }));

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    if (skipLayoutMeasurement) return;
    const { x, width } = e.nativeEvent.layout;
    if (width > 0) slotWidthRef.current = width;
    dragController.registerSlotLayout(index, { x, width });
  }, [dragController, index, skipLayoutMeasurement]);

  return (
    <Animated.View
      {...panResponder.panHandlers}
      onLayout={skipLayoutMeasurement ? undefined : handleLayout}
      style={[st.slotShell, isDropTarget && st.slotShellTarget, isDraggingSelf && st.slotShellDragging, style, animStyle]}
    >
      {children}
      {isDropTarget && (
        <Animated.View pointerEvents="none" testID={dropRingTestID ?? `belt-slot-drop-ring-${index}`} style={[st.dropRing, dropRingAnimStyle]} />
      )}
    </Animated.View>
  );
};

const st = StyleSheet.create({
  slotShell: { position: 'relative', zIndex: 0 },
  slotShellTarget: { zIndex: 10 },
  slotShellDragging: { zIndex: 20, elevation: 10 },
  dropRing: {
    ...StyleSheet.absoluteFillObject, top: -3, right: -3, bottom: -3, left: -3,
    borderRadius: 12.5, borderWidth: 2.5, borderStyle: 'dashed', borderColor: PAPER.teal,
    backgroundColor: 'rgba(246, 202, 50, 0.30)',
    shadowColor: PAPER.gold, shadowOpacity: 0.65, shadowRadius: 4, shadowOffset: { width: 0, height: 0 },
  },
});
