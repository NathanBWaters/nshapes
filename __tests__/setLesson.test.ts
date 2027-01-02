/** The one rule of the game, trait by trait, and the quizzes that teach it. */
import { checkSet, NEVER_TWO, sayMiss, sayBroken, SET_TRAITS, TRAIT_VALUES } from '@/lab/setCheck';
import { answerQuiz, asksFor, DEMO_ASKS, makeQuestion, nextQuestion, quizDone, quizLine, quizQuestion, quizShare, startQuiz } from '@/lab/setLesson';
import { livePick } from '@/lab/livePick';
import type { AttributeName, Card } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';

const card = (look: Partial<Card>, i = 0): Card => ({ id: `c${i}`, color: 'red', shape: 'oval', number: 1, shading: 'solid', selected: false, ...look });
const every: Card[] = SET_TRAITS.reduce<Partial<Card>[]>((all, t) => all.flatMap(c => TRAIT_VALUES[t].map(v => ({ ...c, [t]: t === 'number' ? Number(v) : v }))), [{}]).map(card);

describe('the Set check', () => {
  it('agrees with the game about every three cards, wild ones too', () => {
    for (const traits of [['color'], ['color', 'number'], ['shape', 'color', 'number', 'shading']] as AttributeName[][]) {
      for (let i = 0; i < 3000; i++) {
        const trio = [every[(i * 7) % 81], every[(i * 31 + 5) % 81], { ...every[(i * 53 + 11) % 81], isWild: i % 9 === 0 }];
        const good = checkSet(trio, traits).every(l => l.verdict === 'same' || l.verdict === 'different');
        if (!trio[2].isWild) expect([i, good]).toEqual([i, isValidCombination(trio, traits).isValid]);
        expect(sayMiss(trio, traits) === null).toBe(good);
      }
    }
  });

  it('says what the third card needs, and what broke it in the player’s own cards', () => {
    const [same, different] = [checkSet([card({}), card({})], ['number'])[0], checkSet([card({ number: 1 }), card({ number: 3 })], ['number'])[0]];
    expect([same.needs, different.needs, different.verdict]).toEqual(['1', '2', 'open']);
    const broken = (looks: Partial<Card>[], t: AttributeName) => sayBroken(checkSet(looks.map(card), [t])[0]);
    expect([
      broken([{}, { color: 'green' }, {}], 'color'), broken([{ shape: 'squiggle' }, {}, {}], 'shape'),
      broken([{}, {}, { number: 3 }], 'number'), broken([{}, {}, { shading: 'open' }], 'shading'),
    ]).toEqual(['2 orange and 1 blue', '2 circles and 1 bolt', 'two cards with 1, one with 3', '2 solid and 1 empty']);
    expect(checkSet([card({}), card({ color: 'green' }), card({})], ['color'])[0].odd).toBe(1);
  });
});

describe('the quiz', () => {
  it('asks real questions: the game agrees with every answer, and nothing unnamed changes from card to card', () => {
    for (let seed = 1; seed < 60; seed++) for (const ask of [...DEMO_ASKS, ...asksFor(['number'], ['color', 'number']), ...asksFor(SET_TRAITS)]) {
      const q = makeQuestion(ask, seed);
      expect(isValidCombination(q.cards, [...SET_TRAITS]).isValid).toBe(q.isSet);
      for (const t of SET_TRAITS) if (!ask[t]) expect(new Set(q.cards.map(c => c[t])).size).toBe(1);
    }
  });

  it('never has only one answer, and stays short', () => {
    for (const asks of [asksFor(['number'], ['color', 'number']), asksFor(['shading'], ['shape', 'color', 'shading']), asksFor(['color', 'shape']), asksFor(SET_TRAITS)]) {
      expect(new Set(asks.map(a => makeQuestion(a, 1).isSet)).size).toBe(2);
      expect(asks.length >= 3 && asks.length <= 6).toBe(true);
    }
  });

  it('the demo asks about 2 and 1 first, then about two traits, and never adds more than one at a time', () => {
    const asked = DEMO_ASKS.map(a => makeQuestion(a, 1)), sizes = asked.map(q => q.traits.length);
    expect(asked.length).toBeLessThanOrEqual(5);
    expect([sizes[0], asked[0].isSet, quizLine({ ...startQuiz(DEMO_ASKS, 1), said: false }).line]).toEqual([1, false, expect.stringContaining(NEVER_TWO)]);
    sizes.forEach((n, i) => { if (i) expect(n - sizes[i - 1]).toBeLessThanOrEqual(1); });
    // Only what the demo has taught, both ways of being a Set, and both answers.
    for (const { traits } of asked) expect(traits.every(t => t === 'color' || t === 'shape')).toBe(true);
    expect(asked.filter(q => q.isSet).length).toBeGreaterThanOrEqual(2);
    expect(asked.filter(q => !q.isSet).length).toBeGreaterThanOrEqual(2);
    expect(asked.some(q => q.isSet && q.traits.some(t => q.ask[t] === 'same'))).toBe(true);
    for (const all of [['color', 'number'], ['shape', 'color', 'number'], ['shape', 'color', 'number', 'shading']] as AttributeName[][]) {
      const steps = asksFor(all.slice(-1), all).map(a => makeQuestion(a, 1).traits.length);
      expect([steps[0], steps[steps.length - 1]]).toEqual([1, all.length]);
      steps.forEach((n, i) => { if (i) expect(n - steps[i - 1]).toBeLessThanOrEqual(1); });
    }
    const wild = makeQuestion(DEMO_ASKS[DEMO_ASKS.length - 1], 4);
    expect([wild.isSet, checkSet(wild.cards, ['color', 'shape']).map(l => l.verdict)]).toEqual([true, ['different', 'different']]);
    // A miss on the way comes back before it, so it is still the last thing seen.
    let q = startQuiz(DEMO_ASKS, 4);
    while (!quizDone(q)) q = nextQuestion(answerQuiz(q, q.at < 2 ? !quizQuestion(q)!.isSet : quizQuestion(q)!.isSet));
    expect(q.questions.map(x => Boolean(x.again))).toEqual([...DEMO_ASKS.slice(1).map(() => false), true, true, false]);
    expect(quizLine({ ...q, at: q.questions.length - 1, said: true }).line).toBe('Yes! 2 traits, all different. A Match!');
    expect(quizShare(q)).toBe(1);
  });

  it('asks a missed kind once more with other cards, fills up as planned, and always ends', () => {
    let q = startQuiz(DEMO_ASKS, 9), steps = 0, share = 0;
    while (!quizDone(q)) {
      const now = quizQuestion(q)!;
      expect(quizLine(q).tone).toBe('ask');
      q = answerQuiz(q, !now.isSet);
      expect(answerQuiz(q, now.isSet)).toBe(q);
      expect([quizLine(q).tone, quizShare(q) >= share]).toEqual(['oops', true]);
      share = quizShare(q);
      q = nextQuestion(q);
      expect(++steps).toBeLessThanOrEqual(DEMO_ASKS.length * 2);
    }
    expect(share).toBe(1);
    expect([steps, q.right, quizShare(q)]).toEqual([DEMO_ASKS.length * 2, 0, 1]);
  });
});

it('the last answer stays until the next card is picked', () => {
  const trio = [card({}, 0), card({}, 1), card({ color: 'green' }, 2)];
  livePick.picked(trio);
  livePick.judge(trio, false);
  livePick.picked([]);
  expect(livePick.get().judged?.isSet).toBe(false);
  livePick.picked([trio[0]]);
  expect(livePick.get()).toEqual({ cards: [trio[0]], judged: null });
  livePick.clear();
});
