// The fish from the two collections. Spike is left out on purpose.
const files = import.meta.glob<string>('./assets/fish/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const notorious: Record<string, string> = {
  '1': 'Machine Gun Trevino',
  '8': 'The Oracle',
  '10': 'Michael',
  '19': 'Freddy Grouper',
  '27': 'Trumpetfish',
  '29': 'Lobster Luciano',
};

export interface RosterFish {
  id: string;
  name: string;
  src: string;
  boss: boolean;
}

export const roster: RosterFish[] = Object.entries(files).map(([path, src]) => {
  const key = path.split('/').pop()!.replace('.webp', '');
  const [kind, token] = key.split('_');
  const boss = kind === 'n';
  return {
    id: key,
    name: boss ? notorious[token ?? ''] ?? `Notorious #${token}` : `Based Fish #${token}`,
    src,
    boss,
  };
});
