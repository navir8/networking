export interface Backend {
  kind: 'supabase' | 'demo';
  rpc<T = unknown>(name: string, args?: Record<string, unknown>): Promise<T>;
  /** Wywołuje cb, gdy na którymś z tematów pojawi się sygnał „odśwież się”, oraz po każdym (ponownym) połączeniu. */
  subscribe(topics: string[], cb: () => void): () => void;
  signedIn(): Promise<boolean>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}
/** Błąd z kodem z bazy (np. SESSION_FULL) albo OFFLINE, gdy serwer nie odpowiada. */
export class AppError extends Error { constructor(public code: string) { super(code); } }

export async function supabaseBackend(url: string, key: string): Promise<Backend> {
  const { createClient } = await import('@supabase/supabase-js');
  const sb = createClient(url, key, { auth: { storageKey: 'nn:auth' } });
  return {
    kind: 'supabase',
    async rpc<T>(name: string, args = {}) {
      const { data, error, status } = await sb.rpc(name, args).abortSignal(AbortSignal.timeout(12000));
      if (!error) return data as T;
      if (status === 400 && error.code === 'P0001') throw new AppError(error.message);
      if (status === 401 || status === 403 || error.code === '42501') throw new AppError('FORBIDDEN');
      if (status === 0) throw new AppError('OFFLINE'); // brak sieci to przewidziany stan, nie błąd
      console.error('[rpc]', name, status, error);
      throw new AppError(status >= 500 ? 'OFFLINE' : 'UNKNOWN');
    },
    subscribe(topics, cb) {
      const chans = topics.map(t => sb.channel(t).on('broadcast', { event: 'ping' }, cb).subscribe(s => { if (s === 'SUBSCRIBED') cb(); }));
      return () => chans.forEach(c => void sb.removeChannel(c));
    },
    async signedIn() { return !!(await sb.auth.getSession()).data.session; },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new AppError(error.status === 400 ? 'BAD_LOGIN' : error.status === 429 ? 'TOO_MANY' : 'OFFLINE');
    },
    async signOut() { await sb.auth.signOut({ scope: 'local' }); },
  };
}

/** Demo: ten sam schema.sql działa w Postgresie skompilowanym do WebAssembly, w pamięci karty. Nic nie opuszcza przeglądarki. */
export async function demoBackend(): Promise<Backend> {
  const [{ PGlite }, shim, schema] = await Promise.all([
    import('@electric-sql/pglite'), import('../../supabase/shim.sql?raw'), import('../../supabase/schema.sql?raw'),
  ]);
  const db = new PGlite();
  await db.exec(shim.default); await db.exec(schema.default);
  const uid = '00000000-0000-4000-8000-000000000001';
  await db.exec(`insert into nn.organizers values ('${uid}') on conflict do nothing; select set_config('request.uid', '${uid}', false);`);
  const subs = new Set<{ topics: string[]; cb: () => void }>();
  await db.listen('nn', topic => subs.forEach(s => { if (s.topics.includes(topic)) s.cb(); }));
  return {
    kind: 'demo',
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      const keys = Object.keys(args);
      const vals = keys.map(k => args[k]);
      try {
        const r = await db.query<{ r: T }>(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) r`, vals);
        return r.rows[0].r;
      } catch (e) { const x = e as { code?: string; message: string }; if (x.code !== 'P0001') console.error('[demo]', name, e); throw new AppError(x.code === 'P0001' ? x.message : 'UNKNOWN'); }
    },
    subscribe(topics, cb) { const s = { topics, cb }; subs.add(s); return () => { subs.delete(s); }; },
    signedIn: async () => true, signIn: async () => {}, signOut: async () => {},
  };
}
