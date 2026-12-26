# Architektura

## Co zostało z wersji 1, a co przebudowano

| Element wersji 1 | Decyzja |
|---|---|
| Przebieg: rejestracja, poczekalnia, grupa, zegar, kolejna runda | zachowany, rozszerzony o etap szukania grupy |
| Grupy oznaczone kolorem i zwierzęciem | zachowane; z 8 kolorów i 10 ikon zrobiło się 40 stałych kombinacji z nazwą i numerem |
| Teksty, nazwa, czas rundy ustawiany przez organizatora, historia rund | zachowane |
| Stan w `useState` | **przebudowany.** Każdy telefon miał własną, pustą listę uczestników, więc wersja 1 nie mogła połączyć dwóch urządzeń |
| Kod `1234` w kodzie strony | zastąpiony kontem i kontrolą w bazie |
| Uczestnik rozpoznawany po imieniu | zastąpiony identyfikatorem; dwie Anny widziałyby tę samą grupę |
| Unikanie powtórek tylko względem pierwszej osoby w grupie | nowy algorytm patrzy na wszystkie pary |
| Reszta z dzielenia mogła zostać jednoosobową grupą | rozmiary grup różnią się najwyżej o 1, a nikt nie zostaje sam |
| Numer rundy nie rósł przy pierwszym przycisku nowej rundy | numer nadaje baza |
| Zegar liczony osobno w każdej karcie | baza zapisuje godzinę końca, telefony tylko ją odliczają |

## Obraz całości

```
telefony, panel, ekran  --- wywołania funkcji nn_* --->  Postgres (Supabase)
        ^                                                    |
        +------------ Realtime: „odśwież się” ---------------+
```

Strona to statyczne pliki na GitHub Pages. Cała logika uprawnień jest w bazie.

## Najważniejsze decyzje

**Uczestnicy bez kont anonimowych Supabase.** Supabase ogranicza logowania anonimowe do 30 na godzinę z jednego adresu IP, a na konferencji wszyscy zwykle wychodzą do sieci przez jeden adres. Telefon tworzy więc losowy token (192 bity), a baza trzyma tylko jego skrót.

**Realtime nie przenosi danych.** Dostarcza sam sygnał, a stan pobiera funkcja, która wie, kto pyta. Imion ani e-maili nie da się podsłuchać na kanale. Ktoś złośliwy mógłby najwyżej wywołać zbędne odświeżenia.

**Odpytywanie jako zabezpieczenie.** Sieci firmowe potrafią blokować WebSocket. Telefon pyta o stan co ok. 7 s, po powrocie do karty i po odzyskaniu sieci.

**Zegar.** Telefon mierzy różnicę między swoim zegarem a zegarem bazy. Rundę zamyka pierwsze zapytanie po czasie, dowolnego urządzenia.

**Algorytm w przeglądarce organizatora, kontrola w bazie.** Propozycję i tak zatwierdza człowiek, a baza sprawdza, czy każdy występuje raz, należy do sesji i jest aktywny. Podział zaczyna się od równych grup, a potem algorytm zamienia osoby miejscami, minimalizując koszt par (symulowane wyżarzanie). Powtórka kosztuje zawsze więcej niż najlepsze dopasowanie.

**Demo to ta sama baza.** `schema.sql` działa w Postgresie skompilowanym do WebAssembly, więc demo i testy sprawdzają prawdziwy kod.

## Bezpieczeństwo

- Tabele w schemacie `nn`, którego API nie wystawia; RLS włączone, bez polityk; brak uprawnień dla `anon` i `authenticated`.
- Funkcje `nn_admin_*` wymagają konta z listy organizatorów i własności sesji. Test sprawdza każdą z nich wobec anonima, zwykłego konta i innego organizatora.
- E-maile w osobnej tabeli, zwraca je tylko `nn_admin_emails`.
- Logo tylko PNG, JPG, WebP; link do polityki tylko http(s); CSV neutralizuje formuły.
- Usunięcie sesji wymaga jej zakończenia i przepisania nazwy.

## Znane ograniczenia

- Ta sama osoba może dołączyć drugi raz z trybu prywatnego lub innego telefonu. Bez kont nie da się tego wykluczyć; organizator usuwa duplikat w panelu.
- Kto zna kod sesji, może się zapisać. Chroni limit osób i przełącznik „Zapisy otwarte”.
- iPhone nie obsługuje wibracji w przeglądarce. Blokada wygaszania zależy od przeglądarki i bywa wyłączana w trybie oszczędzania baterii.
- Dwie osoby edytujące jednocześnie ten sam szkic podziału nadpiszą sobie zmiany. Podział powinna układać jedna.
- Usunięcie uczestnika kasuje też jego historię rozmów, więc zmienia raport.
