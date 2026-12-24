import React, { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { useRigVisual } from '@/components/creatures/RigLayers';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EMOTION_META, RIG_REACTION_HOLD_MS, isValidEyeStyleId, resolveRigEmotion } from '@/rig/emotions';
import {
  AnimatedRigFacePlasters, AnimatedRigHeadGauze, AnimatedRigKoHalo, AnimatedRigSweatDrop, AnimatedRigTorsoScuffs,
  RigFacePlastersSvg, RigHeadForeheadGauzeSvg, RigKoHaloSvg, RigSweatDropSvg, RigTorsoScuffsSvg,
  computeRigBattleWearLayout, useRigBattleWearState,
} from '@/rig/RigBattleWear';
import { RigVfxLayer } from '@/rig/RigVfxLayer';
import { GroundShadowSvg, RigSvgLayer, resolveRigParts, useLightweightBreathing } from '@/rig/rigPieces';
import type { CosmeticSlot, EmoteDef, RigCharacterId, RigEmotionId, RigReactionType, RigRestingFacing, RigShapeSpec, SkeletalRigRendererProps } from '@/rig/types';
import { BIOME_LIGHTING, DIE_CUT_CARDSTOCK, DIE_CUT_KRAFT_EDGE } from '@/theme/storybookArtTokens';
import { seedFromKey } from '@/utils/motion';
import { REACTION_CLIPS } from './clips';
import { compileClip, stillPose, usePuppet, type Puppet, type StageSet } from './engine';
import { EXPRESSIONS, HERO_FACES } from './faces';
import { HERO_KITS } from './heroKits.generated';
import { PaperFace } from './PaperFace';
import { BONE, FACE, boneTransform, type BoneKey } from './pose';
import { heroSoul } from './acts';
import { LivingItem, wornAt, type ItemLook } from './LivingItem';
import { coatOf, facedFor, irisColorOf, type Coat } from './coats';
import { livingOf, type LivingItemId } from './living';
import { paperSockets } from './sockets';
import type { HeroPart, HeroPartKey } from './types';

const FILL = StyleSheet.absoluteFill;
const EMOTIONS = Object.keys(EXPRESSIONS) as RigEmotionId[];
const KRAFT = '#CFB48C';
const KRAFT_INK = '#8C6B45';

/* --------------------------------- one bone --------------------------------- */

type Live = Pick<Puppet, 'pose' | 'tick'>;
interface BoneProps { live?: Live; still: readonly number[]; bone: BoneKey; px: number; py: number; unit: number; z?: 'arm'; children: React.ReactNode; }

/** An arm folded up over the body passes in front of the face; any other tucks in under the chin. */
const armZ = (rot: number, b: number): number => { 'worklet'; return (b === BONE.armL ? -rot : rot) > 58 ? 3 : 1; };

const LiveBone: React.FC<BoneProps & { live: Live }> = ({ live, bone, px, py, unit, z, children }) => {
  const { pose, tick } = live;
  const b = BONE[bone], isArm = z === 'arm';
  const style = useAnimatedStyle(() => {
    if (tick.value < 0) return {};
    const p = pose.value, s = boneTransform(p, b, px, py, unit);
    if (isArm) s.zIndex = armZ(p[b + 2], b);
    return s;
  }, [b, px, py, unit, isArm, pose, tick]);
  return <Animated.View pointerEvents="none" style={[FILL, style]}>{children}</Animated.View>;
};

const Bone: React.FC<BoneProps> = (props) => {
  if (props.live) return <LiveBone {...props} live={props.live} />;
  const { still, bone, px, py, unit, z, children } = props;
  const s = boneTransform(still, BONE[bone], px, py, unit);
  return <View pointerEvents="none" style={[FILL, s, z === 'arm' && { zIndex: armZ(still[BONE[bone] + 2], BONE[bone]) }]}>{children}</View>;
};

