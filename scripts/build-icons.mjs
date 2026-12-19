// Builds every NCC icon from the brand sources in resources/brand/ (the
// LimeLog/NCC logo kit, limecore#140: the NCC app icon and favicon, SVG).
//
//   node scripts/build-icons.mjs        (npm run icons also runs capacitor-assets)
//
// Outputs, all derived, none hand-edited:
//   resources/icon.png               1024  rounded dark app icon (Electron, Linux)
//   resources/icon-512.png            512  same, Linux installer icon
//   resources/icon.ico                     Windows icon, 16 to 256
//   resources/icon-background.png    1024  solid brand colour: Android adaptive background
//   resources/icon-foreground.png    1024  the mark alone on transparent, inside
//                                          Android's safe zone: adaptive foreground
//   resources/icon-only.png          1024  background + foreground, flat: legacy launchers
//   public/favicon.svg, favicon.ico, favicon-32.png   the kit's favicon masters
//   public/favicon.png, apple-touch-icon.png  180     full-bleed square for iOS
//   public/icon-192.png, icon-512.png, icon-maskable-512.png   web app icons
//   fastlane/metadata/android/en-US/images/icon.png  512   F-Droid listing icon
//
// Android adaptive icons are masked by the system (circle, squircle, ...) and
// only the middle ~61% is guaranteed visible, so the foreground is the mark
// at 58% of the canvas width, never the rounded-square icon (it would show as
// a square inside the mask). `capacitor-assets generate --android` then makes
// the mipmap buckets from the three adaptive files.
import sharp from 'sharp';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'resources', 'brand');
const RES = join(ROOT, 'resources');
const PUB = join(ROOT, 'public');
const FDROID = join(ROOT, 'fastlane', 'metadata', 'android', 'en-US', 'images');

const BG = '#141F33'; // the app icon's own background
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

const read = (f) => readFile(join(BRAND, f));
const appIconSvg = await read('ncc-app-icon-dark.svg');
const foregroundSvg = await read('ncc-adaptive-foreground.svg');

/** An SVG (viewBox side `box`) as a PNG buffer, size px square. */
const render = (svg, size, box = 140) => sharp(svg, { density: (72 * size) / box }).resize(size, size).png().toBuffer();

/** The same icon on a full-bleed square (no rounded corners, no transparency). */
const square = async (size, markScale = 1) => {
  const mark = await render(foregroundSvg, Math.round(size * markScale));
  const off = Math.round((size - Math.round(size * markScale)) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: mark, left: off, top: off }])
    .png()
    .toBuffer();
};

/** A multi-size .ico of PNG entries (Vista+ reads PNG-compressed icons). */
function ico(entries) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(entries.length, 4);
  let offset = 6 + 16 * entries.length;
  const dir = entries.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...entries.map((e) => e.png)]);
}

// ── Desktop ────────────────────────────────────────────────────────────────
await writeFile(join(RES, 'icon.png'), await render(appIconSvg, 1024));
await writeFile(join(RES, 'icon-512.png'), await render(appIconSvg, 512));
await writeFile(
  join(RES, 'icon.ico'),
  ico(await Promise.all([16, 24, 32, 48, 64, 128, 256].map(async (size) => ({ size, png: await render(appIconSvg, size) })))),
);

// ── Android adaptive ───────────────────────────────────────────────────────
const SIZE = 1024;
const MARK = 0.58 / (108 / 140); // the mark spans 108 of the SVG's 140 units
const markPx = Math.round(SIZE * MARK);
const mark = await render(foregroundSvg, markPx);
const at = Math.round((SIZE - markPx) / 2);
const solid = () => sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: BG } });
await solid().png().toFile(join(RES, 'icon-background.png'));
await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: CLEAR } })
  .composite([{ input: mark, left: at, top: at }])
  .png()
  .toFile(join(RES, 'icon-foreground.png'));
await solid().composite([{ input: mark, left: at, top: at }]).png().toFile(join(RES, 'icon-only.png'));

// ── Web ────────────────────────────────────────────────────────────────────
// The browser tab's SVG favicon switches with the tab: the kit's navy arch and
// stem (#152A49) vanish on a dark tab, so under prefers-color-scheme: dark they
// take the white the kit's own dark app icon uses. The cyan and cobalt routes
// stay. The kit master is untouched; the .ico and PNG fallbacks stay the colour
// mark (they do not follow the scheme).
const faviconSvg = (await read('ncc-favicon-color.svg'))
  .toString()
  .replaceAll('stroke="#152A49"', 'class="ink" stroke="#152A49"')
  .replace(/(<svg[^>]*>)/, '$1\n<style>@media (prefers-color-scheme: dark) { .ink { stroke: #FFFFFF; } }</style>');
await writeFile(join(PUB, 'favicon.svg'), faviconSvg);
await copyFile(join(BRAND, 'ncc-favicon-color.ico'), join(PUB, 'favicon.ico'));
await writeFile(join(PUB, 'favicon-32.png'), await render(await read('ncc-favicon-color.svg'), 32, 64));
const touch = await square(180); // as the app icon, square; iOS rounds it
await writeFile(join(PUB, 'favicon.png'), touch);
await writeFile(join(PUB, 'apple-touch-icon.png'), touch);
await writeFile(join(PUB, 'icon-192.png'), await render(appIconSvg, 192));
await writeFile(join(PUB, 'icon-512.png'), await render(appIconSvg, 512));
// Maskable: full bleed, the mark well inside the 80% safe circle.
await writeFile(join(PUB, 'icon-maskable-512.png'), await square(512, 0.85));

// ── F-Droid listing ────────────────────────────────────────────────────────
await mkdir(FDROID, { recursive: true });
await writeFile(join(FDROID, 'icon.png'), await render(appIconSvg, 512));

console.log('Wrote desktop, Android adaptive, web and F-Droid icons from resources/brand/.');
