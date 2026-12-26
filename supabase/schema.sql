-- Networking z NAvirem 2.0: schemat bazy, funkcje i uprawnienia.
-- Wklej całość w Supabase > SQL Editor i uruchom. Skrypt można uruchamiać ponownie.
--
-- Model bezpieczeństwa:
--  * tabele leżą w schemacie "nn", którego API Supabase nie wystawia; dodatkowo mają włączone RLS bez polityk,
--  * przeglądarka może wywołać wyłącznie funkcje public.nn_*,
--  * uczestnik potwierdza tożsamość tajnym tokenem z telefonu (w bazie jest tylko jego skrót SHA-256),
--  * funkcje nn_admin_* sprawdzają konto (auth.uid()), listę organizatorów i własność sesji.

create schema if not exists nn;
revoke all on schema nn from public;

create table if not exists nn.organizers (
  user_id uuid primary key,
  created_at timestamptz not null default now()
);

create table if not exists nn.sessions (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  code text not null unique,
  config jsonb not null,               -- nazwa, data, opis, rundy, tryb, kolory, zgody
  logo text,
  max_participants int not null,
  round_minutes numeric not null,
  registration_open boolean not null default true,
  status text not null default 'lobby' check (status in ('lobby','forming','talk','between','break','ended')),
  ends_at timestamptz,
  paused_left numeric,
  message text,
  message_at timestamptz,
  draft jsonb,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists sessions_owner on nn.sessions(owner);

create table if not exists nn.participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references nn.sessions on delete cascade,
  token_hash text unique,              -- null: osoba dodana ręcznie, bez telefonu
  first_name text not null,
  last_name text not null default '',
  company text not null default '',
  interests text[] not null default '{}',
  wants text not null default '',
  state text not null default 'active' check (state in ('active','break','left')),
  is_demo boolean not null default false,
  last_seen timestamptz,
  joined_at timestamptz not null default now()
);
create index if not exists participants_session on nn.participants(session_id);

create table if not exists nn.rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references nn.sessions on delete cascade,
  no int not null,
  status text not null default 'forming' check (status in ('forming','talk','done')),
  question text,
  started_at timestamptz,
  ended_at timestamptz,
  unique (session_id, no)
);

create table if not exists nn.groups (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references nn.rounds on delete cascade,
  no int not null,
  animal int not null,
  unique (round_id, no),
  unique (round_id, animal)
);

create table if not exists nn.members (
  round_id uuid not null references nn.rounds on delete cascade,
  group_id uuid not null references nn.groups on delete cascade,
  participant_id uuid not null references nn.participants on delete cascade,
  ready boolean not null default false,
  primary key (round_id, participant_id)
);
create index if not exists members_group on nn.members(group_id);
create index if not exists members_participant on nn.members(participant_id);

create table if not exists nn.feedback (
  participant_id uuid primary key references nn.participants on delete cascade,
  session_id uuid not null references nn.sessions on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

-- Adresy e-mail w osobnej tabeli: nie zwraca ich żadna funkcja uczestnika ani ekranu.
create table if not exists nn.subscriptions (
  participant_id uuid primary key references nn.participants on delete cascade,
  session_id uuid not null references nn.sessions on delete cascade,
  email text not null,
  consent_text text not null,          -- dokładna treść, na którą wyrażono zgodę
  consent_at timestamptz not null default now()
);

alter table nn.organizers enable row level security;
alter table nn.sessions enable row level security;
alter table nn.participants enable row level security;
alter table nn.rounds enable row level security;
alter table nn.groups enable row level security;
alter table nn.members enable row level security;
alter table nn.feedback enable row level security;
alter table nn.subscriptions enable row level security;

-- ───────────── funkcje wewnętrzne ─────────────

create or replace function nn.hash(t text) returns text language sql immutable set search_path = '' as
$$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

-- Sygnał „odśwież się”. Nie niesie żadnych danych: klient pobiera stan funkcją, która sprawdza uprawnienia.
create or replace function nn.ping(sid uuid, everyone boolean) returns void language plpgsql set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'ping', (case when everyone then 's:' else 'a:' end) || sid, false);
exception when others then null;  -- bez Realtime aplikacja działa dalej na odpytywaniu
end $$;

