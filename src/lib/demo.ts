import type { Profile } from './types.ts';
const F = 'Anna,Michał,Katarzyna,Piotr,Magdalena,Tomasz,Joanna,Paweł,Agnieszka,Marcin,Ewa,Krzysztof,Zofia,Jakub,Natalia,Adam,Karolina,Łukasz,Monika,Grzegorz,Aleksandra,Rafał,Weronika,Bartosz,Julia,Wojciech,Oliwia,Szymon,Martyna,Dawid,Hanna,Mateusz,Iga,Filip,Barbara,Kacper,Alicja,Igor,Dorota,Hubert'.split(',');
const L = 'Nowak,Zieliński,Wójcik,Lewandowski,Kamińska,Szymański,Dąbrowska,Kozłowski,Jankowska,Mazur,Krawczyk,Piotrowski,Grabowska,Pawłowski,Michalska,Król'.split(',');
const C = 'Nadodrze Labs,Odra Ventures,Cyfrowa Fabryka,Pracownia Brama,Zielony Prąd,,MedKoda,Szkoła Jutra,Fundacja Most,'.split(',');
const I = [['startups', 'investing'], ['ai', 'it', 'startups'], ['marketing', 'sales'], ['investing', 'tech'], ['research', 'ai'], ['hr', 'management'], ['education', 'growth'], ['fundraising', 'partnerships'],
  ['it', 'tech'], ['sales', 'partnerships', 'startups'], ['management', 'growth'], ['education', 'ai'], ['marketing', 'Podcasty'], ['tech', 'research', 'Energetyka']];
const W = ['inwestora na wczesnym etapie', 'programistę do zespołu', '', 'kogoś z marketingu', 'partnera do pilotażu', '', 'założycieli startupów', 'mentora', '', 'osoby z działów HR', ''];
/** Fikcyjni uczestnicy do prób i pokazów. */
export const demoPeople = (n = 40): Profile[] => Array.from({ length: n }, (_, i) => ({
  first_name: F[i % F.length], last_name: L[(i * 7) % L.length], company: C[(i * 3) % C.length], interests: I[(i * 5) % I.length], wants: W[(i * 4) % W.length],
}));
