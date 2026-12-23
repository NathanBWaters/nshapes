/** Summit Peak (`src/lab/`) — Hidden Treasure Chest under-card glow & 4-beat mid-fight burst reveal. */
const dismissSpotlights = async h => {
  for (let pass = 0; pass < 3; pass++) {
    await h.advance(420);
    if (await h.present('spotlight-scrim')) {
      await h.tap('spotlight-scrim');
      await h.advance(320);
    } else {
      break;
    }
  }
};

export default {
  'lab-chest-reveal': {
    id: 'lab-chest-reveal',
    about: 'LabTreasureChestModal: live glowing board → 4-beat papercraft chest drop → pressure shudder → decisive f35 lid explosion + coin fountain → staggered 3-card free item fan-out → claim mid-fight',
    path: '/dev/lab?view=chest-trigger&chest=4&seed=4242',
    ready: (p, h) => h.until('lab-dev-open-chest'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
    },
    trigger: (p, h) => h.tap('lab-dev-open-chest'),
    actions: [{ at: 72, do: (p, h) => h.tap('lab-treasure-choice-0') }],
    frames: 94,
  },
  'lab-chest-board': {
    id: 'lab-chest-board',
    about: 'Summit Peak battle board: steady warm golden under-card glow breathing gently behind the card concealing a Hidden Treasure Chest (slot 4)',
    path: '/dev/lab?start=true&chest=4&seed=4242',
    ready: (p, h) => h.until('lab-hidden-chest-glow-4'),
    prepare: async (p, h) => {
      await dismissSpotlights(h);
    },
    trigger: async () => {},
    ambient: 0,
    frames: 60,
  },
};
