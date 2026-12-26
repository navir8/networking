import { describe, expect, it } from 'vitest';
import { check, fillGroups, groupCount, sizePlan, makeGroups, meetings, pairKey } from '../src/lib/grouping.ts';
import { ANIMALS } from '../src/lib/animals.ts';
import { demoPeople } from '../src/lib/demo.ts';
import { canonical, complements, same, shared, wantsMatch } from '../src/lib/interests.ts';
import type { DraftGroup, Mode, Person, Round } from '../src/lib/types.ts';

const crowd = (n: number): Person[] => demoPeople(n).map((p, i) => ({ ...p, id: `p${String(i).padStart(3, '0')}` }));
const asRound = (g: DraftGroup[], no: number): Round => ({ id: 'r' + no, no, status: 'done', question: null, started_at: 'x', ended_at: 'x', groups: g.map((x, i) => ({ id: `${no}-${i}`, no: i + 1, animal: x.animal, members: x.members.map(m => ({ id: m.id, ready: true })) })) });
const MODES: Mode[] = ['thematic', 'random', 'complementary', 'mixed'];

describe('podział na grupy', () => {
  it('każdy dostaje miejsce dokładnie raz, nikt nie zostaje sam (2–150 osób)', () => {
    for (let n = 2; n <= 150; n += n < 30 ? 1 : 7) for (const [min, max] of [[3, 4], [2, 2], [2, 3], [4, 6], [5, 5]]) {
      const g = makeGroups({ people: crowd(n), met: new Map(), mode: 'random', min, max, seed: n });
      const ids = g.flatMap(x => x.members.map(m => m.id));
      expect(ids.length).toBe(n); expect(new Set(ids).size).toBe(n);
      const s = g.map(x => x.members.length);
      expect(Math.min(...s), `n=${n} ${min}-${max}`).toBeGreaterThanOrEqual(2);
      expect(Math.max(...s) - Math.min(...s)).toBeLessThanOrEqual(1);
      expect(new Set(g.map(x => x.animal)).size).toBe(g.length);
    }
  });
  it('trzyma 3–4 osoby zawsze, gdy to możliwe (każde n ≥ 6)', () => {
    for (let n = 6; n <= 140; n++) { const k = groupCount(n, 3, 4); expect(Math.floor(n / k)).toBeGreaterThanOrEqual(3); expect(Math.ceil(n / k)).toBeLessThanOrEqual(4); }
  });
  it('preferowane 4 osoby, dodatkowo 5: dowolna liczba od 12 mieści się w grupach 4- i 5-osobowych', () => {
    expect(sizePlan(40, 4, 5, 4)).toEqual([[4, 10]]); expect(sizePlan(41, 4, 5, 4)).toEqual([[4, 9], [5, 1]]); expect(sizePlan(43, 4, 5, 4)).toEqual([[4, 7], [5, 3]]);
    expect(sizePlan(43, 3, 5, 4)).toEqual([[4, 10], [3, 1]]); expect(sizePlan(41, 3, 4, 4)).toEqual([[4, 8], [3, 3]]); expect(sizePlan(7, 4, 5, 4)).toEqual([[3, 1], [4, 1]]);
    for (let n = 12; n <= 150; n++) for (const g of makeGroups({ people: crowd(n), met: new Map(), mode: 'random', min: 4, max: 5, pref: 4, seed: n })) expect([4, 5], `n=${n}`).toContain(g.members.length);
  });
  for (const mode of MODES) it(`${mode}: 40 osób przez 6 rund bez powtórzeń`, () => {
    const people = crowd(40), rounds: Round[] = [];
    for (let r = 1; r <= 6; r++) rounds.push(asRound(makeGroups({ people, met: meetings(rounds), mode, min: 3, max: 4, previous: rounds.at(-1), seed: r }), r));
    expect([...meetings(rounds).values()].filter(v => v > 1).length).toBe(0);
  });
  it('100 osób przez 8 rund bez powtórzeń i poniżej 2 s na podział', () => {
    const people = crowd(100), rounds: Round[] = [];
    for (let r = 1; r <= 8; r++) { const t = performance.now(); rounds.push(asRound(makeGroups({ people, met: meetings(rounds), mode: 'mixed', min: 3, max: 4, previous: rounds.at(-1), seed: r }), r)); expect(performance.now() - t).toBeLessThan(2000); }
    expect([...meetings(rounds).values()].filter(v => v > 1).length).toBe(0);
  });
  it('w kolejnej rundzie nikt nie dostaje tego samego zwierzęcia', () => {
    for (const n of [12, 40, 100]) {
      const people = crowd(n), a = asRound(makeGroups({ people, met: new Map(), mode: 'random', min: 3, max: 4, seed: 1 }), 1);
      const b = makeGroups({ people, met: meetings([a]), mode: 'random', min: 3, max: 4, previous: a, seed: 2 });
      const was = new Map(a.groups.flatMap(g => g.members.map(m => [m.id, g.animal])));
      const repeats = b.flatMap(g => g.members.filter(m => was.get(m.id) === g.animal)).length;
      expect(repeats, `n=${n}`).toBe(0);
    }
  });
  it('tryby naprawdę różnią się wynikiem', () => {
    const people = crowd(40), by = new Map(people.map(p => [p.id, p]));
    const common = (m: Mode) => makeGroups({ people, met: new Map(), mode: m, min: 4, max: 4, seed: 3 }).reduce((s, g) => { g.members.forEach((a, i) => g.members.slice(i + 1).forEach(b => { s += shared(by.get(a.id)!.interests, by.get(b.id)!.interests).length; })); return s; }, 0);
    expect(common('thematic')).toBeGreaterThan(3 * (common('random') + 1));
    expect(common('mixed')).toBeGreaterThan(common('random'));
  });
  it('blokady przetrwają ponowne mieszanie', () => {
    const people = crowd(20), d = makeGroups({ people, met: new Map(), mode: 'mixed', min: 3, max: 4, seed: 1 });
    d[0].members = [{ id: 'p003', locked: true }, { id: 'p011', locked: true }]; const animal = d[0].animal;
    const g = makeGroups({ people, met: new Map([[pairKey('p003', 'p011'), 3]]), mode: 'mixed', min: 3, max: 4, draft: d, seed: 9 }).find(x => x.members.some(m => m.id === 'p003'))!;
    expect(g.members.some(m => m.id === 'p011')).toBe(true); expect(g.animal).toBe(animal);
  });
  it('spóźnieni trafiają do najmniejszych grup, reszta zostaje na miejscu', () => {
    const people = crowd(14), o = { people, met: new Map(), mode: 'mixed' as Mode, min: 3, max: 4 };
    const before = makeGroups({ ...o, people: people.slice(0, 12), seed: 1 }), after = fillGroups(before, people.slice(12), o);
    before.forEach((g, i) => g.members.forEach(m => expect(after[i].members.map(x => x.id)).toContain(m.id)));
    expect(check(after, people, new Map(), 3, 4).unassigned).toEqual([]);
    const full = makeGroups({ ...o, people: people.slice(0, 8), min: 4, max: 4, seed: 1 }), more = fillGroups(full, people.slice(8, 12), { ...o, min: 4, max: 4 });
    expect(more.map(g => g.members.length)).toEqual([4, 4, 4]); expect(new Set(more.map(g => g.animal)).size).toBe(3);
  });
  it('ostrzega o powtórkach, rozmiarach i osobach bez grupy', () => {
    const p = crowd(4), w = check([{ animal: 0, members: [{ id: 'p000' }, { id: 'p001' }] }], p, new Map([[pairKey('p000', 'p001'), 2]]), 3, 4);
    expect(w.repeats[0].times).toBe(2); expect(w.small).toEqual([0]); expect(w.unassigned).toEqual(['p002', 'p003']);
  });
});

