import { useCallback, useEffect, useState } from 'react';
import type { Backend } from './lib/backend';
import type { Config, Mode, SessionRow, Status } from './lib/types';
import { L, defaultConsent, errorText, lang, people, plural } from './lib/i18n';
import { sizePlan } from './lib/grouping';
import { inkOn } from './lib/live';
import { Dialog, Emblem, Err, useAction } from './ui';
import { Loading } from './Participant';
import { EventPage } from './Event';

export const statusName = (s: Status) => ({ lobby: L('Poczekalnia', 'Lobby'), forming: L('Szukanie grup', 'Finding groups'), talk: L('Rozmowy trwają', 'Round running'), between: L('Między rundami', 'Between rounds'), break: L('Przerwa', 'Break'), ended: L('Zakończona', 'Ended') })[s];
export const modes = (): [Mode, string, string][] => [
  ['mixed', L('Mieszany', 'Mixed'), L('Coś wspólnego, coś nowego i bez powtórek', 'Something shared, something new, no repeats')],
  ['thematic', L('Tematyczny', 'By topic'), L('Osoby o podobnych zainteresowaniach', 'People with similar interests')],
  ['random', L('Losowy', 'Random'), L('Różne firmy i środowiska', 'Different companies and backgrounds')],
  ['complementary', L('Komplementarny', 'Complementary'), L('Potrzeby jednych pasują do kompetencji drugich', 'One person’s needs match another’s skills')]];

export function Admin({ be, id }: { be: Backend; id?: string }) {
  const [auth, setAuth] = useState<'?' | 'out' | 'in' | 'none' | 'off'>('?');
  const look = useCallback(async () => {
    setAuth('?');
    try { if (!(await be.signedIn())) return setAuth('out'); setAuth((await be.rpc<boolean>('nn_admin_me')) ? 'in' : 'none'); }
    catch (e) { setAuth((e as { code: string }).code === 'FORBIDDEN' ? 'out' : 'off'); }
  }, [be]);
  useEffect(() => { void look(); }, [look]);
  const out = async () => { await be.signOut(); void look(); };
  if (auth === '?') return <Loading />;
  if (auth === 'off') return <main className="narrow center"><Err>{errorText({ code: 'OFFLINE' })}</Err><button className="btn" onClick={() => void look()}>{L('Spróbuj ponownie', 'Try again')}</button></main>;
  if (auth === 'none') return <main className="narrow center"><h1>{L('To konto nie jest organizatorem', 'This account is not an organiser')}</h1><p>{L('Dodaj je do listy organizatorów w bazie (krok 3 w instrukcji wdrożenia), a potem odśwież stronę.', 'Add it to the organisers list in the database (step 3 of the setup guide), then reload.')}</p><button className="btn ghost" onClick={() => void out()}>{L('Wyloguj', 'Sign out')}</button></main>;
  if (auth === 'out') return <Login be={be} done={look} />;
  return id ? <EventPage key={id} be={be} id={id} /> : <Sessions be={be} out={out} />;
}

function Login({ be, done }: { be: Backend; done: () => void }) {
  const [e, setE] = useState(''), [p, setP] = useState(''), a = useAction();
  return <main className="narrow center"><Emblem className="mid" /><h1>{L('Panel organizatora', 'Organiser panel')}</h1>
    <form className="form" onSubmit={ev => { ev.preventDefault(); void a.run(() => be.signIn(e.trim(), p)).then(ok => { if (ok) done(); }); }}>
      <label>E-mail<input type="email" autoComplete="username" value={e} onChange={x => setE(x.target.value)} required /></label>
      <label>{L('Hasło', 'Password')}<input type="password" autoComplete="current-password" value={p} onChange={x => setP(x.target.value)} required /></label>
      <Err>{a.err}</Err><button className="btn big" disabled={a.busy}>{L('Zaloguj się', 'Sign in')}</button></form></main>;
}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const newConfig = (): Config => ({ name: '', date: today(), description: '', planned_rounds: 4, round_minutes: 10, group_pref: 4, group_min: 4, group_max: 5, mode: 'mixed', max_participants: 40, primary: '#6a35e0', accent: '#ff4f9a', controller: '', consent: defaultConsent(), policy_url: '' });

