/** The painted heroes: complete art, a personality each, and motion that never tears. */
import { renderHook } from '@testing-library/react-native';
import { heroSoul } from '@/heroes/acts';
import { REACTION_CLIPS } from '@/heroes/clips';
import { POSTURES, addClip, compileClip, stillPose, usePuppet, type PuppetInput, type StageSet } from '@/heroes/engine';
import { EXPRESSIONS, HERO_FACES } from '@/heroes/faces';
import { HERO_KITS } from '@/heroes/heroKits.generated';
import { BONE, FACE, makePose } from '@/heroes/pose';
import { paperSockets } from '@/heroes/sockets';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { RIG_CHARACTER_IDS, RIG_EMOTION_IDS, type EmoteDef } from '@/rig/types';

type Frame = (info: { timeSincePreviousFrame: number | null }) => void;
let mockFrame: Frame | null = null;
let mockFps: number | undefined;
jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: (cb: Frame, _on: boolean, _label: string, fps?: number) => { mockFrame = cb; mockFps = fps; return { setActive: () => {}, isActive: true, callbackId: 0 }; },
}));

const SET: StageSet = { restL: 10, restR: 10, facing: 0, hasProp: false, gazeX: 0, gazeY: 0, open: 0, cheek: 1 };
const clipsOf = (id: (typeof RIG_CHARACTER_IDS)[number]): EmoteDef[] => [...heroSoul(id).acts, ...Object.values(REACTION_CLIPS), ...Object.values(heroSoul(id).reactions ?? {}).filter((d): d is EmoteDef => Boolean(d))];

describe('painted heroes', () => {
  it('gives every hero a full paper kit, a measured face and somewhere to wear things', () => {
    for (const id of RIG_CHARACTER_IDS) {
      const kit = HERO_KITS[id], face = HERO_FACES[id], sockets = paperSockets(CHARACTERS_BY_ID[id]);
      for (const part of ['head', 'torso', 'armL', 'armR', 'footL', 'footR'] as const) {
        expect([id, part, Boolean(kit[part].src), Boolean(kit[part].rim), kit[part].box.every(Number.isFinite)]).toEqual([id, part, true, true, true]);
      }
      const [x, y, w, h] = kit.head.box;
      for (const e of face.eyes) expect([id, e.x > x && e.x < x + w && e.y > y && e.y < y + h]).toEqual([id, true]);
      expect([id, sockets.hat.y < sockets.eyes.y, sockets.handR.x > 50]).toEqual([id, true, true]);
    }
  });

  it('covers every emotion with a posture and an expression', () => {
    for (const e of RIG_EMOTION_IDS) expect([e, POSTURES[e]?.every(Number.isFinite), Boolean(EXPRESSIONS[e])]).toEqual([e, true, true]);
  });

  it('makes each hero their own: three or more acts nobody else has, a creed, and their own tempo', () => {
    const acts = new Set<string>(), creeds = new Set<string>(), feels = new Set<string>();
    for (const id of RIG_CHARACTER_IDS) {
      const soul = heroSoul(id);
      expect([id, soul.acts.length >= 3]).toEqual([id, true]);
      soul.acts.forEach(a => { expect(acts.has(a.id)).toBe(false); acts.add(a.id); });
      creeds.add(soul.creed); feels.add([soul.tempo, soul.bounce, soul.breathMs].join());
    }
    expect([creeds.size, feels.size]).toEqual([RIG_CHARACTER_IDS.length, RIG_CHARACTER_IDS.length]);
  });

  it('brings every performance home: the last frame of each clip is the resting pose', () => {
    for (const id of RIG_CHARACTER_IDS) for (const def of clipsOf(id)) {
      const clip = compileClip(def)!;
      const out = makePose();
      addClip(out, clip.body, 1, 1, [0, 0, 0, 1, 1]);
      out[FACE.turn] %= 4;
      const rest = makePose(), off = out.map((v, i) => Math.abs(v - rest[i])).filter(d => d > 0.02).length;
      expect([def.id, off]).toEqual([def.id, 0]);
    }
  });

  it('keeps heroes on their own stage while they perform', () => {
    for (const id of RIG_CHARACTER_IDS) for (const def of clipsOf(id)) {
      const clip = compileClip(def)!;
      for (let t = 0; t <= 1; t += 0.04) {
        const p = stillPose('neutral', SET, clip, t), tip = (p[BONE.root + 2] * Math.PI) / 180;
        const middle = p[BONE.root] + Math.sin(tip) * 34;
        expect([def.id, t.toFixed(2), Math.abs(middle) < 24]).toEqual([def.id, t.toFixed(2), true]);
      }
    }
  });

  const run = (id: (typeof RIG_CHARACTER_IDS)[number], over: Partial<PuppetInput>) => {
    const base: PuppetInput = {
      soul: heroSoul(id), emotion: 'neutral', emotionIx: 0, clip: null, clipToken: 0, running: true, compact: false, set: SET,
      pupil: 1, blinks: true, timeScale: 1, onFace: () => {}, seed: 1234, ...over,
    };
    const { result, rerender } = renderHook((p: PuppetInput) => usePuppet(p), { initialProps: base });
    let last = [...result.current.pose.value], worst = 0;
    const play = (frames: number) => {
      for (let i = 0; i < frames; i++) {
        mockFrame!({ timeSincePreviousFrame: 16.7 });
        const now = result.current.pose.value;
        expect(now.every(Number.isFinite)).toBe(true);
        for (const b of [BONE.root, BONE.torso, BONE.head]) worst = Math.max(worst, Math.abs(now[b + 2] - last[b + 2]));
        last = [...now];
      }
      return worst;
    };
    return { base, rerender, play, reset: () => { worst = 0; } };
  };

  it('idles for ten seconds without a jump', () => {
    for (const id of RIG_CHARACTER_IDS) expect([id, run(id, {}).play(600) < 3]).toEqual([id, true]);
    expect(mockFps).toBe(20);
  });

  it('flows out of a clip that is cut short, and out of one that ends', () => {
    for (const id of RIG_CHARACTER_IDS) {
      const clip = compileClip(heroSoul(id).acts[0]), pup = run(id, {});
      pup.play(30);
      pup.rerender({ ...pup.base, clip, clipToken: 1 }); pup.play(20);
      pup.reset();
      pup.rerender({ ...pup.base, clip: null, clipToken: 1 });
      expect([id, pup.play(60) < 9]).toEqual([id, true]);
      pup.rerender({ ...pup.base, clip, clipToken: 2 }); pup.play(Math.ceil(clip!.body.durationMs / 16.7) - 2);
      pup.reset();
      expect([id, pup.play(60) < 5]).toEqual([id, true]);
    }
  });
});
