/** Climbing with friends (`src/lab/LabTeamScreen.tsx`, `src/coop/components/`). The room is a pretend one inside the page, so no server is needed. */

/** A room with one friend to come: `window.__room.join()`, `.hit(n)`, `.out()`, `.away()`. */
const pretendRoom = page => page.evaluate(() => {
  const now = () => Date.now();
  const player = (playerId, role, fighter, name) => ({
    playerId, role, name, fighter, ready: true, connected: true, lastSeenAt: now(), hearts: 8, maxHearts: 8, combo: 0, caged: false, rescueProgress: 0, rescueNeeded: 3, votedNodeId: null, phaseReady: false, spectatingFight: false,
  });
  const room = {
    line: null, seq: 1,
    snap: { code: 'K7NP', mode: 'lab', phase: 'lobby', createdAt: now(), updatedAt: now(), seed: 4242, ascension: 0, themePacks: [], act: 1, floor: 1, currentNodeId: null, players: [], mapVotes: {}, phaseReady: {}, fight: null, seq: 1 },
    say(msg) { this.line?.onmessage?.({ data: JSON.stringify(msg) }); },
    show() { this.snap = { ...this.snap, seq: ++this.seq }; this.say({ type: 'SNAPSHOT', snapshot: this.snap, yourPlayerId: this.me, sessionToken: 'tok' }); },
    friend(change) { this.snap.players = this.snap.players.map(p => (p.playerId === 'p_ana' ? { ...p, ...change } : p)); this.show(); },
    join() { this.snap.players = [...this.snap.players, player('p_ana', 'guest', 'Sly Fox', 'Ana')]; this.show(); },
    hit(amount) {
      const f = this.snap.fight; f.bossHp = Math.max(0, f.bossHp - amount); f.damageByPlayer.p_ana = (f.damageByPlayer.p_ana ?? 0) + amount;
      this.say({ type: 'BOSS_DAMAGED', fromPlayerId: 'p_ana', amount, bossHp: f.bossHp, bossMaxHp: f.bossMaxHp, combo: 1, lethal: f.bossHp === 0, seq: ++this.seq });
    },
    hear(text) {
      if (text === 'ping') { this.line.onmessage({ data: 'pong' }); return; }
      const msg = JSON.parse(text);
      if (msg.type === 'START_CLIMB') { this.snap = { ...this.snap, phase: 'fight', seed: 4242 }; this.show(); }
      if (msg.type === 'START_FIGHT' && !this.snap.fight) {
        const fight = {
          fightId: msg.fightId ?? 'f1', nodeId: msg.nodeId, foeName: msg.foeName, bossHp: msg.bossMaxHp, bossMaxHp: msg.bossMaxHp, waveIndex: 0, totalWaves: 1, startedAt: now(), timerSec: msg.timerSec ?? 75, timerRemainingMs: (msg.timerSec ?? 75) * 1000,
          parryPhase: 'calm', parryMsLeft: 0, parryDurationMs: 0, parryStallsUsed: 0, boardHasCounter: {}, fairnessStalled: false, synergy: {}, damageByPlayer: {}, setsByPlayer: {}, totalParries: 0, outcome: 'active',
        };
        this.snap = { ...this.snap, fight };
        this.say({ type: 'FIGHT_STARTED', fight, seq: ++this.seq }); this.show();
      }
    },
  };
  window.__room = room;
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, init) => (/\/rooms?\b/.test(String(url?.url ?? url)) ? Promise.resolve(new Response(JSON.stringify({ code: 'K7NP', wsPath: '/room/K7NP/ws' }), { status: 200, headers: { 'content-type': 'application/json' } })) : realFetch(url, init));
  const RealSocket = window.WebSocket;
  window.WebSocket = class {
    constructor(url, ...more) {
      if (!/\/room\//.test(url)) return new RealSocket(url, ...more);
      const asked = new URL(url).searchParams;
      this.readyState = 0; room.line = this; room.me = asked.get('playerId') ?? 'p_me';
      if (!room.snap.players.length) room.snap.players = [player(room.me, 'host', asked.get('fighter') ?? 'Panda', asked.get('name') ?? 'Panda')];
      setTimeout(() => { this.readyState = 1; this.onopen?.({}); room.show(); }, 20);
    }
    send(text) { room.hear(text); }
    close() { this.readyState = 3; }
  };
});

const toTeam = async (p, h) => {
  await p.evaluate(() => {
    localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true }));
    localStorage.setItem('trioevo-storage\\summit_progress', JSON.stringify({ v: 1, demoDone: true, climbs: 2, heroes: ['Panda'], lastHero: 'Panda', taught: ['color', 'shape', 'number', 'shading'] }));
  });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await h.until('menu-party');
  await h.advance(1500);
  await pretendRoom(p);
  await h.tap('menu-party'); await h.until('coop-create-btn'); await h.advance(700);
  await h.tap('coop-create-btn'); await h.until('coop-room-code'); await h.advance(900);
};
const toFight = async (p, h) => {
  await toTeam(p, h);
  await p.evaluate(() => window.__room.join());
  await h.advance(1200);
  await h.tap('coop-start-btn');
  await h.until('lab-fight-screen');
  await h.advance(3200);
};

export default {
  'coop-friend-joins': {
    id: 'coop-friend-joins',
    about: 'Your team, before a climb: a friend follows the invite and lands beside you, and the gold button turns into Start!',
    path: '/',
    ready: (p, h) => h.until('menu-options'),
    prepare: toTeam,
    trigger: p => p.evaluate(() => window.__room.join()),
    frames: 50,
  },
  'coop-friend-hit': {
    id: 'coop-friend-hit',
    about: 'A fight with a friend: their Set hits the foe you share. They hop, their number comes up over them, it flies at the foe and its health goes down',
    path: '/',
    ready: (p, h) => h.until('menu-options'),
    prepare: toFight,
    trigger: p => p.evaluate(() => window.__room.hit(84)),
    frames: 90,
  },
  'coop-friend-out': {
    id: 'coop-friend-out',
    about: 'A fight with a friend: they lose their last heart. They fade, "Out" stands under them, and one line says it',
    path: '/',
    ready: (p, h) => h.until('menu-options'),
    prepare: toFight,
    trigger: p => p.evaluate(() => window.__room.friend({ hearts: 0, caged: true })),
    frames: 50,
  },
  'coop-team-page': {
    id: 'coop-team-page',
    about: 'A fight with a friend: a tap on them opens the page about everybody',
    path: '/',
    ready: (p, h) => h.until('menu-options'),
    prepare: toFight,
    trigger: (p, h) => h.tap('coop-team-open'),
    frames: 36,
  },
};
