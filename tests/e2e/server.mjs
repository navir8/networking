// Lokalny odpowiednik Supabase do testów: prawdziwy Postgres i role, REST /rpc, logowanie i Realtime (protokół Phoenix).
// PGURL=postgres://… node tests/e2e/server.mjs   (baza musi mieć wczytane shim.sql i schema.sql)
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
import pg from 'pg'; import { WebSocketServer } from 'ws';
const PORT = +(process.env.PORT ?? 8787), PGURL = process.env.PGURL ?? 'postgres://postgres@localhost:5544/postgres', UID = '00000000-0000-4000-8000-0000000000e2';
const pool = new pg.Pool({ connectionString: PGURL, max: 15 });
await pool.query('insert into nn.organizers values ($1) on conflict do nothing', [UID]);
const types = {}; for (const r of (await pool.query(`select p.proname, p.proargnames names, array(select format_type(t, null) from unnest(p.proargtypes) t) types from pg_proc p where proname like 'nn\\_%'`)).rows) types[r.proname] = Object.fromEntries((r.names ?? []).map((n, i) => [n, r.types[i]]));
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, role: 'authenticated', exp: 4e9 })}.x`;
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'organizator@example.org', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
export const stats = { rpc: 0, sent: 0, down: false };
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const srv = http.createServer(async (q, s) => {
  const u = new URL(q.url, 'http://x'), out = (c, b) => { s.writeHead(c, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }); s.end(b === undefined ? '' : JSON.stringify(b)); };
  if (q.method === 'OPTIONS') return out(200, {});
  let body = ''; for await (const c of q) body += c; const j = body ? JSON.parse(body) : {};
  if (u.pathname === '/_stats') return out(200, stats);
  if (u.pathname.startsWith('/auth/v1/token')) return j.password === 'test-haslo' ? out(200, { access_token: JWT, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user }) : out(400, { code: 'invalid_credentials', msg: 'Invalid login credentials' });
  if (u.pathname.startsWith('/auth/v1/')) return out(200, user);
  if (u.pathname.startsWith('/rest/v1/rpc/')) {
    const fn = u.pathname.split('/').pop(), t = types[fn], admin = q.headers.authorization === 'Bearer ' + JWT; stats.rpc++;
    if (!t) return out(404, { code: 'PGRST202', message: 'no function' });
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query(`select set_config('request.uid', $1, true)`, [admin ? UID : '']); await c.query(`set local role ${admin ? 'authenticated' : 'anon'}`);
      const k = Object.keys(j), r = await c.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}::${t[x]}`).join(', ')}) r`, k.map(x => t[x] === 'jsonb' && j[x] !== null ? JSON.stringify(j[x]) : j[x]));
      await c.query('commit'); const v = r.rows[0].r; return v === '' ? out(204) : out(200, v);
    } catch (e) { await c.query('rollback'); if (e.code !== 'P0001') console.error(fn, e.message); return out(e.code === '42501' ? 401 : 400, { code: e.code, message: e.message }); } finally { c.release(); }
  }
  if (u.pathname === '/config.json') return out(200, { supabaseUrl: `http://localhost:${PORT}`, supabaseKey: 'sb_publishable_test' });
  const f = join('dist', normalize(u.pathname === '/' ? '/index.html' : u.pathname));
  try { const d = await readFile(f); s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); s.end(d); } catch { s.writeHead(404); s.end(); }
});
const subs = new Map();
new WebSocketServer({ server: srv, path: '/realtime/v1/websocket' }).on('connection', ws => {
  subs.set(ws, new Map());
  ws.on('message', raw => {
    const m = JSON.parse(raw), arr = Array.isArray(m), [jr, ref, topic, ev] = arr ? m : [m.join_ref, m.ref, m.topic, m.event];
    const say = (event, payload, r = ref) => ws.send(JSON.stringify(arr ? [jr, r, topic, event, payload] : { join_ref: jr, ref: r, topic, event, payload }));
    if (ev === 'phx_join') subs.get(ws).set(topic, p => say('broadcast', p, null)); if (ev === 'phx_leave') subs.get(ws).delete(topic);
    say('phx_reply', { status: 'ok', response: { postgres_changes: [] } });
  });
  ws.on('close', () => subs.delete(ws));
});
const l = new pg.Client(PGURL); await l.connect(); await l.query('listen nn');
l.on('notification', n => { for (const t of subs.values()) { const f = t.get('realtime:' + n.payload); if (f) { stats.sent++; f({ type: 'broadcast', event: 'ping', payload: {} }); } } });
srv.listen(PORT, () => console.log('gotowe', PORT));
