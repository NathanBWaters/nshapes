/** `<SpotlightTarget id="...">` & `useSpotlightTarget(id)` — attach any UI element with zero layout shift. */
import React, { useEffect, useRef } from 'react';
import { View, type FlatList, type ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import { useSpotlightOptional } from './SpotlightContext';
import type { TargetRect } from './types';

export interface UseSpotlightTargetOptions {
  enabled?: boolean;
  scrollRef?: React.RefObject<ScrollView | FlatList<unknown> | null>;
  index?: number;
  measure?: () => Promise<TargetRect | null>;
}

export function useSpotlightTarget(
  id: string | null | undefined,
  options: UseSpotlightTargetOptions = {}
): React.RefObject<View | null> {
  const spotlight = useSpotlightOptional();
  const registerTarget = spotlight?.registerTarget;
  const unregisterTarget = spotlight?.unregisterTarget;
  const ref = useRef<View | null>(null);
  const enabled = (options.enabled ?? true) && Boolean(id);
  const measureRef = useRef(options.measure);
  measureRef.current = options.measure;
  const hasCustomMeasure = Boolean(options.measure);

  useEffect(() => {
    if (!registerTarget || !unregisterTarget || !enabled || !id) return;
    registerTarget({
      id, ref, scrollRef: options.scrollRef, index: options.index,
      measure: hasCustomMeasure ? () => measureRef.current?.() ?? Promise.resolve(null) : undefined,
    });
    return () => unregisterTarget(id, ref);
  }, [registerTarget, unregisterTarget, enabled, id, options.scrollRef, options.index, hasCustomMeasure]);

  return ref;
}

export interface SpotlightTargetProps {
  id: string | null | undefined;
  enabled?: boolean;
  scrollRef?: React.RefObject<ScrollView | FlatList<unknown> | null>;
  index?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const SpotlightTarget: React.FC<SpotlightTargetProps> = ({
  id, enabled = true, scrollRef, index, style, children,
}) => {
  const ref = useSpotlightTarget(id, { enabled, scrollRef, index });
  if (!id || !enabled) return style ? <View style={style}>{children}</View> : <>{children}</>;
  return <View ref={ref} collapsable={false} style={style}>{children}</View>;
};