-- Runda kończy się po czasie nawet wtedy, gdy organizator zamknął laptopa.
create or replace function nn.tick(sid uuid) returns void language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from nn.sessions where id = sid and status = 'talk' and ends_at <= now()) then return; end if;
  update nn.sessions set status = 'between', ends_at = null where id = sid and status = 'talk' and ends_at <= now();
  if found then
    update nn.rounds set status = 'done', ended_at = now() where session_id = sid and status = 'talk';
    perform nn.ping(sid, true);
  end if;
end $$;

create or replace function nn.clean_profile(p jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare fn text := left(btrim(coalesce(p->>'first_name', '')), 40); ints jsonb;
begin
  if fn = '' then raise exception 'NAME_REQUIRED'; end if;
  select coalesce(jsonb_agg(v order by o), '[]') into ints from (
    select v, o from (
      select distinct on (lower(btrim(x))) left(btrim(x), 40) v, o
      from jsonb_array_elements_text(case when jsonb_typeof(p->'interests') = 'array' then p->'interests' else '[]' end) with ordinality t(x, o)
      where btrim(x) <> '' order by lower(btrim(x)), o) d
    order by o limit 3) q;
  return jsonb_build_object('first_name', fn,
    'last_name', left(btrim(coalesce(p->>'last_name', '')), 60),
    'company', left(btrim(coalesce(p->>'company', '')), 80),
    'wants', left(btrim(coalesce(p->>'wants', '')), 140),
    'interests', ints);
end $$;

create or replace function nn.arr(j jsonb) returns text[] language sql immutable set search_path = '' as
$$ select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(j) x $$;

create or replace function nn.me(p_token text) returns nn.participants language plpgsql set search_path = '' as $$
declare r nn.participants;
begin
  select * into r from nn.participants where token_hash = nn.hash(coalesce(p_token, ''));
  if r.id is null then raise exception 'NO_PARTICIPANT'; end if;
  return r;
end $$;

create or replace function nn.own(sid uuid) returns nn.sessions language plpgsql set search_path = '' as $$
declare s nn.sessions;
begin
  if auth.uid() is null or not exists (select 1 from nn.organizers where user_id = auth.uid()) then raise exception 'FORBIDDEN'; end if;
  select * into s from nn.sessions where id = sid and owner = auth.uid() for update;
  if s.id is null then raise exception 'FORBIDDEN'; end if;
  return s;
end $$;

create or replace function nn.clean_config(c jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare pref int; gmin int; gmax int; url text := btrim(coalesce(c->>'policy_url', ''));
begin
  if btrim(coalesce(c->>'name', '')) = '' then raise exception 'NAME_REQUIRED'; end if;
  -- preferowana wielkość grupy i najwyżej o 1 mniejsza lub większa, gdy liczba osób nie dzieli się równo
  pref := greatest(2, least(8, coalesce((c->>'group_pref')::int, 4)));
  gmin := greatest(2, pref - 1, least(pref, coalesce((c->>'group_min')::int, pref)));
  gmax := least(pref + 1, greatest(pref, coalesce((c->>'group_max')::int, pref + 1)));
  if url <> '' and url !~ '^https?://[^\s"<>]+$' then raise exception 'BAD_URL'; end if;
  return jsonb_build_object(
    'name', left(btrim(c->>'name'), 80),
    'date', left(coalesce(c->>'date', ''), 10),
    'description', left(coalesce(c->>'description', ''), 400),
    'planned_rounds', greatest(1, least(20, coalesce((c->>'planned_rounds')::int, 4))),
    'round_minutes', greatest(1, least(120, coalesce((c->>'round_minutes')::numeric, 10))),
    'group_pref', pref, 'group_min', gmin, 'group_max', gmax,
    'mode', case when c->>'mode' in ('thematic','random','complementary','mixed') then c->>'mode' else 'mixed' end,
    'max_participants', greatest(2, least(150, coalesce((c->>'max_participants')::int, 40))),
    'primary', case when c->>'primary' ~* '^#[0-9a-f]{6}$' then c->>'primary' else '#af1d05' end,
    'accent', case when c->>'accent' ~* '^#[0-9a-f]{6}$' then c->>'accent' else '#211c1b' end,
    'controller', left(btrim(coalesce(c->>'controller', '')), 300),
    'consent', left(btrim(coalesce(c->>'consent', '')), 600),
    'policy_url', left(url, 300));
end $$;

create or replace function nn.public_info(s nn.sessions) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'code', s.code, 'name', s.config->>'name', 'date', s.config->>'date',
    'description', s.config->>'description', 'primary', s.config->>'primary', 'accent', s.config->>'accent',
    'planned_rounds', (s.config->>'planned_rounds')::int, 'max', s.max_participants,
    'controller', s.config->>'controller', 'consent', s.config->>'consent', 'policy_url', s.config->>'policy_url',
    'logo_rev', left(md5(s.logo), 8), 'status', s.status, 'registration_open', s.registration_open,
    'ends_at', s.ends_at, 'paused_left', s.paused_left, 'message', s.message, 'message_at', s.message_at,
    'round_no', coalesce((select max(no) from nn.rounds where session_id = s.id), 0),
    'count', (select count(*) from nn.participants where session_id = s.id and state <> 'left')) $$;

create or replace function nn.person(p nn.participants) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'company', p.company,
    'interests', to_jsonb(p.interests), 'wants', p.wants) $$;

