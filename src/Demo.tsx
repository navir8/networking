import { useEffect, useState } from 'react';
import { demoBackend, type Backend } from './lib/backend';
import { demoPeople } from './lib/demo';
import type { Config } from './lib/types';
import { L } from './lib/i18n';
import { newToken } from './lib/live';
import { Emblem, Err } from './ui';
import { ConfigForm, newConfig } from './Admin';
import { EventPage } from './Event';
import { Participant, Loading } from './Participant';
import { Screen } from './Screen';

interface D { id: string; code: string; token: string }
let boot: Promise<Backend> | null = null;
const start = () => (boot ??= demoBackend());

/** Organizator ustawia sesję tak samo jak w prawdziwej aplikacji, a demo dokłada 40 fikcyjnych osób i jeden telefon do podglądu. */
async function create(be: Backend, config: Config, logo: string | null): Promise<D> {
  const id = await be.rpc<string>('nn_admin_create', { p_logo: logo, p_config: config }), token = newToken();
  const { session } = await be.rpc<{ session: { code: string } }>('nn_admin_state', { p_id: id });
  await be.rpc('nn_join', { p_code: session.code, p_token: token, p_profile: { first_name: 'Kamil', last_name: '', company: '', interests: ['education', 'fundraising', 'ai'], wants: L('mentorów i założycieli startupów', 'mentors and startup founders') } });
  await be.rpc('nn_admin_demo', { p_id: id, p_people: demoPeople(40) });
  return { id, code: session.code, token };
}

export function Demo() {
  const [be, setBe] = useState<Backend | null>(null), [d, set] = useState<D | null>(null), [err, setErr] = useState(false), [view, setView] = useState<'admin' | 'phone' | 'screen'>('phone');
  useEffect(() => { start().then(setBe, e => { console.error(e); boot = null; setErr(true); }); }, []);
  if (err) return <main className="narrow center"><Err>{L('Demo nie uruchomiło się w tej przeglądarce. Spróbuj w aktualnym Chrome, Edge, Firefox lub Safari.', 'The demo didn’t start in this browser. Try a current Chrome, Edge, Firefox or Safari.')}</Err></main>;
  if (!be) return <Loading />;
  if (!d) return <main className="setup"><header><Emblem /><div><h1>{L('Przygotuj spotkanie', 'Set up your event')}</h1><p>{L('Tak organizator tworzy sesję. Wpisz nazwę, a resztę możesz zostawić. Po utworzeniu dołączy 40 fikcyjnych osób.', 'This is how an organiser creates a session. Enter a name and leave the rest if you like. 40 fictional people will join.')}</p></div></header>
    <ConfigForm initial={{ ...newConfig(), max_participants: 45, controller: L('Przykładowa Fundacja, kontakt@example.org', 'Sample Foundation, contact@example.org'), policy_url: 'https://example.org/privacy' }} logo={null} submit={L('Utwórz sesję', 'Create session')} onSubmit={async (c, logo) => { set(await create(be, c, logo)); scrollTo(0, 0); }} /></main>;
  return <div className={'demo v-' + view}>
    <div className="dadmin"><EventPage be={be} id={d.id} embedded /></div>
    <div className="dside"><div className="seg" role="tablist"><button className="onlysm" role="tab" aria-selected={view === 'admin'} onClick={() => setView('admin')}>{L('Panel', 'Panel')}</button><button role="tab" aria-selected={view === 'phone'} onClick={() => setView('phone')}>{L('Telefon uczestnika', 'Participant’s phone')}</button><button role="tab" aria-selected={view === 'screen'} onClick={() => setView('screen')}>{L('Ekran na sali', 'Room screen')}</button></div>
      <div className={view === 'screen' ? 'dscreen' : 'dphone'}>{view === 'screen' ? <Screen be={be} code={d.code} /> : <Participant be={be} token={d.token} onGone={() => {}} />}</div>
      <p className="fine">{L('Demo działa tylko w tej karcie, z fikcyjnymi osobami. Kod QR z demo nie zadziała na innym telefonie.', 'The demo lives in this tab only, with fictional people. Its QR code won’t work on another phone.')}</p></div></div>;
}
