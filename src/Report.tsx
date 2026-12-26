import type { Backend } from './lib/backend';
import type { AdminState } from './lib/types';
import { meetings } from './lib/grouping';
import { animal, pad } from './lib/animals';
import { L, lang, plural } from './lib/i18n';
import { interestLabel } from './lib/interests';
import { Err, useAction } from './ui';
import { reportNumbers, toCsv } from './lib/report';

function save(name: string, rows: unknown[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows, lang === 'pl' ? ';' : ',')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function Report({ be, s }: { be: Backend; s: AdminState }) {
  const r = reportNumbers(s), a = useAction(), slug = s.session.code, name = new Map(s.participants.map(p => [p.id, p]));
  const full = (id: string) => { const p = name.get(id); return p ? `${p.first_name} ${p.last_name}`.trim() : ''; };
  const label = (i: string) => interestLabel(i, lang);
  const facts: [string, string | number][] = [
    [L('Zarejestrowani', 'Registered'), r.registered], [L('Wzięli udział w rozmowach', 'Took part in rounds'), r.active], [L('Przeprowadzone rundy', 'Rounds held'), r.rounds], [L('Utworzone grupy', 'Groups formed'), r.groups],
    [L('Unikalne połączenia', 'Unique connections'), r.pairs], [L('Średnio poznanych osób na uczestnika', 'People met per participant (average)'), r.avgMet.toLocaleString(lang, { maximumFractionDigits: 1 })], [L('Powtórzone połączenia', 'Repeated connections'), r.repeats], [L('Zapisy na kolejne wydarzenia', 'Sign-ups for future events'), s.subscriptions]];
  const top = r.interests.slice(0, 10), most = top[0]?.[1] ?? 1;
  return <div className="report">
    <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className="cols2">
      <section><h2>{L('Najpopularniejsze zainteresowania', 'Most popular interests')}</h2>{top.length ? <ul className="bars">{top.map(([i, n]) => <li key={i}><span>{label(i)}</span><i style={{ width: `${(n / most) * 100}%` }} /><b>{n}</b></li>)}</ul> : <p>{L('Brak danych.', 'No data yet.')}</p>}</section>
      <section><h2>{L('Ankieta', 'Survey')}</h2>{r.ratings ? <><p><b className="avg">{r.avgRating.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b> / 5, {plural(r.ratings, 'opinia', 'opinie', 'opinii', 'response', 'responses')}</p><ul className="bars">{[5, 4, 3, 2, 1].map(n => <li key={n}><span>{n}</span><i style={{ width: `${(r.dist[n - 1] / r.ratings) * 100}%` }} /><b>{r.dist[n - 1]}</b></li>)}</ul>{s.feedback.filter(f => f.comment).map((f, i) => <blockquote key={i}>{f.comment}</blockquote>)}</> : <p>{L('Opinie pojawią się po zakończeniu sesji.', 'Responses appear once the session has ended.')}</p>}</section>
    </div>
    <h2>{L('Eksport do CSV', 'CSV export')}</h2>
    <div className="row wrap">
      <button className="btn ghost" onClick={() => save(`${slug}-raport.csv`, [...facts, [L('Średnia ocena', 'Average rating'), r.avgRating.toFixed(2)], ...r.interests.map(([i, n]) => [L('Zainteresowanie: ', 'Interest: ') + label(i), n])])}>{L('Raport', 'Report')}</button>
      <button className="btn ghost" onClick={() => save(`${slug}-uczestnicy.csv`, [[L('Imię', 'First name'), L('Nazwisko', 'Last name'), L('Firma', 'Company'), L('Zainteresowania', 'Interests'), L('Chce poznać', 'Wants to meet'), L('Rundy', 'Rounds'), L('Poznane osoby', 'People met')], ...s.participants.map(p => [p.first_name, p.last_name, p.company, p.interests.map(label).join(', '), p.wants, s.rounds.filter(x => x.started_at && x.groups.some(g => g.members.some(m => m.id === p.id))).length, r.metBy.get(p.id) ?? 0])])}>{L('Uczestnicy', 'Participants')}</button>
      <button className="btn ghost" onClick={() => save(`${slug}-grupy.csv`, [[L('Runda', 'Round'), L('Numer grupy', 'Group no.'), L('Grupa', 'Group'), L('Uczestnik', 'Participant')], ...s.rounds.filter(x => x.started_at).flatMap(x => x.groups.flatMap(g => g.members.map(m => [x.no, pad(g.no), animal(g.animal)[lang], full(m.id)])))])}>{L('Grupy i rundy', 'Groups and rounds')}</button>
      <button className="btn ghost" onClick={() => save(`${slug}-polaczenia.csv`, [[L('Osoba A', 'Person A'), L('Osoba B', 'Person B'), L('Liczba rozmów', 'Conversations')], ...pairRows(s).map(([x, y, n]) => [full(x), full(y), n])])}>{L('Połączenia', 'Connections')}</button>
      <button className="btn ghost" onClick={() => save(`${slug}-ankieta.csv`, [[L('Ocena', 'Rating'), L('Komentarz', 'Comment')], ...s.feedback.map(f => [f.rating, f.comment])])}>{L('Ankieta', 'Survey')}</button>
      <button className="btn" disabled={a.busy || !s.subscriptions} onClick={() => void a.run(async () => { const e = await be.rpc<{ email: string; first_name: string; last_name: string; consent_text: string; consent_at: string }[]>('nn_admin_emails', { p_id: s.session.id }); save(`${slug}-emaile-ze-zgoda.csv`, [['E-mail', L('Imię', 'First name'), L('Nazwisko', 'Last name'), L('Data zgody', 'Consent date'), L('Treść zgody', 'Consent wording')], ...e.map(x => [x.email, x.first_name, x.last_name, x.consent_at, x.consent_text])]); })}>{L('Adresy e-mail ze zgodą', 'Emails with consent')} ({s.subscriptions})</button>
    </div><Err>{a.err}</Err></div>;
}
function pairRows(s: AdminState): [string, string, number][] { return [...meetings(s.rounds)].map(([k, n]) => [k.slice(0, 36), k.slice(36), n]); }
