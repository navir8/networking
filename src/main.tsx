import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/rubik';
import './styles.css';
import { supabaseBackend, type Backend } from './lib/backend';
import { L, lang, setLang } from './lib/i18n';
import { store } from './lib/live';
import { Emblem } from './ui';
import { JoinPage, Loading } from './Participant';
const Admin = lazy(() => import('./Admin').then(m => ({ default: m.Admin })));
const Screen = lazy(() => import('./Screen').then(m => ({ default: m.Screen })));
const Demo = lazy(() => import('./Demo').then(m => ({ default: m.Demo })));

let be: Backend | null = null;
async function connect() {
  const c = await fetch('./config.json', { cache: 'no-cache' }).then(r => r.json()) as { supabaseUrl?: string; supabaseKey?: string };
  if (/^sb_secret_|service_role/.test(c.supabaseKey ?? '')) throw new Error('config.json zawiera klucz tajny. Użyj klucza publicznego (publishable / anon).');
  if (c.supabaseUrl && c.supabaseKey) be = await supabaseBackend(c.supabaseUrl, c.supabaseKey);
}

function Home({ ready }: { ready: boolean }) {
  const [code, set] = useState('');
  return <main className="home"><Emblem /><div><h1>{L('Networking z NAvirem', 'Networking with NAvir')}</h1><p>{L('Poznaj innych uczestników spotkania poprzez rozmowy w małych grupach.', 'Meet the other people here through conversations in small groups.')}</p>
    {ready ? <form onSubmit={e => { e.preventDefault(); if (code.trim()) location.hash = '#/j/' + code.trim().toUpperCase(); }}><label htmlFor="code">{L('Kod z ekranu', 'Code from the screen')}</label><div className="row"><input id="code" value={code} onChange={e => set(e.target.value)} maxLength={6} autoCapitalize="characters" autoComplete="off" spellCheck={false} /><button className="btn big">{L('Dołącz', 'Join')}</button></div></form>
      : <p className="note">{L('Aplikacja nie jest jeszcze połączona z bazą. Uzupełnij plik config.json według instrukcji wdrożenia. Demo działa już teraz.', 'The app isn’t connected to a database yet. Fill in config.json as described in the setup guide. The demo already works.')}</p>}
    <p className="row wrap">{ready && <a className="btn light" href="#/admin">{L('Panel organizatora', 'Organiser panel')}</a>}<a className={'btn ' + (ready ? 'light' : 'big')} href="#/demo">{L('Zobacz demo', 'See the demo')}</a></p></div></main>;
}

function App({ start }: { start: string }) {
  const [hash, setHash] = useState(location.hash || start), [, relang] = useState(0);
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [page, a, b] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  // osobisty link „nowy telefon”: zapisz token i od razu usuń go z adresu
  useEffect(() => { if (page === 'r' && a && b) { store.set('nn:t:' + a, b); location.replace('#/j/' + a); } }, [page, a, b]);
  const code = (a ?? '').toUpperCase();
  let view = <Home ready={!!be} />;
  if (page === 'demo') view = <Demo />;
  else if (page === 'r') view = <Loading />;
  else if (be && page === 'j' && code) view = <JoinPage key={code} be={be} code={code} />;
  else if (be && page === 'screen' && code) view = <Screen be={be} code={code} />;
  else if (be && page === 'admin') view = <Admin be={be} id={a} />;
  return <><div className={'lang' + (page === 'screen' ? ' mid' : '')} role="group" aria-label={L('Język', 'Language')}>{(['pl', 'en'] as const).map(l => <button key={l} aria-pressed={lang === l} onClick={() => { setLang(l); relang(x => x + 1); }}>{l.toUpperCase()}</button>)}</div><Suspense fallback={<Loading />}>{view}</Suspense></>;
}

document.documentElement.lang = lang;
const root = createRoot(document.getElementById('root')!);
connect().catch(e => console.error('[config]', e)).finally(() => root.render(<StrictMode><App start={document.documentElement.dataset.start ?? ''} /></StrictMode>));
