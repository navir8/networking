// Pełny przebieg na wielu niezależnych przeglądarkach. Najpierw: npm run build i node tests/e2e/server.mjs
import { createRequire } from 'node:module'; import { mkdirSync } from 'node:fs'; import assert from 'node:assert/strict';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const URL = process.env.APP_URL ?? 'http://localhost:8787', SHOTS = process.env.SHOTS ?? 'tests/e2e/shots', TOTAL = 100, REAL = 8; mkdirSync(SHOTS, { recursive: true });
const log = m => console.log('✓', m), b = await chromium.launch(), errors = [];
const watch = (p, n) => { p.on('pageerror', e => errors.push(n + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET|WebSocket/.test(m.text())) errors.push(n + ': ' + m.text()); }); return p; };
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const rpc = async (fn, args) => { const r = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }), t = await r.text(); const j = t ? JSON.parse(t) : null; if (!r.ok) throw new Error(j.message); return j; };

const actx = await b.newContext({ viewport: { width: 1360, height: 900 }, locale: 'pl-PL' }), adm = watch(await actx.newPage(), 'admin');
await adm.goto(URL + '/#/admin'); await adm.getByLabel('E-mail').fill('organizator@example.org'); await adm.getByLabel('Hasło').fill('zle'); await adm.getByRole('button', { name: 'Zaloguj się' }).click(); await adm.getByText('Nieprawidłowy e-mail lub hasło').waitFor();
await adm.getByLabel('Hasło').fill('test-haslo'); await adm.getByRole('button', { name: 'Zaloguj się' }).click();
await adm.getByRole('button', { name: 'Nowa sesja' }).click(); await adm.getByLabel('Nazwa wydarzenia').fill('Startup Mixer Wrocław'); await adm.getByLabel('Limit osób').fill(String(TOTAL));
await adm.getByText('Zapisy na kolejne spotkania i RODO').click(); await adm.getByLabel('Administrator danych').fill('Fundacja Testowa'); await adm.getByLabel('Link do polityki').fill('https://example.org/p'); await shot(adm, 'a0-formularz');
await adm.getByRole('button', { name: 'Utwórz sesję' }).click(); await adm.getByText('Czekamy na uczestników').waitFor();
const code = (await adm.getByRole('button', { name: /^Zaproś/ }).innerText()).slice(-6); log('organizator loguje się i tworzy sesję ' + code);
const scr = watch(await (await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' })).newPage(), 'ekran'); await scr.goto(`${URL}/#/screen/${code}`); await scr.getByText('Zeskanuj kod i dołącz').waitFor();

const phones = await Promise.all(Array.from({ length: REAL }, async (_, i) => {
  const c = await b.newContext({ ...devices[i % 2 ? 'iPhone 13' : 'Pixel 7'], locale: i === 7 ? 'en-GB' : 'pl-PL' }), p = watch(await c.newPage(), 'telefon' + i);
  await p.goto(`${URL}/#/j/${code}`); await p.getByLabel(i === 7 ? 'First name' : 'Imię').fill(['Kamil', 'Anna', 'Michał', 'Zofia', 'Jan', 'Ewa', 'Piotr', 'Olivia'][i]); await p.getByRole('button', { name: 'AI', exact: true }).click(); await p.getByRole('button', { name: i === 7 ? 'Education' : 'Edukacja' }).click();
  if (!i) await shot(p, 'p0-rejestracja');
  await p.getByRole('button', { name: i === 7 ? 'Join' : 'Dołączam', exact: true }).dblclick(); await p.getByText(/Cześć|Hi /).first().waitFor(); return p; }));
const t0 = Date.now(), tokens = Array.from({ length: TOTAL - REAL }, () => crypto.randomUUID() + crypto.randomUUID());
await Promise.all(tokens.map((t, i) => rpc('nn_join', { p_code: code, p_token: t, p_profile: { first_name: 'Gość ' + i, company: 'Firma ' + (i % 20), interests: [['ai', 'it'], ['startups', 'investing'], ['hr'], ['sales', 'marketing']][i % 4] } })));
log(`${TOTAL - REAL} jednoczesnych rejestracji w ${Date.now() - t0} ms`);
await assert.rejects(rpc('nn_join', { p_code: code, p_token: crypto.randomUUID() + 'xxxx', p_profile: { first_name: 'Nadmiar' } }), /SESSION_FULL/); log('101. osoba dostaje informację o braku miejsc');
const lat = []; let bg = true; const loops = tokens.map(async t => { await new Promise(r => setTimeout(r, Math.random() * 9000)); while (bg) { const a = performance.now(); await rpc('nn_sync', { p_token: t }); lat.push(performance.now() - a); await new Promise(r => setTimeout(r, 9000)); } });
await phones[0].getByText('100/100').waitFor({ timeout: 15000 }); await shot(phones[0], 'p1-poczekalnia'); await scr.waitForTimeout(4500); await shot(scr, 's1-lobby'); await shot(adm, 'a1-start');

await adm.getByRole('button', { name: 'Wymieszaj ludzi' }).first().click(); await adm.getByRole('button', { name: 'Opublikuj podział' }).waitFor();
assert.equal(await phones[0].locator('.poster').count(), 0); const nGroups = await adm.locator('.gc').count(); assert.ok(nGroups >= 25 && nGroups <= 33); log(`podział na ${nGroups} grup widzi tylko organizator`);
const first = adm.locator('.gc').nth(0), target = adm.locator('.gc').nth(1), nm = await first.locator('.pc b').first().innerText(); await first.locator('.pc').first().dragTo(target.locator('header')); await target.getByText(nm).first().waitFor(); log('przeciąganie między grupami działa');
await first.locator('.pc').nth(0).click(); await target.locator('.pc').nth(0).click(); await shot(adm, 'a2-podzial'); await adm.getByRole('button', { name: 'Połącz i zablokuj' }).click(); assert.equal(await adm.locator('.pc em', { hasText: 'zablokowane' }).count(), 2);
await adm.getByRole('button', { name: 'Wymieszaj ponownie' }).click(); const lk = adm.locator('.gc', { has: adm.locator('em', { hasText: 'zablokowane' }) }); assert.equal(await lk.count(), 1); log('blokada przetrwała ponowne mieszanie');
await adm.waitForTimeout(700); await adm.reload(); await adm.getByRole('button', { name: 'Opublikuj podział' }).waitFor(); assert.equal(await adm.locator('.pc em', { hasText: 'zablokowane' }).count(), 2); log('szkic podziału przetrwał odświeżenie panelu');

const t1 = Date.now(); await adm.getByRole('button', { name: 'Opublikuj podział' }).click(); await phones[0].locator('.mixing').waitFor(); await shot(phones[0], 'p2-miksowanie');
await Promise.all(phones.map(p => p.locator('.poster').waitFor())); log(`plansze na wszystkich telefonach po ${Date.now() - t1} ms (w tym 1,8 s animacji)`);
await shot(phones[0], 'p3-plansza'); await shot(phones[1], 'p3-plansza-iphone'); assert.equal(await phones[0].locator('.mates').count(), 0);
for (const p of phones.slice(0, 4)) await p.getByRole('button', { name: /Moja grupa jest gotowa/ }).click(); await phones[0].getByText('Gotowe! Czekamy na start').waitFor(); await scr.waitForTimeout(800); await shot(scr, 's2-grupy');
await phones[1].reload(); await phones[1].locator('.poster').waitFor(); log('odświeżenie telefonu wraca prosto do planszy');
await phones[2].context().setOffline(true);
await adm.getByRole('button', { name: 'Rozpocznij rundę' }).click(); await Promise.all(phones.filter((_, i) => i !== 2).map(p => p.locator('.timer').waitFor()));
await phones[2].waitForTimeout(1500); await phones[2].context().setOffline(false); await phones[2].locator('.timer').waitFor({ timeout: 15000 }); log('telefon bez internetu sam dogonił rundę');
const secs = async p => { const [m, s] = (await p.locator('.timer,.stimer,.ctime').first().innerText()).split('\n')[0].split(':').map(Number); return m * 60 + s; };
const all = await Promise.all([...phones, scr, adm].map(secs)); assert.ok(Math.max(...all) - Math.min(...all) <= 1, all.join()); log('ten sam czas na 10 urządzeniach: ' + [...new Set(all)].join(' / ') + ' s');
await shot(phones[0], 'p4-rozmowa'); await shot(scr, 's3-rozmowy');
await adm.getByRole('button', { name: 'Zatrzymaj czas' }).click(); await phones[0].getByText('Pauza').waitFor(); const f1 = await secs(phones[0]); await phones[0].waitForTimeout(1600); assert.equal(await secs(phones[0]), f1); await adm.getByRole('button', { name: 'Wznów', exact: true }).click(); await phones[0].getByText('Pauza').waitFor({ state: 'detached' });
await adm.getByRole('button', { name: '+5 min' }).click(); await phones[0].waitForFunction(() => +document.querySelector('.timer').innerText.split(':')[0] >= 14); log('pauza, wznowienie i wydłużenie docierają na telefony');
await adm.getByLabel('Komunikat do wszystkich').fill('Kawa czeka przy wejściu'); await adm.getByRole('button', { name: 'Wyślij' }).click(); await phones[3].getByText('Kawa czeka').waitFor(); await scr.getByText('Kawa czeka').waitFor(); await shot(adm, 'a3-runda');

const late = watch(await (await b.newContext({ ...devices['Pixel 7'], locale: 'pl-PL' })).newPage(), 'spozniony'); // zwolnij miejsce i dołącz w trakcie
await rpc('nn_set_state', { p_token: tokens[0], p_state: 'left' }); await late.goto(`${URL}/#/j/${code}`); await late.getByLabel('Imię').fill('Spóźniona Sara'); await late.getByRole('button', { name: 'Dołączam' }).click(); await late.getByText('Runda już trwa').waitFor();
await adm.locator('.gc.none .pc', { hasText: 'Spóźniona Sara' }).first().click(); await adm.locator('.selbar select').selectOption({ index: 1 }); await late.locator('.timer').waitFor(); log('spóźniona osoba dosadzona w trakcie rundy');
for (let i = 0; i < 16; i++) await adm.getByRole('button', { name: '−1 min' }).click(); await phones[0].getByText('Koniec rundy!').waitFor({ timeout: 20000 }); await scr.getByText('Koniec rundy').waitFor(); log('runda zakończyła się sama po czasie');
await phones[4].getByRole('button', { name: 'Robię przerwę' }).click(); await phones[4].getByText('Masz przerwę').waitFor();

await adm.getByRole('button', { name: 'Wymieszaj ludzi' }).first().click(); await adm.getByRole('button', { name: 'Opublikuj podział' }).waitFor(); assert.equal(await adm.locator('.pc .rep').count(), 0); assert.equal(await adm.locator('.pc', { hasText: 'Jan' }).count(), 0); log('druga runda: zero powtórek, osoba na przerwie pominięta');
await adm.getByRole('button', { name: 'Opublikuj podział' }).click(); await phones[0].locator('.poster').waitFor(); await shot(phones[0], 'p5-nowa-plansza'); await adm.getByRole('button', { name: 'Rozpocznij rundę' }).click(); await phones[7].locator('.timer').waitFor(); await shot(phones[7], 'p6-en');
await adm.getByRole('tab', { name: /Uczestnicy/ }).click(); await adm.getByPlaceholder('Szukaj osoby').fill('Kamil'); await adm.waitForTimeout(300); await shot(adm, 'a4-uczestnicy');
await adm.getByRole('button', { name: 'Zakończ rundę' }).click(); await adm.locator('dialog').getByRole('button', { name: 'Zakończ rundę' }).click(); await adm.getByRole('button', { name: 'Zakończ networking' }).click(); await adm.locator('dialog').getByRole('button', { name: 'Zakończ sesję' }).click();
const p = phones[0]; await p.getByText('Poznane osoby').waitFor(); await shot(p, 'p7-podsumowanie'); await p.getByRole('radio', { name: '5' }).click(); await p.getByRole('button', { name: 'Wyślij opinię' }).click(); await p.getByText('Dziękujemy za opinię').waitFor(); await p.getByRole('textbox', { name: 'E-mail' }).fill('kamil@example.org'); await p.getByRole('button', { name: 'Zapisz mnie' }).click(); await p.getByText('Zaznacz zgodę').waitFor(); await p.getByRole('checkbox').check(); await p.getByRole('button', { name: 'Zapisz mnie' }).click(); await p.getByText('Damy Ci znać').last().waitFor(); log('podsumowanie, ankieta i zgoda e-mail');
await adm.getByRole('tab', { name: 'Raport' }).click(); await adm.getByRole('button', { name: /ze zgodą \(1\)/ }).waitFor({ timeout: 9000 }); await shot(adm, 'a5-raport'); const dl = adm.waitForEvent('download'); await adm.getByRole('button', { name: /ze zgodą/ }).click(); log('eksport: ' + (await dl).suggestedFilename()); await shot(scr, 's4-koniec');
await adm.goto(URL + '/#/admin'); await adm.getByText('Startup Mixer Wrocław').first().waitFor(); await shot(adm, 'a6-sesje');
bg = false; await Promise.all(loops); lat.sort((x, y) => x - y); log(`${lat.length} odpytań w tle, mediana ${lat[lat.length >> 1].toFixed(0)} ms, 95% poniżej ${lat[Math.floor(lat.length * .95)].toFixed(0)} ms`);
console.log(await (await fetch(URL + '/_stats')).text()); await b.close(); assert.deepEqual(errors, []); log('brak błędów w konsoli na żadnym urządzeniu');
