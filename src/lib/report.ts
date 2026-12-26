import type { AdminState } from './types.ts';
import { CATEGORIES, topicsOf } from './interests.ts';
import { meetings } from './grouping.ts';

/** „ChatGPT” i „AI” to w raporcie jeden temat, a jedna osoba liczy się w nim raz. */
function oncePerTopic(list: string[]) {
  const m = new Map<string, string>();
  for (const i of list) for (const k of topicsOf(i)) if (!m.has(k)) m.set(k, CATEGORIES[k] ? k : i);
  return [...m].map(([k, i]) => ({ k, i }));
}
export function reportNumbers(s: Pick<AdminState, 'participants' | 'rounds' | 'feedback'>) {
  const held = s.rounds.filter(r => r.started_at), met = meetings(s.rounds);
  const took = new Set(held.flatMap(r => r.groups.flatMap(g => g.members.map(m => m.id))));
  const metBy = new Map<string, number>(), tally = new Map<string, [string, number]>();
  for (const r of held) for (const g of r.groups) for (const m of g.members) metBy.set(m.id, 0);
  for (const id of metBy.keys()) metBy.set(id, new Set(held.flatMap(r => r.groups.filter(g => g.members.some(m => m.id === id)).flatMap(g => g.members.map(m => m.id)))).size - 1);
  for (const p of s.participants) for (const { k, i } of oncePerTopic(p.interests)) { const t = tally.get(k); if (t) t[1]++; else tally.set(k, [i, 1]); }
  const dist = [1, 2, 3, 4, 5].map(n => s.feedback.filter(f => f.rating === n).length);
  return {
    registered: s.participants.length, active: took.size, rounds: held.length, groups: held.reduce((n, r) => n + r.groups.length, 0),
    pairs: met.size, avgMet: took.size ? (2 * met.size) / took.size : 0, repeats: [...met.values()].reduce((n, v) => n + v - 1, 0),
    interests: [...tally.values()].sort((a, b) => b[1] - a[1]), ratings: s.feedback.length, avgRating: s.feedback.length ? s.feedback.reduce((n, f) => n + f.rating, 0) / s.feedback.length : 0, dist, metBy,
  };
}
/** BOM dla polskich znaków w Excelu. Teksty zaczynające się jak formuła dostają apostrof, żeby arkusz ich nie wykonał. */
export function toCsv(rows: unknown[][], sep: string) {
  const cell = (v: unknown) => { let t = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return new RegExp(`["\\r\\n${sep}]`).test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return '\ufeff' + rows.map(r => r.map(cell).join(sep)).join('\r\n');
}
