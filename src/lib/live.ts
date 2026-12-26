import { useCallback, useEffect, useRef, useState } from 'react';
import type { Backend } from './backend';

const mem = new Map<string, string>();
/** localStorage z zapasem w pamięci (tryb prywatny, zablokowane ciasteczka). */
export const store = {
  get(k: string) { try { return localStorage.getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } },
  set(k: string, v: string) { mem.set(k, v); try { localStorage.setItem(k, v); } catch { /* zostaje w pamięci */ } },
  del(k: string) { mem.delete(k); try { localStorage.removeItem(k); } catch { /* jw. */ } },
};
export const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');

interface Timed { now: string; session: { id: string } }
/**
 * Stan z serwera na żywo. Realtime przyspiesza odświeżenie, a odpytywanie co `every` ms gwarantuje je także wtedy,
 * gdy sieć blokuje WebSocket. Po błędzie zostaje ostatni znany stan, a próby są ponawiane co 3 s.
 */
export function useLive<T extends Timed>(be: Backend, name: string, args: Record<string, unknown>, o: { every: number; spread?: number; admin?: boolean }) {
  const [state, setState] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const offset = useRef({ value: 0, rtt: Infinity });
  const key = JSON.stringify(args), ctl = useRef<{ soon: (ms?: number) => void; now: () => Promise<void> } | null>(null);
  const { every, spread = 0, admin } = o;

  useEffect(() => {
    let dead = false, busy: Promise<void> | null = null, again = false, timer = 0, due = Infinity;
    const plan = (ms: number) => { const at = Date.now() + ms; if (at >= due) return; clearTimeout(timer); due = at; timer = window.setTimeout(() => { due = Infinity; void run(); }, ms); };
    const run = (): Promise<void> => {
      if (busy) { again = true; return busy; }
      busy = (async () => {
        const t0 = Date.now();
        try {
          const s = await be.rpc<T>(name, JSON.parse(key));
          if (dead) return;
          const rtt = Date.now() - t0;
          if (rtt <= offset.current.rtt * 1.5) offset.current = { value: Date.parse(s.now) - (t0 + rtt / 2), rtt };
          setState(s); setError(null); plan(every * (0.85 + Math.random() * 0.3));
        } catch (e) { if (!dead) { setError(e); plan(3000); } }
      })().finally(() => { busy = null; if (again && !dead) { again = false; void run(); } });
      return busy;
    };
    // przy 100 telefonach żądania rozkładają się na ułamki sekundy zamiast trafić w bazę naraz
    ctl.current = { soon: ms => plan(ms ?? Math.random() * spread), now: run };
    const wake = () => { if (document.visibilityState === 'visible') void run(); };
    document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake); window.addEventListener('pageshow', wake);
    void run();
    return () => { dead = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); window.removeEventListener('pageshow', wake); };
  }, [be, name, key, every, spread]);

  const sid = state?.session.id;
  useEffect(() => sid ? be.subscribe(admin ? ['s:' + sid, 'a:' + sid] : ['s:' + sid], () => ctl.current?.soon()) : undefined, [be, sid, admin]);
  const refresh = useCallback(async () => { await ctl.current?.now(); }, []);
  return { state, error, refresh, offset };
}

/** Pozostałe sekundy według zegara serwera, więc źle ustawiony zegar telefonu niczego nie psuje. */
export function useCountdown(s: { status: string; ends_at: string | null; paused_left: number | null } | undefined, offset: { current: { value: number } }, onZero: () => void) {
  const [, tick] = useState(0), fired = useRef<string | null>(null);
  const running = s?.status === 'talk' && !!s.ends_at;
  useEffect(() => { if (!running) return; const t = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(t); }, [running]);
  const left = !s || s.status !== 'talk' ? 0 : s.ends_at ? Math.max(0, (Date.parse(s.ends_at) - Date.now() - offset.current.value) / 1000) : Number(s.paused_left ?? 0);
  useEffect(() => { if (running && left <= 0 && fired.current !== s!.ends_at) { fired.current = s!.ends_at; setTimeout(onZero, 200 + Math.random() * 500); } });
  return Math.ceil(left);
}
export const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

/** Nie gaś ekranu, jeśli przeglądarka to umie. Blokada znika po schowaniu karty, więc odnawiamy ją po powrocie i po dotknięciu. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null, dead = false;
    const get = async () => {
      if (dead || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try { const l = await navigator.wakeLock.request('screen'); if (dead) void l.release(); else lock = l; } catch { /* np. tryb oszczędzania baterii */ }
    };
    void get(); document.addEventListener('visibilitychange', get); document.addEventListener('pointerdown', get);
    return () => { dead = true; void lock?.release(); document.removeEventListener('visibilitychange', get); document.removeEventListener('pointerdown', get); };
  }, [on]);
}
export const buzz = (p: number[]) => { try { navigator.vibrate?.(p); } catch { /* iPhone nie wspiera wibracji w przeglądarce */ } };

/** Biel albo grafit, zależnie od tego, co czytelniejsze na danym kolorze. */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05) >= 3.6 ? '#ffffff' : '#211c1b';
}
export const themeVars = (s: { primary: string; accent: string }) => ({ '--primary': s.primary, '--on-primary': inkOn(s.primary), '--accent': s.accent, '--on-accent': inkOn(s.accent) }) as React.CSSProperties;
