import type { CosmeticItemDef, CosmeticSlot, RigEmotionId } from '../types';

const COLORS = { primary: '#E9B44C', secondary: '#FFF6E2', accent: '#C8553D' };
const living = (slot: CosmeticSlot, id: string, name: string, tagline: string, previewEmotion: RigEmotionId = 'ecstatic_joy'): CosmeticItemDef =>
  ({ id, name, slot, tagline, previewEmotion, category: 'Living Things', defaultColors: COLORS, free: true, living: true, physics: 'bouncy' });

/** Painted clothes with a life of their own. The art and the moves are in `src/heroes/living.ts`. */
export const LIVING_ITEMS: readonly CosmeticItemDef[] = [
  living('hat', 'goldfish_bowl', 'Captain Bubbles', 'A brave little fish. Jumps when you do.'),
  living('hat', 'snail_express', 'Snail Express', 'One lap around the hat takes him all day.', 'neutral'),
  living('hat', 'teapot_hat', 'Boiling Point', 'Blows its lid when things get exciting.', 'fired_up'),
  living('hat', 'rain_cloud', 'Personal Weather', 'Rains until you smile.', 'defeat_slump'),
  living('hat', 'pancake_stack', 'Short Stack', 'The top one likes to flip.', 'aha_hint'),
  living('hat', 'cactus_pal', 'Hug Me, Maybe', 'He blooms when he is happy.', 'pet_blush'),
  living('hat', 'broody_nest', 'Broody Bonnet', 'Somebody lives in there.', 'aha_hint'),
  living('hat', 'birthday_cake', 'Always My Birthday', 'Make a wish. Then make it again.'),
  living('eyewear', 'googly_goggles', 'Googly Goggles', 'See everything. Understand nothing.', 'silly_blep'),
  living('eyewear', 'egg_shades', 'Sunny Side Shades', 'Very cool. A bit runny.', 'cool_shades'),
  living('eyewear', 'total_disguise', 'Definitely Not Me', 'Nobody will ever know.', 'confident'),
  living('neck', 'okayest_medal', "World's Okayest", 'First place in trying.', 'victory_proud'),
  living('neck', 'spaghetti_scarf', 'Spaghetti Scarf', 'Warm. Also dinner.', 'silly_blep'),
  living('neck', 'ferret_scarf', 'Sleepy Ferret', 'Do not wake him. He has work tomorrow.', 'heal_bliss'),
  living('outfit', 'box_robot', 'Beep Boop Box', 'A real robot. Do not ask questions.', 'confident'),
  living('outfit', 'avocado_suit', 'Avocuddle', 'The stone is the best part.', 'pet_blush'),
  living('outfit', 'duck_floatie', 'Sergeant Quackers', 'He takes pool safety seriously.', 'cool_shades'),
  living('cape', 'toaster_jets', 'Toast Jets', 'Zero to breakfast in one second.', 'powerup_hype'),
  living('cape', 'balloon_bunch', 'Light as a Snack', 'Three balloons. Not quite enough.'),
  living('cape', 'stowaway_pack', 'The Stowaway', 'You packed snacks. The snacks packed a hamster.', 'aha_hint'),
  living('prop', 'banana_phone', 'Banana Phone', 'It is for you.', 'silly_blep'),
  living('prop', 'gerald_rock', 'Gerald', 'A rock. Your best friend. Also a rock.', 'pet_blush'),
  living('prop', 'angry_goose', 'Emotional Support Goose', 'He has opinions.', 'attack_fierce'),
  living('prop', 'extra_boba', 'Extra Boba', 'Shaken, by you, constantly.'),
];
