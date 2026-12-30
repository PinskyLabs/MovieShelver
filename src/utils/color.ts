export interface PlaceholderPalette {
  lightBg: string;
  lightText: string;
  lightMuted: string;
  darkBg: string;
  darkText: string;
  darkMuted: string;
}

const PALETTES: PlaceholderPalette[] = [
  {
    lightBg: '#DCE6E3',
    lightText: '#213B37',
    lightMuted: '#4A6964',
    darkBg: '#233330',
    darkText: '#D6E5E2',
    darkMuted: '#8FA8A3',
  },
  {
    lightBg: '#E7E1D5',
    lightText: '#3A3124',
    lightMuted: '#6D604E',
    darkBg: '#322C22',
    darkText: '#EAE2D4',
    darkMuted: '#A89B85',
  },
  {
    lightBg: '#DCE1E8',
    lightText: '#253140',
    lightMuted: '#536478',
    darkBg: '#242B35',
    darkText: '#DCE3EC',
    darkMuted: '#92A0B2',
  },
  {
    lightBg: '#E6DDD9',
    lightText: '#3D2A24',
    lightMuted: '#72564D',
    darkBg: '#342622',
    darkText: '#EBDFDB',
    darkMuted: '#AC928A',
  },
  {
    lightBg: '#DFE4D9',
    lightText: '#2C3724',
    lightMuted: '#58664E',
    darkBg: '#283022',
    darkText: '#E0E8D8',
    darkMuted: '#96A68B',
  },
  {
    lightBg: '#E4DFEA',
    lightText: '#332840',
    lightMuted: '#645478',
    darkBg: '#2C2535',
    darkText: '#E5DFEC',
    darkMuted: '#9F91B0',
  },
  {
    lightBg: '#DAE4E5',
    lightText: '#20373A',
    lightMuted: '#4C6B70',
    darkBg: '#213032',
    darkText: '#D8E5E7',
    darkMuted: '#8FA6AA',
  },
  {
    lightBg: '#EAE3D6',
    lightText: '#3B321F',
    lightMuted: '#6F6146',
    darkBg: '#332D1F',
    darkText: '#ECE4D4',
    darkMuted: '#ACA084',
  },
];

export function hashTitle(title: string): number {
  let hash = 5381;
  const normalized = title.trim().toLowerCase();
  for (let i = 0; i < normalized.length; i += 1) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getPlaceholderPalette(title: string): PlaceholderPalette {
  const index = hashTitle(title) % PALETTES.length;
  return PALETTES[index] ?? PALETTES[0];
}
