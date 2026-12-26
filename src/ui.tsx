import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import type { Backend } from './lib/backend';
import type { Profile } from './lib/types';
import { CATEGORIES, canonical, equal, interestLabel, recognised, same } from './lib/interests';
import { plain } from './lib/synonyms';
import { L, errorText, lang } from './lib/i18n';

/** Emblemat: blender, w którym rozmawiają ludzie, a nad nim dymki. */
export function Emblem({ spin = false, className = '' }: { spin?: boolean; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`emblem ${spin ? 'spin' : ''} ${className}`} viewBox="0 0 160 190" aria-hidden="true">
      <defs><clipPath id={id + 'c'}><path d="M37 62h80l-9 72a8 8 0 0 1-8 7H54a8 8 0 0 1-8-7z" /></clipPath></defs>
      {/* białe obrysy: emblemat jest czytelny na bieli, czerwieni i graficie */}
      <g className="b1"><path d="M22 8h42a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10H46L34 54V44H22a10 10 0 0 1-10-10V18A10 10 0 0 1 22 8z" fill="#af1d05" stroke="#fff" strokeWidth="3" /><path d="M26 21h34M26 31h22" stroke="#fff" strokeWidth="5" strokeLinecap="round" /></g>
      <g className="b2"><path d="M96 16h38a9 9 0 0 1 9 9v13a9 9 0 0 1-9 9h-10l-10 9v-9H96a9 9 0 0 1-9-9V25a9 9 0 0 1 9-9z" fill="#211c1b" stroke="#fff" strokeWidth="3" /><g fill="#fff"><circle cx="103" cy="31.500" r="3.500" /><circle cx="115" cy="31.500" r="3.500" /><circle cx="127" cy="31.500" r="3.500" /></g></g>
      <path d="M114 76h14a11 11 0 0 1 11 11v20a11 11 0 0 1-11 11h-18" fill="none" stroke="#fff" strokeWidth="13" /><path d="M114 76h14a11 11 0 0 1 11 11v20a11 11 0 0 1-11 11h-18" fill="none" stroke="#211c1b" strokeWidth="8" />
      <path d="M37 62h80l-9 72a8 8 0 0 1-8 7H54a8 8 0 0 1-8-7z" fill="#e6dfdc" stroke="#fff" strokeWidth="3" />
      <g clipPath={`url(#${id}c)`}><g className="mix">
        <g fill="#8b7f7b"><circle cx="59" cy="93" r="10" /><path d="M41 130c0-14 8-22 18-22s18 8 18 22v14H41z" /></g>
        <g fill="#211c1b"><circle cx="96" cy="93" r="10" /><path d="M78 130c0-14 8-22 18-22s18 8 18 22v14H78z" /></g>
        <g fill="#af1d05" stroke="#e6dfdc" strokeWidth="2.500"><path d="M57 146c0-16 9-26 20.500-26S98 130 98 146z" /><circle cx="77.500" cy="106" r="11" /></g>
      </g></g>
      <rect x="31" y="56" width="92" height="11" rx="5.500" fill="#211c1b" stroke="#fff" strokeWidth="2.500" />
      <path d="M47 145h60l9 30a7 7 0 0 1-7 9H45a7 7 0 0 1-7-9z" fill="#211c1b" stroke="#fff" strokeWidth="3" /><circle cx="77" cy="165" r="8" fill="#af1d05" stroke="#fff" strokeWidth="2" />
    </svg>);
}

export function QR({ text, className = '' }: { text: string; className?: string }) {
  const [svg, set] = useState('');
  useEffect(() => { void QRCode.toString(text, { type: 'svg', margin: 2, errorCorrectionLevel: 'M', color: { dark: '#211c1b', light: '#ffffff' } }).then(set); }, [text]);
  return <div className={'qr ' + className} role="img" aria-label={L('Kod QR do dołączenia', 'QR code to join')} dangerouslySetInnerHTML={{ __html: svg }} />;
}
export const appUrl = (hash: string) => location.href.split('#')[0] + '#/' + hash;

export function Logo({ be, code, rev }: { be: Backend; code: string; rev: string | null }) {
  const [src, set] = useState<string | null>(null);
  useEffect(() => { if (!rev) { set(null); return; } let ok = true; be.rpc<string | null>('nn_logo', { p_code: code }).then(x => ok && set(x), () => {}); return () => { ok = false; }; }, [be, code, rev]);
  return src ? <img className="logo" src={src} alt="" /> : null;
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : ''} aria-labelledby={id} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current) onClose(); }}>
      <div className="dlg"><header><h2 id={id}>{title}</h2><button className="x" onClick={onClose} aria-label={L('Zamknij', 'Close')}>×</button></header>{children}</div>
    </dialog>);
}
export function Confirm({ title, text, yes, onYes, onClose }: { title: string; text: string; yes: string; onYes: () => void; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose}><p>{text}</p><div className="row end"><button className="btn ghost" onClick={onClose}>{L('Anuluj', 'Cancel')}</button><button className="btn danger" onClick={() => { onClose(); onYes(); }}>{yes}</button></div></Dialog>;
}