function Sessions({ be, out }: { be: Backend; out: () => void }) {
  const [rows, setRows] = useState<SessionRow[] | null>(null), [form, setForm] = useState<{ config: Config; logo: string | null } | null>(null), a = useAction();
  useEffect(() => { void a.run(async () => setRows(await be.rpc<SessionRow[]>('nn_admin_sessions'))); }, [be]); // eslint-disable-line
  const copy = (r: SessionRow) => void a.run(async () => setForm({ config: { ...r.config, name: r.config.name, date: today() }, logo: await be.rpc<string | null>('nn_logo', { p_code: r.code }) }));
  const live = rows?.filter(r => r.status !== 'ended') ?? [], past = rows?.filter(r => r.status === 'ended') ?? [];
  const list = (x: SessionRow[]) => <ul className="slist">{x.map(r => <li key={r.id}><i style={{ background: r.config.primary }} /><div><a href={'#/admin/' + r.id}>{r.config.name}</a><p>{[r.config.date, people(r.count), plural(r.rounds, 'runda', 'rundy', 'rund', 'round', 'rounds')].filter(Boolean).join(', ')}</p></div><span className={'st ' + r.status}>{statusName(r.status)}</span><button className="btn ghost sm" onClick={() => copy(r)}>{L('Powiel', 'Duplicate')}</button></li>)}</ul>;
  return <main className="wide">
    <div className="row spread"><h1>{L('Twoje sesje', 'Your sessions')}</h1><div className="row"><button className="btn" onClick={() => setForm({ config: newConfig(), logo: null })}>{L('Nowa sesja', 'New session')}</button><button className="btn ghost" onClick={out}>{L('Wyloguj', 'Sign out')}</button></div></div>
    <Err>{a.err}</Err>
    {rows && !rows.length && <div className="empty"><Emblem className="mid" /><p>{L('Utwórz pierwszą sesję. Dostaniesz link i kod QR dla uczestników.', 'Create your first session. You’ll get a link and a QR code for participants.')}</p></div>}
    {live.length > 0 && list(live)}{past.length > 0 && <><h2>{L('Zakończone', 'Ended')}</h2>{list(past)}</>}
    {form && <Dialog wide title={L('Nowa sesja', 'New session')} onClose={() => setForm(null)}><ConfigForm initial={form.config} logo={form.logo} submit={L('Utwórz sesję', 'Create session')} onSubmit={async (c, logo) => { location.hash = '#/admin/' + await be.rpc<string>('nn_admin_create', { p_config: c, p_logo: logo }); }} /></Dialog>}
  </main>;
}

