-- Atrapy schematów "auth" i "realtime" dla testów i trybu demo. NIE uruchamiaj w Supabase.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema if not exists auth;
create schema if not exists realtime;
grant usage on schema auth, public to anon, authenticated;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
$$ select pg_notify('nn', topic) $$;
alter default privileges in schema public grant execute on functions to anon, authenticated;
