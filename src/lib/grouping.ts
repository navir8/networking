import type { DraftGroup, Mode, Person, Round } from './types.ts';
import { complements, equal, shared, wantsMatch } from './interests.ts';
import { ANIMALS, MAX_GROUPS } from './animals.ts';

export type Meetings = Map<string, number>;
export const pairKey = (a: string, b: string) => (a < b ? a + b : b + a);

/** Ile razy każda para rozmawiała. Liczą się tylko rundy, które faktycznie wystartowały. */
export function meetings(rounds: Round[]): Meetings {
  const m: Meetings = new Map();
  for (const r of rounds) if (r.started_at) for (const g of r.groups)
    for (let i = 0; i < g.members.length; i++) for (let j = i + 1; j < g.members.length; j++) {
      const k = pairKey(g.members[i].id, g.members[j].id);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
  return m;
}

/** Opis podziału, np. [[4, 9], [5, 1]] = dziewięć grup po 4 i jedna 5-osobowa. */
export function sizePlan(n: number, min: number, max: number, pref: number): [size: number, count: number][] {
  const k = groupCount(n, min, max, pref); if (!k) return [];
  const b = Math.floor(n / k), r = n % k;
  return ([[b, k - r], [b + 1, r]] as [number, number][]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]);
}

/** Liczba grup. Gdy n nie dzieli się na dozwolone rozmiary (np. 5 osób przy 3–4), wybiera najmniejsze odchylenie; nikt nie zostaje sam. */
export function groupCount(n: number, min: number, max: number, pref?: number): number {
  if (n <= 0) return 0;
  const lo = Math.ceil(n / max), hi = Math.floor(n / min);
  let k: number;
  if (lo <= hi && pref) { // jak najwięcej grup preferowanej wielkości
    const exact = (c: number) => { const b = Math.floor(n / c), r = n % c; return b === pref ? c - r : b + 1 === pref ? r : 0; };
    k = lo;
    for (let c = lo + 1; c <= hi; c++) if (exact(c) > exact(k)) k = c;
  } else if (lo <= hi) k = Math.min(hi, Math.max(lo, Math.round(n / ((min + max) / 2))));
  else {
    const off = (c: number) => { let d = 0; for (let i = 0; i < c; i++) { const s = Math.floor(n / c) + (i < n % c ? 1 : 0); d += Math.max(0, min - s, s - max); } return d; };
    k = hi >= 1 && off(hi) <= off(lo) ? hi : lo;
    if (Math.floor(n / k) < 2) k = Math.max(1, Math.floor(n / 2));
  }
  return Math.min(k, MAX_GROUPS);
}

const REPEAT = 100;
/** Koszt posadzenia dwóch osób razem; im mniej, tym lepiej. Powtórka jest zawsze droższa niż najlepsze dopasowanie. */
export function pairCost(a: Person, b: Person, mode: Mode, met: number): number {
  const s = shared(a.interests, b.interests).length;
  const c = Math.min(3, complements(a.interests, b.interests));
  const w = (wantsMatch(a.wants, b.interests) ? 1 : 0) + (wantsMatch(b.wants, a.interests) ? 1 : 0);
  const firm = a.company && b.company && equal(a.company, b.company) ? 1 : 0;
  const base = {
    thematic: -4 * s + firm,
    random: 2 * s + 5 * firm,
    complementary: -1.5 * c - 4 * w + 1.5 * s + 3 * firm,
    mixed: -2 * Math.min(s, 2) - c - 2.5 * w + 3 * firm,
  }[mode];
  return base + REPEAT * met * met;
}

function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface GroupOptions { people: Person[]; met: Meetings; mode: Mode; min: number; max: number; pref?: number; draft?: DraftGroup[] | null; previous?: Round; seed?: number }