const FaceShift: React.FC<{ live?: Live; still: readonly number[]; unit: number; k?: number; children: React.ReactNode }> = ({ live, still, unit, k = 1, children }) => {
  if (live) return <LiveFaceShift live={live} unit={unit} k={k}>{children}</LiveFaceShift>;
  return <View pointerEvents="none" style={[FILL, faceStyle(still, unit, k)]}>{children}</View>;
};
const faceStyle = (p: readonly number[], unit: number, k: number): ViewStyle => {
  'worklet';
  return { transform: [{ translateX: p[FACE.x] * unit * k }, { translateY: p[FACE.y] * unit * k }, { scaleX: 1 + (p[FACE.sx] - 1) * k }] };
};
const LiveFaceShift: React.FC<{ live: Live; unit: number; k: number; children: React.ReactNode }> = ({ live, unit, k, children }) => {
  const { pose, tick } = live;
  const style = useAnimatedStyle(() => (tick.value < 0 ? {} : faceStyle(pose.value, unit, k)), [unit, k, pose, tick]);
  return <Animated.View pointerEvents="none" style={[FILL, style]}>{children}</Animated.View>;
};

/** Shown only while the card is turned round: plain cardboard, as the back of any paper puppet is. */
const BackOfCard: React.FC<{ live: Live; children: React.ReactNode }> = ({ live, children }) => {
  const { pose, tick } = live;
  const style = useAnimatedStyle(() => (tick.value < 0 ? {} : { opacity: Math.cos((pose.value[FACE.turn] * Math.PI) / 2) < 0 ? 1 : 0 }), [pose, tick]);
  return <Animated.View pointerEvents="none" style={[FILL, style]}>{children}</Animated.View>;
};

const GroundShadow: React.FC<{ live: Live; unit: number; testID?: string; children: React.ReactNode }> = ({ live, unit, testID, children }) => {
  const { pose, tick } = live, y = 42.6 * unit;
  const style = useAnimatedStyle(() => {
    if (tick.value < 0) return {};
    const p = pose.value, tip = (p[2] * Math.PI) / 180, up = Math.max(0, -p[1] - 34 * (1 - Math.cos(tip)) * 0.5);
    const k = Math.max(0.5, 1 - up * 0.022) * (0.4 + 0.6 * Math.abs(p[3]));
    return { opacity: Math.max(0.35, 0.96 - up * 0.03), transform: [{ translateX: (p[0] + 30 * Math.sin(tip) * Math.abs(Math.sin(tip))) * unit }, { translateY: y }, { scaleX: k }, { scaleY: k }, { translateY: -y }] };
  }, [unit, y, pose, tick]);
  return <Animated.View testID={testID} pointerEvents="none" style={[FILL, style]}>{children}</Animated.View>;
};

/* ------------------------------------ body ------------------------------------ */

type Look = ItemLook;

function Piece({ part, dyed, unit, look }: { part?: HeroPart; dyed?: ImageSourcePropType; unit: number; look: Look }) {
  if (!part) return null;
  const rim = look === 'rim' || look === 'kraft' || look === 'backEdge';
  if (rim && !part.rim) return null;
  const pad = rim ? part.rimPad ?? 0 : 0;
  const [x, y, w, h] = part.box;
  return (
    <Nb3Image
      source={rim && part.rim ? part.rim : dyed ?? part.src} resizeMode="stretch" silhouette={look === 'dark'}
      tintColor={look === 'kraft' ? DIE_CUT_KRAFT_EDGE : look === 'back' ? KRAFT : look === 'backEdge' ? KRAFT_INK : undefined}
      style={{ position: 'absolute', left: (x - pad) * unit, top: (y - pad) * unit, width: (w + pad * 2) * unit, height: (h + pad * 2) * unit }}
    />
  );
}

interface TreeProps {
  p: SkeletalRigRendererProps;
  emotion: RigEmotionId;
  still: readonly number[];
  live?: Live;
  puppet?: Puppet;
  running?: boolean;
  spins?: boolean;
  wear?: React.ReactNode;
  headWear?: React.ReactNode;
  halo?: React.ReactNode;
  breathStyle?: ViewStyle;
  shadowStyle?: ViewStyle;
}

