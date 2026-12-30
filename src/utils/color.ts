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

function hexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const num = parseInt(cleaned, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

/**
 * Builds a subtle ambient drop shadow tinted with the poster's prominent color.
 */
export function buildPosterShadow(hex: string, isDark: boolean): string {
  const rgb = hexToRgb(hex);
  if (!rgb) {
    return isDark
      ? '0 4px 14px rgba(0, 0, 0, 0.45)'
      : '0 2px 10px rgba(31, 29, 26, 0.08)';
  }
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const boostedS = s > 0.06 ? Math.min(0.62, Math.max(s * 1.35, 0.24)) : s;
  const tunedL = isDark
    ? Math.max(0.38, Math.min(0.56, l))
    : Math.max(0.28, Math.min(0.5, l));
  const [sr, sg, sb] = hslToRgb(h, boostedS, tunedL);

  if (isDark) {
    return `0 10px 26px -6px rgba(${sr}, ${sg}, ${sb}, 0.42), 0 3px 10px -2px rgba(${sr}, ${sg}, ${sb}, 0.24)`;
  }
  return `0 10px 22px -6px rgba(${sr}, ${sg}, ${sb}, 0.34), 0 3px 8px -2px rgba(${sr}, ${sg}, ${sb}, 0.18)`;
}

const dominantColorCache = new Map<string, string | null>();
const inflightColorProbes = new Map<string, Promise<string | null>>();

/**
 * Extracts the most prominent color from a remote poster URL using a separate
 * CORS-anonymous probe Image so the visible <img> never breaks on non-CORS hosts.
 */
export function extractDominantColor(url: string): Promise<string | null> {
  const trimmed = url.trim();
  if (!trimmed) return Promise.resolve(null);
  if (dominantColorCache.has(trimmed)) {
    return Promise.resolve(dominantColorCache.get(trimmed) ?? null);
  }
  const inflight = inflightColorProbes.get(trimmed);
  if (inflight) return inflight;

  const promise = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const finish = (color: string | null) => {
      dominantColorCache.set(trimmed, color);
      inflightColorProbes.delete(trimmed);
      resolve(color);
    };

    img.onload = () => {
      try {
        const w = 16;
        const h = 24;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        const buckets = new Map<number, { weight: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3] ?? 0;
          if (a < 180) continue;
          const r = data[i] ?? 0;
          const g = data[i + 1] ?? 0;
          const b = data[i + 2] ?? 0;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const sat = max === 0 ? 0 : (max - min) / max;

          let weight = 0.35 + sat * 1.4;
          if (lum < 22 || lum > 238) {
            weight *= 0.15;
          }

          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const existing = buckets.get(key);
          if (existing) {
            existing.weight += weight;
            existing.r += r * weight;
            existing.g += g * weight;
            existing.b += b * weight;
          } else {
            buckets.set(key, {
              weight,
              r: r * weight,
              g: g * weight,
              b: b * weight,
            });
          }
        }

        let best: { weight: number; r: number; g: number; b: number } | null = null;
        for (const bucket of buckets.values()) {
          if (!best || bucket.weight > best.weight) {
            best = bucket;
          }
        }

        if (!best || best.weight <= 0) {
          finish(null);
          return;
        }
        finish(rgbToHex(best.r / best.weight, best.g / best.weight, best.b / best.weight));
      } catch {
        finish(null);
      }
    };

    img.onerror = () => finish(null);
    img.src = trimmed;
  });

  inflightColorProbes.set(trimmed, promise);
  return promise;
}

