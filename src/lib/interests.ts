// Kategorie zapisujemy pod kluczem, więc „Sprzedaż” i „Sales” to ta sama rzecz dla algorytmu.
// needs: kategorie, które tę uzupełniają. stems: początki słów rozpoznawane w polu „kogo chcesz poznać”.
export const CATEGORIES: Record<string, { pl: string; en: string; needs: string[]; stems: string[] }> = {
  startups: { pl: 'Startupy', en: 'Startups', needs: ['investing', 'marketing', 'sales', 'it', 'management'], stems: ['startup', 'founder', 'założyciel', 'zalozyciel'] },
  ai: { pl: 'AI', en: 'AI', needs: ['partnerships', 'education', 'marketing', 'research', 'hr'], stems: ['ai', 'sztuczn', 'machine learning', 'llm'] },
  tech: { pl: 'Technologie', en: 'Technology', needs: ['sales', 'investing', 'partnerships', 'research'], stems: ['technolog', 'inżynier', 'inzynier', 'engineer', 'hardware'] },
  investing: { pl: 'Inwestycje', en: 'Investing', needs: ['startups', 'tech', 'research'], stems: ['inwest', 'invest', 'kapitał', 'kapital', 'fundusz', 'vc', 'anioł', 'angel'] },
  fundraising: { pl: 'Fundraising', en: 'Fundraising', needs: ['partnerships', 'marketing', 'investing', 'management'], stems: ['fundrais', 'darczyńc', 'darczync', 'sponsor', 'donor', 'grant'] },
  marketing: { pl: 'Marketing', en: 'Marketing', needs: ['startups', 'sales', 'ai', 'fundraising'], stems: ['market', 'reklam', 'brand', 'social media', 'pr'] },
  sales: { pl: 'Sprzedaż', en: 'Sales', needs: ['tech', 'startups', 'marketing', 'it'], stems: ['sprzeda', 'sales', 'handlow', 'klient', 'customer'] },
  management: { pl: 'Zarządzanie', en: 'Management', needs: ['growth', 'hr', 'startups', 'it'], stems: ['zarządz', 'zarzadz', 'manage', 'lider', 'leader', 'ceo', 'prezes'] },
  research: { pl: 'Nauka i badania', en: 'Science and research', needs: ['partnerships', 'investing', 'tech', 'ai'], stems: ['nauk', 'badan', 'badacz', 'research', 'scien', 'phd', 'doktor'] },
  hr: { pl: 'HR', en: 'HR', needs: ['it', 'management', 'education', 'ai'], stems: ['hr', 'rekrut', 'recruit', 'talent', 'kadr'] },
  it: { pl: 'IT', en: 'IT', needs: ['startups', 'hr', 'sales', 'management'], stems: ['it', 'program', 'develop', 'koder', 'cto', 'software', 'informaty'] },
  education: { pl: 'Edukacja', en: 'Education', needs: ['ai', 'hr', 'partnerships', 'growth'], stems: ['eduk', 'educat', 'nauczyc', 'teach', 'szkol', 'trener', 'student'] },
  partnerships: { pl: 'Współpraca biznesowa', en: 'Business partnerships', needs: ['tech', 'research', 'fundraising', 'ai'], stems: ['partner', 'współprac', 'wspolprac', 'biznes', 'business', 'firm'] },
  growth: { pl: 'Rozwój osobisty', en: 'Personal growth', needs: ['management', 'education', 'hr'], stems: ['rozwój', 'rozwoj', 'mentor', 'coach', 'growth'] },
};

const plain = (s: string) => s.trim().toLocaleLowerCase('pl');
/** Kategoria wpisana ręcznie („sprzedaż”) zapisuje się jako ta sama kategoria co wybrana z listy. */
export function canonical(s: string): string {
  const v = plain(s);
  for (const [k, c] of Object.entries(CATEGORIES)) if (v === k || v === plain(c.pl) || v === plain(c.en)) return k;
  return s.trim();
}
export const interestLabel = (s: string, lang: 'pl' | 'en') => CATEGORIES[s]?.[lang] ?? s;
export const same = (a: string, b: string) => plain(a) === plain(b);
export const shared = (a: string[], b: string[]) => a.filter(x => b.some(y => same(x, y)));

/** Czy opis „kogo chcę poznać” pasuje do osoby (kategoria lub wpisane zainteresowanie). Krótkie rdzenie, np. „it”, wymagają całego słowa. */
export function wantsMatch(wants: string, interests: string[]): boolean {
  if (!wants) return false;
  const text = plain(wants), words = text.split(/[^\p{L}\p{N}]+/u);
  const hit = (stem: string) => stem.includes(' ') ? text.includes(stem) : stem.length <= 3 ? words.includes(stem) : words.some(w => w.startsWith(stem));
  return interests.some(i => CATEGORIES[i] ? CATEGORIES[i].stems.some(hit) : plain(i).length > 2 && text.includes(plain(i)));
}
export const complements = (a: string[], b: string[]) =>
  a.reduce((n, x) => n + b.filter(y => x !== y && (CATEGORIES[x]?.needs.includes(y) || CATEGORIES[y]?.needs.includes(x))).length, 0);