/** Układa wszystkich aktywnych w grupy: stałe rozmiary, a potem wymiany osób metodą symulowanego wyżarzania. Osoby zablokowane nie zmieniają grupy. */
export function makeGroups(o: GroupOptions): DraftGroup[] {
  const { people, met, mode } = o, n = people.length;
  if (!n) return [];
  const rand = rng(o.seed ?? Math.floor(Math.random() * 2 ** 31));
  const index = new Map(people.map((p, i) => [p.id, i]));
  const kept = (o.draft ?? []).map(g => ({ animal: g.animal, ids: g.members.filter(m => m.locked && index.has(m.id)).map(m => index.get(m.id)!) })).filter(g => g.ids.length);
  const lockedSet = new Set(kept.flatMap(g => g.ids));
  const k = Math.max(kept.length, groupCount(n, o.min, o.max, o.pref));

  const cost = Array.from({ length: n }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
    cost[i][j] = cost[j][i] = pairCost(people[i], people[j], mode, met.get(pairKey(people[i].id, people[j].id)) ?? 0);

  let best: number[][] = [], bestCost = Infinity;
  for (let attempt = 0; attempt < 3; attempt++) {
    const groups: number[][] = Array.from({ length: k }, (_, i) => [...(kept[i]?.ids ?? [])]);
    const free = people.map((_, i) => i).filter(i => !lockedSet.has(i));
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
    for (const p of free) groups.reduce((a, b) => (b.length < a.length ? b : a)).push(p); // zawsze do najmniejszej: równe rozmiary
    const where = new Int32Array(n), slot = new Int32Array(n);
    groups.forEach((g, gi) => g.forEach((p, si) => { where[p] = gi; slot[p] = si; }));
    const to = (p: number, g: number[], skip: number) => { let s = 0; for (const q of g) if (q !== p && q !== skip) s += cost[p][q]; return s; };

    if (free.length > 1 && k > 1) {
      const steps = Math.min(120000, 1500 * n);
      for (let s = 0; s < steps; s++) {
        const T = 40 * Math.pow(0.0025, s / steps);
        const a = free[Math.floor(rand() * free.length)], b = free[Math.floor(rand() * free.length)];
        if (where[a] === where[b]) continue;
        const ga = groups[where[a]], gb = groups[where[b]];
        const d = to(a, gb, b) + to(b, ga, a) - to(a, ga, -1) - to(b, gb, -1);
        if (d <= 0 || rand() < Math.exp(-d / T)) {
          ga[slot[a]] = b; gb[slot[b]] = a;
          [where[a], where[b]] = [where[b], where[a]]; [slot[a], slot[b]] = [slot[b], slot[a]];
        }
      }
    }
    let total = 0;
    for (const g of groups) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) total += cost[g[i]][g[j]];
    if (total < bestCost) { bestCost = total; best = groups.map(g => [...g]); }
  }
  const out: DraftGroup[] = best.map((g, i) => ({ animal: kept[i]?.animal ?? -1, members: g.map(p => (lockedSet.has(p) ? { id: people[p].id, locked: true } : { id: people[p].id })) }));
  assignAnimals(out, o.previous);
  return out;
}

/** Zwierzę dla każdej grupy bez oznaczenia: nieużyte w tym podziale i w miarę możliwości inne niż miał ktokolwiek z grupy w poprzedniej rundzie. */
export function assignAnimals(groups: DraftGroup[], previous?: Round) {
  const last = new Map<string, number>();
  previous?.groups.forEach(g => g.members.forEach(m => last.set(m.id, g.animal)));
  const recent = new Set(previous?.groups.map(g => g.animal));
  const used = new Set(groups.filter(g => g.animal >= 0).map(g => g.animal));
  for (const g of groups) if (g.animal < 0) {
    const mine = new Set(g.members.map(m => last.get(m.id)));
    const pool = ANIMALS.map((_, i) => i).filter(i => !used.has(i));
    g.animal = pool.find(i => !recent.has(i)) ?? pool.find(i => !mine.has(i)) ?? pool[0];
    used.add(g.animal);
  }
}

/** Dosadza osoby bez grupy (np. spóźnione), nie ruszając reszty: najpierw najmniejsze grupy, przy remisie najlepsze dopasowanie. */
export function fillGroups(groups: DraftGroup[], newcomers: Person[], o: GroupOptions): DraftGroup[] {
  const by = new Map(o.people.map(p => [p.id, p]));
  const out = groups.map(g => ({ ...g, members: [...g.members] }));
  if (newcomers.length >= o.min && out.length < MAX_GROUPS && out.every(g => g.members.length >= o.max)) {
    const all = [...out, ...makeGroups({ ...o, people: newcomers, draft: null }).map(g => ({ ...g, animal: -1 }))];
    assignAnimals(all, o.previous);
    return all;
  }
  for (const p of newcomers) {
    if (!out.length) { out.push({ animal: -1, members: [] }); assignAnimals(out, o.previous); }
    const fit = (g: DraftGroup) => g.members.reduce((s, m) => { const q = by.get(m.id); return q ? s + pairCost(p, q, o.mode, o.met.get(pairKey(p.id, q.id)) ?? 0) : s; }, 0);
    const size = Math.min(...out.map(g => g.members.length));
    out.filter(g => g.members.length === size).reduce((a, b) => (fit(b) < fit(a) ? b : a)).members.push({ id: p.id });
  }
  return out;
}

export interface Warnings { repeats: { group: number; a: string; b: string; times: number }[]; small: number[]; big: number[]; unassigned: string[] }
export function check(groups: DraftGroup[], people: Person[], met: Meetings, min: number, max: number): Warnings {
  const w: Warnings = { repeats: [], small: [], big: [], unassigned: [] }, seen = new Set<string>();
  groups.forEach((g, gi) => {
    if (g.members.length < min) w.small.push(gi);
    if (g.members.length > max) w.big.push(gi);
    g.members.forEach((m, i) => {
      seen.add(m.id);
      for (const q of g.members.slice(i + 1)) { const t = met.get(pairKey(m.id, q.id)); if (t) w.repeats.push({ group: gi, a: m.id, b: q.id, times: t }); }
    });
  });
  w.unassigned = people.filter(p => !seen.has(p.id)).map(p => p.id);
  return w;
}
