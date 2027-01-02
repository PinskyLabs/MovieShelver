import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'assets');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SRC_ASSETS_DIR = path.join(ROOT, 'src', 'assets');
const SOURCE_PATH = path.join(ASSETS_DIR, 'logo-source.png');

/**
 * Sample background color from the four corners of the source raster image.
 */
async function sampleCornerBg(inputPath) {
  const { data, info } = await sharp(inputPath).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const coords = [
    [4, 4],
    [W - 5, 4],
    [4, H - 5],
    [W - 5, H - 5],
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const [x, y] of coords) {
    const i = (y * W + x) * C;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
  }
  r = Math.round(r / coords.length);
  g = Math.round(g / coords.length);
  b = Math.round(b / coords.length);
  const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return { r, g, b, alpha: 1, hex };
}

/**
 * Extracts a crisp transparent cutout from assets/logo-source.png while preserving
 * the dark-charcoal film frame windows (#101012, RGB ~15..19) as 100% opaque.
 *
 * Strategy:
 * 1. Flood-fill from all 4 image edges through background pixels (near corner bg).
 * 2. Also mark enclosed pure-black sprocket-hole components (max RGB <= 6) whose
 *    interior is strictly darker than the charcoal film windows (RGB >= 15).
 * 3. Smoothly un-premultiply the 1-2px anti-aliased fringe adjacent to transparent
 *    background pixels so there is zero dark halo on light surfaces.
 * 4. Trim to the tight artwork bounding box.
 */
async function extractTransparentLogo(inputPath, bg) {
  const { data, info } = await sharp(inputPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const out = Buffer.from(data);

  const distFromBg = (idx) => {
    const r = data[idx] - bg.r;
    const g = data[idx + 1] - bg.g;
    const b = data[idx + 2] - bg.b;
    return Math.max(Math.abs(r), Math.abs(g), Math.abs(b));
  };

  // 1 = outer background, 2 = enclosed sprocket-hole background
  const mask = new Uint8Array(W * H);

  // BFS flood-fill from image borders for outer background (allow slight JPEG/PNG noise <= 10)
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const p = y * W + x;
    if (mask[p] !== 0) return;
    if (distFromBg(p * 4) <= 10) {
      mask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < W; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, H - 1);
  }
  for (let y = 0; y < H; y++) {
    tryEnqueue(0, y);
    tryEnqueue(W - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % W;
    const y = (p - x) / W;
    tryEnqueue(x - 1, y);
    tryEnqueue(x + 1, y);
    tryEnqueue(x, y - 1);
    tryEnqueue(x, y + 1);
  }

  // Identify enclosed pure-black sprocket holes using connected components (area 500..6000 px)
  // so 1px dark specks along the charcoal film windows are never punched out.
  const visited = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) {
    if (mask[p] !== 0 || visited[p] !== 0) continue;
    if (distFromBg(p * 4) > 8) continue;

    const comp = [];
    const bfs = [p];
    visited[p] = 1;
    let bHead = 0;
    while (bHead < bfs.length) {
      const cp = bfs[bHead++];
      comp.push(cp);
      const cx = cp % W;
      const cy = (cp - cx) / W;
      const nbs = [
        [cx - 1, cy],
        [cx + 1, cy],
        [cx, cy - 1],
        [cx, cy + 1],
      ];
      for (const [nx, ny] of nbs) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const np = ny * W + nx;
        if (mask[np] === 0 && visited[np] === 0 && distFromBg(np * 4) <= 10) {
          visited[np] = 1;
          bfs.push(np);
        }
      }
    }

    if (comp.length >= 500 && comp.length <= 6000) {
      for (const cp of comp) {
        mask[cp] = 2;
      }
    }
  }

  // Make masked pixels transparent
  for (let p = 0; p < W * H; p++) {
    if (mask[p] !== 0) {
      out[p * 4 + 3] = 0;
    }
  }

  // Feather & un-premultiply 1px anti-aliased edge ring next to transparent pixels
  // against #000000 so dark edge pixels become translucent warm cream/brown/teal/amber
  // instead of creating a dark ring on light backgrounds.
  const isNearBg = (p) => {
    const x = p % W;
    const y = (p - x) / W;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && mask[ny * W + nx] !== 0) {
          return true;
        }
      }
    }
    return false;
  };

  for (let p = 0; p < W * H; p++) {
    if (mask[p] !== 0) continue;
    const i = p * 4;
    const maxC = Math.max(data[i], data[i + 1], data[i + 2]);
    // Only soften dark edge transition pixels touching pure background
    if (maxC < 110 && isNearBg(p)) {
      const alphaNorm = Math.min(1, Math.max(0, (maxC - 8) / 102));
      if (alphaNorm <= 0.02) {
        out[i + 3] = 0;
      } else {
        out[i] = Math.min(255, Math.round(data[i] / alphaNorm));
        out[i + 1] = Math.min(255, Math.round(data[i + 1] / alphaNorm));
        out[i + 2] = Math.min(255, Math.round(data[i + 2] / alphaNorm));
        out[i + 3] = Math.round(alphaNorm * 255);
      }
    }
  }

  // Trim strictly to non-transparent bounding box
  let minX = W;
  let maxX = 0;
  let minY = H;
  let maxY = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (out[(y * W + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;
  const trimmed = await sharp(out, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: minX, top: minY, width: cropW, height: cropH })
    .png()
    .toBuffer();

  console.log(`Extracted transparent logo (${cropW}x${cropH}) from ${W}x${H} source (bg ${bg.hex})`);
  return { buffer: trimmed, width: cropW, height: cropH };
}

/**
 * Renders the logo buffer centered at target width ratio inside a square canvas.
 */
async function renderCentered({
  logoBuffer,
  size,
  widthRatio,
  background,
  flatten = false,
  bgHex,
  outputPath,
}) {
  const targetWidth = Math.round(size * widthRatio);
  const resized = await sharp(logoBuffer)
    .resize({ width: targetWidth, fit: 'contain', kernel: 'lanczos3' })
    .png()
    .toBuffer();

  const meta = await sharp(resized).metadata();
  const left = Math.round((size - (meta.width ?? targetWidth)) / 2);
  const top = Math.round((size - (meta.height ?? targetWidth)) / 2);

  let pipeline = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background,
    },
  }).composite([{ input: resized, left, top }]);

  if (flatten) {
    pipeline = pipeline.flatten({ background: bgHex });
  }

  await pipeline.png({ compressionLevel: 9 }).toFile(outputPath);
  const outMeta = await sharp(outputPath).metadata();
  console.log(
    `Generated ${path.relative(ROOT, outputPath)} (${outMeta.width}x${outMeta.height}, art ${meta.width}x${meta.height})`
  );
}

