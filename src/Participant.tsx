import { useCallback, useEffect, useState } from 'react';
import type { Backend } from './lib/backend';
import type { SessionInfo, SyncState } from './lib/types';
import { ANIMALS, animal, pad } from './lib/animals';
import { L, errorText, lang, people } from './lib/i18n';
import { interestLabel, shared } from './lib/interests';
import { buzz, clock, newToken, store, themeVars, useCountdown, useLive, useWakeLock } from './lib/live';
import { Chips, Confirm, Dialog, Emblem, Err, Logo, ProfileForm, emptyProfile, useAction } from './ui';

const tokenKey = (code: string) => 'nn:t:' + code;

/** Wejście z linku lub QR. Token powstaje w telefonie przed rejestracją, więc ponowienie po zerwanej sieci nie tworzy drugiej osoby. */
export function JoinPage({ be, code }: { be: Backend; code: string }) {
  const [token, setToken] = useState(() => store.get(tokenKey(code)));
  const [info, setInfo] = useState<SessionInfo | null>(null), [err, setErr] = useState<unknown>(null), [removed, setRemoved] = useState(false);
  const used = useUsed(be, code);
  const load = useCallback(() => { setErr(null); be.rpc<SessionInfo>('nn_info', { p_code: code }).then(setInfo, setErr); }, [be, code]);
  useEffect(() => { if (!token) load(); }, [token, load]);
  const gone = useCallback(() => { store.del(tokenKey(code)); setToken(null); setRemoved(true); }, [code]);
  if (token) return <Participant be={be} token={token} onGone={gone} />;
  if (err) return <main className="narrow center"><Emblem className="mid" /><Err>{errorText(err)}</Err><div className="row mid"><button className="btn" onClick={load}>{L('Spróbuj ponownie', 'Try again')}</button><a className="btn ghost" href="#/">{L('Wpisz inny kod', 'Enter another code')}</a></div></main>;
  if (!info) return <Loading />;
  const closed = info.status === 'ended' ? 'SESSION_ENDED' : !info.registration_open ? 'REGISTRATION_CLOSED' : info.count >= info.max ? 'SESSION_FULL' : '';
  return (
    <div style={themeVars(info)}>
      <header className="hero"><Logo be={be} code={code} rev={info.logo_rev} /><h1>{info.name}</h1>{info.description && <p>{info.description}</p>}</header>
      <main className="narrow">
        {removed && <p className="note">{L('Ten telefon nie jest już przypisany do uczestnika. Możesz dołączyć ponownie.', 'This phone is no longer linked to a participant. You can join again.')}</p>}
        {closed ? <><Err>{errorText({ code: closed })}</Err><button className="btn ghost" onClick={load}>{L('Sprawdź ponownie', 'Check again')}</button></> :
          <ProfileForm used={used} initial={emptyProfile} submit={L('Dołączam', 'Join')} onSubmit={async p => {
            const pend = 'nn:p:' + code, t = store.get(pend) ?? newToken(); store.set(pend, t);
            await be.rpc('nn_join', { p_code: code, p_token: t, p_profile: p });
            store.set(tokenKey(code), t); store.del(pend); setToken(t);
          }}>
            <p className="fine">{L('Twoje dane zobaczą organizator i osoby z Twoich grup.', 'The organiser and people in your groups will see these details.')} {L('Własne zainteresowania podpowiadamy też innym, bez Twojego imienia.', 'Interests you type in are also suggested to others, without your name.')}{info.controller && ' ' + L('Administrator danych: ', 'Data controller: ') + info.controller + '.'} {info.policy_url && <a href={info.policy_url} target="_blank" rel="noreferrer">{L('Polityka prywatności', 'Privacy policy')}</a>}</p>
          </ProfileForm>}
      </main>
    </div>);
}
/** Własne wpisy innych uczestników (bez nazwisk), żeby dwie osoby nie wpisały tego samego na dwa sposoby. */
function useUsed(be: Backend, code?: string) {
  const [used, set] = useState<string[]>([]);
  useEffect(() => { if (code) be.rpc<string[]>('nn_topics', { p_code: code }).then(set, () => {}); }, [be, code]);
  return used;
}
export const Loading = () => <main className="narrow center"><Emblem spin className="mid" /><p>{L('Łączę…', 'Connecting…')}</p></main>;