type Extra = 'up' | 'down' | 'both';
/** Zmniejsza logo w przeglądarce do 360 px, zanim trafi do bazy. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file).catch(() => { throw { code: 'BAD_LOGO' }; });
  for (const size of [360, 240, 160]) {
    const k = Math.min(1, size / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const d = c.toDataURL('image/png'); if (d.length < 190000) return d;
  }
  throw { code: 'BAD_LOGO' };
}

export function ConfigForm({ initial, logo: logo0, submit, onSubmit }: { initial: Config; logo: string | null; submit: string; onSubmit: (c: Config, logo: string | null) => Promise<unknown> }) {
  const [c, set] = useState(initial), [logo, setLogo] = useState(logo0), a = useAction();
  const up = (k: keyof Config, num = false) => (e: { target: { value: string } }) => set({ ...c, [k]: num ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value } as Config);
  const num = (k: keyof Config, label: string, min: number, max: number) => <label>{label}<input type="number" inputMode="numeric" min={min} max={max} required value={c[k]} onChange={up(k, true)} /></label>;
  const extra: Extra = c.group_min < c.group_pref ? (c.group_max > c.group_pref ? 'both' : 'down') : 'up';
  const resize = (p: number, x: Extra) => { const e = p === 2 ? 'up' : x; set({ ...c, group_pref: p, group_min: e === 'up' ? p : p - 1, group_max: e === 'down' ? p : p + 1 }); };
  const partial = !!(c.controller || c.policy_url) && !(c.controller && c.policy_url && c.consent);
  return <form className="form" onSubmit={e => { e.preventDefault(); void a.run(() => onSubmit(c, logo)); }}>
    <div className="two"><label>{L('Nazwa wydarzenia', 'Event name')}<input value={c.name} maxLength={80} required placeholder={L('np. Śniadanie startupowe', 'e.g. Startup breakfast')} onChange={up('name')} /></label><label>{L('Data', 'Date')}<input type="date" value={c.date} onChange={up('date')} /></label></div>
    <label>{L('Opis', 'Description')} <small>{L('opcjonalnie', 'optional')}</small><textarea rows={2} maxLength={400} value={c.description} onChange={up('description')} /></label>
    <div className="three">{num('planned_rounds', L('Liczba rund', 'Rounds'), 1, 20)}{num('round_minutes', L('Minut na rundę', 'Minutes per round'), 1, 120)}{num('max_participants', L('Limit osób', 'Max people'), 2, 150)}</div>
    <fieldset className="sizes"><legend>{L('Wielkość grup', 'Group size')}</legend><div className="two">
      <label>{L('Preferowana', 'Preferred')}<select value={c.group_pref} onChange={e => resize(Number(e.target.value), extra)}>{[2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{people(n)}</option>)}</select></label>
      <label>{L('Dodatkowa, gdy nie dzieli się równo', 'Additional, when numbers don’t divide evenly')}<select value={extra} onChange={e => resize(c.group_pref, e.target.value as Extra)}>
        <option value="up">{people(c.group_pref + 1)}</option>{c.group_pref > 2 && <><option value="down">{people(c.group_pref - 1)}</option><option value="both">{L(`${c.group_pref - 1} lub ${c.group_pref + 1} osób`, `${c.group_pref - 1} or ${c.group_pref + 1} people`)}</option></>}</select></label></div>
      {Number(c.max_participants) > 1 && <p className="fine">{L('Przykład: ', 'Example: ')}{[Number(c.max_participants), Number(c.max_participants) + 1].map(n => `${people(n)} = ${sizePlan(n, c.group_min, c.group_max, c.group_pref).map(([s, k]) => `${k} × ${s}`).join(' + ')}`).join(', ')}</p>}</fieldset>
    <fieldset><legend>{L('Sposób dopasowania', 'Matching mode')}</legend><div className="modes">{modes().map(([k, n, d]) => <label key={k} className={c.mode === k ? 'on' : ''}><input type="radio" name="mode" checked={c.mode === k} onChange={() => set({ ...c, mode: k })} /><b>{n}</b><small>{d}</small></label>)}</div></fieldset>
    <div className="four"><label>{L('Kolor główny', 'Main colour')}<input type="color" value={c.primary} onChange={up('primary')} /></label><label>{L('Akcent', 'Accent')}<input type="color" value={c.accent} onChange={up('accent')} /></label>
      <label className="span2">Logo <small>{L('opcjonalnie', 'optional')}</small><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.target.files?.[0]; if (f) void a.run(async () => setLogo(await shrink(f))); }} /></label></div>
    {logo && <div className="row"><img className="logo" src={logo} alt="" /><button type="button" className="link" onClick={() => setLogo(null)}>{L('Usuń logo', 'Remove logo')}</button></div>}
    <p className="swatch" style={{ background: c.primary, color: inkOn(c.primary) }}>{c.name || L('Podgląd koloru', 'Colour preview')}</p>
    <details open={partial}><summary>{L('Zapisy na kolejne spotkania i RODO', 'Newsletter sign-up and GDPR')}</summary>
      <p className="fine">{L('Formularz e-mail pojawi się po zakończeniu sesji dopiero, gdy wszystkie trzy pola będą wypełnione.', 'The email form appears after the session only when all three fields are filled in.')}</p>
      <label>{L('Administrator danych (nazwa i kontakt)', 'Data controller (name and contact)')}<input value={c.controller} maxLength={300} onChange={up('controller')} /></label>
      <label>{L('Link do polityki prywatności', 'Privacy policy link')}<input type="url" placeholder="https://" value={c.policy_url} maxLength={300} onChange={up('policy_url')} /></label>
      <label>{L('Treść zgody', 'Consent wording')}<textarea rows={3} maxLength={600} value={c.consent} onChange={up('consent')} lang={lang} /></label></details>
    <Err>{a.err}</Err><button className="btn big" disabled={a.busy}>{a.busy ? L('Zapisuję…', 'Saving…') : submit}</button></form>;
}