async function generateSolidBackground(size, bg, outputPath) {
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: bg.r, g: bg.g, b: bg.b, alpha: 1 },
    },
  })
    .flatten({ background: bg.hex })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
  console.log(`Generated ${path.relative(ROOT, outputPath)} (${size}x${size} solid ${bg.hex})`);
}

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(SRC_ASSETS_DIR, { recursive: true });

  const bg = await sampleCornerBg(SOURCE_PATH);
  const bgRgba = { r: bg.r, g: bg.g, b: bg.b, alpha: 1 };
  const transparentBg = { r: 0, g: 0, b: 0, alpha: 0 };

  // Clean transparent cutout for adaptive icon foreground, top bar, and Share card
  const cutout = await extractTransparentLogo(SOURCE_PATH, bg);

  // Android / @capacitor/assets PNGs in assets/
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 1024,
    widthRatio: 0.72,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(ASSETS_DIR, 'icon-only.png'),
  });

  // Adaptive icon foreground: artwork strictly inside the central 60% safe zone
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 1024,
    widthRatio: 0.58,
    background: transparentBg,
    flatten: false,
    bgHex: bg.hex,
    outputPath: path.join(ASSETS_DIR, 'icon-foreground.png'),
  });

  await generateSolidBackground(1024, { ...bgRgba, hex: bg.hex }, path.join(ASSETS_DIR, 'icon-background.png'));

  // Splash screens: 2732x2732 solid background color with artwork centered at 25% of width
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 2732,
    widthRatio: 0.25,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(ASSETS_DIR, 'splash.png'),
  });

  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 2732,
    widthRatio: 0.25,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(ASSETS_DIR, 'splash-dark.png'),
  });

  // PWA & browser icons in public/
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 192,
    widthRatio: 0.72,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(PUBLIC_DIR, 'pwa-192x192.png'),
  });

  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 512,
    widthRatio: 0.72,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(PUBLIC_DIR, 'pwa-512x512.png'),
  });

  // Maskable 512x512: artwork inside central 60% safe zone on solid background color
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 512,
    widthRatio: 0.58,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'),
  });

  // iOS apple-touch-icon (180x180 opaque PNG on solid background color)
  await renderCentered({
    logoBuffer: cutout.buffer,
    size: 180,
    widthRatio: 0.72,
    background: bgRgba,
    flatten: true,
    bgHex: bg.hex,
    outputPath: path.join(PUBLIC_DIR, 'apple-touch-icon.png'),
  });

  // Crisp full-color transparent logo asset used by BrandIcon (top bar) and ShareCard footer
  await sharp(cutout.buffer)
    .resize({ width: 256, fit: 'contain', kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toFile(path.join(SRC_ASSETS_DIR, 'brand-logo.png'));
  console.log('Generated src/assets/brand-logo.png');

  // Browser favicon SVG wrapping the full-color PNG artwork on a rounded solid-bg square
  const faviconArt = await sharp(cutout.buffer)
    .resize({ width: 184, fit: 'contain', kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const faviconMeta = await sharp(faviconArt).metadata();
  const fLeft = Math.round((256 - (faviconMeta.width ?? 184)) / 2);
  const fTop = Math.round((256 - (faviconMeta.height ?? 117)) / 2);
  const faviconBase64 = faviconArt.toString('base64');
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <rect width="256" height="256" rx="50" fill="${bg.hex}" />
  <image href="data:image/png;base64,${faviconBase64}" x="${fLeft}" y="${fTop}" width="${faviconMeta.width}" height="${faviconMeta.height}" />
</svg>
`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon.svg'), faviconSvg, 'utf8');
  console.log('Generated public/icon.svg');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
