import { ALIEN_HATS_A } from './alienHatsA';
import { ALIEN_HATS_B } from './alienHatsB';
import type { CosmeticItemDef } from '../types';
import { HIGHLIGHT, defineCosmetic, indexById, swatch } from '../shapeDsl';

export const HATS: readonly CosmeticItemDef[] = [
  /* 1. PROPELLER BEANIE (Matches Ref #14 Penguin's Retro 3-Panel Look!) ---- */
  defineCosmetic({
    id: 'propeller_beanie', name: 'Propeller Beanie', slot: 'hat', category: 'Storybook Classics', icon: 'delapouite/jester-hat',
    tagline: 'Cozy retro dome ready for liftoff on every brainwave.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('penguin_retro', 'Retro Penguin', '#D45749', '#5B86B4', '#EFC654'),
      swatch('sage_berry', 'Sage & Berry', '#6F9373', '#C66D7C', '#EED178'),
      swatch('autumn_orchard', 'Orchard Pop', '#D97C42', '#7D6D99', '#F4EAD6'),
    ],
  }),
  /* 2. RIBBED KNIT BEANIE (NEW — Matches Ref #04 Bunny's Maroon Beanie!) --- */
  defineCosmetic({
    id: 'ribbed_knit_beanie', name: 'Ribbed Knit Beanie', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/fluffy-cloud',
    tagline: 'Cozy folded maroon knit pulled low over the brow.', physics: 'bouncy', previewEmotion: 'neutral',
    swatches: [
      swatch('bunny_maroon', 'Vintage Maroon', '#7D3B3B', '#622C2C', '#995353'),
      swatch('oatmeal_knit', 'Oatmeal Cream', '#DFD2BD', '#BFA98B', '#F2E9DA'),
      swatch('pine_wool', 'Forest Pine', '#4D6E52', '#364F3B', '#6B8F70'),
      swatch('slate_indigo', 'Denim Slate', '#597494', '#3F5570', '#7B96B8'),
    ],
  }),
  /* 3. EXPLORER CAP (NEW — Matches Ref #07 Panda's Khaki Safari Cap!) ------ */
  defineCosmetic({
    id: 'explorer_cap', name: 'Explorer Cap', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/compass',
    tagline: 'Trail-tested khaki cap for curious critter scouts.', physics: 'rigid', previewEmotion: 'focused',
    swatches: [
      swatch('panda_khaki', 'Safari Khaki', '#D2C19E', '#AA9671', '#E8DEC3'),
      swatch('ranger_olive', 'Ranger Olive', '#7E8D68', '#5E6B4D', '#9CAB86'),
      swatch('canyon_clay', 'Terracotta Clay', '#BC7152', '#925238', '#D48F72'),
    ],
  }),
  /* 4. SLEEPY NIGHTCAP (NEW — Matches Ref #11 Sloth's Periwinkle Cap!) ----- */
  defineCosmetic({
    id: 'sleepy_nightcap', name: 'Sleepy Nightcap', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/moon',
    tagline: 'Ready for a cozy mid-battle power nap.', physics: 'flowing', previewEmotion: 'sleepy_doze',
    swatches: [
      swatch('sloth_periwinkle', 'Sloth Periwinkle', '#C4C8DF', '#F5F2EB', '#9DA2BF'),
      swatch('midnight_lullaby', 'Starry Navy', '#495D82', '#F4ECDC', '#EBC863'),
      swatch('rose_slumber', 'Dusty Rose', '#D8A2A6', '#FBF5EA', '#B47B80'),
    ],
  }),
  /* 5. TINY GREEN FEDORA (NEW — Matches Ref #12 Platypus's Mini Fedora!) --- */
  defineCosmetic({
    id: 'tiny_green_fedora', name: 'Tiny Green Fedora', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/fedora',
    tagline: 'A regular critter? *Puts on fedora* — GASP!', physics: 'rigid', previewEmotion: 'cool_shades',
    swatches: [
      swatch('agent_moss', 'Secret Moss', '#4E6E46', '#32462D', '#6E8F64'),
      swatch('detective_umber', 'Noir Espresso', '#634E42', '#3E2F26', '#8A7060'),
      swatch('sandstone_sleuth', 'Sandstone Sleuth', '#B9A17E', '#7D3B3B', '#D5C3A5'),
    ],
  }),
  /* 6. PERCHED TANGERINE (NEW — Matches Ref #13 Capybara's Zen Citrus!) ---- */
  defineCosmetic({
    id: 'perched_tangerine', name: 'Perched Tangerine', slot: 'hat', category: 'Storybook Classics', icon: 'lorc/sprout',
    tagline: 'Unshakeable hot-spring capybara serenity.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('capy_tangerine', 'Zen Tangerine', '#E88338', '#6B8B4B', '#C45F1E'),
      swatch('yuzu_gold', 'Onsen Yuzu', '#EBC653', '#6B8B4B', '#C59A29'),
      swatch('soft_peach', 'Sweet Peach', '#E89B8B', '#6F9373', '#C77363'),
    ],
  }),
  /* 7. TINY TOP HAT (Restyled Warm Vintage Mochi) -------------------------- */
  defineCosmetic({
    id: 'tiny_top_hat', name: 'Tiny Top Hat', slot: 'hat', category: 'Dapper', icon: 'lorc/fedora',
    tagline: 'Ridiculously small. Impossibly classy.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('velvet_crimson', 'Gala Terracotta', '#3A3434', '#B2493D', '#E9C358'),
      swatch('plum_magician', 'Stage Plum', '#564266', '#628B82', '#EED078'),
      swatch('ivory_dandy', 'Ivory Dandy', '#F5EFE2', '#55786E', '#D98648'),
    ],
  }),
  /* 8. ROYAL CROWN (Restyled Antique Storybook Gold) ----------------------- */
  defineCosmetic({
    id: 'royal_crown', name: 'Royal Crown', slot: 'hat', category: 'Royalty', icon: 'lorc/crown',
    tagline: 'Heavy is the plush head that chains 10 matches.', physics: 'rigid', previewEmotion: 'victory_proud',
    swatches: [
      swatch('sovereign_gold', 'Antique Gold', '#E6BC52', '#AD483D', '#599488'),
      swatch('frost_silver', 'Pewter Monarch', '#CFD5DC', '#557399', '#90BDCE'),
      swatch('rose_empress', 'Rose Sovereign', '#DDA09E', '#744F7A', '#EED078'),
    ],
  }),
  /* 9. PARTY CONE (Restyled Cozy Confetti Vintage) ------------------------- */
  defineCosmetic({
    id: 'party_cone', name: 'Party Cone', slot: 'hat', category: 'Festive', icon: 'delapouite/party-popper',
    tagline: 'Every match is your cozy birthday.', physics: 'bouncy', previewEmotion: 'ecstatic_joy',
    swatches: [
      swatch('confetti_rose', 'Dusty Confetti', '#C96D7C', '#EFC963', '#6E9B92'),
      swatch('sky_fiesta', 'Sky Fiesta', '#698EB5', '#E39754', '#F2E5CA'),
      swatch('sage_sorbet', 'Sage Sorbet', '#6F9888', '#F7EFE0', '#D46E64'),
    ],
  }),
  /* 10. RUBBER DUCK PERCH (Restyled Cozy Bath Toy) ------------------------- */
  defineCosmetic({
    id: 'rubber_duck_perch', name: 'Rubber Duck Perch', slot: 'hat', category: 'Silly Classics', icon: 'delapouite/plastic-duck',
    tagline: 'Squeaks warmly whenever you spot a match.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('bath_classic', 'Bath Classic', '#EFC959', '#DF813D', '#A9CEE0'),
      swatch('mallard_sage', 'Pond Mallard', '#639482', '#E5B952', '#E5EFEF'),
      swatch('rose_duckling', 'Blush Duckling', '#E59AA8', '#E29252', '#F2DE95'),
    ],
  }),
  /* 11. WIZARD HAT (Restyled Dusty Indigo Arcane Felt) --------------------- */
  defineCosmetic({
    id: 'wizard_hat', name: 'Wizard Hat', slot: 'hat', category: 'Fantasy', icon: 'lorc/crystal-shine',
    tagline: 'Cozy star-stitched felt for +100% arcane pattern vision.', physics: 'flowing', previewEmotion: 'aha_hint',
    swatches: [
      swatch('astral_indigo', 'Starlight Felt', '#4E4B78', '#E6BC52', '#639B8F'),
      swatch('forest_sage', 'Woodland Sage', '#4C6B5B', '#EBC863', '#D8834E'),
      swatch('crimson_archmage', 'Bramble Cloak', '#873E3D', '#EED078', '#80A9BF'),
    ],
  }),
  /* 12. CHEF TOQUE (Restyled Warm Linen Bakery Hat) ------------------------ */
  defineCosmetic({
    id: 'chef_toque', name: 'Chef Toque', slot: 'hat', category: 'Craft & Career', icon: 'lorc/fluffy-cloud',
    tagline: 'Baking warm 5-star match combos fresh from the oven.', physics: 'bouncy', previewEmotion: 'confident',
    swatches: [
      swatch('bistro_linen', 'Warm Bistro', '#F8F2E6', '#B54B3E', '#E9C358'),
      swatch('pastry_blush', 'Pastry Blush', '#F9ECEC', '#C96D7C', '#EED078'),
      swatch('espresso_chef', 'Espresso Chef', '#494240', '#D98146', '#F7EFE0'),
    ],
  }),
  /* 13. FROG BUCKET HAT (Restyled Muted Matcha Frog #10 Palette!) ---------- */
  defineCosmetic({
    id: 'frog_bucket_hat', name: 'Frog Bucket Hat', slot: 'hat', category: 'Critter Cute', icon: 'lorc/frog',
    tagline: 'Floppy matcha street hat with two sleepy frog eyes.', physics: 'bouncy', previewEmotion: 'silly_blep',
    swatches: [
      swatch('pond_matcha', 'Pond Matcha', '#8AB07D', '#F9F3E4', '#E68F88'),
      swatch('strawberry_milk', 'Strawberry Frog', '#DF969E', '#F9F3E4', '#EFC963'),
      swatch('misty_teal', 'Raindrop Sage', '#72A59E', '#F9F3E4', '#E09259'),
    ],
  }),
  /* 14. COWBOY HAT (Restyled Warm Saddle Leather) -------------------------- */
  defineCosmetic({
    id: 'cowboy_hat', name: 'Cowboy Hat', slot: 'hat', category: 'Adventure', icon: 'delapouite/cowboy-holster',
    tagline: 'Coziest match-slinger in the tabletop west.', physics: 'rigid', previewEmotion: 'confident',
    swatches: [
      swatch('saddle_tan', 'Saddle Leather', '#A66A3E', '#5B3B28', '#E9C358'),
      swatch('dusty_rodeo', 'Dusty Rodeo', '#CC7482', '#F6EEE0', '#EED078'),
      swatch('midnight_ranger', 'Trail Charcoal', '#49474A', '#B04A3D', '#E9C358'),
    ],
  }),
  /* 15. GOLDEN HALO (Restyled Warm Sunlit Gold) ---------------------------- */
  defineCosmetic({
    id: 'golden_halo', name: 'Golden Halo', slot: 'hat', category: 'Celestial', icon: 'lorc/spiked-halo',
    tagline: '100% innocent plushie. Probably.', physics: 'floating', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('sunlit_gold', 'Honey Gold', '#EFC95A', '#F8E7A8', HIGHLIGHT),
      swatch('misty_sky', 'Cloud Aura', '#8BC2D4', '#CEE7EF', HIGHLIGHT),
      swatch('sakura_blush', 'Sakura Aura', '#E29AA8', '#F6D6DC', HIGHLIGHT),
    ],
  }),
  /* 16. VIKING HELM (Restyled Pewter & Warm Ivory Horns) ------------------- */
  defineCosmetic({
    id: 'viking_helm', name: 'Viking Helm', slot: 'hat', category: 'Fantasy', icon: 'lorc/checked-shield',
    tagline: 'Cozy iron dome forged for fearless tabletop raids.', physics: 'rigid', previewEmotion: 'fired_up',
    swatches: [
      swatch('iron_raider', 'Weathered Pewter', '#8D99A6', '#F5EFE2', '#DFB654'),
      swatch('valkyrie_gold', 'Bronze Valkyrie', '#CE964A', '#F5EFE2', '#AD483D'),
      swatch('charcoal_nord', 'Hearthstone Iron', '#4F535C', '#EAE3D5', '#62988E'),
    ],
  }),
  /* 17. SPROUT LEAF (Restyled Warm Botanical Mochi Sprout) ----------------- */
  defineCosmetic({
    id: 'sprout_leaf', name: 'Sprout Leaf', slot: 'hat', category: 'Nature', icon: 'lorc/sprout',
    tagline: 'Freshly watered and peacefully thriving.', physics: 'bouncy', previewEmotion: 'heal_bliss',
    swatches: [
      swatch('spring_sprout', 'Garden Sage', '#739D5B', '#4E703E', '#F6E8A6'),
      swatch('autumn_maple', 'Autumn Spice', '#DF8745', '#8E4F26', HIGHLIGHT),
      swatch('sakura_bud', 'Blossom Petal', '#E097A4', '#5E8878', HIGHLIGHT),
      swatch('sunlit_clover', 'Sunlit Gold', '#E6BA4E', '#9E7422', HIGHLIGHT),
    ],
  }),
  /* 18. FLOPPY BUNNY EARS (1-1 Dozy Bunny Inspired Hat) -------------------- */
  defineCosmetic({
    id: 'bunny_ears_headband', name: 'Floppy Bunny Ears', slot: 'hat', category: 'Critter Inspired', icon: 'delapouite/rabbit',
    tagline: 'Plush meadow rabbit ears — one perked up, one dozing softly.', physics: 'bouncy', previewEmotion: 'pet_blush',
    swatches: [
      swatch('dozy_cream', 'Dozy Cream', '#F3E8D6', '#E6A0A6', '#E9C358'),
      swatch('cocoa_lop', 'Cocoa Lop', '#A47858', '#E5B2AA', '#75A27B'),
      swatch('blossom_bunny', 'Blossom Plush', '#E5B6C0', '#FFF2EE', '#E9C358'),
      swatch('meadow_slate', 'Mist Bunny', '#8EA4B8', '#E9C4C8', '#F2DE98'),
    ],
  }),
  ...ALIEN_HATS_A,
  ...ALIEN_HATS_B,
];

export const HATS_BY_ID: Readonly<Record<string, CosmeticItemDef>> = indexById(HATS);