create or replace function nn.new_code() returns text language plpgsql set search_path = '' as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text; b bytea;
begin
  loop
    b := sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
    select string_agg(substr(a, get_byte(b, i) % 31 + 1, 1), '') into c from generate_series(0, 5) i;
    exit when not exists (select 1 from nn.sessions where code = c);
  end loop;
  return c;
end $$;

-- ───────────── uczestnik i ekran (bez konta) ─────────────

create or replace function public.nn_info(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s nn.sessions;
begin
  select * into s from nn.sessions where code = upper(btrim(p_code));
  if s.id is null then raise exception 'NO_SESSION'; end if;
  return nn.public_info(s);
end $$;

create or replace function public.nn_logo(p_code text) returns text language sql security definer set search_path = '' as
$$ select logo from nn.sessions where code = upper(btrim(p_code)) $$;

-- Ten sam token z tego samego telefonu zawsze trafia na tę samą osobę (podwójne kliknięcie, ponowienie po zerwaniu sieci).
create or replace function public.nn_join(p_code text, p_token text, p_profile jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s nn.sessions; pid uuid; c jsonb;
begin
  if length(coalesce(p_token, '')) not between 32 and 200 then raise exception 'BAD_TOKEN'; end if;
  select * into s from nn.sessions where code = upper(btrim(p_code)) for update;
  if s.id is null then raise exception 'NO_SESSION'; end if;
  select id into pid from nn.participants where token_hash = nn.hash(p_token) and session_id = s.id;
  if pid is not null then return pid; end if;
  if s.status = 'ended' then raise exception 'SESSION_ENDED'; end if;
  if not s.registration_open then raise exception 'REGISTRATION_CLOSED'; end if;
  if (select count(*) from nn.participants where session_id = s.id and state <> 'left') >= s.max_participants then raise exception 'SESSION_FULL'; end if;
  c := nn.clean_profile(p_profile);
  insert into nn.participants (session_id, token_hash, first_name, last_name, company, wants, interests, last_seen)
  values (s.id, nn.hash(p_token), c->>'first_name', c->>'last_name', c->>'company', c->>'wants', nn.arr(c->'interests'), now())
  returning id into pid;
  perform nn.ping(s.id, false);
  return pid;
end $$;

-- Podpowiedzi przy wpisywaniu: same teksty zainteresowań z tej sesji, bez osób.
create or replace function public.nn_topics(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(v order by n desc, v), '[]') from (
    select min(i) v, count(*) n from nn.participants p join nn.sessions s on s.id = p.session_id, unnest(p.interests) i
    where s.code = upper(btrim(p_code)) and s.status <> 'ended' and p.state <> 'left' group by lower(i) order by 2 desc, 1 limit 80) q $$;

create or replace function public.nn_sync(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token); s nn.sessions; r nn.rounds; g nn.groups; grp jsonb; summ jsonb;
begin
  if m.last_seen is null or m.last_seen < now() - interval '5 seconds' then
    update nn.participants set last_seen = now() where id = m.id;
  end if;
  perform nn.tick(m.session_id);
  select * into s from nn.sessions where id = m.session_id;
  if s.status in ('forming', 'talk') then
    select * into r from nn.rounds where session_id = s.id and status = s.status;
    select gr.* into g from nn.groups gr join nn.members mm on mm.group_id = gr.id where mm.round_id = r.id and mm.participant_id = m.id;
    if g.id is not null then
      select jsonb_build_object('id', g.id, 'no', g.no, 'animal', g.animal, 'size', count(*),
        'ready_count', count(*) filter (where mm.ready), 'ready', bool_or(mm.ready and mm.participant_id = m.id),
        'question', r.question,
        -- imiona dopiero po starcie rundy; na etapie szukania liczy się plansza
        'members', case when s.status = 'talk' then jsonb_agg(nn.person(p) order by p.first_name, p.id) else '[]' end)
      into grp from nn.members mm join nn.participants p on p.id = mm.participant_id where mm.group_id = g.id;
    end if;
  elsif s.status = 'ended' then
    select jsonb_build_object(
      'rounds', (select count(*) from nn.members mm join nn.rounds rr on rr.id = mm.round_id where mm.participant_id = m.id and rr.started_at is not null),
      'people', coalesce((select jsonb_agg(nn.person(p) order by p.first_name, p.id) from nn.participants p where p.id in (
        select b.participant_id from nn.members a join nn.members b on a.group_id = b.group_id and b.participant_id <> m.id
        join nn.rounds rr on rr.id = a.round_id where a.participant_id = m.id and rr.started_at is not null)), '[]'))
    into summ;
  end if;
  return jsonb_build_object('now', clock_timestamp(), 'session', nn.public_info(s),
    'me', nn.person(m) || jsonb_build_object('state', m.state,
      'rated', exists (select 1 from nn.feedback where participant_id = m.id),
      'subscribed', exists (select 1 from nn.subscriptions where participant_id = m.id)),
    'group', grp, 'summary', summ);
end $$;

create or replace function public.nn_update_profile(p_token text, p_profile jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token); c jsonb := nn.clean_profile(p_profile);
begin
  if exists (select 1 from nn.sessions where id = m.session_id and status in ('forming', 'talk', 'ended')) then raise exception 'NOT_NOW'; end if;
  update nn.participants set first_name = c->>'first_name', last_name = c->>'last_name', company = c->>'company',
    wants = c->>'wants', interests = nn.arr(c->'interests') where id = m.id;
  perform nn.ping(m.session_id, false);
end $$;

create or replace function public.nn_set_state(p_token text, p_state text) returns void language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token);
begin
  if p_state not in ('active', 'break', 'left') then raise exception 'BAD_STATE'; end if;
  update nn.participants set state = p_state where id = m.id;
  perform nn.ping(m.session_id, false);
end $$;

create or replace function public.nn_ready(p_token text, p_ready boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token);
begin
  update nn.members mm set ready = p_ready from nn.rounds r
  where r.id = mm.round_id and r.status = 'forming' and mm.participant_id = m.id;
  perform nn.ping(m.session_id, false);
end $$;

create or replace function public.nn_feedback(p_token text, p_rating int, p_comment text) returns void language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token);
begin
  if not exists (select 1 from nn.sessions where id = m.session_id and status = 'ended') then raise exception 'NOT_NOW'; end if;
  insert into nn.feedback (participant_id, session_id, rating, comment)
  values (m.id, m.session_id, greatest(1, least(5, p_rating)), left(btrim(coalesce(p_comment, '')), 1000))
  on conflict (participant_id) do update set rating = excluded.rating, comment = excluded.comment;
