import type { ImageSourcePropType } from 'react-native';
import type { CosmeticColorSet, CosmeticItemDef, CosmeticSlot } from '@/rig/types';
import { ITEM_ART } from './itemArt.generated';
import { LIVING, type ItemPiece, type LivingLayer, type LivingItemId } from './living';
import { WARDROBE_ART } from './wardrobeArt.generated';

/**
 * Everything a hero can wear, painted. Living items are arranged by hand in `living.ts`; the rest of the wardrobe is
 * laid out by its own art (every piece knows where it sits) and only says here what moves.
 */
export interface WardrobePiece extends ItemPiece { at: readonly [number, number]; /** The same piece in the second, third… colour. */ dyed: readonly ImageSourcePropType[]; }
export type WardrobeArtTable = Readonly<Record<string, Readonly<Record<string, WardrobePiece>>>>;
export type WardrobeItemId = keyof typeof WARDROBE_ART;
export type WornItemId = LivingItemId | WardrobeItemId;
export interface WornDef { slot: CosmeticSlot; hidesEyes?: boolean; size?: number; thumb?: readonly LivingLayer[]; layers: readonly LivingLayer[]; }

type Life = Pick<LivingLayer, 'move' | 'kick' | 'pin'>;
const ART: WardrobeArtTable = WARDROBE_ART;
const FOOT = [0.5, 1] as const, TOP = [0.5, 0] as const, ROOT = [0, 0.6] as const;
const springy = (n: number): Life => ({ pin: FOOT, kick: ['stretch', n] });
const wobbly = (n: number): Life => ({ pin: FOOT, kick: ['shake', n] });
const afloat = (n: number, hz: number, start = 0): Life => ({ move: ['bob', n, hz, start] });
const flapping = (n: number, hz: number): Life => ({ pin: ROOT, move: ['sway', n, hz], kick: ['shake', 16] });
const burning: Life = { pin: TOP, move: ['flicker', 0.26, 4.2] };

/** What each item does with its pieces. An item that is not here just rides along on the hero's own springs. */
const LIFE: Partial<Record<WardrobeItemId, Readonly<Record<string, Life>>>> = {
  propeller_beanie: { spin: { move: ['spin', 0, 0.9], kick: ['whirl', 5] } },
  ribbed_knit_beanie: { main: springy(0.06) }, sleepy_nightcap: { main: { pin: FOOT, move: ['sway', 1.6, 0.22], kick: ['shake', 6] } },
  tiny_green_fedora: { main: { kick: ['hop', 5] } }, tiny_top_hat: { main: { kick: ['hop', 8] } }, perched_tangerine: { main: { kick: ['hop', 6] } },
  party_cone: { main: springy(0.1) }, rubber_duck_perch: { main: { kick: ['hop', 6] } }, wizard_hat: { main: springy(0.08) }, chef_toque: { main: springy(0.16) }, frog_bucket_hat: { main: springy(0.12) },
  golden_halo: { main: afloat(1.2, 0.3) }, gravity_halo: { main: afloat(1.2, 0.26) }, tri_lightning_halo: { main: { move: ['bob', 0.9, 0.5], kick: ['shake', 9] } },
  sprout_leaf: { main: { pin: FOOT, move: ['sway', 4, 0.33], kick: ['stretch', 0.22] } }, bunny_ears_headband: { main: springy(0.18) }, antennae_bobble_band: { main: springy(0.16) }, dice_123_antenna: { main: springy(0.16) },
  dish_antennae_band: { main: wobbly(6) }, snowball_fluff_hood: { main: springy(0.1) }, garden_gnome_hat: { main: wobbly(5) }, wildcard_jester_cap: { main: wobbly(6) }, plunger_crown_hat: { main: springy(0.22) }, rubber_boot_hat: { main: { kick: ['hop', 5] } },
  prism_headband: { main: springy(0.08) }, glass_brain_jar: { main: wobbly(4) }, all_brains_dome: { main: wobbly(4) }, hourglass_brain_helm: { main: wobbly(4) }, traffic_cone_spire: { main: wobbly(5) }, coral_psychic_crest: { main: springy(0.12) },
  psychic_bubble_crown: { main: { pin: FOOT, move: ['bob', 0.7, 0.28], kick: ['stretch', 0.18] } },
  bio_slime_poncho: { main: { pin: FOOT, move: ['jiggle', 0.5, 0], kick: ['stretch', 0.05] } }, hover_saucer_ring: { main: afloat(0.9, 0.36) },
  angel_wings: { wing: flapping(5, 0.42) }, fairy_wings: { wing: flapping(8, 1.1) }, hive_wing_pack: { wing: flapping(7, 1.6) }, lotus_thruster_pack: { wing: flapping(4, 0.4), flame: burning },
  jet_pack: { flame: burning }, cozy_scarf_tails: { tail: { pin: ROOT, move: ['sway', 6, 0.5], kick: ['shake', 12] } },
  ink_cloud_cape: { back: afloat(0.8, 0.24) }, astrolabe_time_rings: { back: afloat(1.2, 0.22) },
  holo_card_cape: { cardL: afloat(1.4, 0.27), cardR: afloat(1.4, 0.27, 0.5) }, orbiting_mind_cards: { cardA: afloat(1.8, 0.3), cardB: afloat(1.8, 0.3, 0.33), cardC: afloat(1.8, 0.3, 0.66) },
  rubber_chicken: { main: { kick: ['shake', 18] } }, retro_alarm_staff: { main: { kick: ['shake', 14] } }, vortex_honk_horn: { main: { kick: ['stretch', 0.22] } }, retro_boombox_prop: { main: { kick: ['stretch', 0.14] } },
  void_lantern_prop: { main: { pin: TOP, move: ['sway', 5, 0.35], kick: ['shake', 12] } }, hot_potato_wand: { main: { kick: ['stretch', 0.12] } }, plunger_magic_wand: { main: { kick: ['stretch', 0.18] } },
};
/** Both eyes are behind it, so they are not drawn. */
const COVERS_EYES = new Set<string>(['cool_shades', 'starburst_shades', 'heart_glasses', 'pixel_shades', 'cyber_visor', 'sunbeam_shades', 'gecko_goggles', 'alien_scanner_goggles', 'neon_price_shades', 'snorkel_brain_mask', 'hover_drone_visor']);
/** Painted for the right-hand side and worn on both. */
const TWICE = new Set(['wing', 'rocket', 'tail', 'glass', 'lamp', 'strap', 'flame']);
/** Drawn first, so the rest of the item covers it. */
const UNDER = new Set(['flame']);
/** The drawings were timid. A good hat is a little too big, and so is a rubber chicken. */
const SIZE: Record<CosmeticSlot, number> = { hat: 1.12, eyewear: 1.04, neck: 1.06, outfit: 1.07, cape: 1.06, prop: 1.3 };
/** The eyewear drawings were made on a cat whose eyes sit a little crooked. */
const LEVEL = 3.73;
/** Long things are held by the foot and lean out, clear of the head. */
const LEANS = new Set(['foam_finger', 'magic_wand', 'rubber_chicken', 'champion_trophy', 'lollipop', 'wooden_spoon_scepter', 'karaoke_mic_prop', 'oven_mitt_gauntlets', 'plunger_magic_wand', 'glass_blade_scepter', 'hot_potato_wand', 'gavel_laser_prop', 'scepter_of_trioevo', 'retro_alarm_staff']);
const LEAN = 18, GRIP = [0.35, 0.85] as const;

