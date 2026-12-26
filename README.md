# Networking z NAvirem 2.0

Aplikacja do miksowania ludzi na wydarzeniach. Uczestnicy dołączają telefonem przez kod QR, dostają planszę ze zwierzęciem swojej grupy, odnajdują się na sali i rozmawiają na wspólny zegar. Potem następuje kolejny miks, z innymi osobami.

Adres aplikacji po włączeniu GitHub Pages: https://navir8.github.io/networking/ (demo: https://navir8.github.io/networking/#/demo)

- **Wdrożenie krok po kroku:** [docs/WDROZENIE.md](docs/WDROZENIE.md)
- **Instrukcja dla organizatora:** [docs/ORGANIZATOR.md](docs/ORGANIZATOR.md)
- **Architektura i decyzje, w tym analiza wersji 1:** [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md)

Interfejs jest po polsku i angielsku, jasny lub ciemny zależnie od ustawień systemu. Plansze grup i ekran na salę wyglądają tak samo w obu motywach.

## Adresy

| Adres | Dla kogo |
|---|---|
| `#/` | wpisanie kodu sesji |
| `#/j/KOD` | dołączenie z linku lub QR |
| `#/admin` | panel organizatora |
| `#/screen/KOD` | ekran na salę, bez danych osobowych (podwójne kliknięcie: pełny ekran) |
| `#/demo` | demo z 40 fikcyjnymi osobami, działa bez Supabase |

## Praca nad kodem

```bash
npm install
npm run dev      # http://localhost:5173, demo pod /#/demo
npm test         # algorytm, baza i uprawnienia
npm run build
```

Test na wielu przeglądarkach (potrzebny lokalny Postgres 15+):

```bash
createdb nn && psql nn -f supabase/shim.sql -f supabase/schema.sql
npm run build && npm install --no-save playwright && npx playwright install chromium
PGURL=postgres://localhost/nn node tests/e2e/server.mjs &
node tests/e2e/run.mjs
```

`supabase/shim.sql` to atrapa do testów. W Supabase uruchamiasz tylko `supabase/schema.sql`.

## Struktura

```
public/config.json      adres Supabase i klucz publiczny
supabase/schema.sql     tabele, funkcje, uprawnienia
src/lib/grouping.ts     algorytm podziału
src/lib/animals.ts      40 oznaczeń grup
src/lib/live.ts         synchronizacja, zegar, blokada wygaszania
src/Participant.tsx     telefon uczestnika
src/Event.tsx, Board    panel prowadzącego i tablica grup
src/Screen.tsx          ekran na salę
tests/                  testy
```

## Licencja

MIT, szczegóły w pliku [LICENSE](LICENSE).
