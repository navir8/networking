export type Lang = 'pl' | 'en';
const stored = () => { try { return localStorage.getItem('nn:lang'); } catch { return null; } };
export let lang: Lang = (stored() as Lang) ?? (/^(pl|$)/i.test(navigator.language ?? '') ? 'pl' : 'en');
/** Oba języki stoją obok siebie w miejscu użycia, więc żadnego tłumaczenia nie da się przeoczyć. */
export const L = (pl: string, en: string) => (lang === 'pl' ? pl : en);
export function setLang(l: Lang) { lang = l; try { localStorage.setItem('nn:lang', l); } catch { /* tryb prywatny */ } document.documentElement.lang = l; }
export function plural(n: number, one: string, few: string, many: string, en1: string, en2: string) {
  if (lang === 'en') return `${n} ${n === 1 ? en1 : en2}`;
  const t = n % 10, h = n % 100;
  return `${n} ${n === 1 ? one : t >= 2 && t <= 4 && (h < 12 || h > 14) ? few : many}`;
}
export const people = (n: number) => plural(n, 'osoba', 'osoby', 'osób', 'person', 'people');
export const groupsN = (n: number) => plural(n, 'grupa', 'grupy', 'grup', 'group', 'groups');

export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  return ({
    OFFLINE: L('Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.', 'Can’t reach the server. Check your connection and try again.'),
    NO_SESSION: L('Nie ma sesji o takim kodzie. Sprawdź kod na ekranie.', 'No session has this code. Check the code on the screen.'),
    SESSION_FULL: L('Limit miejsc w tej sesji jest wyczerpany. Podejdź do organizatora.', 'This session is full. Please talk to the organiser.'),
    SESSION_ENDED: L('Ta sesja już się zakończyła.', 'This session has already ended.'),
    REGISTRATION_CLOSED: L('Zapisy są zamknięte. Podejdź do organizatora.', 'Registration is closed. Please talk to the organiser.'),
    NAME_REQUIRED: L('Wpisz imię lub nazwę.', 'Enter a name.'),
    BAD_EMAIL: L('Ten adres e-mail wygląda na niepełny.', 'This email address looks incomplete.'),
    CONSENT_REQUIRED: L('Zaznacz zgodę, abyśmy mogli do Ciebie napisać.', 'Tick the consent box so we can write to you.'),
    BAD_LOGIN: L('Nieprawidłowy e-mail lub hasło.', 'Wrong email or password.'),
    TOO_MANY: L('Za dużo prób. Odczekaj kilka minut.', 'Too many attempts. Wait a few minutes.'),
    FORBIDDEN: L('To konto nie ma dostępu do tej sesji. Zaloguj się ponownie.', 'This account can’t open this session. Sign in again.'),
    NOT_NOW: L('Stan sesji zdążył się zmienić. Widok jest już odświeżony.', 'The session has moved on. The view is now up to date.'),
    STALE_DRAFT: L('Ktoś z podziału wyszedł lub zrobił przerwę. Sprawdź grupy i opublikuj ponownie.', 'Someone in the draft left or took a break. Check the groups and publish again.'),
    BAD_GROUPS: L('Podział jest pusty.', 'The draft is empty.'),
    BAD_URL: L('Link do polityki prywatności musi zaczynać się od https://', 'The privacy policy link must start with https://'),
    BAD_LOGO: L('Logo musi być obrazem PNG, JPG lub WebP.', 'The logo must be a PNG, JPG or WebP image.'),
    BAD_CONFIRM: L('Nazwa się nie zgadza.', 'The name doesn’t match.'),
    NOT_ENDED: L('Najpierw zakończ sesję.', 'End the session first.'),
  } as Record<string, string>)[code] ?? L('Coś poszło nie tak. Spróbuj ponownie.', 'Something went wrong. Try again.');
}
export const icebreakers = () => [
  L('Nad czym teraz pracujesz i co jest w tym najtrudniejsze?', 'What are you working on now, and what is the hardest part?'),
  L('Kogo chcesz dziś poznać i dlaczego?', 'Who do you want to meet today, and why?'),
  L('W czym możesz komuś pomóc w 15 minut?', 'What could you help someone with in 15 minutes?'),
  L('Jaka decyzja zawodowa najbardziej Ci się opłaciła?', 'Which career decision paid off the most?'),
  L('Z jakiego pomysłu warto było zrezygnować i czego to nauczyło?', 'Which idea did you drop, and what did it teach you?'),
  L('Z jakiego narzędzia korzystasz codziennie i polecasz je innym?', 'Which tool do you use daily and recommend to others?'),
];
export const defaultConsent = () => L(
  'Zgadzam się na otrzymywanie na podany adres e-mail informacji o kolejnych spotkaniach networkingowych. Zgodę mogę wycofać w każdej chwili.',
  'I agree to receive information about future networking events at this email address. I can withdraw my consent at any time.');