end $$;

create or replace function public.nn_subscribe(p_token text, p_email text, p_consent boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m nn.participants := nn.me(p_token); s nn.sessions; e text := lower(btrim(coalesce(p_email, '')));
begin
  select * into s from nn.sessions where id = m.session_id;
  if s.status <> 'ended' then raise exception 'NOT_NOW'; end if;
  if p_consent is not true then raise exception 'CONSENT_REQUIRED'; end if;
  if length(e) > 200 or e !~ '^[^@\s,;"<>]+@[^@\s,;"<>]+\.[^@\s,;"<>]+$' then raise exception 'BAD_EMAIL'; end if;
  if s.config->>'controller' = '' or s.config->>'consent' = '' or s.config->>'policy_url' = '' then raise exception 'EMAILS_OFF'; end if;
  insert into nn.subscriptions (participant_id, session_id, email, consent_text)
  values (m.id, s.id, e, (s.config->>'consent') || ' | ' || (s.config->>'controller') || ' | ' || (s.config->>'policy_url'))
  on conflict (participant_id) do update set email = excluded.email, consent_text = excluded.consent_text, consent_at = now();
end $$;

-- Ekran na projektor: bez imion, firm i adresów.
create or replace function public.nn_screen(p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s nn.sessions; gs jsonb;
begin
  select * into s from nn.sessions where code = upper(btrim(p_code));
  if s.id is null then raise exception 'NO_SESSION'; end if;
  perform nn.tick(s.id);
  select * into s from nn.sessions where id = s.id;
  if s.status in ('forming', 'talk') then
    select jsonb_agg(jsonb_build_object('no', g.no, 'animal', g.animal, 'size', q.n, 'ready', q.r) order by g.no) into gs
    from nn.rounds r join nn.groups g on g.round_id = r.id
    cross join lateral (select count(*) n, count(*) filter (where ready) r from nn.members where group_id = g.id) q
    where r.session_id = s.id and r.status = s.status and q.n > 0;
  end if;
  return jsonb_build_object('now', clock_timestamp(), 'session', nn.public_info(s), 'groups', coalesce(gs, '[]'));
end $$;

-- ───────────── organizator (konto Supabase Auth + lista organizatorów) ─────────────

create or replace function public.nn_admin_me() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from nn.organizers where user_id = auth.uid()) $$;

create or replace function public.nn_admin_sessions() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.nn_admin_me() then raise exception 'FORBIDDEN'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'config', s.config, 'status', s.status,
      'created_at', s.created_at, 'ended_at', s.ended_at,
      'count', (select count(*) from nn.participants p where p.session_id = s.id),
      'rounds', (select count(*) from nn.rounds r where r.session_id = s.id and r.started_at is not null)) order by s.created_at desc), '[]')
    from nn.sessions s where s.owner = auth.uid());
