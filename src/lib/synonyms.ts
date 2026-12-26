// Słownik tematów. Klucz to kategoria z interests.ts albo dodatkowy temat (np. „sailing”), którego nie ma na liście do wyboru.
// Wpisy to POCZĄTKI słów bez polskich znaków: „inwestor” złapie „inwestorka” i „Inwestorów”.
//   kropka na końcu  = całe słowo („ux.” nie złapie „uxbridge”); wpisy do 3 znaków są całym słowem zawsze
//   = na początku    = cała wpisana treść („=nauka” nie złapie „nauka jazdy”)
// Dopisuj śmiało: słowa rozdzielone przecinkami, bez zmian w reszcie kodu.
const T: Record<string, string> = {
  startups: 'startup, start-up, founder, zalozyciel, mlode firmy, przedsiebiorc, entrepreneur, scaleup',
  ai: 'ai, sztuczna inteligencj, sztucznej inteligencj, sztuczna inteligencje, artificial intelligence, machine learning, uczenie maszynowe, uczenia maszynowego, deep learning, chatgpt, gpt, llm, claude, copilot, gemini, prompt, agenci ai, sieci neuronowe, neural net',
  tech: 'technolog, nowe tech, tech., deep tech, deeptech, inzynier, engineer, hardware, elektronik, electronics, iot, robot, automatyk, automatyzac, automation, druk 3d, 3d print',
  investing: 'inwestyc, inwestor, inwestowan, investing, investment, investor, vc, venture, kapital, private equity, aniol biznesu, aniolowie biznesu, business angel, gield, stock market',
  fundraising: 'fundrais, darczync, sponsor, donor, filantrop, philanthrop, zbiork, crowdfund, grant, dotacj, pozyskiwanie funduszy, pozyskiwanie srodkow',
  marketing: 'marketing, marketer, reklam, advertis, brand, social media, media spolecznosciowe, mediow spolecznosciowych, seo, copywrit, content., public relations, pr, linkedin, growth hack, promocj',
  sales: 'sprzeda, sales., selling, handlow, handlowiec, key account, b2b, pozyskiwanie klient, klienci, klientow, customers',
  management: 'zarzadza, management, manager, menedzer, menadzer, lider, leader, przywodztw, ceo, prezes, dyrektor, strategi, scrum, agile, project manag',
  research: 'naukow, naukowiec, nauki., =nauka, badania, badawcz, badacz, research, science, scientist, phd, doktorat, doktorant, r&d, b+r, laborator',
  hr: 'hr, human resources, rekrut, recruit, headhunt, talent, kadry, kadrow., employer branding, zasoby ludzkie',
  it: 'it., informaty, programow, programist, programming, programmer, developer, software, oprogramowan, kodowan, coding, coder, cto, python, javascript, java., devops, frontend, backend, aplikacje mobiln, aplikacje webow, web dev, web app, cyberbezp, cybersec, chmura, cloud',
  education: 'edukac, educat, nauczyc, nauczan, teacher, teaching, szkol., szkola, szkoly, szkolen, trener, training, dydaktyk, student, e-learning, elearning, edtech',
  partnerships: 'partner, wspolprac, biznes, business, b2b, networking, kooperac, collaborat',
  growth: 'rozwoj osobist, rozwoju osobist, rozwojem osobist, samorozwoj, personal growth, personal development, self-development, mentor, coach, produktywnosc, productivity, motywac, =rozwoj',
  // tematy spoza listy wyboru
  finance: 'finans, finance, financial, fintech, ksiegow, accounting, podatk, taxes, bankowosc, banking',
  law: 'prawo., prawnik, prawnicz, prawnych, law, lawyer, legal, rodo., gdpr, compliance',
  design: 'design, ux, ui, grafik, graphic, projektowanie graficzne',
  data: 'data science, big data, analiza danych, analizy danych, analityk, analytics, statystyk, statistics, bazy danych',
  health: 'medyc, medicine, medical, medtech, zdrowi, health, farmac, pharma, biotech',
  eco: 'ekolog, ecolog, zrownowazon, sustainab, klimat, climate, esg',
  energy: 'energety, energia., energii, energy, oze, fotowolta, photovolta, odnawialn, renewable',
  realestate: 'nieruchomosc, real estate, deweloper, budownictw, construction',
  ecommerce: 'e-commerce, ecommerce, sklep internet, sklepy internet, marketplace, dropship',
  ngo: 'ngo, ngos., organizacje pozarzadow, trzeci sektor, wolontari, volunteer, fundacj, charity, nonprofit, non-profit',
  events: 'event, wydarzenia, organizacja wydarzen, konferencj, conference',
  psychology: 'psycholog, psychoterap',
  languages: 'jezyki obce, jezykow obcych, nauka jezyk, foreign language, languages.',
  podcasts: 'podcast',
  photo: 'fotograf, photograph, =foto, =zdjecia',
  sailing: 'zegl, zagl, zagiel, regat, jacht, sailing, sailor, yacht',
  cycling: 'rower, kolarstw, cycling, bike, mtb',
  running: 'biegan, bieganie, biegacz, biegi., maraton, marathon, running, triathlon, triatlon',
  mountains: 'gory., gorach, gorsk, wspinacz, wspinan, climbing, trekking, hiking, tatry, mountains',
  travel: 'podroz, travel, turysty, zwiedzan, backpack',
  music: 'muzyk, muzycz, music, gitar, guitar, koncert, concert, pianin, fortepian, spiewan, singing',
  film: 'film, kino., kina., cinema, movie, serial',
  books: 'ksiazk, ksiazek, czytan, literatur, books, reading',
  videogames: 'gry komputer, gry video, gry wideo, gaming, gamer, gamedev, e-sport, esport, video game',
  boardgames: 'plansz, gry bez pradu, board game, rpg',
  cooking: 'gotowan, kulinar, cooking, culinary, pieczen, baking',
  football: 'pilka nozn, pilke nozn, pilki nozn, futbol, football, soccer',
  fitness: 'silown, fitness, gym., crossfit, workout',
  dogs: 'psy., psow., dogs., dog.',
};

