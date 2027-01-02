import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'assets');
const PUBLIC_DIR = path.join(ROOT, 'public');
const LOGO_SVG_PATH = path.join(ASSETS_DIR, 'logo.svg');
const LOGO_ON_BLACK_SVG_PATH = path.join(ASSETS_DIR, 'logo-on-black.svg');

const BLACK = { r: 0, g: 0, b: 0, alpha: 1 };
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

const LOGO_SVG = fs.readFileSync(LOGO_SVG_PATH);

/**
 * Renders assets/logo.svg scaled to a target width ratio inside a square canvas.
 */
async function renderCentered({ size, widthRatio, background, flatten = false, outputPath }) {
  const targetWidth = Math.round(size * widthRatio);
  const logoBuffer = await sharp(LOGO_SVG, { density: 300 })
    .resize({ width: targetWidth, fit: 'contain', withoutEnlargement: false })
    .png()
    .toBuffer();

  const meta = await sharp(logoBuffer).metadata();
  const left = Math.round((size - (meta.width ?? targetWidth)) / 2);
  const top = Math.round((size - (meta.height ?? targetWidth)) / 2);

  let pipeline = sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background,
    },
  }).composite([{ input: logoBuffer, left, top }]);

  if (flatten) {
    pipeline = pipeline.flatten({ background: '#000000' });
  }

  await pipeline.png({ compressionLevel: 9 }).toFile(outputPath);
  const outMeta = await sharp(outputPath).metadata();
  console.log(
    `Generated ${path.relative(ROOT, outputPath)} (${outMeta.width}x${outMeta.height}, art ${meta.width}x${meta.height})`
  );
}

async function generateSolidBackground(size, outputPath) {
  await sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: BLACK,
    },
  })
    .flatten({ background: '#000000' })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
  console.log(`Generated ${path.relative(ROOT, outputPath)} (${size}x${size} solid #000000)`);
}

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });

  // Android / @capacitor/assets PNGs in assets/
  await renderCentered({
    size: 1024,
    widthRatio: 0.70,
    background: BLACK,
    flatten: true,
    outputPath: path.join(ASSETS_DIR, 'icon-only.png'),
  });

  // Adaptive icon foreground: white artwork strictly inside the central 60% safe zone
  await renderCentered({
    size: 1024,
    widthRatio: 0.58,
    background: TRANSPARENT,
    flatten: false,
    outputPath: path.join(ASSETS_DIR, 'icon-foreground.png'),
  });

  await generateSolidBackground(1024, path.join(ASSETS_DIR, 'icon-background.png'));

  // Splash screens: 2732x2732 solid black with artwork centered at 25% of width
  await renderCentered({
    size: 2732,
    widthRatio: 0.25,
    background: BLACK,
    flatten: true,
    outputPath: path.join(ASSETS_DIR, 'splash.png'),
  });

  await renderCentered({
    size: 2732,
    widthRatio: 0.25,
    background: BLACK,
    flatten: true,
    outputPath: path.join(ASSETS_DIR, 'splash-dark.png'),
  });

  // PWA & browser icons in public/
  await renderCentered({
    size: 192,
    widthRatio: 0.70,
    background: BLACK,
    flatten: true,
    outputPath: path.join(PUBLIC_DIR, 'pwa-192x192.png'),
  });

  await renderCentered({
    size: 512,
    widthRatio: 0.70,
    background: BLACK,
    flatten: true,
    outputPath: path.join(PUBLIC_DIR, 'pwa-512x512.png'),
  });

  // Maskable 512x512: artwork inside central 60% safe zone on solid #000000
  await renderCentered({
    size: 512,
    widthRatio: 0.58,
    background: BLACK,
    flatten: true,
    outputPath: path.join(PUBLIC_DIR, 'pwa-maskable-512x512.png'),
  });

  // iOS apple-touch-icon (180x180 opaque PNG on solid #000000)
  await renderCentered({
    size: 180,
    widthRatio: 0.70,
    background: BLACK,
    flatten: true,
    outputPath: path.join(PUBLIC_DIR, 'apple-touch-icon.png'),
  });

  // Browser favicon SVG matching the new logo-on-black artwork with rounded corners
  const faviconSvg = fs
    .readFileSync(LOGO_ON_BLACK_SVG_PATH, 'utf8')
    .replace(
      '<rect width="1024" height="1024" fill="#000000" />',
      '<rect width="1024" height="1024" rx="200" fill="#000000" />'
    );
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon.svg'), faviconSvg, 'utf8');
  console.log('Generated public/icon.svg');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