end $$;

create or replace function nn.check_logo(l text) returns text language plpgsql set search_path = '' as $$
begin
  if coalesce(l, '') = '' then return null; end if;
  if length(l) > 200000 or l !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then raise exception 'BAD_LOGO'; end if;
  return l;
end $$;

create or replace function public.nn_admin_create(p_config jsonb, p_logo text) returns uuid language plpgsql security definer set search_path = '' as $$
declare c jsonb; r uuid;
begin
  if not public.nn_admin_me() then raise exception 'FORBIDDEN'; end if;
  c := nn.clean_config(p_config);
  insert into nn.sessions (owner, code, config, logo, max_participants, round_minutes)
  values (auth.uid(), nn.new_code(), c, nn.check_logo(p_logo), (c->>'max_participants')::int, (c->>'round_minutes')::numeric) returning id into r;
  return r;
end $$;

create or replace function public.nn_admin_update(p_id uuid, p_config jsonb, p_logo text) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); c jsonb := nn.clean_config(p_config);
begin
  update nn.sessions set config = c, logo = nn.check_logo(p_logo), max_participants = (c->>'max_participants')::int,
    round_minutes = (c->>'round_minutes')::numeric where id = s.id;
  perform nn.ping(s.id, true);
end $$;

create or replace function public.nn_admin_state(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s nn.sessions;
begin
  if not public.nn_admin_me() or not exists (select 1 from nn.sessions where id = p_id and owner = auth.uid()) then raise exception 'FORBIDDEN'; end if;
  perform nn.tick(p_id);
  select * into s from nn.sessions where id = p_id;
  return jsonb_build_object('now', clock_timestamp(), 'session', nn.public_info(s), 'config', s.config, 'draft', s.draft,
    'participants', (select coalesce(jsonb_agg(nn.person(p) || jsonb_build_object('state', p.state, 'demo', p.is_demo,
        'manual', p.token_hash is null and not p.is_demo, 'joined_at', p.joined_at,
        'online', p.is_demo or p.token_hash is null or coalesce(p.last_seen > now() - interval '35 seconds', false)) order by p.joined_at, p.id), '[]')
      from nn.participants p where p.session_id = s.id),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'no', r.no, 'status', r.status, 'question', r.question,
        'started_at', r.started_at, 'ended_at', r.ended_at,
        'groups', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'no', g.no, 'animal', g.animal,
            'members', (select coalesce(jsonb_agg(jsonb_build_object('id', m.participant_id, 'ready', m.ready)), '[]') from nn.members m where m.group_id = g.id)) order by g.no), '[]')
          from nn.groups g where g.round_id = r.id)) order by r.no), '[]')
      from nn.rounds r where r.session_id = s.id),
    'feedback', (select coalesce(jsonb_agg(jsonb_build_object('rating', f.rating, 'comment', f.comment) order by f.created_at), '[]') from nn.feedback f where f.session_id = s.id),
    'subscriptions', (select count(*) from nn.subscriptions where session_id = s.id));
