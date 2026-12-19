// NCC launch screens from the LimeLog/NCC logo kit (limecore#140).
//
// Rewrites every android/app/src/main/res/drawable*/splash.webp at its existing
// size: the mark centred on the kit's own colours, white with the colour mark in
// the light buckets, #141F33 with the white-arch mark in the night ones. Not
// capacitor-assets: it also writes splash.png files and reformats
// AndroidManifest.xml, which this repo does not want.
//
//   node scripts/build-splash.mjs
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRAND = join(ROOT, 'resources', 'brand');
const RES = join(ROOT, 'android', 'app', 'src', 'main', 'res');

const LIGHT = { bg: '#FFFFFF', svg: 'ncc-mark-color.svg', box: 196, mark: 154 };
const NIGHT = { bg: '#141F33', svg: 'ncc-adaptive-foreground.svg', box: 140, mark: 108 };
const MARK_SHARE = 0.3; // the visible mark's width, as a share of the shorter side

async function splash(w, h, theme) {
  const short = Math.min(w, h);
  const boxPx = Math.round((short * MARK_SHARE * theme.box) / theme.mark);
  const mark = await sharp(await readFile(join(BRAND, theme.svg)), { density: (72 * boxPx) / theme.box })
    .resize(boxPx, boxPx)
    .png()
    .toBuffer();
  return sharp({ create: { width: w, height: h, channels: 4, background: theme.bg } })
    .composite([{ input: mark, left: Math.round((w - boxPx) / 2), top: Math.round((h - boxPx) / 2) }])
    .webp({ quality: 95 })
    .toBuffer();
}

let n = 0;
for (const dir of (await readdir(RES)).filter((d) => d.startsWith('drawable')).sort()) {
  const file = join(RES, dir, 'splash.webp');
  if (!(await stat(file).catch(() => null))) continue;
  const { width, height } = await sharp(file).metadata();
  await writeFile(file, await splash(width, height, dir.includes('night') ? NIGHT : LIGHT));
  n++;
}
console.log(`splash screens rewritten: ${n}`);
