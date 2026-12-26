# Instrukcja dla organizatora

## Dzień przed
- Wejdź do Supabase i sprawdź, czy projekt nie jest wstrzymany.
- Utwórz sesję: nazwa, liczba rund, czas rundy, wielkość grup, tryb, limit osób. Poprzednią sesję możesz powielić.
- Aby zbierać e-maile, uzupełnij administratora danych, link do polityki prywatności i treść zgody. Bez tych trzech pól formularz się nie pokaże. Treść zgody skonsultuj z osobą odpowiedzialną za RODO.
- Zrób próbę w osobnej sesji: Ustawienia > Dodaj fikcyjnych uczestników.

## Na miejscu
1. Otwórz **Ekran na salę** na projektorze. Uczestnicy skanują kod QR.
2. Kliknij **Wymieszaj ludzi**. Widzisz propozycję, uczestnicy jeszcze nie.
3. Popraw podział, jeśli trzeba:
   - przeciągnij osobę albo dotknij jej i wybierz „Przenieś do…”,
   - zaznacz kilka osób i kliknij **Połącz i zablokuj**, aby trafiły razem,
   - **Wymieszaj ponownie** nie rusza osób zablokowanych.
4. **Opublikuj podział**. Telefony zmieniają się w kolorowe plansze i ludzie szukają swojej grupy. Pomyłkę cofa „Wróć do edycji podziału”.
5. Grupa jest gotowa, gdy potwierdzi to więcej niż połowa jej członków. **Rozpocznij rundę** możesz w każdej chwili. Dopiero teraz rusza zegar i pojawiają się imiona.
6. W trakcie rundy: pauza, −1, +1, +5 minut, komunikat do wszystkich. Runda kończy się sama, nawet gdy zamkniesz laptopa. Kolejny podział możesz przygotować już w trakcie rozmów.
7. Po ostatniej rundzie: **Zakończ networking**. Uczestnicy dostają listę poznanych osób i ankietę. Omyłkowe zakończenie cofa **Wznów sesję**.

## Wielkość grup
Przy tworzeniu sesji (i później w Ustawieniach) wybierasz wielkość **preferowaną** i **dodatkową**. Aplikacja tworzy jak najwięcej grup preferowanych, a dodatkowych używa tylko, gdy liczba osób nie dzieli się równo. Domyślnie 4 i 5: 41 osób to dziewięć grup po 4 i jedna 5-osobowa. Przy kilku liczbach poniżej 12 (6, 7 i 11) taki podział jest niemożliwy, wtedy powstaną też grupy 3-osobowe, a panel to zaznaczy.

## Tryby
| Tryb | Kiedy |
|---|---|
| Mieszany | domyślny, dobry na większość wydarzeń |
| Tematyczny | gdy ludzie mają pogadać o tym, co ich łączy |
| Losowy | gdy mają wyjść poza swoją firmę i branżę |
| Komplementarny | gdy jedni szukają tego, co mają drudzy, np. startupy i inwestorzy |

W każdym trybie najważniejsze jest to, by nikt nie został sam, a zaraz potem brak powtórek. Przy małej liczbie osób powtórki są nieuniknione: 12 osób w grupach po 4 wymieni się w pełni tylko raz. Panel pokazuje, kto już ze sobą rozmawiał.

## Jak aplikacja rozumie zainteresowania
Rozpoznaje synonimy, odmianę i drobne literówki po polsku i angielsku: „ChatGPT” i „sztuczna inteligencja” to AI, a „żagle”, „regaty” i „żeglarstwo” to jeden temat. Działa to też w polu „Kogo chcesz poznać?”. Wpis uczestnika pokazujemy tak, jak go wpisał. Słownik jest w `src/lib/synonyms.ts`: aby dodać słowo, dopisz je po przecinku przy właściwym temacie i zapisz plik na GitHubie. Czego słownik nie zna, porówna z wpisami innych osób co do litery, z tolerancją na literówki.

## Typowe sytuacje
| Sytuacja | Co zrobić |
|---|---|
| Ktoś dołączył w trakcie rundy | Grupy > Bez grupy: zaznacz osobę i wybierz grupę |
| Ktoś nie ma telefonu | Uczestnicy > Dodaj osobę, potem powiedz jej, z kim jest w grupie |
| Ktoś zmienił telefon lub wyczyścił przeglądarkę | Uczestnicy > Nowy telefon, pokaż mu kod QR (jest osobisty) |
| „Rozłączony” | zwykle zgaszony ekran; osoba zostaje w podziale, chyba że zaznaczysz „Pomijaj rozłączonych” |
| Ktoś wyszedł bez słowa | Uczestnicy > Na przerwę |

## Po wydarzeniu
Raport > pobierz pliki CSV. Adresy e-mail są w osobnym pliku i zawierają tylko osoby ze zgodą, razem z jej datą i treścią. Gdy dane nie są już potrzebne, usuń sesję w Ustawieniach.