end $$;

create or replace function public.nn_admin_draft(p_id uuid, p_draft jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  if length(p_draft::text) > 60000 then raise exception 'TOO_BIG'; end if;
  update nn.sessions set draft = p_draft where id = s.id;
end $$;

-- p_groups: [{"animal": 0, "members": ["uuid", ...]}, ...]
create or replace function public.nn_admin_publish(p_id uuid, p_groups jsonb, p_question text) returns int language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); rid uuid; rno int; gid uuid; g record; total int; good int;
begin
  if s.status not in ('lobby', 'between', 'break') then raise exception 'NOT_NOW'; end if;
  if jsonb_typeof(p_groups) <> 'array' or jsonb_array_length(p_groups) not between 1 and 40 then raise exception 'BAD_GROUPS'; end if;
  if exists (select 1 from jsonb_array_elements(p_groups) x where jsonb_array_length(x->'members') = 0) then raise exception 'BAD_GROUPS'; end if;
  select count(*), count(distinct p.id) into total, good
  from jsonb_array_elements(p_groups) x cross join lateral jsonb_array_elements_text(x->'members') m(id)
  left join nn.participants p on p.id = m.id::uuid and p.session_id = s.id and p.state = 'active';
  if total <> good then raise exception 'STALE_DRAFT'; end if;
  select coalesce(max(no), 0) + 1 into rno from nn.rounds where session_id = s.id;
  insert into nn.rounds (session_id, no, question) values (s.id, rno, nullif(left(btrim(coalesce(p_question, '')), 300), '')) returning id into rid;
  for g in select x, o from jsonb_array_elements(p_groups) with ordinality t(x, o) loop
    insert into nn.groups (round_id, no, animal) values (rid, g.o, (g.x->>'animal')::int) returning id into gid;
    insert into nn.members (round_id, group_id, participant_id) select rid, gid, m::uuid from jsonb_array_elements_text(g.x->'members') m;
  end loop;
  update nn.sessions set status = 'forming', ends_at = null, paused_left = null where id = s.id;
  perform nn.ping(s.id, true);
  return rno;
end $$;

