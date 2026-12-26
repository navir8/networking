# Wdrożenie: Supabase i GitHub Pages

Potrzebujesz kont na supabase.com i github.com. Nie musisz nic instalować.

## 1. Baza
1. W Supabase utwórz projekt. Wybierz region w Unii Europejskiej, np. Frankfurt.
2. Otwórz **SQL Editor**, wklej całą zawartość `supabase/schema.sql` i uruchom. Skrypt można uruchamiać ponownie.
   Edytor może ostrzec o operacjach usuwających: skrypt zawiera funkcje do kasowania sesji, ale sam niczego nie kasuje.

## 2. Konto organizatora
1. **Authentication > Users > Add user**: podaj e-mail i długie hasło, zaznacz automatyczne potwierdzenie adresu.
2. **Authentication > Sign In / Providers**: wyłącz możliwość samodzielnej rejestracji nowych użytkowników. Uczestnicy nie potrzebują kont.

## 3. Lista organizatorów
Samo konto nie wystarcza. W SQL Editor uruchom, podstawiając swój adres:

```sql
insert into nn.organizers (user_id)
select id from auth.users where email = 'twoj@adres.pl'
on conflict do nothing;
```

Kolejnych organizatorów dodajesz tak samo. Każdy widzi tylko własne sesje. Odebranie dostępu:

```sql
delete from nn.organizers where user_id = (select id from auth.users where email = 'twoj@adres.pl');
```

## 4. Realtime
W ustawieniach **Realtime** pozostaw włączony publiczny dostęp do kanałów. Kanałem płynie tylko sygnał „odśwież się”, bez żadnych danych. Gdy Realtime nie działa, telefony i tak odświeżają się co około 7 sekund.

## 5. Połączenie aplikacji z bazą
W ustawieniach projektu znajdź adres (Project URL) i klucz **publishable** (w starszych projektach: `anon`). Wpisz je do `public/config.json`:

```json
{
  "supabaseUrl": "https://twojprojekt.supabase.co",
  "supabaseKey": "sb_publishable_..."
}
```

Ten klucz jest z założenia jawny i może być w publicznym repozytorium. **Nigdy nie wpisuj klucza `secret` ani `service_role`.** Aplikacja odrzuca klucz `sb_secret_…`, ale starszego klucza `service_role` może nie rozpoznać.

## 6. GitHub Pages
1. Utwórz repozytorium i wgraj wszystkie pliki, razem z ukrytym folderem `.github`. Gałąź główna musi nazywać się `main`.
2. **Settings > Pages > Source: GitHub Actions**.
3. Każda zmiana na `main` uruchamia testy i publikuje stronę. Postęp widać w zakładce **Actions**. Jeśli pierwsze uruchomienie było przed włączeniem Pages, uruchom je ponownie.

Pages dla repozytorium prywatnego wymaga płatnego planu GitHub, więc bez kosztów użyj publicznego.

## 7. Sprawdzenie
1. Wejdź na `#/admin`, zaloguj się i utwórz sesję „Próba”.
2. Ustawienia > Dodaj fikcyjnych uczestników.
3. Dołącz dwoma telefonami, jednym przez Wi-Fi, drugim przez sieć komórkową. Otwórz też ekran na salę.
4. Przeprowadź rundę: wymieszaj, opublikuj, rozpocznij. Zmiany powinny docierać w około sekundę. Jeśli zajmują kilka sekund, sprawdź punkt 4.
5. Zakończ sesję próbną i ją usuń.

## Limity bezpłatnego planu (stan na grudzień 2026)

| Limit Supabase | Znaczenie |
|---|---|
| 200 jednoczesnych połączeń Realtime | wystarcza na 100 osób, panel i ekran; jedno duże wydarzenie naraz |
| 100 wiadomości Realtime na sekundę | przy ok. 100 osobach sygnał może nie dojść od razu do wszystkich; odpytywanie nadrabia to w ok. 7 s, a zegar i tak jest wspólny |
| 2 mln wiadomości miesięcznie, 500 MB bazy, 5 GB transferu | duży zapas |
| **Wstrzymanie projektu po tygodniu bez aktywności** | **dzień przed wydarzeniem zaloguj się do Supabase i w razie potrzeby wznów projekt** |

Źródła: [cennik](https://supabase.com/pricing), [limity Realtime](https://supabase.com/docs/guides/realtime/limits).

Bezpłatny plan nie jest miejscem na jedyną kopię danych, dlatego raporty eksportuj zaraz po wydarzeniu.