const HeroTree: React.FC<TreeProps> = memo(function HeroTree({ p, emotion, still, live, puppet, running = false, spins = false, wear, headWear, halo, breathStyle, shadowStyle }) {
  const {
    character, equipped, colorOverrides, eyeStyle, size = 96, biomeId, restingFacing = 'front', paperRim = false,
    closeup = 'full', silhouette = false, showShadow = false, shadowTestID, testID, healthState = 'pristine',
  } = p;
  const unit = size / 100, id = character.id;
  const coat: Coat | null = coatOf(id, p.coat), dyed = coat?.art ?? {};
  const kit = HERO_KITS[id], face = useMemo(() => facedFor(HERO_FACES[id], coat), [id, coat]);
  const rawUid = useId();
  const uid = `ph${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const sockets = useMemo(() => paperSockets(character), [character]);
  const parts = useMemo(
    () => resolveRigParts({ ...character, sockets, parts: BARE }, equipped, colorOverrides, { palette: character.palette, sockets, emotion, healthState, silhouette }, 'rest', 'rest', silhouette ? undefined : biomeId),
    [character, sockets, equipped, colorOverrides, emotion, healthState, silhouette, biomeId],
  );
  const stage = useMemo(() => framing(id, closeup, unit, restingFacing), [id, closeup, unit, restingFacing]);
  const lighting = BIOME_LIGHTING[biomeId ?? 'meadow'] ?? BIOME_LIGHTING.meadow;

  const at = (v: number) => (v - 50) * unit;
  const pin = (k: HeroPartKey, fallback: readonly [number, number]) => { const j = kit[k]?.joint ?? fallback; return { px: at(j[0]), py: at(j[1]) }; };
  const common = { live, still, unit };
  const root = { ...common, bone: 'root' as const, px: 0, py: at(91.5) };
  const torso = { ...common, bone: 'torso' as const, px: 0, py: at(88) };
  const headPin = { px: at(kit.head.joint[0]), py: at(kit.head.joint[1]) };
  const handPin = { px: at(sockets.handR.x), py: at(sockets.handR.y) };
  const draw = (shapes: readonly RigShapeSpec[], tag: string, look: Look) =>
    shapes.length === 0 || look === 'back' || look === 'backEdge' ? null : (
      <RigSvgLayer
        shapes={shapes} palette={character.palette} silhouette={silhouette} uid={uid} layerTag={`${tag}${look[0]}`} softInk
        renderMode={look === 'rim' || look === 'kraft' ? 'paperRim' : 'all'} rimColor={look === 'kraft' ? DIE_CUT_KRAFT_EDGE : DIE_CUT_CARDSTOCK}
      />
    );

  const alive = (slot: CosmeticSlot): boolean => Boolean(livingOf(equipped?.[slot]));
  const dress = (slot: CosmeticSlot, look: Look, part: 'behind' | 'front' = 'front') => {
    const item = equipped?.[slot];
    if (!item || !livingOf(item)) return null;
    return <LivingItem id={item.id as LivingItemId} look={look} part={part} worn={wornAt(slot, sockets, kit.torso.box[2])} unit={unit} live={live} still={still} />;
  };

  /** The whole puppet, once per look: the die-cut edge and the painted front share one set of joints. */
  const puppetIn = (look: Look) => {
    const front = look === 'paint' || look === 'dark';
    const paint = look === 'paint', behind = look === 'back' || look === 'backEdge';
    const arm = (side: 'L' | 'R') => {
      const key = side === 'L' ? 'armL' as const : 'armR' as const;
      return (
        <Bone {...common} bone={key} {...pin(key, side === 'L' ? [30, 60] : [70, 60])} z="arm">
          {side === 'R' && parts.propShapes.length > 0 && !behind && (
            <Bone {...common} bone="prop" {...handPin}>{draw(parts.propShapes, 'prop', look)}</Bone>
          )}
          <Piece part={kit[key]} dyed={dyed[key]} unit={unit} look={look} />
          {draw(side === 'L' ? parts.outfitArmBackShapes : parts.outfitArmFrontShapes, `sleeve${side}`, look)}
          {side === 'R' && alive('prop') && !behind && <Bone {...common} bone="prop" {...handPin}>{dress('prop', look)}</Bone>}
        </Bone>
      );
    };
    return (
      <Bone {...root}>
        <Bone {...torso}>
          {(parts.capeBackShapes.length > 0 || alive('cape')) && <Bone {...common} bone="cape" px={0} py={at(sockets.back.y)}>{draw(parts.capeBackShapes, 'cape', look)}{dress('cape', look)}</Bone>}
          <Bone {...common} bone="tail" {...pin('tail', [50, 80])}><Piece part={kit.tail} dyed={dyed.tail} unit={unit} look={look} /></Bone>
          {dress('outfit', look, 'behind')}
          <Piece part={kit.torso} dyed={dyed.torso} unit={unit} look={look} />
          {draw(parts.outfitTorsoShapes, 'outfit', look)}{dress('outfit', look)}
          {paint && wear}
        </Bone>
        <Bone {...common} bone="footL" {...pin('footL', [36, 84])}><Piece part={kit.footL} dyed={dyed.footL} unit={unit} look={look} /></Bone>
        <Bone {...common} bone="footR" {...pin('footR', [64, 84])}><Piece part={kit.footR} dyed={dyed.footR} unit={unit} look={look} /></Bone>
        <Bone {...torso}>
          {arm('L')}
          {arm('R')}
          {(parts.outfitNeckShapes.length > 0 || parts.neckOverlayShapes.length > 0 || alive('neck')) && !behind && (
            <Bone {...common} bone="neck" px={0} py={at(sockets.neck.y)}>
              {draw(parts.outfitNeckShapes, 'collar', look)}{draw(parts.neckOverlayShapes, 'neck', look)}{dress('neck', look)}
            </Bone>
          )}
          <View pointerEvents="none" style={styles.head}>
            <Bone {...common} bone="head" {...headPin}>
              <Bone {...common} bone="earL" {...pin('earL', [34, 26])}><Piece part={kit.earL} dyed={dyed.earL} unit={unit} look={look} /></Bone>
              <Bone {...common} bone="earR" {...pin('earR', [66, 26])}><Piece part={kit.earR} dyed={dyed.earR} unit={unit} look={look} /></Bone>
              {(parts.hatBackShapes.length > 0 || alive('hat')) && <Bone {...common} bone="hat" px={at(sockets.hat.x)} py={at(sockets.hat.y)}>{draw(parts.hatBackShapes, 'hatb', look)}{dress('hat', look, 'behind')}</Bone>}
              <Piece part={kit.head} dyed={dyed.head} unit={unit} look={look} />
              {paint && (
                <FaceShift live={live} still={still} unit={unit}>
                  <PaperFace
                    face={face} emotion={emotion} eyeStyle={eyeStyle && isValidEyeStyleId(eyeStyle) ? eyeStyle : null} nose={kit.nose && dyed.nose ? { ...kit.nose, src: dyed.nose } : kit.nose} irisColor={irisColorOf(p.iris)}
                    unit={unit} uid={uid} live={live} still={still} hideEyes={parts.hasOpaqueEyewear || Boolean(livingOf(equipped?.eyewear)?.hidesEyes)}
                  />
                </FaceShift>
              )}
              {(front || look === 'rim' || look === 'kraft') && alive('eyewear') && <FaceShift live={live} still={still} unit={unit}>{dress('eyewear', look)}</FaceShift>}
              {front && parts.eyewearShapes.length > 0 && (
                <FaceShift live={live} still={still} unit={unit}>{draw(parts.eyewearShapes, 'specs', look)}{draw(parts.eyewearAnimatedShapes, 'glint', look)}</FaceShift>
              )}
              {paint && headWear}
              {(parts.hatFrontShapes.length > 0 || parts.hatAnimatedShapes.length > 0 || alive('hat')) && (
                <Bone {...common} bone="hat" px={at(sockets.hat.x)} py={at(sockets.hat.y)}>
                  {draw(parts.hatFrontShapes, 'hat', look)}{draw(parts.hatAnimatedShapes, 'hata', look)}{dress('hat', look)}
                </Bone>
              )}
              {paint && halo}
            </Bone>
          </View>
        </Bone>
      </Bone>
    );
  };

  const shadow = <GroundShadowSvg shadowCore={lighting.shadowCore} shadowHalo={lighting.shadowHalo} widthScale={restingFacing === 'right' ? 1.1 : 1} />;
  const body = (
    <>
      {paperRim && !silhouette && (
        <>
          <View pointerEvents="none" style={[FILL, { transform: [{ translateX: 0.6 * unit }, { translateY: 1 * unit }] }]}>{puppetIn('kraft')}</View>
          <View pointerEvents="none" style={FILL}>{puppetIn('rim')}</View>
        </>
      )}
      {puppetIn(silhouette ? 'dark' : 'paint')}
      {live && spins && !silhouette && <BackOfCard live={live}>{puppetIn('backEdge')}{puppetIn('back')}</BackOfCard>}
    </>
  );
  return (
    <View testID={testID} style={[styles.stage, { width: size, height: size }, closeup === 'face' && styles.clip]} pointerEvents="none">
      {showShadow && closeup === 'full' && !silhouette && (
        live ? <GroundShadow live={live} unit={unit} testID={shadowTestID}>{shadow}</GroundShadow>
          : shadowStyle ? <Animated.View testID={shadowTestID} style={[FILL, shadowStyle]}>{shadow}</Animated.View>
            : <View testID={shadowTestID} style={[FILL, styles.shadow]}>{shadow}</View>
      )}
      <View style={[FILL, stage]}>
        {puppet && <RigVfxLayer vfxBuf={puppet.vfx} frameTick={puppet.vfxTick} unit={unit} silhouette={silhouette} active={running} layer="ground" />}
        {breathStyle ? <Animated.View style={[FILL, breathStyle]}>{body}</Animated.View> : body}
        {puppet && <RigVfxLayer vfxBuf={puppet.vfx} frameTick={puppet.vfxTick} unit={unit} silhouette={silhouette} active={running} layer="air" />}
      </View>
    </View>
  );
});

/** A face crop holds the whole head, ears included; a fighter in a battle stands a little bigger on its feet. */
function framing(id: RigCharacterId, closeup: 'full' | 'face', unit: number, facing: RigRestingFacing): ViewStyle {
  if (closeup === 'face') {
    const { head, earL, earR } = HERO_KITS[id], [x, y, w, h] = head.box;
    const top = Math.min(y, earL?.box[1] ?? y, earR?.box[1] ?? y);
    const left = Math.min(x, (earL?.box[0] ?? x) + 3), right = Math.max(x + w, (earR ? earR.box[0] + earR.box[2] : 0) - 3);
    const scale = Math.max(1.02, Math.min(1.6, 94 / Math.max(right - left, y + h - top + 6)));
    return { transform: [{ translateX: (50 - (left + right) / 2) * scale * unit }, { translateY: (50 - (top + y + h) / 2 - 1) * scale * unit }, { scale }] };
  }
  if (facing === 'right') return { transform: [{ translateY: 37 * unit }, { scale: 1.1 }, { translateY: -40 * unit }] };
  return {};
}
const NONE: readonly RigShapeSpec[] = [];
/** The vector body is not drawn any more; only the wardrobe still comes through the shape resolver. */
const BARE = { head: NONE, earBack: NONE, earFront: NONE, tail: NONE, torsoBase: NONE, armBack: NONE, armFront: NONE, legBack: NONE, legFront: NONE };

/* ------------------------------------ tiers ----------------------------------- */

const hang = (j: readonly [number, number], t: readonly [number, number], side: number): number =>
  Math.max(-60, Math.min(90, (Math.atan2((j[0] - t[0]) * side, t[1] - j[1]) * 180) / Math.PI));

function stageSet(p: SkeletalRigRendererProps, emotion: RigEmotionId): StageSet {
  const face = HERO_FACES[p.character.id], x = EXPRESSIONS[emotion];
  const { armL, armR } = HERO_KITS[p.character.id];
  return {
    restL: hang(armL.joint, armL.tip, 1), restR: hang(armR.joint, armR.tip, -1),
    facing: p.restingFacing === 'right' ? 1 : 0, hasProp: Boolean(p.equipped?.prop),
    gazeX: face.gaze[0] + (p.gazeOffset?.x ?? 0) * 0.9, gazeY: face.gaze[1] + (p.gazeOffset?.y ?? 0) * 0.9,
    open: x.mouth === 'home' ? face.mouth.open : x.open, cheek: x.cheek,
  };
}

/** No hooks from Reanimated in here: lists of heroes stay free. */
const StillHero: React.FC<SkeletalRigRendererProps & { breathStyle?: ViewStyle; shadowStyle?: ViewStyle }> = memo(function StillHero({ breathStyle, shadowStyle, ...p }) {
  const visual = useRigVisual();
  const { healthState = 'pristine', mood = 'idle', streak = 0, silhouette = false, character, blinkStageOverride } = p;
  const emotion = p.emotion ?? resolveRigEmotion({ healthState, mood, activeReaction: null, streak });
  const still = stillPose(emotion, stageSet(p, emotion));
  if (blinkStageOverride) { still[FACE.blinkL] = blinkStageOverride / 2; still[FACE.blinkR] = blinkStageOverride / 2; }
  const layout = computeRigBattleWearLayout(paperSockets(character));
  const hurt = !silhouette && healthState !== 'pristine';
  const battered = hurt && healthState !== 'scuffed', critical = battered && healthState !== 'battered', ko = healthState === 'knocked_out';
  return (
    <HeroTree
      p={{ ...p, biomeId: p.biomeId ?? visual.biomeId }} emotion={emotion} still={still} breathStyle={breathStyle} shadowStyle={shadowStyle}
      wear={hurt ? <View style={FILL}><RigTorsoScuffsSvg layout={layout} showScuffed showBattered={battered} /></View> : undefined}
      headWear={hurt ? (
        <View style={FILL} pointerEvents="none" testID={`fighter-damage-${healthState}`}>
          {critical && <View style={FILL}><RigHeadForeheadGauzeSvg layout={layout} /></View>}
          <View style={FILL}><RigFacePlastersSvg layout={layout} showScuffed showBrowPlaster={battered && !critical} /></View>
          {battered && !ko && <View style={FILL}><RigSweatDropSvg layout={layout} /></View>}
        </View>
      ) : undefined}
      halo={hurt && ko ? <View style={FILL} pointerEvents="none" testID="creature-ko-stars"><RigKoHaloSvg layout={layout} /></View> : undefined}
    />
  );
});

const BreathingHero: React.FC<SkeletalRigRendererProps> = memo(function BreathingHero(p) {
  const { character, size = 96, paused = false, quiet = false, showShadow = false, timeScale = 1 } = p;
  const active = useAppActive(), reduced = useReducedMotion();
  const on = active && !reduced && !paused && !quiet;
  const { breath, amp, hipsStyle } = useLightweightBreathing(on, character.id, heroSoul(character.id).breathMs, 0.03, timeScale, size / 100, 91.5);
  const y = 42.6 * (size / 100);
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 0.96, transform: [{ translateY: y }, { scaleX: 1 / (1 + breath.value * amp) }, { translateY: -y }] }));
  return <StillHero {...p} breathStyle={hipsStyle} shadowStyle={showShadow ? shadowStyle : undefined} />;
});

/* ---------------------------------- live hero --------------------------------- */

interface Playing { def: EmoteDef; token: number; source: 'emote' | 'reaction' | 'act'; }

const ActingHero: React.FC<SkeletalRigRendererProps> = memo(function ActingHero(p) {
  const {
    character, size = 96, mood = 'idle', healthState = 'pristine', reaction = null, streak = 0, emote = null, emotePlayId = 0, scrubEmoteProgress,
    animate = true, paused = false, quiet = false, silhouette = false, timeScale = 1, closeup = 'full',
  } = p;
  const visual = useRigVisual();
  const appActive = useAppActive(), reduced = useReducedMotion();
  const soul = useMemo(() => heroSoul(character.id), [character.id]);
  const scrubbing = scrubEmoteProgress !== undefined;
  const running = animate && !paused && !reduced && appActive && !scrubbing;
  const speed = Math.max(0.1, Math.min(2, Number.isFinite(timeScale) ? timeScale : 1));

  /* what is being performed: an emote beats a reaction, a reaction beats an idle act */
  const [feeling, setFeeling] = useState<RigReactionType | null>(reaction?.type ?? null);
  const reactionKey = reaction ? `${reaction.type}:${reaction.id}` : null;
  const clipFor = (type: RigReactionType): EmoteDef => soul.reactions?.[type] ?? REACTION_CLIPS[type];
  // Whatever is asked for on arrival is already playing in the first frame.
  const [playing, setPlaying] = useState<Playing | null>(() =>
    emote ? { def: emote, token: 1, source: 'emote' } : reaction && running && !quiet ? { def: clipFor(reaction.type), token: 1, source: 'reaction' } : null);
  const arrivedWith = useRef(playing ? reactionKey : null);
  const token = useRef(1);
  const emoteKey = useRef(emote ? `${emote.id}:${emotePlayId}` : '');
  const start = useCallback((def: EmoteDef, source: Playing['source']) => { token.current += 1; setPlaying({ def, token: token.current, source }); }, []);

  const lastReaction = useRef<string | null>(null);
  useEffect(() => {
    if (!reaction || !reactionKey || lastReaction.current === reactionKey) return;
    lastReaction.current = reactionKey;
    alone.current = 0;
    setFeeling(reaction.type);
    const def = clipFor(reaction.type), performs = running && !quiet;
    if (performs && arrivedWith.current !== reactionKey) start(def, 'reaction');
    arrivedWith.current = null;
    // A performance is the whole reaction. Without one (effects off, reduced motion) the face alone has to say it.
    const id = setTimeout(() => setFeeling(null), (performs ? def.durationMs : RIG_REACTION_HOLD_MS[reaction.type]) / speed);
    return () => clearTimeout(id);
  }, [reactionKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const key = emote ? `${emote.id}:${emotePlayId}` : '';
    if (key === emoteKey.current) return;
    emoteKey.current = key;
    if (emote) start(emote, 'emote');
    else setPlaying((now) => (now?.source === 'emote' ? null : now));
  }, [emote, emotePlayId, start]);

  /* a clip that has finished leaves the stage */
  useEffect(() => {
    if (!playing || playing.def.loop || playing.source === 'emote') return;
    const id = setTimeout(() => setPlaying((now) => (now === playing ? null : now)), playing.def.durationMs / speed + 40);
    return () => clearTimeout(id);
  }, [playing, speed]);

  /* left alone, they get up to something */
  const idle = running && !quiet && !playing && !emote && !feeling && p.emotion == null && (mood === 'idle' || mood === 'curious') && streak < 2 && healthState !== 'knocked_out' && size > 60 && closeup === 'full';
  const lastAct = useRef(-1), alone = useRef(0);
  useEffect(() => {
    if (!idle || soul.acts.length === 0) return;
    // Ignored, they settle down: each act makes the next one longer in coming (and spares the battery).
    const wait = soul.actEvery * (0.6 + Math.random() * 0.8) * (alone.current === 0 ? 0.45 : Math.min(4, 1.35 ** alone.current));
    const id = setTimeout(() => {
      const step = 1 + Math.floor(Math.random() * Math.max(1, soul.acts.length - 1));
      lastAct.current = (Math.max(0, lastAct.current) + step) % soul.acts.length;
      alone.current += 1;
      start(soul.acts[lastAct.current], 'act');
    }, (wait * 1000) / speed);
    return () => clearTimeout(id);
  }, [idle, soul, speed, start]);

  const def = emote ?? playing?.def ?? null;
  const clip = compileClip(def);
  const [clipFace, setClipFace] = useState<{ token: number; face: RigEmotionId } | null>(null);
  const playToken = playing?.token ?? 0;
  const onFace = useCallback((face: RigEmotionId) => setClipFace({ token: playToken, face }), [playToken]);

  const scrub = scrubbing && clip ? clip.faces.reduce((f, e, i) => (clip.faceAt[i] <= (scrubEmoteProgress ?? 0) + 1e-4 ? e : f), clip.first) : null;
  const base = resolveRigEmotion({ healthState, mood, activeReaction: feeling, streak });
  const emotion = p.emotion ?? scrub ?? (clip && running ? (clipFace?.token === playToken ? clipFace.face : clip.first) : base);

  const setIn = stageSet(p, emotion);
  const x = EXPRESSIONS[emotion];
  const puppet = usePuppet({
    soul, emotion, emotionIx: EMOTIONS.indexOf(emotion), clip: running ? clip : null, clipToken: playToken, running, compact: size < 64, set: setIn, pupil: x.pupil,
    blinks: EMOTION_META[emotion].blinkable || x.eye === 'open', timeScale: speed, onFace, seed: useMemo(() => (seedFromKey(`${character.id}-${size}`) % 99991) + 7, [character.id, size]),
  });
  const wearState = useRigBattleWearState(silhouette ? 'pristine' : healthState, running, animate || reduced);
  const layout = useMemo(() => computeRigBattleWearLayout(paperSockets(character)), [character]);
  const unit = size / 100;
  const { mountDamage, mountKO, effectiveState, showScuffed, showBattered, showCritical, showSweat, damagePresence, badgePop, koPresence } = wearState;
  const still = scrubbing ? stillPose(emotion, setIn, clip, scrubEmoteProgress) : stillPose(emotion, setIn);

  return (
    <HeroTree
      p={{ ...p, biomeId: p.biomeId ?? visual.biomeId }} emotion={emotion} still={still} live={scrubbing ? undefined : puppet} puppet={scrubbing ? undefined : puppet} running={running}
      spins={Boolean(clip && clip.body.bodyYaw.values.some((v) => Math.abs(v) > 1))}
      wear={mountDamage && !silhouette ? <AnimatedRigTorsoScuffs layout={layout} showScuffed={showScuffed} showBattered={showBattered} damagePresence={damagePresence} /> : undefined}
      headWear={mountDamage && !silhouette ? (
        <View style={FILL} pointerEvents="none" testID={`fighter-damage-${effectiveState}`}>
          {showCritical && <AnimatedRigHeadGauze layout={layout} damagePresence={damagePresence} badgePop={badgePop} />}
          <AnimatedRigFacePlasters layout={layout} showScuffed={showScuffed} showBrowPlaster={showBattered && !showCritical} damagePresence={damagePresence} badgePop={badgePop} />
          {showSweat && <AnimatedRigSweatDrop layout={layout} faceBuf={puppet.faceBuf as SharedValue<number[]>} frameTick={puppet.tick} unit={unit} motionEnabled={running} damagePresence={damagePresence} />}
        </View>
      ) : undefined}
      halo={mountKO && !silhouette ? <AnimatedRigKoHalo layout={layout} faceBuf={puppet.faceBuf} frameTick={puppet.tick} unit={unit} motionEnabled={running} koPresence={koPresence} /> : undefined}
    />
  );
});

/** A hero: a painted paper puppet that plays every mood, reaction, emote and outfit in the game. */
export const PaperHero: React.FC<SkeletalRigRendererProps> = memo(function PaperHero(props) {
  const { animate = true, lightweight = false, reaction, emote, scrubEmoteProgress } = props;
  if ((animate && !lightweight) || reaction != null || emote != null || scrubEmoteProgress !== undefined) return <ActingHero {...props} />;
  return animate ? <BreathingHero {...props} /> : <StillHero {...props} />;
});

const styles = StyleSheet.create({
  stage: { position: 'relative', overflow: 'visible' },
  clip: { overflow: 'hidden' },
  head: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  shadow: { opacity: 0.96 },
});