create or replace function public.nn_admin_action(p_id uuid, p_action text, p_arg jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); secs numeric; had boolean;
begin
  select exists (select 1 from nn.rounds where session_id = s.id and started_at is not null) into had;
  if p_action = 'start' and s.status = 'forming' then
    update nn.rounds set status = 'talk', started_at = now() where session_id = s.id and status = 'forming';
    update nn.sessions set status = 'talk', paused_left = null, ends_at = now() + make_interval(secs => s.round_minutes * 60), draft = null where id = s.id;
  elsif p_action = 'unpublish' and s.status = 'forming' then
    delete from nn.rounds where session_id = s.id and status = 'forming';
    update nn.sessions set status = case when had then 'between' else 'lobby' end where id = s.id;
  elsif p_action = 'pause' and s.status = 'talk' and s.ends_at is not null then
    update nn.sessions set paused_left = greatest(1, extract(epoch from s.ends_at - now())), ends_at = null where id = s.id;
  elsif p_action = 'resume' and s.status = 'talk' and s.paused_left is not null then
    update nn.sessions set ends_at = now() + make_interval(secs => s.paused_left), paused_left = null where id = s.id;
  elsif p_action = 'adjust' and s.status = 'talk' then
    secs := greatest(-7200, least(7200, (p_arg->>'seconds')::numeric));
    if s.ends_at is null then update nn.sessions set paused_left = greatest(5, s.paused_left + secs) where id = s.id;
    else update nn.sessions set ends_at = greatest(now() + interval '5 seconds', s.ends_at + make_interval(secs => secs)) where id = s.id; end if;
  elsif p_action = 'end_round' and s.status = 'talk' then
    update nn.rounds set status = 'done', ended_at = now() where session_id = s.id and status = 'talk';
    update nn.sessions set status = 'between', ends_at = null, paused_left = null where id = s.id;
  elsif p_action = 'break' and s.status in ('lobby', 'between') then
    update nn.sessions set status = 'break' where id = s.id;
  elsif p_action = 'unbreak' and s.status = 'break' then
    update nn.sessions set status = case when had then 'between' else 'lobby' end where id = s.id;
  elsif p_action = 'message' then
    update nn.sessions set message = nullif(left(btrim(coalesce(p_arg->>'text', '')), 280), ''), message_at = now() where id = s.id;
  elsif p_action = 'question' and s.status in ('forming', 'talk') then
    update nn.rounds set question = nullif(left(btrim(coalesce(p_arg->>'text', '')), 300), '') where session_id = s.id and status = s.status;
  elsif p_action = 'registration' then
    update nn.sessions set registration_open = (p_arg->>'open')::boolean where id = s.id;
  elsif p_action = 'end' and s.status <> 'ended' then
    delete from nn.rounds where session_id = s.id and status = 'forming';
    update nn.rounds set status = 'done', ended_at = now() where session_id = s.id and status = 'talk';
    update nn.sessions set status = 'ended', ends_at = null, paused_left = null, draft = null, ended_at = now() where id = s.id;
  elsif p_action = 'reopen' and s.status = 'ended' then
    update nn.sessions set status = case when had then 'between' else 'lobby' end, ended_at = null where id = s.id;
  else raise exception 'NOT_NOW';
  end if;
  perform nn.ping(s.id, true);
end $$;

-- Zmiany w opublikowanym podziale: spóźnieni, przenosiny, nowa grupa. p_group null + p_new_animal null = wypisz z grupy.
create or replace function public.nn_admin_assign(p_id uuid, p_people uuid[], p_group uuid, p_new_animal int) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); r nn.rounds; gid uuid := p_group;
begin
  select * into r from nn.rounds where session_id = s.id and status in ('forming', 'talk');
  if r.id is null then raise exception 'NOT_NOW'; end if;
  if exists (select 1 from unnest(p_people) x where not exists (select 1 from nn.participants where id = x and session_id = s.id)) then raise exception 'FORBIDDEN'; end if;
  if gid is not null and not exists (select 1 from nn.groups where id = gid and round_id = r.id) then raise exception 'FORBIDDEN'; end if;
  if p_new_animal is not null then
    insert into nn.groups (round_id, no, animal) select r.id, coalesce(max(no), 0) + 1, p_new_animal from nn.groups where round_id = r.id returning id into gid;
  end if;
  delete from nn.members where round_id = r.id and participant_id = any (p_people);
  if gid is not null then
    insert into nn.members (round_id, group_id, participant_id) select r.id, gid, x from (select distinct unnest(p_people) x) q;
    update nn.participants set state = 'active' where id = any (p_people);
  end if;
  delete from nn.groups g where g.round_id = r.id and not exists (select 1 from nn.members where group_id = g.id);
  perform nn.ping(s.id, true);
end $$;