const mirrored = (l: LivingLayer, w: number): LivingLayer => ({
  ...l, flip: true, turn: -(l.turn ?? 0), at: [-l.at[0] + (1 - 2 * (l.pin?.[0] ?? 0.5)) * w, l.at[1]],
  move: l.move && l.move[0] === 'sway' ? ['sway', -l.move[1], l.move[2], l.move[3]] : l.move, kick: l.kick && l.kick[0] === 'shake' ? ['shake', -l.kick[1]] : l.kick,
});

function arrange(id: WardrobeItemId, slot: CosmeticSlot): WornDef {
  const life = LIFE[id] ?? {}, art = Object.entries(ART[id]).sort(([a], [b]) => Number(UNDER.has(b)) - Number(UNDER.has(a)));
  const layers = art.flatMap(([piece, { at, w }]): LivingLayer[] => {
    const layer: LivingLayer = { art: piece, at, turn: slot === 'eyewear' ? LEVEL : LEANS.has(id) ? LEAN : undefined, pin: LEANS.has(id) ? GRIP : undefined, on: piece === 'front' || piece === 'strap' ? 'collar' : piece === 'sleeve' ? 'sleeveR' : undefined, ...life[piece] };
    if (piece === 'sleeve') return [layer, { ...layer, flip: true, on: 'sleeveL' }];
    return TWICE.has(piece) ? [mirrored(layer, w), layer] : [layer];
  });
  // In the shop, wings and pairs close up: there is no hero between them.
  const thumb = slot === 'cape' && art.some(([p]) => TWICE.has(p) && p !== 'strap')
    ? art.filter(([p]) => p !== 'strap' && p !== 'front').flatMap(([p, { at }]): LivingLayer[] => {
      const lead = ART[id].wing ?? ART[id].rocket ?? ART[id].tail ?? ART[id].glass ?? ART[id].lamp, x = at[0] - lead.at[0] + lead.w / 2 + 1;
      return [{ art: p, at: [-x, at[1]], flip: true }, { art: p, at: [x, at[1]] }];
    })
    : id === 'holo_card_cape' || id === 'orbiting_mind_cards' ? art.map(([p], i): LivingLayer => ({ art: p, at: [(i - (art.length - 1) / 2) * 15, Math.abs(i - (art.length - 1) / 2) * 3] })) : LEANS.has(id) ? layers.map((l) => ({ ...l, turn: 0 })) : undefined;
  return { slot, size: SIZE[slot], hidesEyes: COVERS_EYES.has(id), layers, thumb };
}

const made = new Map<string, WornDef>();
/** How an item is put together, or null for something that has no picture. */
export function wornOf(item?: Pick<CosmeticItemDef, 'id' | 'slot'> | null): WornDef | null {
  if (!item) return null;
  if (item.id in LIVING) return LIVING[item.id as LivingItemId];
  if (!(item.id in ART)) return null;
  let def = made.get(item.id);
  if (!def) { def = arrange(item.id as WardrobeItemId, item.slot); made.set(item.id, def); }
  return def;
}
export const pieceOf = (id: WornItemId, piece: string): ItemPiece & Partial<WardrobePiece> => (id in ART ? ART[id][piece] : (ITEM_ART as Readonly<Record<string, Readonly<Record<string, ItemPiece>>>>)[id][piece]);

/** Which of the item's colours these are: 0 is the one it was painted in. */
export function dyeOf(item: Pick<CosmeticItemDef, 'swatches'>, colors?: CosmeticColorSet): number {
  if (!colors || !item.swatches) return 0;
  return Math.max(0, item.swatches.findIndex(({ colors: c }) => c.primary === colors.primary && c.secondary === colors.secondary && c.accent === colors.accent));
}