export function Participant({ be, token, onGone }: { be: Backend; token: string; onGone: () => void }) {
  const { state: s, error, refresh, offset } = useLive<SyncState>(be, 'nn_sync', { p_token: token }, { every: 6500, spread: 500 });
  const left = useCountdown(s?.session, offset, refresh);
  const gid = s?.group?.id ?? null, status = s?.session.status;
  const [mixing, setMixing] = useState(false), [poster, setPoster] = useState(false), [edit, setEdit] = useState(false), [leave, setLeave] = useState(false);
  const a = useAction(), used = useUsed(be, edit ? s?.session.code : undefined);
  const act = (name: string, args: object) => a.run(async () => { await be.rpc(name, { p_token: token, ...args }); await refresh(); });
  useWakeLock(status !== 'ended' && s?.me.state === 'active');
  useEffect(() => { if ((error as { code?: string })?.code === 'NO_PARTICIPANT') onGone(); }, [error, onGone]);
  // miksowanie i wibracja raz na przydział, nie po każdym odświeżeniu strony
  useEffect(() => {
    if (!gid || status !== 'forming') { setMixing(false); return; }
    const k = 'nn:seen:' + token.slice(0, 8); if (store.get(k) === gid) return;
    store.set(k, gid); setMixing(true);
    const t = setTimeout(() => { setMixing(false); buzz([250, 120, 250]); }, 1800); return () => clearTimeout(t);
  }, [gid, status, token]);
  useEffect(() => { if (status === 'between') buzz([150, 100, 150, 100, 400]); setPoster(false); setEdit(false); }, [status]);
  if (!s) return error ? <main className="narrow center"><Emblem className="mid" /><Err>{errorText(error)}</Err><p>{L('Łączę ponownie…', 'Reconnecting…')}</p></main> : <Loading />;

  const { session, me, group } = s;
  const offline = error ? <div className="offline" role="status">{L('Brak połączenia. Twoje miejsce jest zapisane, łączę ponownie…', 'No connection. Your place is saved, reconnecting…')}</div> : null;
  const message = session.message ? <p className="msg" role="status">{session.message}</p> : null;

  if (me.state !== 'active' && status !== 'ended') return (
    <div className="stage lobbyv" style={themeVars(session)}>{offline}<div className="lobbyin"><Emblem className="mid" />
      <h1>{me.state === 'break' ? L('Masz przerwę', 'You’re on a break') : L('Nie bierzesz już udziału', 'You’ve left the session')}</h1>
      <p>{L('Pomijamy Cię w kolejnych podziałach. Możesz wrócić w każdej chwili.', 'We’ll skip you in the next groups. You can come back any time.')}</p>{message}<Err>{a.err}</Err>
      <button className="btn big" disabled={a.busy} onClick={() => act('nn_set_state', { p_state: 'active' })}>{L('Wracam do rozmów', 'I’m back')}</button></div></div>);

  if (group && status === 'forming') return mixing ? <Mixing /> : (
    <Poster no={group.no} idx={group.animal}>{offline}
      <p className="find">{L('Pokaż ekran i znajdź pozostałych członków swojej grupy', 'Hold up your screen and find the rest of your group')}</p>
      <button className={'btn big poster-btn ' + (group.ready ? 'done' : '')} disabled={a.busy} onClick={() => act('nn_ready', { p_ready: !group.ready })}>
        {group.ready ? L('Gotowe! Czekamy na start', 'Ready! Waiting for the start') : L('Moja grupa jest gotowa', 'My group is ready')} <span>{group.ready_count}/{group.size}</span></button>
      {(session.message || a.err) && <p className="posternote" role="status">{a.err || session.message}</p>}
    </Poster>);

  if (group && status === 'talk') {
    const an = animal(group.animal), others = group.members.filter(m => m.id !== me.id);
    const mineShared = [...new Set(others.flatMap(o => shared(me.interests, o.interests)))];
    if (poster) return <Poster no={group.no} idx={group.animal}><button className="btn big poster-btn" onClick={() => setPoster(false)}>{L('Wróć do rozmowy', 'Back to the conversation')} <span>{clock(left)}</span></button></Poster>;
    return (
      <div className="stage scroll talkv" style={{ '--g': an.color } as React.CSSProperties}>{offline}
        <button className="ghead" onClick={() => setPoster(true)}><b><i>{an.icon}</i> {an[lang]}</b><span>{L('Runda', 'Round')} {session.round_no}, {L('grupa', 'group')} {pad(group.no)}</span><small>{L('Dotknij, aby pokazać planszę', 'Tap to show the big sign')}</small></button>
        <div className={'timer' + (left <= 60 ? ' last' : '')} role="timer">{clock(left)}{!session.ends_at && <small>{L('Pauza', 'Paused')}</small>}</div>
        {message}
        {group.question && <div className="question"><small>{L('Pytanie na start', 'To get you started')}</small><p>{group.question}</p></div>}
        {mineShared.length > 0 && <div className="common"><h2>{L('Łączy Was', 'You have in common')}</h2><Chips items={mineShared} hot={mineShared} /></div>}
        <ul className="mates">{others.map(m => <li key={m.id}><h3>{m.first_name} {m.last_name}</h3>{m.company && <p>{m.company}</p>}<Chips items={m.interests} hot={shared(m.interests, me.interests)} />{m.wants && <p className="wants">{L('Chce poznać: ', 'Wants to meet: ')}{m.wants}</p>}</li>)}</ul>
      </div>);
  }

  if (status === 'ended') return <Summary be={be} token={token} s={s} refresh={refresh} offline={offline} />;

  const canEdit = status === 'lobby' || status === 'between' || status === 'break';
  const [title, text] = status === 'lobby' ? [L(`Cześć, ${me.first_name}!`, `Hi ${me.first_name}!`), L('Za chwilę poznasz osoby, z którymi możesz mieć wiele wspólnego. Czekamy na pozostałych uczestników.', 'You’re about to meet people you may have a lot in common with. We’re waiting for the others.')]
    : status === 'break' ? [L('Przerwa', 'Break'), L('Organizator zaraz wróci z kolejną rundą.', 'The organiser will be back with the next round.')]
    : status === 'between' ? [L('Koniec rundy!', 'Round over!'), L('Dokończ myśl i podziękuj za rozmowę. Czekamy na kolejny podział.', 'Finish your thought and say thanks. The next groups are on their way.')]
    : [L(`Cześć, ${me.first_name}!`, `Hi ${me.first_name}!`), L('Runda już trwa. Organizator zaraz dołączy Cię do grupy albo zaczniesz od następnej rundy.', 'A round is in progress. The organiser will add you to a group soon, or you’ll start in the next round.')];
  const frac = Math.min(1, session.count / Math.max(1, session.max)), C = 2 * Math.PI * 70;
  return (
    <div className="stage scroll lobbyv" style={themeVars(session)}>{offline}<div className="lobbyin">
      <Logo be={be} code={session.code} rev={session.logo_rev} /><p className="evname">{session.name}</p>
      <div className="ring"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="70" /><circle cx="80" cy="80" r="70" className="arc" strokeDasharray={`${C * frac} ${C}`} /></svg><Emblem spin /></div>
      <h1>{title}</h1><p>{text}</p>
      <p className="count">{session.count}/{session.max}<small>{L('uczestników w sesji', 'participants here')}</small></p>{message}
      <section className="mecard"><h2>{me.first_name} {me.last_name}</h2>{me.company && <p>{me.company}</p>}<Chips items={me.interests} />{me.wants && <p className="wants">{L('Chcę poznać: ', 'I want to meet: ')}{me.wants}</p>}
        <div className="row mid">{canEdit && <button className="btn ghost" onClick={() => setEdit(true)}>{L('Edytuj', 'Edit')}</button>}<button className="btn ghost" disabled={a.busy} onClick={() => act('nn_set_state', { p_state: 'break' })}>{L('Robię przerwę', 'Take a break')}</button><button className="link" onClick={() => setLeave(true)}>{L('Wychodzę', 'Leave')}</button></div></section>
      <Err>{a.err}</Err></div>
      {edit && <Dialog title={L('Twój profil', 'Your profile')} onClose={() => setEdit(false)}><ProfileForm used={used} initial={me} submit={L('Zapisz', 'Save')} onSubmit={async p => { await be.rpc('nn_update_profile', { p_token: token, p_profile: p }); await refresh(); setEdit(false); }} /></Dialog>}
      {leave && <Confirm title={L('Wychodzisz?', 'Leaving?')} text={L('Nie przydzielimy Cię do kolejnych grup. Jeśli zmienisz zdanie, wrócisz jednym przyciskiem.', 'You won’t be placed in more groups. If you change your mind, one tap brings you back.')} yes={L('Wychodzę', 'Leave')} onYes={() => void act('nn_set_state', { p_state: 'left' })} onClose={() => setLeave(false)} />}
    </div>);
}

