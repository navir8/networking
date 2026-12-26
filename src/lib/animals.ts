// 40 oznaczeń grup. Każde ma własną ikonę, nazwę i kolor; biały tekst ma na każdym tle kontrast co najmniej 4,5:1 (pilnuje tego test).
type Row = [icon: string, pl: string, en: string, color: string];
const ROWS: Row[] = [
  ['🦊', 'Lisy', 'Foxes', '#b44a21'], ['🐼', 'Pandy', 'Pandas', '#3b4050'], ['🦁', 'Lwy', 'Lions', '#946321'], ['🐬', 'Delfiny', 'Dolphins', '#2d689d'],
  ['🦉', 'Sowy', 'Owls', '#7428c6'], ['🐸', 'Żaby', 'Frogs', '#3a7a41'], ['🐙', 'Ośmiornice', 'Octopuses', '#ae2d5c'], ['🐺', 'Wilki', 'Wolves', '#4a5567'],
  ['🦋', 'Motyle', 'Butterflies', '#2f706a'], ['🐝', 'Pszczoły', 'Bees', '#7d6400'], ['🦩', 'Flamingi', 'Flamingos', '#c4286f'], ['🐢', 'Żółwie', 'Turtles', '#4f6f1c'],
  ['🐘', 'Słonie', 'Elephants', '#5a5f73'], ['🦄', 'Jednorożce', 'Unicorns', '#a23bb8'], ['🐧', 'Pingwiny', 'Penguins', '#123a6b'], ['🦜', 'Papugi', 'Parrots', '#c22525'],
  ['🐳', 'Wieloryby', 'Whales', '#0b6f9c'], ['🦔', 'Jeże', 'Hedgehogs', '#6e4a33'], ['🐯', 'Tygrysy', 'Tigers', '#bd4b00'], ['🐨', 'Koale', 'Koalas', '#66637a'],
  ['🦒', 'Żyrafy', 'Giraffes', '#8a5a08'], ['🐊', 'Krokodyle', 'Crocodiles', '#1c6b3a'], ['🦀', 'Kraby', 'Crabs', '#a51d1d'], ['🦅', 'Orły', 'Eagles', '#5b3a1e'],
  ['🐇', 'Króliki', 'Rabbits', '#8a4a7d'], ['🦈', 'Rekiny', 'Sharks', '#27506b'], ['🐿️', 'Wiewiórki', 'Squirrels', '#8f3d1b'], ['🦚', 'Pawie', 'Peacocks', '#00677f'],
  ['🐻', 'Niedźwiedzie', 'Bears', '#6b3f1f'], ['🦓', 'Zebry', 'Zebras', '#262626'], ['🐵', 'Małpy', 'Monkeys', '#7a4f2a'], ['🐞', 'Biedronki', 'Ladybirds', '#d01f2e'],
  ['🦢', 'Łabędzie', 'Swans', '#4a63b8'], ['🐴', 'Konie', 'Horses', '#7c3a2d'], ['🦖', 'Dinozaury', 'Dinosaurs', '#2e6b12'], ['🐱', 'Koty', 'Cats', '#9a4d00'],
  ['🐶', 'Psy', 'Dogs', '#80552b'], ['🐌', 'Ślimaki', 'Snails', '#6d5b2e'], ['🦇', 'Nietoperze', 'Bats', '#3a2168'], ['🐲', 'Smoki', 'Dragons', '#00704f'],
];
export const ANIMALS = ROWS.map(([icon, pl, en, color]) => ({ icon, pl, en, color }));
export const MAX_GROUPS = ANIMALS.length;
export const animal = (i: number) => ANIMALS[((i % ANIMALS.length) + ANIMALS.length) % ANIMALS.length];
export const pad = (n: number) => String(n).padStart(2, '0');
