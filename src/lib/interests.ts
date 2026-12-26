import { dictionary, plain, typos } from './synonyms.ts';
// Kategorie zapisujemy pod kluczem, więc „Sprzedaż” i „Sales” to ta sama rzecz dla algorytmu.
// needs: kategorie, które tę uzupełniają. Synonimy są w synonyms.ts.
export const CATEGORIES: Record<string, { pl: string; en: string; needs: string[] }> = {
  startups: { pl: 'Startupy', en: 'Startups', needs: ['investing', 'marketing', 'sales', 'it', 'management'] },
  ai: { pl: 'AI', en: 'AI', needs: ['partnerships', 'education', 'marketing', 'research', 'hr'] },
  tech: { pl: 'Technologie', en: 'Technology', needs: ['sales', 'investing', 'partnerships', 'research'] },
  investing: { pl: 'Inwestycje', en: 'Investing', needs: ['startups', 'tech', 'research'] },
  fundraising: { pl: 'Fundraising', en: 'Fundraising', needs: ['partnerships', 'marketing', 'investing', 'management'] },
  marketing: { pl: 'Marketing', en: 'Marketing', needs: ['startups', 'sales', 'ai', 'fundraising'] },
  sales: { pl: 'Sprzedaż', en: 'Sales', needs: ['tech', 'startups', 'marketing', 'it'] },
  management: { pl: 'Zarządzanie', en: 'Management', needs: ['growth', 'hr', 'startups', 'it'] },
  research: { pl: 'Nauka i badania', en: 'Science and research', needs: ['partnerships', 'investing', 'tech', 'ai'] },
  hr: { pl: 'HR', en: 'HR', needs: ['it', 'management', 'education', 'ai'] },
  it: { pl: 'IT', en: 'IT', needs: ['startups', 'hr', 'sales', 'management'] },
  education: { pl: 'Edukacja', en: 'Education', needs: ['ai', 'hr', 'partnerships', 'growth'] },
  partnerships: { pl: 'Współpraca biznesowa', en: 'Business partnerships', needs: ['tech', 'research', 'fundraising', 'ai'] },
  growth: { pl: 'Rozwój osobisty', en: 'Personal growth', needs: ['management', 'education', 'hr'] },
};

/** Kategoria wpisana ręcznie („sprzedaż”) zapisuje się jako ta sama kategoria co wybrana z listy. Inne wpisy zostają słowo w słowo. */
export function canonical(s: string): string {
  const v = plain(s);
  for (const [k, c] of Object.entries(CATEGORIES)) if (v === k || v === plain(c.pl) || v === plain(c.en)) return k;
  return s.trim();
}
export const interestLabel = (s: string, lang: 'pl' | 'en') => CATEGORIES[s]?.[lang] ?? s;
/** Ten sam wpis (nie: ten sam temat). Do przycisków w formularzu. */
export const equal = (a: string, b: string) => plain(a) === plain(b);

/** Tematy wpisu: kategoria, tematy ze słownika, a gdy słownik nie zna tekstu, sam tekst. */
export const topicsOf = (s: string): string[] => { if (CATEGORIES[s]) return [s]; const d = dictionary(s); return d.length ? d : [plain(s)]; };
/** Kategoria z listy, do której aplikacja zaliczy własny wpis; do podpowiedzi pod polem. */
export const recognised = (s: string) => dictionary(s).filter(t => CATEGORIES[t]);

/** Czy dwa wpisy mówią o tym samym: wspólny temat albo ten sam tekst z drobną literówką. */
export function same(a: string, b: string): boolean {
  const ta = topicsOf(a), tb = topicsOf(b);
  if (ta.some(x => tb.includes(x))) return true;
  const x = plain(a), y = plain(b), n = Math.min(x.length, y.length);
  return !CATEGORIES[a] && !CATEGORIES[b] && n >= 6 && x[0] === y[0] && Math.abs(x.length - y.length) <= 2 && typos(x, y) <= (n >= 10 ? 2 : 1);
}
/** Wspólne zainteresowania, każde liczone raz („AI” i „ChatGPT” u jednej osoby to jeden wspólny temat). */
export function shared(a: string[], b: string[]): string[] {
  const out: string[] = [];
  for (const x of a) if (b.some(y => same(x, y)) && !out.some(o => same(o, x))) out.push(x);
  return out;
}
const allTopics = (l: string[]) => [...new Set(l.flatMap(topicsOf))];

/** Czy opis „kogo chcę poznać” pasuje do zainteresowań osoby. */
export function wantsMatch(wants: string, interests: string[]): boolean {
  if (!wants) return false;
  const text = plain(wants), asked = dictionary(wants);
  return interests.some(i => topicsOf(i).some(t => asked.includes(t)) || (!CATEGORIES[i] && plain(i).length > 2 && text.includes(plain(i))));
}
export const complements = (a: string[], b: string[]) => {
  const tb = allTopics(b);
  return allTopics(a).reduce((n, x) => n + tb.filter(y => x !== y && (CATEGORIES[x]?.needs.includes(y) || CATEGORIES[y]?.needs.includes(x))).length, 0);
};