function Mixing() {
  const [i, set] = useState(() => Math.floor(Math.random() * ANIMALS.length));
  useEffect(() => { const t = setInterval(() => set(x => x + 7), 260); return () => clearInterval(t); }, []);
  return <div className="stage mixing" role="status"><div className="swirl">{[0, 1, 2, 3, 4, 5].map(k => <i key={k} style={{ '--k': k } as React.CSSProperties}>{animal(i + k * 5).icon}</i>)}</div><Emblem spin /><p>{L('Miksujemy grupy…', 'Mixing the groups…')}</p></div>;
}

/** Pełnoekranowa plansza. Grupę rozpoznaje się po ikonie, nazwie i numerze, kolor jest tylko dodatkiem. */
export function Poster({ no, idx, children }: { no: number; idx: number; children?: React.ReactNode }) {
  const an = animal(idx), name = an[lang].toLocaleUpperCase(lang);
  return <div className="stage poster" style={{ '--g': an.color, '--len': Math.max(5, name.length) } as React.CSSProperties}><p className="gno">{L('Grupa', 'Group')} {pad(no)}</p><div className="beast">{an.icon}</div><h1>{name}</h1>{children}</div>;
}

function Summary({ be, token, s, refresh, offline }: { be: Backend; token: string; s: SyncState; refresh: () => Promise<void>; offline: React.ReactNode }) {
  const [rating, setRating] = useState(0), [comment, setComment] = useState(''), [mail, setMail] = useState(''), [ok, setOk] = useState(false), f = useAction(), m = useAction();
  const { session, summary: sum, me } = s, met = sum?.people ?? [];
  return (
    <div className="stage scroll sum" style={themeVars(session)}>{offline}
      <header className="hero"><Emblem /><h1>{met.length ? L(`${me.first_name}, masz za sobą rozmowy z ${met.length} ${met.length === 1 ? 'osobą' : 'osobami'}`, `${me.first_name}, you talked with ${people(met.length)}`) : L('Dziękujemy za spotkanie!', 'Thanks for coming!')}</h1>
        {!!sum?.rounds && <p>{L('Liczba Twoich rund: ', 'Rounds you took part in: ')}{sum.rounds}</p>}</header>
      <main className="narrow">
        {met.length > 0 && <section><h2>{L('Poznane osoby', 'People you met')}</h2><ul className="mates plain">{met.map(p => <li key={p.id}><h3>{p.first_name} {p.last_name}</h3>{p.company && <p>{p.company}</p>}<Chips items={p.interests} hot={shared(p.interests, me.interests)} /></li>)}</ul></section>}
        <section className="panel"><h2>{L('Jak oceniasz networking?', 'How was the networking?')}</h2>
          {me.rated ? <p>{L('Dziękujemy za opinię.', 'Thanks for your feedback.')}</p> : <>
            <div className="rate" role="radiogroup" aria-label={L('Ocena od 1 do 5', 'Rating from 1 to 5')}>{[1, 2, 3, 4, 5].map(n => <button key={n} role="radio" aria-checked={rating === n} onClick={() => setRating(n)}>{n}</button>)}</div>
            <div className="ends"><small>{L('słabo', 'poor')}</small><small>{L('świetnie', 'great')}</small></div>
            <label>{L('Co możemy zrobić lepiej?', 'What could we do better?')} <small>{L('opcjonalnie', 'optional')}</small><textarea rows={3} maxLength={1000} value={comment} onChange={e => setComment(e.target.value)} /></label><Err>{f.err}</Err>
            <button className="btn" disabled={!rating || f.busy} onClick={() => void f.run(async () => { await be.rpc('nn_feedback', { p_token: token, p_rating: rating, p_comment: comment }); await refresh(); })}>{L('Wyślij opinię', 'Send feedback')}</button></>}
        </section>
        {session.controller && session.consent && session.policy_url && <section className="panel"><h2>{L('Chcesz dowiedzieć się o kolejnych spotkaniach?', 'Want to hear about the next events?')}</h2>
          {me.subscribed ? <p>{L('Zapisane. Damy Ci znać o kolejnym spotkaniu.', 'Saved. We’ll let you know about the next event.')}</p> :
            <form className="form" noValidate onSubmit={e => { e.preventDefault(); void m.run(async () => { await be.rpc('nn_subscribe', { p_token: token, p_email: mail, p_consent: ok }); await refresh(); }); }}>
              <p>{L('Jeśli podobał Ci się dzisiejszy networking, zostaw swój adres e-mail. Damy Ci znać, kiedy odbędzie się kolejne spotkanie.', 'If you enjoyed today’s networking, leave your email. We’ll tell you when the next event takes place.')}</p>
              <label>E-mail<input type="email" autoComplete="email" value={mail} onChange={e => setMail(e.target.value)} /></label>
              <label className="check"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} /><span>{session.consent}</span></label>
              <p className="fine">{L('Administrator danych: ', 'Data controller: ')}{session.controller}. <a href={session.policy_url} target="_blank" rel="noreferrer">{L('Polityka prywatności', 'Privacy policy')}</a></p><Err>{m.err}</Err>
              <button className="btn" disabled={m.busy}>{L('Zapisz mnie', 'Sign me up')}</button></form>}
        </section>}
        {me.interests.length > 0 && <p className="fine">{L('Twoje zainteresowania: ', 'Your interests: ')}{me.interests.map(i => interestLabel(i, lang)).join(', ')}</p>}
      </main></div>);
}