/** Małe litery, bez polskich znaków i zbędnych odstępów: „ Sprzedaż ” → „sprzedaz”. */
export const plain = (s: string) => s.toLocaleLowerCase('pl').replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').trim();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const RULES = Object.entries(T).flatMap(([topic, list]) => list.split(',').map(x => x.trim()).filter(Boolean).map(raw => {
  const all = raw.startsWith('='), whole = raw.endsWith('.'), stem = raw.replace(/^=|\.$/g, '');
  return { topic, stem, all, whole, re: new RegExp(all ? `^${esc(stem)}$` : `(?:^|[^a-z0-9])${esc(stem)}${whole || stem.length <= 3 ? '(?![a-z0-9])' : ''}`) };
}));
const FUZZY = RULES.filter(r => !r.all && !r.whole && r.stem.length >= 7 && !r.stem.includes(' '));

/** Liczba literówek (wstawiona, brakująca, zmieniona lub zamieniona miejscami litera). */
export function typos(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const cache = new Map<string, string[]>();
/** Tematy rozpoznane w tekście; pusta lista, gdy słownik go nie zna. Literówki sprawdzamy dopiero, gdy zwykłe reguły nic nie znajdą. */
export function dictionary(text: string): string[] {
  const t = plain(text), known = cache.get(t); if (known) return known;
  const out = new Set(RULES.filter(r => r.re.test(t)).map(r => r.topic));
  if (!out.size) for (const w of t.split(/[^a-z0-9]+/)) if (w.length >= 6)
    for (const { stem, topic } of FUZZY) if (w[0] === stem[0] && [-1, 0, 1].some(k => w.length >= stem.length + k && typos(w.slice(0, stem.length + k), stem) <= 1)) out.add(topic);
  const res = [...out]; if (cache.size > 5000) cache.clear(); cache.set(t, res); return res;
}
