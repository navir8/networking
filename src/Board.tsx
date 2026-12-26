import { useMemo, useState } from 'react';
import type { AdminPerson } from './lib/types';
import type { Warnings } from './lib/grouping';
import { animal, pad } from './lib/animals';
import { L, lang, people as nPeople } from './lib/i18n';
import { interestLabel } from './lib/interests';

export interface BoardGroup { key: string; animal: number; no: number; members: { id: string; locked?: boolean; ready?: boolean }[] }
interface Props { groups: BoardGroup[]; people: Map<string, AdminPerson>; warn: Warnings; live?: boolean; move: (ids: string[], to: string | 'new' | null) => void; lock?: (ids: string[], on: boolean) => void; join?: (ids: string[]) => void }

/** Tablica grup. Na laptopie przeciągasz osoby, na telefonie zaznaczasz je i wybierasz grupę; obie drogi wywołują to samo `move`. */
export function Board({ groups, people, warn, live, move, lock, join }: Props) {
  const [sel, setSel] = useState<Set<string>>(new Set()), [over, setOver] = useState<string | null>(null);
  const rep = useMemo(() => { const m = new Map<string, string[]>(); warn.repeats.forEach(r => { for (const [x, y] of [[r.a, r.b], [r.b, r.a]]) m.set(x, [...(m.get(x) ?? []), people.get(y)?.first_name ?? '?']); }); return m; }, [warn, people]);
  const picked = [...sel].filter(i => people.has(i)), done = () => setSel(new Set());
  const where = new Map(groups.flatMap(g => g.members.map(m => [m.id, g] as const)));
  const allLocked = picked.length > 0 && picked.every(i => where.get(i)?.members.find(m => m.id === i)?.locked);
  const drop = (to: string | null) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(to ?? 'none'); }, onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); const ids = e.dataTransfer.getData('text/plain').split(',').filter(i => people.has(i)); if (ids.length) { move(ids, to); done(); } } });
  const card = (id: string, m?: { locked?: boolean; ready?: boolean }) => { const p = people.get(id); if (!p) return null; const r = rep.get(id); return (
    <li key={id}><button className={'pc' + (sel.has(id) ? ' sel' : '')} aria-pressed={sel.has(id)} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', (sel.has(id) ? picked : [id]).join(',')); e.dataTransfer.effectAllowed = 'move'; }} onClick={() => { const n = new Set(sel); if (!n.delete(id)) n.add(id); setSel(n); }}>
      <b>{p.first_name} {p.last_name}{m?.locked && <em>{L('zablokowane', 'locked')}</em>}{live && m?.ready && <em className="ok">✓ {L('gotowe', 'ready')}</em>}{!p.online && <em className="off">{L('rozłączone', 'offline')}</em>}</b>
      <small>{[p.company, p.interests.map(i => interestLabel(i, lang)).join(', ')].filter(Boolean).join(' | ')}</small>
      {r && <small className="rep">{L('Już rozmawiali: ', 'Already met: ')}{r.join(', ')}</small>}</button></li>); };
  return <div className="board">
    {picked.length > 0 && <div className="selbar" role="toolbar"><b>{L('Zaznaczono: ', 'Selected: ')}{picked.length}</b>
      <select aria-label={L('Przenieś do grupy', 'Move to group')} value="" onChange={e => { move(picked, e.target.value === '-' ? null : e.target.value); done(); }}><option value="" disabled>{L('Przenieś do…', 'Move to…')}</option>{groups.map(g => <option key={g.key} value={g.key}>{animal(g.animal).icon} {pad(g.no)} {animal(g.animal)[lang]} ({g.members.length})</option>)}<option value="new">{L('Nowa grupa', 'New group')}</option><option value="-">{L('Bez grupy', 'No group')}</option></select>
      {join && picked.length > 1 && <button className="btn sm" onClick={() => { join(picked); done(); }}>{L('Połącz i zablokuj', 'Keep together')}</button>}
      {lock && <button className="btn ghost sm" onClick={() => { lock(picked, !allLocked); done(); }}>{allLocked ? L('Odblokuj', 'Unlock') : L('Zablokuj', 'Lock')}</button>}
      <button className="link" onClick={done}>{L('Odznacz', 'Clear')}</button></div>}
    <div className="cols">
      {warn.unassigned.length > 0 && <section className={'gc none' + (over === 'none' ? ' over' : '')} {...drop(null)}><header><b>{L('Bez grupy', 'No group')}</b><span>{nPeople(warn.unassigned.length)}</span></header><ul>{warn.unassigned.map(i => card(i))}</ul></section>}
      {groups.map((g, i) => { const a = animal(g.animal); const bad = warn.small.includes(i) ? L('mała grupa', 'small group') : warn.big.includes(i) ? L('duża grupa', 'large group') : ''; return (
        <section key={g.key} className={'gc' + (over === g.key ? ' over' : '')} {...drop(g.key)}><header style={{ background: a.color }}><i>{a.icon}</i><b>{pad(g.no)} {a[lang]}</b><span>{live ? `${g.members.filter(m => m.ready).length}/${g.members.length}` : g.members.length}</span></header>
          {bad && <p className="bad">{bad}</p>}<ul>{g.members.map(m => card(m.id, m))}</ul>
          <footer><select aria-label={L('Połącz z grupą', 'Merge with group')} value="" onChange={e => move(g.members.map(m => m.id), e.target.value)}><option value="" disabled>{L('Połącz z…', 'Merge with…')}</option>{groups.filter(x => x !== g).map(x => <option key={x.key} value={x.key}>{pad(x.no)} {animal(x.animal)[lang]}</option>)}</select>
            {g.members.length > 3 && <button className="link" onClick={() => move(g.members.slice(Math.ceil(g.members.length / 2)).map(m => m.id), 'new')}>{L('Rozdziel', 'Split')}</button>}</footer></section>); })}
    </div></div>;
}