describe('oznaczenia i zainteresowania', () => {
  it('co najmniej 20 unikalnych oznaczeń, biały tekst z kontrastem 4,5:1', () => {
    expect(ANIMALS.length).toBeGreaterThanOrEqual(20);
    for (const k of ['icon', 'pl', 'en', 'color'] as const) expect(new Set(ANIMALS.map(a => a[k])).size).toBe(ANIMALS.length);
    for (const a of ANIMALS) {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(a.color.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), a.pl).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('synonimy, odmiana i literówki trafiają do właściwego tematu', () => {
    const yes = [['ai', 'Sztuczna inteligencja'], ['ai', 'ChatGPT'], ['ai', 'machine learning'], ['investing', 'fundusze VC'], ['investing', 'Inwestorka'], ['it', 'Programowanie w Pythonie'], ['marketing', 'marketnig'], ['marketing', 'media społecznościowe'],
      ['fundraising', 'fundrajsing'], ['sales', 'sprzedaz B2B'], ['hr', 'Rekrutacja'], ['research', 'nauka'], ['startups', 'Start-upy'], ['growth', 'rozwój osobisty i mentoring'], ['żagle', 'Żeglarstwo'], ['regaty', 'sailing'], ['rower', 'Kolarstwo'], ['góry', 'wspinaczka'], ['fotografia', 'Photography'], ['szydełkowanie', 'szydelkowane'], ['ceramika', 'Ceramika ']];
    for (const [a, b] of yes) expect(same(a, b), `${a} = ${b}`).toBe(true);
  });
  it('nie łączy słów tylko podobnych z wyglądu', () => {
    const no = [['energy', 'spacery'], ['it', 'personal development'], ['marketing', 'marketplace'], ['photo', 'fotowoltaika'], ['fotografia', 'fotowoltaika'], ['research', 'nauka jazdy'], ['ekologia', 'ekonomia'], ['kolarstwo', 'malarstwo'], ['sadownictwo', 'budownictwo'], ['praca', 'prasa'], ['ai', 'kaizen'], ['it', 'italiano'], ['growth', 'rozwój oprogramowania'], ['hr', 'chrześcijaństwo'], ['marketing', 'próba chóru']];
    for (const [a, b] of no) expect(same(a, b), `${a} ≠ ${b}`).toBe(false);
  });
  it('wspólny temat liczy się raz, a synonimy działają też w uzupełnianiu i „kogo chcę poznać”', () => {
    expect(shared(['ai', 'ChatGPT'], ['machine learning'])).toEqual(['ai']); expect(complements(['Start-upy'], ['fundusze VC'])).toBe(1);
    expect(wantsMatch('szukam kogoś od sztucznej inteligencji', ['ChatGPT'])).toBe(true); expect(wantsMatch('żeglarzy', ['Regaty'])).toBe(true);
  });
  it('rozpoznaje kategorie i opis „kogo chcę poznać”', () => {
    expect(canonical(' sprzedaż ')).toBe('sales'); expect(canonical('Sales')).toBe('sales'); expect(canonical('Żeglarstwo')).toBe('Żeglarstwo');
    expect(wantsMatch('Szukam inwestora', ['investing'])).toBe(true); expect(wantsMatch('Szukam kapitana', ['it', 'ai'])).toBe(false);
  });
});
