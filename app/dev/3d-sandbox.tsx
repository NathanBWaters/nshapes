/**
 * /dev/3d-sandbox — Phase 1 Axolotl 3D Toon Proof-of-Concept Studio (Track A: Blender 5.3 + Three.js).
 *
 * Interactive dev-only sandbox comparing a live 60fps Three.js 2D-cel shaded 3D Axolotl
 * (`app/dev/assets/3d/axolotl-blender.glb`, Dream Loop Pro Mode 8.2 / 10 PASS) side-by-side
 * with Gemini Omni 1.2 Flash acting beats and the 4-view Nano Banana Pro orthographic turnaround.
 *
 * Zero risk to the live game: strictly inside `app/dev/`, auto-stripped from ALL production
 * bundles by `metro.config.js` (`blockList` + dev-only `.glb` assetExt).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { Asset } from 'expo-asset';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { MOCHI_INK } from '@/rig/mannequin';
import {
  AxolotlToonController,
  DEFAULT_TOON_STYLE,
  type AxolotlClipId,
  type AxolotlTelemetry,
} from '@/three/axolotlToonRenderer';
import type { AxolotlExpressionId } from '@/three/axolotlFaceAtlas';

const INK = MOCHI_INK;
const PARCHMENT = '#F4ECDA';
const CARD_BG = '#FFFDF8';
const CORAL = '#DA6D78';
const TEAL = '#0F766E';
const PASS_GREEN = '#15803D';

const GLB_MODULE = require('../../assets/3d/axolotl-blender.glb');

const REF_IMAGES = {
  turnaround: require('./assets/3d/axolotl-turnaround.webp') as ImageSourcePropType,
  neutral: require('./assets/pipeline/axolotl-pose0.webp') as ImageSourcePropType,
  idle: require('./assets/pipeline/axolotl-omni-idle.webp') as ImageSourcePropType,
  attack: require('./assets/pipeline/axolotl-omni-attack.webp') as ImageSourcePropType,
  cheer: require('./assets/pipeline/axolotl-omni-cheer.webp') as ImageSourcePropType,
  hurt: require('./assets/pipeline/axolotl-omni-hurt.webp') as ImageSourcePropType,
  sleepy: require('./assets/pipeline/axolotl-omni-sleepy.webp') as ImageSourcePropType,
  dlTurnR1: require('./assets/3d/dreamloop-turnaround-r1.webp') as ImageSourcePropType,
  dlTurnR4: require('./assets/3d/dreamloop-turnaround-r4.webp') as ImageSourcePropType,
  dlTurnR8: require('./assets/3d/dreamloop-turnaround-r8.webp') as ImageSourcePropType,
  dlActR1: require('./assets/3d/dreamloop-acting-r1.webp') as ImageSourcePropType,
  dlActR8: require('./assets/3d/dreamloop-acting-r8.webp') as ImageSourcePropType,
} as const;

interface ClipDef {
  id: AxolotlClipId;
  label: string;
  refBadge: string;
  note: string;
  peakT: number;
}

const CLIPS: readonly ClipDef[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    refBadge: 'Pose0 · Nano Banana 2.1',
    note: 'Canonical Ref #08 proportions, 3-toed salamander paws, perky coral gills & scalloped tail.',
    peakT: 0.0,
  },
  {
    id: 'idle',
    label: 'Idle',
    refBadge: 'Omni 1.2 Flash · Idle',
    note: 'Cheerful head tilt, rhythmic ^ ^ blink, aquatic gill float & gentle tail sway.',
    peakT: 0.25,
  },
  {
    id: 'attack',
    label: 'Attack',
    refBadge: 'Omni 1.2 Flash · Attack',
    note: 'Forward-right lunge, straight parallel double-paw reach, rear kick, roaring >▽< mouth & far-gill flare.',
    peakT: 0.5,
  },
  {
    id: 'cheer',
    label: 'Cheer',
    refBadge: 'Omni 1.2 Flash · Cheer',
    note: 'Joyful 46° V-arms with crisp 3-toed outlines, wide planted feet, and Sanrio giggle mouth.',
    peakT: 0.5,
  },
  {
    id: 'hurt',
    label: 'Hurt',
    refBadge: 'Omni 1.2 Flash · Hurt',
    note: 'True 3D CheekPuff Shape Key morph + rosy blush clouds + pinched )w( mouth + clutched paws.',
    peakT: 0.5,
  },
  {
    id: 'sleepy',
    label: 'Sleepy',
    refBadge: 'Omni 1.2 Flash · Sleepy',
    note: 'Slow belly breathing, drooping drowsy gills, peaceful closed-eye smile.',
    peakT: 0.5,
  },
];

const EXPRESSIONS: readonly { id: AxolotlExpressionId | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto (Clip)' },
  { id: 'neutral', label: 'Spiral :3' },
  { id: 'idle_blink', label: 'Happy ^ ^' },
  { id: 'attack', label: 'Roar >▽<' },
  { id: 'cheer', label: 'Giggle >D<' },
  { id: 'hurt', label: 'Puff )w(' },
  { id: 'sleepy', label: 'Sleepy - -' },
];

const CAMERA_PRESETS: readonly { label: string; yaw: number; pitch: number; zoom: number }[] = [
  { label: 'Front 0°', yaw: 0, pitch: 0, zoom: 0.94 },
  { label: '3/4 30°', yaw: 30, pitch: 0, zoom: 0.94 },
  { label: 'Profile 90°', yaw: 90, pitch: 0, zoom: 0.85 },
  { label: 'Back 180°', yaw: 180, pitch: 0, zoom: 0.94 },
  { label: 'Hero 3/4', yaw: -24, pitch: 8, zoom: 1.02 },
];

const DREAM_LOOP_HISTORY = [
  { round: 'R1', score: '3.1', note: 'Initial baseline (upside-down face, T-pose, skinny torso)' },
  { round: 'R2', score: '5.4', note: 'Fixed upright FaceDecal, world-space bones & warm palette' },
  { round: 'R3', score: '6.4', note: 'Dorsal spots, forehead pill, Attack tail & Hurt blush' },
  { round: 'R4', score: '7.0', note: 'Plump pear body (0.82×), pink inner tail core, 3/4 view' },
  { round: 'R5', score: '7.1', note: 'Circular aspect-corrected spots & Back tail alignment' },
  { round: 'R6', score: '7.5', note: 'Eliminated arm z-fighting & Attack paw overlap' },
  { round: 'R7', score: '7.8', note: 'Tapered feathered gills, surface-snapped arms, Cheer V-pose' },
  { round: 'R8', score: '8.2', note: 'PASS >= 8.0 · Tail core-fin ink, 3-toed paws, Hurt & Attack IK', pass: true },
] as const;

type ProgressionTab = 'r1_turn' | 'r4_turn' | 'r8_turn' | 'r1_act' | 'r8_act';

const PROGRESSION_TABS: readonly { id: ProgressionTab; label: string; img: ImageSourcePropType; caption: string }[] = [
  {
    id: 'r8_turn',
    label: 'R8 Turnaround (8.2 PASS)',
    img: REF_IMAGES.dlTurnR8,
    caption: 'Final Round 8 (8.2 / 10 PASS): 4-view live Three.js 2D-cel renders vs Nano Banana Pro turnaround.',
  },
  {
    id: 'r8_act',
    label: 'R8 Acting Beats (8.2 PASS)',
    img: REF_IMAGES.dlActR8,
    caption: 'Final Round 8 (8.2 / 10 PASS): All 5 acting beats vs Gemini Omni 1.2 Flash target strip.',
  },
  {
    id: 'r4_turn',
    label: 'R4 Mid-Loop (7.0)',
    img: REF_IMAGES.dlTurnR4,
    caption: 'Mid-loop Round 4 (7.0 / 10): Plump pear proportions locked before feathered gills & 3-toed paws.',
  },
  {
    id: 'r1_turn',
    label: 'R1 Start Turnaround (3.1)',
    img: REF_IMAGES.dlTurnR1,
    caption: 'Round 1 baseline (3.1 / 10): Shows how far automated Dream Loop fresh-judge iteration moved the mesh.',
  },
  {
    id: 'r1_act',
    label: 'R1 Start Acting (3.1)',
    img: REF_IMAGES.dlActR1,
    caption: 'Round 1 acting baseline (3.1 / 10) before world-space IK bone aiming and CheekPuff sculpt polish.',
  },
];

async function resolveGlbUrl(): Promise<string> {
  if (typeof GLB_MODULE === 'string') return GLB_MODULE;
  if (GLB_MODULE && typeof GLB_MODULE === 'object' && typeof GLB_MODULE.uri === 'string') {
    return GLB_MODULE.uri;
  }
  const asset = Asset.fromModule(GLB_MODULE);
  await asset.downloadAsync();
  return asset.localUri ?? asset.uri;
}

export default function ThreeDSandboxScreen() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef<AxolotlToonController | null>(null);

  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<AxolotlTelemetry | null>(null);
  const [liveFps, setLiveFps] = useState<number>(60);
  const [liveFrameMs, setLiveFrameMs] = useState<number>(0);

  // Playback & Pose state
  const [activeClip, setActiveClip] = useState<AxolotlClipId>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [scrubT, setScrubT] = useState<number>(0.25);
  const [exprOverride, setExprOverride] = useState<AxolotlExpressionId | 'auto'>('auto');
  const [manualCheekPuff, setManualCheekPuff] = useState<number | null>(null);

  // Camera & Style state
  const [yawDeg, setYawDeg] = useState<number>(0);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(0.94);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [showOutlines, setShowOutlines] = useState<boolean>(true);
  const [outlinePx, setOutlinePx] = useState<number>(DEFAULT_TOON_STYLE.outlinePx);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [showSockets, setShowSockets] = useState<boolean>(false);
  const [showGroundShadow, setShowGroundShadow] = useState<boolean>(false);
  const [autoTailTrail, setAutoTailTrail] = useState<boolean>(true);

  // Reference & Progression tabs
  const [refMode, setRefMode] = useState<'omni' | 'turnaround'>('omni');
  const [progTab, setProgTab] = useState<ProgressionTab>('r8_turn');

  // Mutable refs for animation loop (zero effect restarts on slider changes!)
  const playRef = useRef(isPlaying);
  const spinRef = useRef(autoSpin);
  const yawRef = useRef(yawDeg);
  const pitchRef = useRef(pitchDeg);
  const zoomRef = useRef(zoom);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    playRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    spinRef.current = autoSpin;
  }, [autoSpin]);
  useEffect(() => {
    yawRef.current = yawDeg;
    pitchRef.current = pitchDeg;
    zoomRef.current = zoom;
    ctrlRef.current?.setOrbit(yawDeg, pitchDeg, zoom);
    ctrlRef.current?.renderOnce();
  }, [yawDeg, pitchDeg, zoom]);

  // Initialize Three.js WebGL controller on Web
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let rafId = 0;

    const ctrl = new AxolotlToonController(canvas, {
      ...DEFAULT_TOON_STYLE,
      backgroundHex: PARCHMENT,
    });
    ctrlRef.current = ctrl;

    const handleResize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width || 380));
      const h = Math.max(260, Math.round(rect.height || 380));
      ctrl.resize(w, h);
      ctrl.renderOnce();
    };
    handleResize();

    resolveGlbUrl()
      .then((url) => ctrl.loadGlb(url))
      .then((info) => {
        if (cancelled) return;
        setTelemetry(info);
        ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
        ctrl.playClip('idle', 0);
        ctrl.renderOnce();
        setLoadState('ready');

        let lastTs = performance.now();
        let fpsFrames = 0;
        let fpsAccumMs = 0;
        let renderAccumMs = 0;

        const tick = (now: number) => {
          if (cancelled) return;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
          lastTs = now;

          if (spinRef.current && !dragRef.current.active) {
            yawRef.current = (yawRef.current + dt * 42) % 360;
            ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
          }

          const t0 = performance.now();
          if (playRef.current) {
            ctrl.update(dt);
          } else {
            ctrl.renderOnce();
          }
          renderAccumMs += performance.now() - t0;

          fpsFrames++;
          fpsAccumMs += dt * 1000;
          if (fpsAccumMs >= 450) {
            setLiveFps(Math.round((fpsFrames * 1000) / fpsAccumMs));
            setLiveFrameMs(Number((renderAccumMs / Math.max(1, fpsFrames)).toFixed(2)));
            if (playRef.current) {
              setScrubT(ctrl.getNormalizedTime());
            }
            if (spinRef.current) {
              setYawDeg(Math.round(yawRef.current));
            }
            fpsFrames = 0;
            fpsAccumMs = 0;
            renderAccumMs = 0;
          }

          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setLoadState('error');
      });

    window.addEventListener('resize', handleResize);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  // Sync shader / display toggles to Three.js controller
  useEffect(() => {
    ctrlRef.current?.setStyle({
      showOutlines,
      outlinePx,
      wireframe,
      showSockets,
      showGroundShadow,
      backgroundHex: PARCHMENT,
    });
    ctrlRef.current?.renderOnce();
  }, [showOutlines, outlinePx, wireframe, showSockets, showGroundShadow]);

  useEffect(() => {
    ctrlRef.current?.setAutoTailTrail(autoTailTrail);
    ctrlRef.current?.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
    ctrlRef.current?.renderOnce();
  }, [autoTailTrail]);

  useEffect(() => {
    ctrlRef.current?.setExpression(exprOverride === 'auto' ? null : exprOverride);
    ctrlRef.current?.renderOnce();
  }, [exprOverride]);

  useEffect(() => {
    ctrlRef.current?.setManualCheekPuff(manualCheekPuff);
    ctrlRef.current?.renderOnce();
  }, [manualCheekPuff]);

  const handleSelectClip = useCallback((clipId: AxolotlClipId) => {
    setActiveClip(clipId);
    setExprOverride('auto');
    setManualCheekPuff(null);
    if (playRef.current) {
      ctrlRef.current?.playClip(clipId, 0.14);
    } else {
      const def = CLIPS.find((c) => c.id === clipId);
      const t = def ? def.peakT : 0.5;
      setScrubT(t);
      ctrlRef.current?.seekClipNormalized(clipId, t);
      ctrlRef.current?.renderOnce();
    }
  }, []);

  const handleScrub = useCallback(
    (normT: number) => {
      const clamped = Math.max(0, Math.min(0.999, normT));
      setIsPlaying(false);
      setScrubT(clamped);
      ctrlRef.current?.seekClipNormalized(activeClip, clamped);
      ctrlRef.current?.renderOnce();
    },
    [activeClip]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) {
        ctrlRef.current?.playClip(activeClip, 0.08);
      }
      return next;
    });
  }, [activeClip]);

  // Pointer drag-to-orbit on Web canvas
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    setAutoSpin(false);
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    setYawDeg((prev) => Math.round((prev + dx * 0.65 + 360) % 360));
    setPitchDeg((prev) => Math.round(Math.max(-35, Math.min(35, prev + dy * 0.45))));
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  const onWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setZoom((prev) => Number(Math.max(0.65, Math.min(1.65, prev - e.deltaY * 0.001)).toFixed(2)));
  }, []);

  const activeClipDef = CLIPS.find((c) => c.id === activeClip) ?? CLIPS[0];
  const activeProgDef = PROGRESSION_TABS.find((t) => t.id === progTab) ?? PROGRESSION_TABS[0];

  return (
    <View style={st.root} testID="dev-3d-sandbox">
      {/* Header */}
      <View style={st.header}>
        <TouchableOpacity
          testID="sandbox3d-back"
          onPress={() => router.push('/dev')}
          style={st.backBtn}
          accessibilityLabel="Back to Dev Studio Hub"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.eyebrow} numberOfLines={1}>
            PHASE 1 · 3D TOON SANDBOX · TRACK A (BLENDER 5.3 + THREE.JS)
          </Text>
          <Text style={st.title} numberOfLines={1}>
            AXOLOTL 3D CEL STUDIO
          </Text>
        </View>
        <View style={st.passPill}>
          <Text style={st.passPillText}>DREAM LOOP 8.2 / 10 PASS</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={st.body}>
        {/* Intro Strip */}
        <View style={st.bannerCard}>
          <Text style={st.bannerLead}>
            Zero-Risk Sandbox Proof of Concept: 100% procedural Blender 5.3 mesh + custom Three.js 2D-cel shader
          </Text>
          <Text style={st.bannerSub}>
            Drag the 3D Axolotl below to orbit 360°, switch between all 6 Omni-matched acting clips, pull the 3D
            CheekPuff morph slider, or toggle the 6 silly-hat cosmetic sockets. Strictly isolated in{' '}
            <Text style={st.codeInline}>app/dev/</Text> (0 KB added to production builds).
          </Text>
        </View>

        {/* Primary Side-by-Side Comparison Stage */}
        <View style={st.stageGrid}>
          {/* LEFT: Live Interactive 3D Toon WebGL Viewport */}
          <View style={st.stageCard}>
            <View style={st.stageCardHead}>
              <Text style={st.stageCardTitle}>LIVE THREE.JS 2D-CEL (60 FPS)</Text>
              <Text style={st.stageCardBadge} testID="sandbox3d-telemetry-pill">
                {loadState === 'ready'
                  ? `${liveFps} FPS · ${liveFrameMs}ms · ${telemetry?.drawCalls ?? 15} draws`
                  : loadState === 'error'
                    ? 'WebGL Error'
                    : 'Loading GLB…'}
              </Text>
            </View>

            <View style={st.viewportFrame}>
              {Platform.OS === 'web' ? (
                <canvas
                  ref={canvasRef}
                  data-testid="sandbox3d-canvas"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onWheel={onWheel}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    cursor: 'grab',
                    touchAction: 'none',
                  }}
                />
              ) : (
                <View style={st.nativeFallback}>
                  <Text style={st.nativeFallbackTitle}>WebGL Canvas Available on Expo Web</Text>
                  <Text style={st.nativeFallbackText}>
                    Open /dev/3d-sandbox in Chrome/Safari to interactively orbit the live Three.js 2D-cel Axolotl.
                  </Text>
                </View>
              )}

              {loadState === 'error' && (
                <View style={st.errorOverlay}>
                  <Text style={st.errorTitle}>Failed to load axolotl-blender.glb</Text>
                  <Text style={st.errorBody}>{errorMsg}</Text>
                </View>
              )}

              <View style={st.orbitHintPill} pointerEvents="none">
                <Text style={st.orbitHintText}>
                  Drag to orbit · Yaw {yawDeg}° · Pitch {pitchDeg}° · {Math.round(zoom * 100)}%
                </Text>
              </View>
            </View>

            {/* Camera Angle Presets */}
            <View style={st.chipRow}>
              {CAMERA_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset.label}
                  testID={`sandbox3d-cam-${preset.label.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                  onPress={() => {
                    setAutoSpin(false);
                    setYawDeg(preset.yaw);
                    setPitchDeg(preset.pitch);
                    setZoom(preset.zoom);
                  }}
                  style={[
                    st.smallChip,
                    !autoSpin && yawDeg === preset.yaw && pitchDeg === preset.pitch && st.smallChipActive,
                  ]}
                >
                  <Text
                    style={[
                      st.smallChipText,
                      !autoSpin && yawDeg === preset.yaw && pitchDeg === preset.pitch && st.smallChipTextActive,
                    ]}
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                testID="sandbox3d-autospin"
                onPress={() => setAutoSpin((s) => !s)}
                style={[st.smallChip, autoSpin && st.smallChipTeal]}
              >
                <Text style={[st.smallChipText, autoSpin && st.smallChipTextActive]}>
                  {autoSpin ? 'Spinning 360°' : 'Auto-Spin'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* RIGHT: Synced Omni 1.2 Flash / 4-View Turnaround Reference */}
          <View style={st.stageCard}>
            <View style={st.stageCardHead}>
              <Text style={st.stageCardTitle}>
                {refMode === 'omni' ? '2D TARGET · OMNI / POSE0' : '2D TARGET · 4-VIEW TURNAROUND'}
              </Text>
              <View style={st.inlineToggle}>
                <TouchableOpacity
                  testID="sandbox3d-ref-omni"
                  onPress={() => setRefMode('omni')}
                  style={[st.miniTab, refMode === 'omni' && st.miniTabActive]}
                >
                  <Text style={[st.miniTabText, refMode === 'omni' && st.miniTabTextActive]}>Omni Beat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="sandbox3d-ref-turnaround"
                  onPress={() => setRefMode('turnaround')}
                  style={[st.miniTab, refMode === 'turnaround' && st.miniTabActive]}
                >
                  <Text style={[st.miniTabText, refMode === 'turnaround' && st.miniTabTextActive]}>Turnaround</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={st.viewportFrame}>
              <Image
                source={refMode === 'omni' ? REF_IMAGES[activeClip] : REF_IMAGES.turnaround}
                style={st.refImage}
                resizeMode="contain"
              />
              <View style={st.orbitHintPill} pointerEvents="none">
                <Text style={st.orbitHintText}>
                  {refMode === 'omni' ? activeClipDef.refBadge : 'Nano Banana Pro · 4-View Orthographic Lock'}
                </Text>
              </View>
            </View>

            <Text style={st.clipNote}>{activeClipDef.note}</Text>
          </View>
        </View>

        {/* Animation, Expression & Shader Controls */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>ACTING CLIPS, 3D BLENDSHAPE & 2D-CEL SHADER</Text>

          {/* 6 Acting Clips */}
          <View style={st.controlGroup}>
            <View style={st.controlRowHead}>
              <Text style={st.controlLabel}>Animation Clip (6 Omni-Matched NLA Tracks)</Text>
              <TouchableOpacity
                testID="sandbox3d-play-toggle"
                onPress={handleTogglePlay}
                style={[st.smallChip, isPlaying ? st.smallChipTeal : st.smallChipActive]}
              >
                <Text style={[st.smallChipText, st.smallChipTextActive]}>
                  {isPlaying ? 'Pause' : 'Play Loop'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={st.chipRow}>
              {CLIPS.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  testID={`sandbox3d-clip-${c.id}`}
                  onPress={() => handleSelectClip(c.id)}
                  style={[st.chip, activeClip === c.id && st.chipActive]}
                >
                  <Text style={[st.chipText, activeClip === c.id && st.chipTextActive]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Timeline Scrubber (Web range slider + quick-beat buttons) */}
            <View style={st.sliderRow}>
              <Text style={st.sliderLabel}>Timeline: {Math.round(scrubT * 100)}%</Text>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={0.99}
                  step={0.01}
                  value={scrubT}
                  onChange={(e) => handleScrub(parseFloat(e.target.value))}
                  style={{ flex: 1, accentColor: CORAL }}
                  aria-label="Animation timeline scrubber"
                />
              )}
              <TouchableOpacity
                testID="sandbox3d-peak-pose"
                onPress={() => handleScrub(activeClipDef.peakT)}
                style={st.smallChip}
              >
                <Text style={st.smallChipText}>Freeze Peak</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 2D Canvas Face Expression Override */}
          <View style={st.controlGroup}>
            <Text style={st.controlLabel}>2D Canvas Face Overlay (Axolotl_FaceDecal Conformal UV Mesh)</Text>
            <View style={st.chipRow}>
              {EXPRESSIONS.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  testID={`sandbox3d-expr-${e.id}`}
                  onPress={() => setExprOverride(e.id)}
                  style={[st.smallChip, exprOverride === e.id && st.smallChipActive]}
                >
                  <Text style={[st.smallChipText, exprOverride === e.id && st.smallChipTextActive]}>{e.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* CheekPuff 3D Shape Key Slider + Outline Width Slider */}
          <View style={st.dualSliders}>
            <View style={st.sliderBox}>
              <View style={st.controlRowHead}>
                <Text style={st.controlLabel}>
                  3D CheekPuff Shape Key: {manualCheekPuff === null ? 'Auto' : `${Math.round(manualCheekPuff * 100)}%`}
                </Text>
                {manualCheekPuff !== null && (
                  <TouchableOpacity onPress={() => setManualCheekPuff(null)} style={st.smallChip}>
                    <Text style={st.smallChipText}>Auto</Text>
                  </TouchableOpacity>
                )}
              </View>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={manualCheekPuff ?? 0}
                  onChange={(e) => setManualCheekPuff(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: CORAL }}
                  aria-label="CheekPuff 3D morph weight"
                />
              )}
            </View>

            <View style={st.sliderBox}>
              <Text style={st.controlLabel}>Inverted-Hull Ink Width: {outlinePx.toFixed(1)} px</Text>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={outlinePx}
                  onChange={(e) => setOutlinePx(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: INK }}
                  aria-label="Inverted-hull outline thickness"
                />
              )}
            </View>
          </View>

          {/* Shader & Rig Inspection Toggles */}
          <View style={st.chipRow}>
            <TouchableOpacity
              testID="sandbox3d-toggle-outlines"
              onPress={() => setShowOutlines((v) => !v)}
              style={[st.smallChip, showOutlines && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, showOutlines && st.smallChipTextActive]}>
                Ink Outlines: {showOutlines ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-sockets"
              onPress={() => setShowSockets((v) => !v)}
              style={[st.smallChip, showSockets && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, showSockets && st.smallChipTextActive]}>
                6 Cosmetic Sockets: {showSockets ? 'VISIBLE' : 'HIDDEN'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-wireframe"
              onPress={() => setWireframe((v) => !v)}
              style={[st.smallChip, wireframe && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, wireframe && st.smallChipTextActive]}>
                Wireframe: {wireframe ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-shadow"
              onPress={() => setShowGroundShadow((v) => !v)}
              style={[st.smallChip, showGroundShadow && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, showGroundShadow && st.smallChipTextActive]}>
                Ground Shadow: {showGroundShadow ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-tailtrail"
              onPress={() => setAutoTailTrail((v) => !v)}
              style={[st.smallChip, autoTailTrail && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, autoTailTrail && st.smallChipTextActive]}>
                3/4 Tail Trail: {autoTailTrail ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Dream Loop Pro Mode Progression */}
        <View style={st.card}>
          <View style={st.controlRowHead}>
            <Text style={st.sectionTitle}>DREAM LOOP PRO MODE PROGRESSION (3.1 → 8.2 / 10 PASS)</Text>
          </View>
          <Text style={st.bodyCopy}>
            Eight fresh-context visual judge rounds compared live Three.js WebGL renders against both the 4-view
            orthographic turnaround and all 5 Gemini Omni 1.2 Flash acting beats (0–10 rubric; pass &gt;= 8.0).
          </Text>

          <View style={st.scoreRibbon}>
            {DREAM_LOOP_HISTORY.map((item) => {
              const isPass = 'pass' in item && item.pass;
              return (
                <View key={item.round} style={[st.scoreBadge, isPass && st.scoreBadgePass]}>
                  <Text style={[st.scoreRound, isPass && st.scorePassText]}>{item.round}</Text>
                  <Text style={[st.scoreVal, isPass && st.scorePassText]}>{item.score}</Text>
                </View>
              );
            })}
          </View>

          <View style={st.chipRow}>
            {PROGRESSION_TABS.map((t) => (
              <TouchableOpacity
                key={t.id}
                testID={`sandbox3d-prog-${t.id}`}
                onPress={() => setProgTab(t.id)}
                style={[st.smallChip, progTab === t.id && st.smallChipActive]}
              >
                <Text style={[st.smallChipText, progTab === t.id && st.smallChipTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={st.sheetFrame}>
            <Image source={activeProgDef.img} style={st.sheetImage} resizeMode="contain" />
          </View>
          <Text style={st.clipNote}>{activeProgDef.caption}</Text>
        </View>

        {/* Technical Telemetry & Track A/B/C Readiness */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>GLB TELEMETRY &amp; TRACK A / B / C BAKE-OFF STATUS</Text>

          <View style={st.statGrid}>
            <View style={st.statCell}>
              <Text style={st.statLabel}>TRIANGLES</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.triangles.toLocaleString() : '22,777'}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>BONES</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.bones : 24}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>DRAW CALLS</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.drawCalls : 15}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>DEV GLB SIZE</Text>
              <Text style={st.statValue}>1.01 MB</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>PROD IMPACT</Text>
              <Text style={[st.statValue, { color: PASS_GREEN }]}>0 KB</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>SOCKETS</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.sockets.length : 6}</Text>
            </View>
          </View>

          <Text style={st.socketList}>
            Named Cosmetic Sockets:{' '}
            {(telemetry?.sockets ?? [
              'Socket_Back',
              'Socket_Eyewear',
              'Socket_HandR',
              'Socket_Hat',
              'Socket_Neck',
              'Socket_Torso',
            ]).join(' · ')}
          </Text>

          <View style={st.trackList}>
            <View style={[st.trackRow, st.trackRowActive]}>
              <Text style={st.trackName}>Track A — Headless Blender 5.3 Python (build_axolotl_3d.py)</Text>
              <Text style={[st.trackStatus, { color: PASS_GREEN }]}>ACTIVE · 8.2 / 10 PASS · $0 API cost</Text>
            </View>
            <View style={st.trackRow}>
              <Text style={st.trackName}>Track B — Tripo3D Image-to-3D + Auto-Rig</Text>
              <Text style={st.trackStatus}>READY FOR BAKE-OFF (drop GLB into app/dev/assets/3d/)</Text>
            </View>
            <View style={st.trackRow}>
              <Text style={st.trackName}>Track C — Meshy Image-to-3D + Auto-Rig</Text>
              <Text style={st.trackStatus}>READY FOR BAKE-OFF (drop GLB into app/dev/assets/3d/)</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: INK,
    opacity: 0.72,
  },
  title: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: INK,
  },
  passPill: {
    backgroundColor: PASS_GREEN,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  passPillText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  body: {
    padding: 14,
    gap: 14,
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 42,
  },
  bannerCard: {
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 14,
    gap: 6,
  },
  bannerLead: {
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
  },
  bannerSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: INK,
    opacity: 0.85,
  },
  codeInline: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: TEAL,
  },
  stageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  stageCard: {
    flex: 1,
    minWidth: 310,
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  stageCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageCardTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
  },
  stageCardBadge: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: TEAL,
    backgroundColor: '#E6F4F1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: TEAL,
  },
  viewportFrame: {
    width: '100%',
    height: 360,
    backgroundColor: PARCHMENT,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
    position: 'relative',
  },
  refImage: {
    width: '100%',
    height: '100%',
  },
  orbitHintPill: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(35, 26, 22, 0.82)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  orbitHintText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFDF8',
  },
  nativeFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 6,
  },
  nativeFallbackTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: INK,
  },
  nativeFallbackText: {
    fontSize: 12,
    textAlign: 'center',
    color: INK,
    opacity: 0.78,
  },
  errorOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(255,253,248,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 6,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#B91C1C',
  },
  errorBody: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    color: INK,
    textAlign: 'center',
  },
  inlineToggle: {
    flexDirection: 'row',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
  },
  miniTab: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: COLORS.paperBeige,
  },
  miniTabActive: {
    backgroundColor: INK,
  },
  miniTabText: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  miniTabTextActive: {
    color: '#FFFFFF',
  },
  clipNote: {
    fontSize: 12,
    lineHeight: 17,
    color: INK,
    opacity: 0.82,
  },
  card: {
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 1.0,
    color: INK,
  },
  bodyCopy: {
    fontSize: 12.5,
    lineHeight: 18,
    color: INK,
    opacity: 0.85,
  },
  controlGroup: {
    gap: 8,
  },
  controlRowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: CORAL,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  smallChip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  smallChipActive: {
    backgroundColor: INK,
  },
  smallChipTeal: {
    backgroundColor: TEAL,
  },
  smallChipText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  smallChipTextActive: {
    color: '#FFFFFF',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  sliderLabel: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: INK,
    minWidth: 102,
  },
  dualSliders: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  sliderBox: {
    flex: 1,
    minWidth: 240,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 10,
    gap: 6,
  },
  scoreRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  scoreBadge: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    minWidth: 56,
  },
  scoreBadgePass: {
    backgroundColor: PASS_GREEN,
  },
  scoreRound: {
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    opacity: 0.72,
  },
  scoreVal: {
    fontFamily: MONO_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
  scorePassText: {
    color: '#FFFFFF',
    opacity: 1,
  },
  sheetFrame: {
    width: '100%',
    height: 290,
    backgroundColor: PARCHMENT,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
  },
  sheetImage: {
    width: '100%',
    height: '100%',
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statCell: {
    flex: 1,
    minWidth: 118,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 10,
    gap: 2,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
    opacity: 0.65,
  },
  statValue: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  socketList: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    color: TEAL,
    lineHeight: 17,
  },
  trackList: {
    gap: 6,
  },
  trackRow: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  trackRowActive: {
    backgroundColor: '#ECFDF5',
    borderColor: PASS_GREEN,
  },
  trackName: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  trackStatus: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: INK,
    opacity: 0.78,
  },
});
