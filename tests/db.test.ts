import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { demoPeople } from '../src/lib/demo.ts';
import { reportNumbers, toCsv } from '../src/lib/report.ts';
import type { AdminState, SyncState } from '../src/lib/types.ts';

const db = new PGlite(), A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', X = '00000000-0000-4000-8000-00000000000c';
const cfg = { name: 'Test', planned_rounds: 3, round_minutes: 10, group_min: 3, group_max: 4, mode: 'mixed', max_participants: 8, controller: 'Fundacja', consent: 'Zgoda', policy_url: 'https://example.org/p' };
/** Wywołanie w roli takiej jak w Supabase: null = anonimowa przeglądarka. */
async function as<T = any>(uid: string | null, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await db.query(`select set_config('request.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${uid ? 'authenticated' : 'anon'}`);
  const k = Object.keys(args);
  try { return (await db.query<{ r: T }>(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) r`, k.map(x => args[x]))).rows[0].r; } finally { await db.exec('reset role'); }
}
const tok = (i: number) => String(i).padStart(40, 't');
const code = async (id: string) => (await as<AdminState>(A, 'nn_admin_state', { p_id: id })).session.code;
const state = (id: string) => as<AdminState>(A, 'nn_admin_state', { p_id: id });
const act = (id: string, a: string, arg = {}) => as(A, 'nn_admin_action', { p_id: id, p_action: a, p_arg: arg });
let n = 0;
async function session(people: number, over = {}) {
  const id = await as<string>(A, 'nn_admin_create', { p_config: { ...cfg, ...over }, p_logo: null }), c = await code(id), t: string[] = [], ids: string[] = [];
  for (let i = 0; i < people; i++) { t.push(tok(++n)); ids.push(await as(null, 'nn_join', { p_code: c, p_token: t[i], p_profile: { first_name: 'Osoba ' + i, interests: ['ai'] } })); }
  return { id, c, t, ids };
}
const publish = (id: string, ...g: string[][]) => as(A, 'nn_admin_publish', { p_id: id, p_groups: g.map((members, animal) => ({ animal, members })), p_question: 'Pytanie?' });
const sync = (t: string) => as<SyncState>(null, 'nn_sync', { p_token: t });

beforeAll(async () => {
  const sql = readFileSync('supabase/schema.sql', 'utf8');
  await db.exec(readFileSync('supabase/shim.sql', 'utf8')); await db.exec(sql); await db.exec(sql); // drugi raz: skrypt ma być powtarzalny
  await db.exec(`insert into nn.organizers values ('${A}'), ('${B}')`);
});

describe('uprawnienia', () => {
  it('tabele są niedostępne dla przeglądarki, także dla zalogowanego organizatora', async () => {
    for (const role of ['anon', 'authenticated']) for (const t of ['participants', 'subscriptions', 'sessions', 'organizers']) {
      await db.exec(`set role ${role}`); await expect(db.query(`select * from nn.${t}`)).rejects.toThrow(/permission denied/); await db.exec('reset role');
    }
  });
  it('każda funkcja administratora odmawia anonimowi, zwykłemu kontu i obcemu organizatorowi', async () => {
    const { id, ids } = await session(2);
    const calls: [string, object][] = [['nn_admin_state', {}], ['nn_admin_update', { p_config: cfg, p_logo: null }], ['nn_admin_draft', { p_draft: [] }], ['nn_admin_publish', { p_groups: [{ animal: 0, members: ids }], p_question: null }], ['nn_admin_action', { p_action: 'end', p_arg: {} }],
      ['nn_admin_assign', { p_people: ids, p_group: null, p_new_animal: 1 }], ['nn_admin_save_person', { p_person: ids[0], p_profile: { first_name: 'X' }, p_state: null }], ['nn_admin_delete_person', { p_person: ids[0] }], ['nn_admin_relink', { p_person: ids[0], p_token: tok(9999) }],
      ['nn_admin_demo', { p_people: [] }], ['nn_admin_demo_ready', {}], ['nn_admin_emails', {}], ['nn_admin_delete', { p_confirm: 'Test' }]];
    const all = await db.query<{ proname: string }>(`select proname from pg_proc where proname like 'nn\\_admin\\_%'`);
    expect(new Set([...calls.map(c => c[0]), 'nn_admin_me', 'nn_admin_sessions', 'nn_admin_create'])).toEqual(new Set(all.rows.map(r => r.proname)));
    for (const [f, a] of calls) {
      await expect(as(null, f, { p_id: id, ...a }), f).rejects.toThrow(/permission denied/);
      for (const u of [X, B]) await expect(as(u, f, { p_id: id, ...a }), f).rejects.toThrow('FORBIDDEN');
    }
    await expect(as(X, 'nn_admin_create', { p_config: cfg, p_logo: null })).rejects.toThrow('FORBIDDEN');
    await expect(as(X, 'nn_admin_sessions')).rejects.toThrow('FORBIDDEN');
    expect((await as<any[]>(B, 'nn_admin_sessions')).length).toBe(0);
  });
  it('sesje są odseparowane: organizator nie wstawi osoby z innej sesji', async () => {
    const a = await session(3), b = await session(3);
    await expect(publish(a.id, [...a.ids, b.ids[0]])).rejects.toThrow('STALE_DRAFT');
    await publish(a.id, a.ids); await expect(as(A, 'nn_admin_assign', { p_id: a.id, p_people: [b.ids[0]], p_group: null, p_new_animal: 5 })).rejects.toThrow('FORBIDDEN');
  });
  it('e-maile nie wyciekają do uczestników ani na ekran, a token jest w bazie tylko jako skrót', async () => {
    const s = await session(3); await publish(s.id, s.ids); await act(s.id, 'start'); await act(s.id, 'end');
    await as(null, 'nn_subscribe', { p_token: s.t[0], p_email: 'Sekret@Example.org', p_consent: true });
    for (const x of [await sync(s.t[1]), await as(null, 'nn_screen', { p_code: s.c }), await as(null, 'nn_info', { p_code: s.c }), await state(s.id)]) { expect(JSON.stringify(x)).not.toMatch(/sekret/i); expect(JSON.stringify(x)).not.toContain(s.t[0]); }
    expect(JSON.stringify(await as(null, 'nn_screen', { p_code: s.c }))).not.toContain('Osoba');
    expect(JSON.stringify((await db.query('select * from nn.participants')).rows)).not.toContain(s.t[0]);
    expect((await as<any[]>(A, 'nn_admin_emails', { p_id: s.id }))[0]).toMatchObject({ email: 'sekret@example.org', consent_text: 'Zgoda | Fundacja | https://example.org/p' });
  });
});

describe('rejestracja', () => {
  it('ten sam telefon nie zarejestruje się dwa razy, limit miejsc działa', async () => {
    const s = await session(8);
    expect(await as(null, 'nn_join', { p_code: s.c, p_token: s.t[0], p_profile: { first_name: 'Inny' } })).toBe(s.ids[0]);
    await expect(as(null, 'nn_join', { p_code: s.c, p_token: tok(++n), p_profile: { first_name: 'Dziewiąty' } })).rejects.toThrow('SESSION_FULL');
    expect((await state(s.id)).participants.length).toBe(8);
  });
  it('czyści dane: najwyżej trzy zainteresowania, bez duplikatów, imię wymagane', async () => {
    const s = await session(0);
    await expect(as(null, 'nn_join', { p_code: s.c, p_token: tok(++n), p_profile: { first_name: '  ' } })).rejects.toThrow('NAME_REQUIRED');
    const t = tok(++n); await as(null, 'nn_join', { p_code: s.c.toLowerCase(), p_token: t, p_profile: { first_name: ' Ala ', interests: ['ai', 'AI', '', 'hr', 'it', 'sales'] } });
    expect((await sync(t)).me).toMatchObject({ first_name: 'Ala', interests: ['ai', 'hr', 'it'] });
  });
  it('podpowiedzi zawierają teksty zainteresowań z tej sesji, bez osób', async () => {
    const s = await session(2), other = await session(0); await as(null, 'nn_join', { p_code: s.c, p_token: tok(++n), p_profile: { first_name: 'Tajna', interests: ['Regaty'] } });
    expect(await as(null, 'nn_topics', { p_code: s.c })).toEqual(['ai', 'Regaty']); expect(await as(null, 'nn_topics', { p_code: other.c })).toEqual([]);
  });
  it('odrzuca niebezpieczny link i logo', async () => {
    await expect(as(A, 'nn_admin_create', { p_config: { ...cfg, policy_url: 'javascript:alert(1)' }, p_logo: null })).rejects.toThrow('BAD_URL');
    await expect(as(A, 'nn_admin_create', { p_config: cfg, p_logo: 'data:image/svg+xml;base64,AAAA' })).rejects.toThrow('BAD_LOGO');
  });
});

describe('przebieg rundy', () => {
  it('imiona i zegar pojawiają się dopiero po starcie', async () => {
    const s = await session(4); await publish(s.id, s.ids);
    let x = await sync(s.t[0]); expect(x.session.status).toBe('forming'); expect(x.group).toMatchObject({ no: 1, size: 4, members: [], ready_count: 0 }); expect(x.session.ends_at).toBeNull();
    await as(null, 'nn_ready', { p_token: s.t[1], p_ready: true }); expect((await sync(s.t[0])).group).toMatchObject({ ready_count: 1, ready: false });
    await act(s.id, 'start'); x = await sync(s.t[0]); expect(x.group!.members.length).toBe(4); expect(x.group!.question).toBe('Pytanie?');
    expect((Date.parse(x.session.ends_at!) - Date.parse(x.now)) / 1000).toBeGreaterThan(595);
  });
  it('pauza zatrzymuje czas, korekta działa, a po czasie runda kończy się sama', async () => {
    const s = await session(3); await publish(s.id, s.ids); await act(s.id, 'start'); await act(s.id, 'pause');
    let x = await sync(s.t[0]); expect(x.session.ends_at).toBeNull(); expect(Number(x.session.paused_left)).toBeGreaterThan(595);
    await act(s.id, 'adjust', { seconds: 60 }); expect(Number((await sync(s.t[0])).session.paused_left)).toBeGreaterThan(655);
    await act(s.id, 'resume'); await db.query('update nn.sessions set ends_at = now() - interval \'1 second\' where id = $1', [s.id]);
    x = await sync(s.t[2]); expect(x.session.status).toBe('between'); expect((await state(s.id)).rounds[0].status).toBe('done');
  });
  it('spóźniony: bez grupy, dopóki organizator go nie dosadzi; przerwa i wyjście wykluczają z podziału', async () => {
    const s = await session(6); await publish(s.id, s.ids.slice(0, 3)); await act(s.id, 'start');
    expect((await sync(s.t[4])).group).toBeNull();
    const gid = (await state(s.id)).rounds[0].groups[0].id;
    await as(A, 'nn_admin_assign', { p_id: s.id, p_people: [s.ids[4]], p_group: gid, p_new_animal: null }); expect((await sync(s.t[4])).group!.members.length).toBe(4);
    await act(s.id, 'end_round'); await as(null, 'nn_set_state', { p_token: s.t[0], p_state: 'break' });
    await expect(publish(s.id, s.ids)).rejects.toThrow('STALE_DRAFT'); await publish(s.id, s.ids.slice(1)); expect((await sync(s.t[0])).group).toBeNull();
  });
  it('organizator może cofnąć publikację i wznowić omyłkowo zakończoną sesję', async () => {
    const s = await session(3); await publish(s.id, s.ids); await act(s.id, 'unpublish'); expect((await state(s.id)).session.status).toBe('lobby');
    await act(s.id, 'end'); await act(s.id, 'reopen'); expect((await state(s.id)).session.status).toBe('lobby');
  });
  it('nowy telefon przejmuje uczestnika, stary traci dostęp', async () => {
    const s = await session(2), t = tok(++n); await as(A, 'nn_admin_relink', { p_id: s.id, p_person: s.ids[0], p_token: t });
    expect((await sync(t)).me.id).toBe(s.ids[0]); await expect(sync(s.t[0])).rejects.toThrow('NO_PARTICIPANT');
  });
});

describe('zakończenie', () => {
  it('podsumowanie, ankieta, zgoda i raport liczą się poprawnie', async () => {
    const s = await session(6), [a, b, c, d, e, f] = s.ids;
    await publish(s.id, [a, b, c], [d, e, f]); await act(s.id, 'start'); await act(s.id, 'end_round');
    await publish(s.id, [a, b, d], [c, e, f]); await act(s.id, 'start');
    await expect(as(null, 'nn_feedback', { p_token: s.t[0], p_rating: 5, p_comment: '' })).rejects.toThrow('NOT_NOW');
    await act(s.id, 'end_round'); await publish(s.id, s.ids); await act(s.id, 'end'); // trzecia runda nie wystartowała, więc się nie liczy
    const x = await sync(s.t[0]); expect(x.summary!.rounds).toBe(2); expect(x.summary!.people.map(p => p.id).sort()).toEqual([b, c, d].sort());
    await as(null, 'nn_feedback', { p_token: s.t[0], p_rating: 5, p_comment: 'Super' }); await as(null, 'nn_feedback', { p_token: s.t[1], p_rating: 4, p_comment: '' });
    await expect(as(null, 'nn_subscribe', { p_token: s.t[0], p_email: 'a@b.pl', p_consent: false })).rejects.toThrow('CONSENT_REQUIRED');
    await expect(as(null, 'nn_subscribe', { p_token: s.t[0], p_email: 'zły', p_consent: true })).rejects.toThrow('BAD_EMAIL');
    // pary: r1 6, r2 6, powtórzone ab i ef => 10 unikalnych
    expect(reportNumbers(await state(s.id))).toMatchObject({ registered: 6, active: 6, rounds: 2, groups: 4, pairs: 10, repeats: 2, avgRating: 4.5, ratings: 2 });
    expect(reportNumbers(await state(s.id)).metBy.get(a)).toBe(3);
  });
  it('usunięcie wymaga zakończenia i nazwy, i kasuje wszystko', async () => {
    const s = await session(3); await expect(as(A, 'nn_admin_delete', { p_id: s.id, p_confirm: 'Test' })).rejects.toThrow('NOT_ENDED');
    await act(s.id, 'end'); await expect(as(A, 'nn_admin_delete', { p_id: s.id, p_confirm: 'test?' })).rejects.toThrow('BAD_CONFIRM');
    await as(A, 'nn_admin_delete', { p_id: s.id, p_confirm: 'Test' }); await expect(sync(s.t[0])).rejects.toThrow('NO_PARTICIPANT');
    expect((await db.query('select 1 from nn.participants where session_id = $1', [s.id])).rows.length).toBe(0);
  });
  it('demo dodaje 40 osób i nie przekracza limitu', async () => {
    const s = await session(0, { max_participants: 40 }); await as(A, 'nn_admin_demo', { p_id: s.id, p_people: demoPeople(45) }); expect((await state(s.id)).participants.length).toBe(40);
  });
  it('CSV: separator, cudzysłowy i neutralizacja formuł', () => { expect(toCsv([['=1+1', 'a;b', 'c"d', 5]], ';')).toBe('\ufeff\'=1+1;"a;b";"c""d";5'); });
});