create or replace function public.nn_admin_save_person(p_id uuid, p_person uuid, p_profile jsonb, p_state text) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); c jsonb := nn.clean_profile(p_profile);
begin
  if p_person is null then
    if (select count(*) from nn.participants where session_id = s.id and state <> 'left') >= s.max_participants then raise exception 'SESSION_FULL'; end if;
    insert into nn.participants (session_id, first_name, last_name, company, wants, interests)
    values (s.id, c->>'first_name', c->>'last_name', c->>'company', c->>'wants', nn.arr(c->'interests'));
  else
    update nn.participants set first_name = c->>'first_name', last_name = c->>'last_name', company = c->>'company', wants = c->>'wants',
      interests = nn.arr(c->'interests'), state = coalesce(p_state, state) where id = p_person and session_id = s.id;
  end if;
  perform nn.ping(s.id, true);
end $$;

create or replace function public.nn_admin_delete_person(p_id uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  delete from nn.participants where id = p_person and session_id = s.id;
  delete from nn.groups g using nn.rounds r where r.id = g.round_id and r.session_id = s.id and r.status <> 'done'
    and not exists (select 1 from nn.members where group_id = g.id);
  perform nn.ping(s.id, true);
end $$;

-- Nowy link dla osoby, która zmieniła telefon lub wyczyściła przeglądarkę. Poprzedni telefon traci dostęp.
create or replace function public.nn_admin_relink(p_id uuid, p_person uuid, p_token text) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  if length(coalesce(p_token, '')) not between 32 and 200 then raise exception 'BAD_TOKEN'; end if;
  update nn.participants set token_hash = nn.hash(p_token), is_demo = false where id = p_person and session_id = s.id;
end $$;

create or replace function public.nn_admin_demo(p_id uuid, p_people jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id); x jsonb; c jsonb; free int;
begin
  select s.max_participants - count(*) into free from nn.participants where session_id = s.id and state <> 'left';
  for x in select v from jsonb_array_elements(p_people) v limit greatest(0, free) loop
    c := nn.clean_profile(x);
    insert into nn.participants (session_id, first_name, last_name, company, wants, interests, is_demo)
    values (s.id, c->>'first_name', c->>'last_name', c->>'company', c->>'wants', nn.arr(c->'interests'), true);
  end loop;
  perform nn.ping(s.id, true);
end $$;

-- Fikcyjni uczestnicy stopniowo potwierdzają gotowość.
create or replace function public.nn_admin_demo_ready(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  update nn.members m set ready = true where (m.round_id, m.participant_id) in (
    select mm.round_id, mm.participant_id from nn.members mm join nn.rounds r on r.id = mm.round_id join nn.participants p on p.id = mm.participant_id
    where r.session_id = s.id and r.status = 'forming' and p.is_demo and not mm.ready order by random() limit 6);
end $$;

create or replace function public.nn_admin_emails(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('email', x.email, 'first_name', p.first_name, 'last_name', p.last_name,
    'consent_text', x.consent_text, 'consent_at', x.consent_at) order by x.consent_at), '[]')
    from nn.subscriptions x join nn.participants p on p.id = x.participant_id where x.session_id = s.id);
end $$;

-- Usunięcie wymaga zakończonej (lub pustej) sesji i przepisania jej nazwy.
create or replace function public.nn_admin_delete(p_id uuid, p_confirm text) returns void language plpgsql security definer set search_path = '' as $$
declare s nn.sessions := nn.own(p_id);
begin
  if s.status <> 'ended' and exists (select 1 from nn.participants where session_id = s.id) then raise exception 'NOT_ENDED'; end if;
  if btrim(p_confirm) is distinct from s.config->>'name' then raise exception 'BAD_CONFIRM'; end if;
  delete from nn.sessions where id = s.id;
end $$;

-- ───────────── uprawnienia ─────────────
-- Supabase domyślnie daje rolom anon/authenticated prawo do nowych funkcji w "public", więc odbieramy je jawnie.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'nn\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'nn\_admin\_%' then execute format('grant execute on function %s to authenticated', f.sig);
    else execute format('grant execute on function %s to anon, authenticated', f.sig); end if;
  end loop;
end $$;
revoke all on all tables in schema nn from public, anon, authenticated;
revoke all on all functions in schema nn from public, anon, authenticated;
notify pgrst, 'reload schema';
