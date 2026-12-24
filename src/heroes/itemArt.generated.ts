// Written by scripts/art/heroes/items.mjs. Do not edit by hand.
import type { ItemArtTable } from './living';

/** The painted pieces of every living item. Sizes are in the rig's 0..100 space. */
export const ITEM_ART = {
  goldfish_bowl: {
    bowl: { src: require('../../assets/heroes/items/goldfish_bowl-bowl.webp'), w: 24, h: 23.64, rim: require('../../assets/heroes/items/goldfish_bowl-bowl-rim.webp'), rimPad: 1.85 },
    fish: { src: require('../../assets/heroes/items/goldfish_bowl-fish.webp'), w: 9.5, h: 7.53, rim: require('../../assets/heroes/items/goldfish_bowl-fish-rim.webp'), rimPad: 1.76 },
    bubble: { src: require('../../assets/heroes/items/goldfish_bowl-bubble.webp'), w: 2.8, h: 2.8 },
  },
  snail_express: {
    hat: { src: require('../../assets/heroes/items/snail_express-hat.webp'), w: 50, h: 26.57, rim: require('../../assets/heroes/items/snail_express-hat-rim.webp'), rimPad: 1.93 },
    snail: { src: require('../../assets/heroes/items/snail_express-snail.webp'), w: 11, h: 8.08, rim: require('../../assets/heroes/items/snail_express-snail-rim.webp'), rimPad: 1.76 },
  },
  teapot_hat: {
    pot: { src: require('../../assets/heroes/items/teapot_hat-pot.webp'), w: 34, h: 21.39, rim: require('../../assets/heroes/items/teapot_hat-pot-rim.webp'), rimPad: 1.86 },
    lid: { src: require('../../assets/heroes/items/teapot_hat-lid.webp'), w: 17, h: 12.18, rim: require('../../assets/heroes/items/teapot_hat-lid-rim.webp'), rimPad: 1.83 },
    steam: { src: require('../../assets/heroes/items/teapot_hat-steam.webp'), w: 6.5, h: 10.54 },
  },
  rain_cloud: {
    cloud: { src: require('../../assets/heroes/items/rain_cloud-cloud.webp'), w: 30, h: 20.66, rim: require('../../assets/heroes/items/rain_cloud-cloud-rim.webp'), rimPad: 1.91 },
    drop: { src: require('../../assets/heroes/items/rain_cloud-drop.webp'), w: 2.6, h: 3.73 },
    rainbow: { src: require('../../assets/heroes/items/rain_cloud-rainbow.webp'), w: 34, h: 21.54, rim: require('../../assets/heroes/items/rain_cloud-rainbow-rim.webp'), rimPad: 1.93 },
  },
  pancake_stack: {
    stack: { src: require('../../assets/heroes/items/pancake_stack-stack.webp'), w: 29, h: 23.88, rim: require('../../assets/heroes/items/pancake_stack-stack-rim.webp'), rimPad: 1.84 },
    top: { src: require('../../assets/heroes/items/pancake_stack-top.webp'), w: 22, h: 14.43, rim: require('../../assets/heroes/items/pancake_stack-top-rim.webp'), rimPad: 1.81 },
  },
  cactus_pal: {
    cactus: { src: require('../../assets/heroes/items/cactus_pal-cactus.webp'), w: 23, h: 23.56, rim: require('../../assets/heroes/items/cactus_pal-cactus-rim.webp'), rimPad: 1.81 },
    flower: { src: require('../../assets/heroes/items/cactus_pal-flower.webp'), w: 11, h: 10.74, rim: require('../../assets/heroes/items/cactus_pal-flower-rim.webp'), rimPad: 1.74 },
  },
  broody_nest: {
    nest: { src: require('../../assets/heroes/items/broody_nest-nest.webp'), w: 32, h: 24.29, rim: require('../../assets/heroes/items/broody_nest-nest-rim.webp'), rimPad: 1.84 },
    egg: { src: require('../../assets/heroes/items/broody_nest-egg.webp'), w: 8.5, h: 10.71, rim: require('../../assets/heroes/items/broody_nest-egg-rim.webp'), rimPad: 1.77 },
    chick: { src: require('../../assets/heroes/items/broody_nest-chick.webp'), w: 15, h: 20.8, rim: require('../../assets/heroes/items/broody_nest-chick-rim.webp'), rimPad: 1.79 },
  },
  birthday_cake: {
    cake: { src: require('../../assets/heroes/items/birthday_cake-cake.webp'), w: 25, h: 25.17, rim: require('../../assets/heroes/items/birthday_cake-cake-rim.webp'), rimPad: 1.83 },
    flame: { src: require('../../assets/heroes/items/birthday_cake-flame.webp'), w: 3.4, h: 5.61 },
  },
  googly_goggles: {
    eye: { src: require('../../assets/heroes/items/googly_goggles-eye.webp'), w: 18, h: 18.06, rim: require('../../assets/heroes/items/googly_goggles-eye-rim.webp'), rimPad: 1.78 },
    pupil: { src: require('../../assets/heroes/items/googly_goggles-pupil.webp'), w: 8.5, h: 8.54, rim: require('../../assets/heroes/items/googly_goggles-pupil-rim.webp'), rimPad: 1.74 },
  },
  egg_shades: {
    white: { src: require('../../assets/heroes/items/egg_shades-white.webp'), w: 20, h: 19.76, rim: require('../../assets/heroes/items/egg_shades-white-rim.webp'), rimPad: 1.8 },
    yolk: { src: require('../../assets/heroes/items/egg_shades-yolk.webp'), w: 8.5, h: 8.38, rim: require('../../assets/heroes/items/egg_shades-yolk-rim.webp'), rimPad: 1.78 },
  },
  total_disguise: {
    glasses: { src: require('../../assets/heroes/items/total_disguise-glasses.webp'), w: 39.5, h: 23.25, rim: require('../../assets/heroes/items/total_disguise-glasses-rim.webp'), rimPad: 1.92 },
    brow: { src: require('../../assets/heroes/items/total_disguise-brow.webp'), w: 11, h: 5.08, rim: require('../../assets/heroes/items/total_disguise-brow-rim.webp'), rimPad: 1.81 },
    tache: { src: require('../../assets/heroes/items/total_disguise-tache.webp'), w: 21, h: 7.38, rim: require('../../assets/heroes/items/total_disguise-tache-rim.webp'), rimPad: 1.81 },
  },
  okayest_medal: {
    medal: { src: require('../../assets/heroes/items/okayest_medal-medal.webp'), w: 17, h: 33.03, rim: require('../../assets/heroes/items/okayest_medal-medal-rim.webp'), rimPad: 1.78 },
  },
  spaghetti_scarf: {
    scarf: { src: require('../../assets/heroes/items/spaghetti_scarf-scarf.webp'), w: 48, h: 38.77, rim: require('../../assets/heroes/items/spaghetti_scarf-scarf-rim.webp'), rimPad: 1.91 },
    meatball: { src: require('../../assets/heroes/items/spaghetti_scarf-meatball.webp'), w: 9.5, h: 15.82, rim: require('../../assets/heroes/items/spaghetti_scarf-meatball-rim.webp'), rimPad: 1.8 },
  },
  ferret_scarf: {
    ferret: { src: require('../../assets/heroes/items/ferret_scarf-ferret.webp'), w: 52, h: 25.79, rim: require('../../assets/heroes/items/ferret_scarf-ferret-rim.webp'), rimPad: 1.82 },
    tail: { src: require('../../assets/heroes/items/ferret_scarf-tail.webp'), w: 7.5, h: 15.14, rim: require('../../assets/heroes/items/ferret_scarf-tail-rim.webp'), rimPad: 1.79 },
  },
  box_robot: {
    box: { src: require('../../assets/heroes/items/box_robot-box.webp'), w: 41, h: 38, rim: require('../../assets/heroes/items/box_robot-box-rim.webp'), rimPad: 1.93 },
    light: { src: require('../../assets/heroes/items/box_robot-light.webp'), w: 7, h: 7.63, rim: require('../../assets/heroes/items/box_robot-light-rim.webp'), rimPad: 1.75 },
    needle: { src: require('../../assets/heroes/items/box_robot-needle.webp'), w: 2.4, h: 3.3 },
  },
  avocado_suit: {
    avocado: { src: require('../../assets/heroes/items/avocado_suit-avocado.webp'), w: 41, h: 51.86, rim: require('../../assets/heroes/items/avocado_suit-avocado-rim.webp'), rimPad: 1.94 },
    pit: { src: require('../../assets/heroes/items/avocado_suit-pit.webp'), w: 15.5, h: 16.01, rim: require('../../assets/heroes/items/avocado_suit-pit-rim.webp'), rimPad: 1.87 },
  },
  duck_floatie: {
    ring: { src: require('../../assets/heroes/items/duck_floatie-ring.webp'), w: 64, h: 37.55, rim: require('../../assets/heroes/items/duck_floatie-ring-rim.webp'), rimPad: 1.97 },
    head: { src: require('../../assets/heroes/items/duck_floatie-head.webp'), w: 18, h: 28.09, rim: require('../../assets/heroes/items/duck_floatie-head-rim.webp'), rimPad: 1.86 },
  },
  toaster_jets: {
    toaster: { src: require('../../assets/heroes/items/toaster_jets-toaster.webp'), w: 20, h: 19.85, rim: require('../../assets/heroes/items/toaster_jets-toaster-rim.webp'), rimPad: 1.81 },
    toast: { src: require('../../assets/heroes/items/toaster_jets-toast.webp'), w: 13, h: 13.76, rim: require('../../assets/heroes/items/toaster_jets-toast-rim.webp'), rimPad: 1.78 },
    flame: { src: require('../../assets/heroes/items/toaster_jets-flame.webp'), w: 10, h: 12.87, rim: require('../../assets/heroes/items/toaster_jets-flame-rim.webp'), rimPad: 1.79 },
  },
  balloon_bunch: {
    red: { src: require('../../assets/heroes/items/balloon_bunch-red.webp'), w: 15, h: 37.08, rim: require('../../assets/heroes/items/balloon_bunch-red-rim.webp'), rimPad: 1.87 },
    yellow: { src: require('../../assets/heroes/items/balloon_bunch-yellow.webp'), w: 15, h: 36.77, rim: require('../../assets/heroes/items/balloon_bunch-yellow-rim.webp'), rimPad: 1.85 },
    blue: { src: require('../../assets/heroes/items/balloon_bunch-blue.webp'), w: 15, h: 37.22, rim: require('../../assets/heroes/items/balloon_bunch-blue-rim.webp'), rimPad: 1.82 },
  },
  stowaway_pack: {
    pack: { src: require('../../assets/heroes/items/stowaway_pack-pack.webp'), w: 52, h: 57.42, rim: require('../../assets/heroes/items/stowaway_pack-pack-rim.webp'), rimPad: 1.94 },
    hamster: { src: require('../../assets/heroes/items/stowaway_pack-hamster.webp'), w: 21, h: 21.04, rim: require('../../assets/heroes/items/stowaway_pack-hamster-rim.webp'), rimPad: 1.82 },
  },
  banana_phone: {
    banana: { src: require('../../assets/heroes/items/banana_phone-banana.webp'), w: 13.5, h: 25.73, rim: require('../../assets/heroes/items/banana_phone-banana-rim.webp'), rimPad: 1.81 },
    ring: { src: require('../../assets/heroes/items/banana_phone-ring.webp'), w: 7.5, h: 12.59, rim: require('../../assets/heroes/items/banana_phone-ring-rim.webp'), rimPad: 1.77 },
  },
  gerald_rock: {
    rock: { src: require('../../assets/heroes/items/gerald_rock-rock.webp'), w: 18, h: 15.89, rim: require('../../assets/heroes/items/gerald_rock-rock-rim.webp'), rimPad: 1.81 },
    pupil: { src: require('../../assets/heroes/items/gerald_rock-pupil.webp'), w: 2.9, h: 2.9 },
  },
  angry_goose: {
    body: { src: require('../../assets/heroes/items/angry_goose-body.webp'), w: 26, h: 22.81, rim: require('../../assets/heroes/items/angry_goose-body-rim.webp'), rimPad: 1.82 },
    neck: { src: require('../../assets/heroes/items/angry_goose-neck.webp'), w: 15, h: 24.94, rim: require('../../assets/heroes/items/angry_goose-neck-rim.webp'), rimPad: 1.82 },
    honk: { src: require('../../assets/heroes/items/angry_goose-honk.webp'), w: 11, h: 14.41, rim: require('../../assets/heroes/items/angry_goose-honk-rim.webp'), rimPad: 1.79 },
  },
  extra_boba: {
    cup: { src: require('../../assets/heroes/items/extra_boba-cup.webp'), w: 14.5, h: 26.91, rim: require('../../assets/heroes/items/extra_boba-cup-rim.webp'), rimPad: 1.81 },
    pearl: { src: require('../../assets/heroes/items/extra_boba-pearl.webp'), w: 2.5, h: 2.5 },
  },
} as const satisfies ItemArtTable;
