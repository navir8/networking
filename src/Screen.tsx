import type { Backend } from './lib/backend';
import type { ScreenState } from './lib/types';
import { animal, pad } from './lib/animals';
import { L, errorText, lang } from './lib/i18n';
import { clock, themeVars, useCountdown, useLive, useWakeLock } from './lib/live';
import { Emblem, Err, Logo, QR, appUrl } from './ui';
import { Loading } from './Participant';

/** Widok na projektor. Funkcja nn_screen nie zwraca imion ani żadnych danych osobowych. */
export function Screen({ be, code }: { be: Backend; code: string }) {
  const { state: s, error, refresh, offset } = useLive<ScreenState>(be, 'nn_screen', { p_code: code }, { every: 4000 });
  const left = useCountdown(s?.session, offset, refresh);
  useWakeLock(true);
  if (!s) return error ? <main className="narrow center"><Err>{errorText(error)}</Err></main> : <Loading />;
  const { session: e, groups } = s, url = appUrl('j/' + e.code), st = e.status;
  const ready = groups.filter(g => g.ready * 2 > g.size).length;
  const join = <aside className="sjoin"><QR text={url} /><p>{L('Kod', 'Code')}<b>{e.code}</b></p></aside>;
  return (
    <div className="stage" style={themeVars(e)}><div className="screen" onDoubleClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}>
      <header><Logo be={be} code={e.code} rev={e.logo_rev} /><b>{e.name}</b><span>{e.count} {L('w sesji', 'joined')}{e.round_no > 0 && `, ${L('runda', 'round')} ${e.round_no}/${Math.max(e.round_no, e.planned_rounds)}`}</span></header>
      {st === 'lobby' && <div className="slobby"><div><Emblem spin /><h1>{L('Zeskanuj kod i dołącz', 'Scan the code and join')}</h1><p>{L('Bez aplikacji i bez zakładania konta', 'No app and no account needed')}</p></div><div className="bigqr"><QR text={url} /><p>{L('Kod sesji', 'Session code')}<b>{e.code}</b></p></div></div>}
      {st === 'forming' && <div className="sform"><h1>{L('Znajdź swoją grupę', 'Find your group')}<small>{L('Gotowe grupy: ', 'Groups ready: ')}{ready}/{groups.length}</small></h1><Tiles groups={groups} /></div>}
      {st === 'talk' && <div className="stalk"><div className={'stimer' + (left <= 60 ? ' last' : '')}>{clock(left)}</div>{!e.ends_at && <p>{L('Pauza', 'Paused')}</p>}<Tiles groups={groups} small /></div>}
      {(st === 'between' || st === 'break' || st === 'ended') && <div className="swait"><Emblem spin={st === 'between'} /><h1>{st === 'between' ? L('Koniec rundy. Miksujemy nowe grupy', 'Round over. Mixing new groups') : st === 'break' ? L('Przerwa', 'Break') : L('Dziękujemy za wspólne rozmowy!', 'Thank you for the conversations!')}</h1>{st === 'ended' && <p>{L('Spójrz na telefon: czeka tam lista poznanych osób', 'Check your phone for the list of people you met')}</p>}</div>}
      {(e.message || (st !== 'lobby' && st !== 'ended')) && <footer>{e.message ? <p className="smsg" role="status">{e.message}</p> : <span />}{st !== 'lobby' && st !== 'ended' && join}</footer>}
    </div></div>);
}
const Tiles = ({ groups, small }: { groups: ScreenState['groups']; small?: boolean }) => (
  <ul className={'tiles' + (small ? ' small' : '')} style={{ '--cols': small ? Math.min(groups.length, groups.length > 28 ? 20 : 14) : Math.max(2, Math.ceil(Math.sqrt(groups.length * 1.7))) } as React.CSSProperties}>{groups.map(g => { const a = animal(g.animal); return <li key={g.no} style={{ background: a.color }}><i>{a.icon}</i><b>{a[lang].toLocaleUpperCase(lang)}</b><span>{pad(g.no)}{!small && g.ready * 2 > g.size ? ' ✓' : ''}</span></li>; })}</ul>);
