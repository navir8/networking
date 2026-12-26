import { useEffect, useMemo, useRef, useState } from 'react';
import type { Backend } from './lib/backend';
import type { AdminPerson, AdminState, DraftGroup, Mode, Profile } from './lib/types';
import { MAX_GROUPS, animal, pad } from './lib/animals';
import { assignAnimals, check, fillGroups, makeGroups, meetings } from './lib/grouping';
import { L, errorText, groupsN, icebreakers, lang, people as nPeople } from './lib/i18n';
import { CATEGORIES, interestLabel, same } from './lib/interests';
import { clock, newToken, themeVars, useCountdown, useLive } from './lib/live';
import { demoPeople } from './lib/demo';
import { Chips, Confirm, Dialog, Err, ProfileForm, QR, appUrl, emptyProfile, useAction } from './ui';
import { ConfigForm, modes, statusName } from './Admin';
import { Board, type BoardGroup } from './Board';
import { Report } from './Report';
import { Loading } from './Participant';

type Tab = 'groups' | 'people' | 'settings' | 'report';
const isReady = (g: { members: { ready: boolean }[] }) => g.members.filter(m => m.ready).length * 2 > g.members.length;

export function EventPage({ be, id, embedded }: { be: Backend; id: string; embedded?: boolean }) {
  const { state: s, error, refresh, offset } = useLive<AdminState>(be, 'nn_admin_state', { p_id: id }, { every: 5000, admin: true });
  const left = useCountdown(s?.session, offset, refresh), a = useAction();
  const [tab, setTab] = useState<Tab>('groups'), [invite, setInvite] = useState(false), [ask, setAsk] = useState<{ title: string; text: string; yes: string; go: () => void } | null>(null);
  const [local, setLocal] = useState<DraftGroup[] | null | undefined>(undefined), timer = useRef(0);
  const [question, setQuestion] = useState(''), [msg, setMsg] = useState(''), [rename, setRename] = useState<string | null>(null), [skipOff, setSkipOff] = useState(false), [mode, setMode] = useState<Mode | null>(null);

  const rpc = (name: string, args: object = {}) => a.run(async () => { try { await be.rpc(name, { p_id: id, ...args }); } finally { await refresh(); } });
  const act = (action: string, arg: object = {}) => rpc('nn_admin_action', { p_action: action, p_arg: arg });
  const st = s?.session.status, hasDemo = s?.participants.some(p => p.demo) ?? false;
  useEffect(() => { if (st !== 'forming' || !hasDemo) return; const t = setInterval(() => void be.rpc('nn_admin_demo_ready', { p_id: id }).catch(() => {}), 1500); return () => clearInterval(t); }, [st, hasDemo, be, id]);

  const byId = useMemo(() => new Map((s?.participants ?? []).map(p => [p.id, p])), [s]);
  const met = useMemo(() => meetings(s?.rounds ?? []), [s]);
  if (!s) return error ? <main className="narrow center"><Err>{errorText(error)}</Err><a className="btn ghost" href="#/admin">{L('Twoje sesje', 'Your sessions')}</a></main> : <Loading />;

  const { session: e, config: c } = s, m = mode ?? c.mode;
  const round = s.rounds.find(r => r.status !== 'done'), held = s.rounds.filter(r => r.started_at), prev = s.rounds.at(-1);
  const active = s.participants.filter(p => p.state === 'active'), pool = active.filter(p => !skipOff || p.online);
  const inRound = new Map(round?.groups.flatMap(g => g.members.map(x => [x.id, g] as const)) ?? []);
  // z podziału znikają osoby, które w międzyczasie wyszły lub zrobiły przerwę
  const source = local === undefined ? s.draft : local;
  const draft = source?.map(g => ({ ...g, members: g.members.filter(x => byId.get(x.id)?.state === 'active') })).filter(g => g.members.length) ?? null;
  const saveDraft = (d: DraftGroup[] | null) => { setLocal(d); clearTimeout(timer.current); timer.current = window.setTimeout(() => void be.rpc('nn_admin_draft', { p_id: id, p_draft: d }).catch(() => {}), 400); };
  const opts = { people: pool, met, mode: m, min: c.group_min, max: c.group_max, pref: c.group_pref, previous: prev };
  const mix = () => { if (pool.length < 2) { a.setErr(L('Do podziału potrzeba co najmniej dwóch aktywnych osób.', 'You need at least two active people to form groups.')); return; } saveDraft(makeGroups({ ...opts, draft })); setTab('groups'); };
  const publish = () => void a.run(async () => {
    clearTimeout(timer.current);
    try { await be.rpc('nn_admin_draft', { p_id: id, p_draft: draft }); await be.rpc('nn_admin_publish', { p_id: id, p_groups: draft!.map(g => ({ animal: g.animal, members: g.members.map(x => x.id) })), p_question: question }); setLocal(undefined); }
    finally { await refresh(); }
  });
  const moveDraft = (ids: string[], to: string | null) => {
    const d = (draft ?? []).map(g => ({ ...g, members: [...g.members] })), locked = new Set(d.flatMap(g => g.members.filter(x => x.locked).map(x => x.id)));
    const target = to === 'new' ? { animal: -1, members: [] as DraftGroup['members'] } : to ? d.find(g => String(g.animal) === to) : null;
    if (to === 'new' && d.length >= MAX_GROUPS) return;
    d.forEach(g => { g.members = g.members.filter(x => !ids.includes(x.id)); });
    if (target) { target.members.push(...ids.map(i => (locked.has(i) ? { id: i, locked: true } : { id: i }))); if (to === 'new') { d.push(target); assignAnimals(d, prev); } }
    saveDraft(d.filter(g => g.members.length));
  };
  const lock = (ids: string[], on: boolean, d = draft ?? []) => saveDraft(d.map(g => ({ ...g, members: g.members.map(x => (ids.includes(x.id) ? { id: x.id, ...(on ? { locked: true } : {}) } : x)) })));
  const join = (ids: string[]) => {
    const d = (draft ?? []).map(g => ({ ...g, members: [...g.members] })), home = d.find(g => g.members.some(x => ids.includes(x.id)));
    d.forEach(g => { g.members = g.members.filter(x => !ids.includes(x.id)); });
    if (home) home.members.push(...ids.map(x => ({ id: x, locked: true }))); else { d.push({ animal: -1, members: ids.map(x => ({ id: x, locked: true })) }); assignAnimals(d, prev); }
    saveDraft(d.filter(g => g.members.length));
  };
  const moveLive = (ids: string[], to: string | null) => {
    const used = new Set(round!.groups.map(g => g.animal)), free = Array.from({ length: MAX_GROUPS }, (_, i) => i).find(i => !used.has(i));
    void rpc('nn_admin_assign', { p_people: ids, p_group: to === 'new' ? null : to, p_new_animal: to === 'new' ? free : null });
  };

  const draftBoard: BoardGroup[] = draft?.map((g, i) => ({ key: String(g.animal), animal: g.animal, no: i + 1, members: g.members })) ?? [];
  const liveBoard: BoardGroup[] = round?.groups.map(g => ({ key: g.id, animal: g.animal, no: g.no, members: g.members })) ?? [];
  const wDraft = check(draft ?? [], pool, met, c.group_min, c.group_max), metBefore = round?.started_at ? meetings(held.filter(r => r !== round)) : met;
  const wLive = check(liveBoard.map(g => ({ animal: g.animal, members: g.members })), active, metBefore, c.group_min, c.group_max);
  const readyN = round?.groups.filter(isReady).length ?? 0, enough = held.length >= c.planned_rounds;
  const online = active.filter(p => p.online).length, noGroup = round ? active.filter(p => !inRound.has(p.id)).length : 0;
  const end = () => setAsk({ title: L('Zakończyć networking?', 'End the networking?'), text: L('Uczestnicy zobaczą podsumowanie i ankietę. W razie pomyłki sesję można wznowić.', 'Participants will see their summary and the survey. You can resume the session if this was a mistake.'), yes: L('Zakończ sesję', 'End session'), go: () => void act('end') });
  const stats: [string, string | number][] = [[L('Zarejestrowani', 'Registered'), s.participants.length], [L('Aktywni', 'Active'), online], [L('Oczekują', 'Waiting'), round || st === 'ended' ? 0 : active.length], [L('Bez grupy', 'No group'), noGroup], [L('Grupy', 'Groups'), round?.groups.length ?? 0], [L('Runda', 'Round'), `${round?.no ?? held.length}/${c.planned_rounds}`]];

  const head = { lobby: L('Czekamy na uczestników', 'Waiting for participants'), forming: L('Uczestnicy szukają swoich grup', 'People are finding their groups'), talk: e.ends_at ? L('Trwają rozmowy', 'Conversations are on') : L('Czas zatrzymany', 'Timer paused'), between: enough ? L('Wszystkie zaplanowane rundy za Wami', 'All planned rounds are done') : L('Czas na kolejne grupy', 'Time for the next groups'), break: L('Przerwa', 'Break'), ended: L('Networking zakończony', 'The networking has ended') }[e.status];

  return <div className="event" style={themeVars(e)}>
    <header className="etop"><div>{!embedded && <a href="#/admin" className="back">{L('Sesje', 'Sessions')}</a>}<h1>{e.name}</h1><button className="link rename" onClick={() => setRename(e.name)}>{L('Zmień nazwę', 'Rename')}</button><span className={'st ' + e.status}>{statusName(e.status)}</span></div>
      <div className="row"><button className="btn light" onClick={() => setInvite(true)}>{L('Zaproś', 'Invite')} {e.code}</button>{!embedded && <a className="btn light" href={'#/screen/' + e.code} target="_blank" rel="noreferrer">{L('Ekran na salę', 'Room screen')}</a>}</div></header>
    {!!error && <div className="offline" role="status">{errorText(error)}</div>}

    <section className="cockpit">
      <div className="phase"><h2>{head}</h2>
        {st === 'talk' && <div className={'ctime' + (left <= 60 ? ' last' : '')} role="timer">{clock(left)}</div>}
        {st === 'forming' && <div className="cready"><b>{readyN}/{round?.groups.length}</b> {L('grup gotowych', 'groups ready')}<progress max={round?.groups.length || 1} value={readyN} /></div>}
        <div className="row wrap">
          {(st === 'lobby' || st === 'between' || st === 'break') && <>
            {draft ? <button className="btn big" disabled={a.busy || !draft.length} onClick={publish}>{L('Opublikuj podział', 'Publish groups')}</button> : <button className="btn big" disabled={a.busy} onClick={mix}>{L('Wymieszaj ludzi', 'Mix people')}</button>}
            {st !== 'break' ? <button className="btn ghost" disabled={a.busy} onClick={() => void act('break')}>{L('Zarządź przerwę', 'Call a break')}</button> : <button className="btn ghost" disabled={a.busy} onClick={() => void act('unbreak')}>{L('Koniec przerwy', 'End the break')}</button>}
            {held.length > 0 && <button className={'btn ' + (enough ? '' : 'ghost')} onClick={end}>{L('Zakończ networking', 'End the networking')}</button>}</>}
          {st === 'forming' && <><button className="btn big" disabled={a.busy} onClick={() => void act('start')}>{L('Rozpocznij rundę', 'Start the round')}</button><button className="btn ghost" disabled={a.busy} onClick={() => void act('unpublish')}>{L('Wróć do edycji podziału', 'Back to editing')}</button></>}
          {st === 'talk' && <>{e.ends_at ? <button className="btn" disabled={a.busy} onClick={() => void act('pause')}>{L('Zatrzymaj czas', 'Pause')}</button> : <button className="btn" disabled={a.busy} onClick={() => void act('resume')}>{L('Wznów', 'Resume')}</button>}
            {[-60, 60, 300].map(x => <button key={x} className="btn ghost" disabled={a.busy} onClick={() => void act('adjust', { seconds: x })}>{x > 0 ? '+' : '−'}{Math.abs(x / 60)} min</button>)}
            <button className="btn ghost" disabled={a.busy} onClick={() => setAsk({ title: L('Zakończyć rundę teraz?', 'End the round now?'), text: L('Czas zniknie z ekranów, a uczestnicy będą czekać na kolejny podział.', 'The timer disappears and people wait for the next groups.'), yes: L('Zakończ rundę', 'End round'), go: () => void act('end_round') })}>{L('Zakończ rundę', 'End round')}</button></>}
          {st === 'ended' && <button className="btn ghost" disabled={a.busy} onClick={() => void act('reopen')}>{L('Wznów sesję', 'Resume session')}</button>}
        </div><Err>{a.err}</Err></div>
      <dl className="stats">{stats.map(([k, v]) => <div key={k} className={k === L('Bez grupy', 'No group') && Number(v) > 0 ? 'alert' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {st !== 'ended' && <form className="say" onSubmit={ev => { ev.preventDefault(); void act('message', { text: msg }).then(ok => { if (ok) setMsg(''); }); }}><input aria-label={L('Komunikat do wszystkich', 'Message to everyone')} placeholder={L('Komunikat na wszystkie telefony i ekran', 'Message to all phones and the screen')} maxLength={280} value={msg} onChange={x => setMsg(x.target.value)} /><button className="btn" disabled={!msg.trim() || a.busy}>{L('Wyślij', 'Send')}</button>
        {e.message && <p>{L('Teraz widać: ', 'Now showing: ')}<b>{e.message}</b> <button type="button" className="link" onClick={() => void act('message', { text: '' })}>{L('Zdejmij', 'Remove')}</button></p>}</form>}
    </section>

    <nav className="tabs" role="tablist">{([['groups', L('Grupy', 'Groups')], ['people', `${L('Uczestnicy', 'Participants')} ${s.participants.length}`], ['report', L('Raport', 'Report')], ['settings', L('Ustawienia', 'Settings')]] as [Tab, string][]).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{n}</button>)}</nav>
    <main className="wide">
      {tab === 'groups' && <>
        {round && <section><div className="row spread"><h2>{L('Runda', 'Round')} {round.no}</h2></div>
          <Question value={round.question ?? ''} onSet={t => void act('question', { text: t })} live />
          <Warn w={wLive} by={byId} live /><Board live={st === 'forming'} groups={liveBoard} people={byId} warn={wLive} move={moveLive} /></section>}
        {st !== 'forming' && st !== 'ended' && <section><h2>{L('Podział na rundę', 'Groups for round')} {(prev?.no ?? 0) + 1}</h2>
          <div className="row wrap mixbar"><label className="inl">{L('Tryb', 'Mode')}<select value={m} onChange={x => setMode(x.target.value as Mode)}>{modes().map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={skipOff} onChange={x => setSkipOff(x.target.checked)} /><span>{L('Pomijaj rozłączonych', 'Skip people who are offline')}</span></label>
            <button className="btn" onClick={mix}>{draft ? L('Wymieszaj ponownie', 'Mix again') : L('Wymieszaj ludzi', 'Mix people')}</button>
            {draft && wDraft.unassigned.length > 0 && <button className="btn ghost" onClick={() => saveDraft(fillGroups(draft, wDraft.unassigned.map(i => byId.get(i)!), opts))}>{L('Dosadź osoby bez grupy', 'Place everyone left out')}</button>}
            {draft && <button className="link" onClick={() => saveDraft(null)}>{L('Wyczyść', 'Clear')}</button>}</div>
          {draft ? <><p className="fine">{L('Uczestnicy jeszcze tego nie widzą. Przeciągnij osoby albo je zaznacz, a potem opublikuj podział.', 'Participants can’t see this yet. Drag people or select them, then publish.')}{st === 'talk' && ' ' + L('Publikacja będzie możliwa po zakończeniu rundy.', 'You can publish once the round is over.')}</p><Question value={question} onSet={setQuestion} /><Warn w={wDraft} by={byId} /></> : <p>{L('Aktywnych: ', 'Active: ')}{nPeople(pool.length)}. {L('Wymieszaj ludzi, aby zobaczyć propozycję podziału.', 'Mix people to see suggested groups.')}</p>}
          {draft && <Board groups={draftBoard} people={byId} warn={wDraft} move={moveDraft} lock={lock} join={join} />}</section>}
        {held.length > 0 && <section><h2>{L('Poprzednie rundy', 'Past rounds')}</h2>{held.filter(r => r !== round).reverse().map(r => <details key={r.id}><summary>{L('Runda', 'Round')} {r.no}, {groupsN(r.groups.length)}</summary><ul className="hist">{r.groups.map(g => <li key={g.id}><b>{animal(g.animal).icon} {pad(g.no)} {animal(g.animal)[lang]}</b> {g.members.map(x => byId.get(x.id)?.first_name).filter(Boolean).join(', ')}</li>)}</ul></details>)}</section>}
        {!round && !draft && st === 'lobby' && !s.participants.length && <div className="empty"><QR text={appUrl('j/' + e.code)} /><p>{L('Pokaż ten kod uczestnikom albo otwórz ekran na salę.', 'Show this code to participants, or open the room screen.')}</p></div>}
      </>}
      {tab === 'people' && <People s={s} rpc={rpc} act={act} be={be} status={p => pstatus(p, inRound.has(p.id), !!round)} group={p => { const g = inRound.get(p.id); return g ? `${animal(g.animal).icon} ${pad(g.no)} ${animal(g.animal)[lang]}` : ''; }} ask={setAsk} />}
      {tab === 'report' && <Report be={be} s={s} />}
      {tab === 'settings' && <Settings be={be} s={s} refresh={refresh} end={end} />}
    </main>
    {rename !== null && <Dialog title={L('Nazwa spotkania', 'Event name')} onClose={() => setRename(null)}><form className="form" onSubmit={ev => { ev.preventDefault(); void a.run(async () => { const logo = await be.rpc<string | null>('nn_logo', { p_code: e.code }); await be.rpc('nn_admin_update', { p_id: id, p_config: { ...c, name: rename }, p_logo: logo }); await refresh(); setRename(null); }); }}><label>{L('Nazwa widoczna na telefonach i ekranie', 'Shown on phones and the room screen')}<input autoFocus required maxLength={80} value={rename} onChange={x => setRename(x.target.value)} /></label><Err>{a.err}</Err><button className="btn big" disabled={a.busy || !rename.trim()}>{L('Zapisz nazwę', 'Save name')}</button></form></Dialog>}
    {invite && <Invite code={e.code} onClose={() => setInvite(false)} />}
    {ask && <Confirm title={ask.title} text={ask.text} yes={ask.yes} onYes={ask.go} onClose={() => setAsk(null)} />}
  </div>;
}

type St = 'wait' | 'in' | 'none' | 'break' | 'off' | 'left';
function pstatus(p: AdminPerson, inGroup: boolean, round: boolean): St { return p.state === 'left' ? 'left' : p.state === 'break' ? 'break' : !p.online ? 'off' : inGroup ? 'in' : round ? 'none' : 'wait'; }
const stName = (s: St) => ({ wait: L('Oczekuje', 'Waiting'), in: L('W grupie', 'In a group'), none: L('Bez grupy', 'No group'), break: L('Na przerwie', 'On a break'), off: L('Rozłączony', 'Disconnected'), left: L('Opuścił sesję', 'Left') })[s];

function Warn({ w, by, live }: { w: ReturnType<typeof check>; by: Map<string, AdminPerson>; live?: boolean }) {
  const n = (i: string) => by.get(i)?.first_name ?? '?', out: string[] = [];
  if (w.unassigned.length) out.push(L('Bez grupy: ', 'No group: ') + nPeople(w.unassigned.length) + (live ? L('. Zaznacz je i wybierz grupę.', '. Select them and choose a group.') : '.'));
  if (w.repeats.length) out.push(L('Pary, które już rozmawiały: ', 'Pairs who already met: ') + w.repeats.slice(0, 6).map(r => `${n(r.a)} + ${n(r.b)}`).join(', ') + (w.repeats.length > 6 ? ` (+${w.repeats.length - 6})` : ''));
  if (w.small.length + w.big.length) out.push(L('Grupy poza ustawionym rozmiarem: ', 'Groups outside the set size: ') + [...w.small, ...w.big].map(i => pad(i + 1)).join(', '));
  return out.length ? <ul className="warn">{out.map(x => <li key={x}>{x}</li>)}</ul> : null;
}
function Question({ value, onSet, live }: { value: string; onSet: (t: string) => void; live?: boolean }) {
  const [t, set] = useState(value), id = live ? 'ql' : 'qd'; useEffect(() => set(value), [value]);
  return <div className="qbox"><label htmlFor={id}>{L('Pytanie otwierające rozmowę', 'Conversation starter')} <small>{L('opcjonalnie', 'optional')}</small></label><div className="row"><input id={id} list="nnq" maxLength={300} value={t} placeholder={L('Wybierz z listy lub wpisz własne', 'Pick one or write your own')} onChange={e => { set(e.target.value); if (!live) onSet(e.target.value); }} />{live && t !== value && <button className="btn sm" onClick={() => onSet(t)}>{L('Pokaż', 'Show')}</button>}<button className="btn ghost sm" onClick={() => { const q = icebreakers().filter(x => x !== t), x = q[Math.floor(Math.random() * q.length)]; set(x); onSet(x); }}>{L('Losuj', 'Random')}</button></div><datalist id="nnq">{icebreakers().map(q => <option key={q} value={q} />)}</datalist></div>;
}
function Invite({ code, onClose }: { code: string; onClose: () => void }) {
  const url = appUrl('j/' + code), [ok, set] = useState(false);
  return <Dialog title={L('Zaproś uczestników', 'Invite participants')} onClose={onClose}><div className="invite"><QR text={url} /><p>{L('Kod sesji', 'Session code')}<b>{code}</b></p><input readOnly value={url} onFocus={e => e.target.select()} aria-label="Link" /><button className="btn" onClick={() => void navigator.clipboard.writeText(url).then(() => set(true), () => {})}>{ok ? L('Skopiowano', 'Copied') : L('Kopiuj link', 'Copy link')}</button></div></Dialog>;
}

function People({ s, rpc, act, be, status, group, ask }: { s: AdminState; rpc: (n: string, a?: object) => Promise<boolean>; act: (n: string, a?: object) => Promise<boolean>; be: Backend; status: (p: AdminPerson) => St; group: (p: AdminPerson) => string; ask: (x: { title: string; text: string; yes: string; go: () => void }) => void }) {
  const [q, setQ] = useState(''), [f, setF] = useState(''), [i, setI] = useState(''), [edit, setEdit] = useState<AdminPerson | 'new' | null>(null), [link, setLink] = useState<{ p: AdminPerson; url: string } | null>(null);
  const id = s.session.id, norm = (x: string) => x.toLocaleLowerCase('pl');
  const list = s.participants.filter(p => (!q || norm(`${p.first_name} ${p.last_name} ${p.company}`).includes(norm(q))) && (!f || status(p) === f) && (!i || p.interests.some(x => same(x, i))));
  const custom = [...new Set(s.participants.flatMap(p => p.interests))].filter(x => !CATEGORIES[x]);
  const prof = (p: AdminPerson): Profile => ({ first_name: p.first_name, last_name: p.last_name, company: p.company, interests: p.interests, wants: p.wants });
  return <section>
    <div className="row wrap filters"><input type="search" aria-label={L('Szukaj', 'Search')} placeholder={L('Szukaj osoby lub firmy', 'Search people or companies')} value={q} onChange={e => setQ(e.target.value)} />
      <select aria-label="Status" value={f} onChange={e => setF(e.target.value)}><option value="">{L('Każdy status', 'Any status')}</option>{(['wait', 'in', 'none', 'break', 'off', 'left'] as St[]).map(x => <option key={x} value={x}>{stName(x)}</option>)}</select>
      <select aria-label={L('Zainteresowanie', 'Interest')} value={i} onChange={e => setI(e.target.value)}><option value="">{L('Każde zainteresowanie', 'Any interest')}</option>{[...Object.keys(CATEGORIES), ...custom].map(x => <option key={x} value={x}>{interestLabel(x, lang)}</option>)}</select>
      <button className="btn" onClick={() => setEdit('new')}>{L('Dodaj osobę', 'Add person')}</button>
      <label className="check"><input type="checkbox" checked={s.session.registration_open} onChange={e => void act('registration', { open: e.target.checked })} /><span>{L('Zapisy otwarte', 'Registration open')}</span></label></div>
    {!list.length && <p>{s.participants.length ? L('Nikt nie pasuje do filtrów.', 'Nobody matches these filters.') : L('Nikt jeszcze nie dołączył.', 'Nobody has joined yet.')}</p>}
    <ul className="plist">{list.map(p => { const x = status(p); return <li key={p.id}>
      <div><b>{p.first_name} {p.last_name}</b>{p.company && <span>{p.company}</span>}{p.demo && <em>demo</em>}{p.manual && <em>{L('bez telefonu', 'no phone')}</em>}<Chips items={p.interests} />{p.wants && <small>{L('Chce poznać: ', 'Wants to meet: ')}{p.wants}</small>}</div>
      <div className="pst"><span className={'ps ' + x}>{stName(x)}</span><span>{group(p)}</span></div>
      <div className="row wrap"><button className="btn ghost sm" onClick={() => setEdit(p)}>{L('Edytuj', 'Edit')}</button>
        <button className="btn ghost sm" onClick={() => void rpc('nn_admin_save_person', { p_person: p.id, p_profile: prof(p), p_state: p.state === 'active' ? 'break' : 'active' })}>{p.state === 'active' ? L('Na przerwę', 'Set on break') : L('Przywróć', 'Bring back')}</button>
        <button className="btn ghost sm" onClick={() => ask({ title: L('Nowy link dla tej osoby?', 'New link for this person?'), text: L('Przyda się po zmianie telefonu lub wyczyszczeniu przeglądarki. Poprzedni telefon straci dostęp.', 'Use it after a phone change or a cleared browser. The previous phone loses access.'), yes: L('Utwórz link', 'Create link'), go: () => { const t = newToken(); void rpc('nn_admin_relink', { p_person: p.id, p_token: t }).then(ok => { if (ok) setLink({ p, url: appUrl(`r/${s.session.code}/${t}`) }); }); } })}>{L('Nowy telefon', 'New phone')}</button>
        <button className="link red" onClick={() => ask({ title: L('Usunąć tę osobę?', 'Remove this person?'), text: `${p.first_name} ${p.last_name}: ${L('znikną też jej dane i historia rozmów. Tego nie da się cofnąć.', 'their details and conversation history will be deleted too. This can’t be undone.')}`, yes: L('Usuń', 'Remove'), go: () => void rpc('nn_admin_delete_person', { p_person: p.id }) })}>{L('Usuń', 'Remove')}</button></div></li>; })}</ul>
    {edit && <Dialog title={edit === 'new' ? L('Dodaj osobę', 'Add person') : L('Edytuj dane', 'Edit details')} onClose={() => setEdit(null)}><ProfileForm used={custom} initial={edit === 'new' ? emptyProfile : edit} submit={L('Zapisz', 'Save')} onSubmit={async p => { await be.rpc('nn_admin_save_person', { p_id: id, p_person: edit === 'new' ? null : edit.id, p_profile: p, p_state: null }); setEdit(null); }} /></Dialog>}
    {link && <Dialog title={L('Link dla: ', 'Link for: ') + link.p.first_name} onClose={() => setLink(null)}><div className="invite"><QR text={link.url} /><p>{L('Zeskanuj nowym telefonem. Kod jest osobisty, nie pokazuj go na sali.', 'Scan with the new phone. This code is personal, so don’t show it to the room.')}</p></div></Dialog>}
  </section>;
}

function Settings({ be, s, refresh, end }: { be: Backend; s: AdminState; refresh: () => Promise<void>; end: () => void }) {
  const [logo, setLogo] = useState<string | null | undefined>(s.session.logo_rev ? undefined : null), [saved, setSaved] = useState(false), [typed, setTyped] = useState(''), d = useAction(), demo = useAction();
  const id = s.session.id, free = s.config.max_participants - s.participants.filter(p => p.state !== 'left').length;
  useEffect(() => { if (logo === undefined) be.rpc<string | null>('nn_logo', { p_code: s.session.code }).then(setLogo, () => {}); }, [be, logo, s.session.code]);
  return <div className="settings">{logo === undefined ? <p>{L('Wczytuję…', 'Loading…')}</p> : <ConfigForm initial={s.config} logo={logo} submit={L('Zapisz ustawienia', 'Save settings')} onSubmit={async (c, l) => { await be.rpc('nn_admin_update', { p_id: id, p_config: c, p_logo: l }); await refresh(); setSaved(true); setTimeout(() => setSaved(false), 3000); }} />}
    {saved && <p className="okmsg" role="status">{L('Ustawienia zapisane. Nowy czas zadziała od następnej rundy.', 'Settings saved. A new round length applies from the next round.')}</p>}
    <section className="panel"><h2>{L('Próba przed wydarzeniem', 'Rehearse before the event')}</h2><p>{L('Dodaj fikcyjne osoby, żeby sprawdzić cały przebieg. Rób to w osobnej sesji próbnej.', 'Add fictional people to try the whole flow. Do this in a separate test session.')}</p><button className="btn ghost" disabled={demo.busy || free < 1 || s.session.status === 'ended'} onClick={() => void demo.run(async () => { await be.rpc('nn_admin_demo', { p_id: id, p_people: demoPeople(40) }); await refresh(); })}>{L('Dodaj fikcyjnych uczestników', 'Add fictional participants')} ({Math.min(40, Math.max(0, free))})</button><Err>{demo.err}</Err></section>
    <section className="panel"><h2>{L('Zakończenie i usunięcie', 'Ending and deleting')}</h2>
      {s.session.status !== 'ended' ? <button className="btn danger" onClick={end}>{L('Zakończ sesję', 'End session')}</button> :
        <form className="form" onSubmit={e => { e.preventDefault(); void d.run(async () => { await be.rpc('nn_admin_delete', { p_id: id, p_confirm: typed }); location.hash = '#/admin'; }); }}><p>{L('Usunięcie kasuje uczestników, grupy, opinie i adresy e-mail. Najpierw pobierz raport. Aby potwierdzić, przepisz nazwę: ', 'Deleting removes participants, groups, feedback and emails. Export the report first. To confirm, type the name: ')}<b>{s.config.name}</b></p><input aria-label={L('Nazwa sesji', 'Session name')} value={typed} onChange={e => setTyped(e.target.value)} /><Err>{d.err}</Err><button className="btn danger" disabled={typed.trim() !== s.config.name || d.busy}>{L('Usuń dane sesji na zawsze', 'Delete session data for good')}</button></form>}</section></div>;
}