/** Uruchamia akcję, blokuje przycisk na czas zapisu i zbiera błąd do pokazania. */
export function useAction() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), lock = useRef(false);
  const run = async (f: () => Promise<unknown>) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setErr('');
    try { await f(); return true; } catch (e) { setErr(errorText(e)); return false; } finally { lock.current = false; setBusy(false); }
  };
  return { busy, err, run, setErr };
}
export const Err = ({ children }: { children: ReactNode }) => children ? <p className="err" role="alert">{children}</p> : null;
export const Chips = ({ items, hot = [] }: { items: string[]; hot?: string[] }) => items.length ? <ul className="chips">{items.map(i => <li key={i} className={hot.some(h => same(h, i)) ? 'hot' : ''}>{interestLabel(i, lang)}</li>)}</ul> : null;

export const emptyProfile: Profile = { first_name: '', last_name: '', company: '', interests: [], wants: '' };
export function ProfileForm({ initial, submit, onSubmit, children, used = [] }: { used?: string[];  initial: Profile; submit: string; onSubmit: (p: Profile) => Promise<unknown>; children?: ReactNode }) {
  const [p, set] = useState<Profile>({ ...initial }), [own, setOwn] = useState(''), a = useAction(), id = useId();
  const up = (k: keyof Profile) => (e: { target: { value: string } }) => set({ ...p, [k]: e.target.value });
  const full = p.interests.length >= 3;
  const toggle = (k: string) => set({ ...p, interests: p.interests.some(x => equal(x, k)) ? p.interests.filter(x => !equal(x, k)) : full ? p.interests : [...p.interests, k] });
  const withOwn = () => { const v = canonical(own); return v && !full && !p.interests.some(x => equal(x, v)) ? [...p.interests, v] : p.interests; };
  const add = () => { set({ ...p, interests: withOwn() }); setOwn(''); };
  const typed = plain(own), seen = recognised(own);
  const ideas = typed.length < 2 ? [] : [...new Set([...Object.keys(CATEGORIES).filter(k => seen.includes(k) || plain(interestLabel(k, lang)).startsWith(typed)), ...used.filter(u => !CATEGORIES[u] && !equal(u, own) && (plain(u).includes(typed) || same(u, own)))])].filter(k => !p.interests.some(x => equal(x, k))).slice(0, 5);
  const custom = p.interests.filter(i => !CATEGORIES[i]);
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); if (!p.first_name.trim()) { a.setErr(L('Wpisz swoje imię.', 'Enter your first name.')); document.getElementById(id + 'f')?.focus(); return; } void a.run(() => onSubmit({ ...p, interests: withOwn() })); }}>
      <div className="two">
        <label>{L('Imię', 'First name')}<input id={id + 'f'} value={p.first_name} onChange={up('first_name')} maxLength={40} autoComplete="given-name" /></label>
        <label>{L('Nazwisko', 'Last name')} <small>{L('opcjonalnie', 'optional')}</small><input value={p.last_name} onChange={up('last_name')} maxLength={60} autoComplete="family-name" /></label>
      </div>
      <label>{L('Firma lub organizacja', 'Company or organisation')} <small>{L('opcjonalnie', 'optional')}</small><input value={p.company} onChange={up('company')} maxLength={80} autoComplete="organization" /></label>
      <fieldset><legend>{L('Co Cię interesuje? Wybierz do trzech', 'What are you into? Pick up to three')} <b className="cnt">{p.interests.length}/3</b></legend>
        <div className="picks">
          {Object.keys(CATEGORIES).map(k => { const on = p.interests.includes(k); return <button type="button" key={k} aria-pressed={on} disabled={full && !on} onClick={() => toggle(k)}>{interestLabel(k, lang)}</button>; })}
          {custom.map(k => <button type="button" key={k} aria-pressed onClick={() => toggle(k)}>{k} ×</button>)}
        </div>
        {!full && <div className="row own"><input aria-label={L('Własne zainteresowanie', 'Your own interest')} placeholder={L('Dopisz własne', 'Add your own')} value={own} maxLength={40} onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && own.trim()) { e.preventDefault(); add(); } }} /><button type="button" className="btn ghost" disabled={!own.trim()} onClick={add}>{L('Dodaj', 'Add')}</button></div>}
        {!full && ideas.length > 0 && <div className="ideas" aria-live="polite"><small>{L('Może chodzi o:', 'Did you mean:')}</small>{ideas.map(k => <button type="button" key={k} onClick={() => { set({ ...p, interests: [...p.interests, k] }); setOwn(''); }}>{interestLabel(k, lang)}</button>)}</div>}
        {!full && seen.length > 0 && <p className="fine" aria-live="polite">{L('Połączymy Cię też z osobami, które wybrały: ', 'We’ll also match you with people who chose: ')}{seen.map(k => interestLabel(k, lang)).join(', ')}</p>}
      </fieldset>
      <label>{L('Kogo chcesz poznać?', 'Who would you like to meet?')} <small>{L('opcjonalnie', 'optional')}</small><input value={p.wants} onChange={up('wants')} maxLength={140} placeholder={L('np. inwestora, programistkę, partnera do projektu', 'e.g. an investor, a developer, a project partner')} /></label>
      {children}
      <Err>{a.err}</Err>
      <button className="btn big" disabled={a.busy}>{a.busy ? L('Zapisuję…', 'Saving…') : submit}</button>
    </form>);
}
