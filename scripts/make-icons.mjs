// Builds every app icon (home screen, install prompt, favicon) from ONE file: public/shield-icon.png
// Run it with:  npm run icons     (needs `npm install` once first)
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'public', 'shield-icon.png');
if (!existsSync(src)) {
  console.error('Missing public/shield-icon.png. Put your shield logo there first.');
  process.exit(1);
}

// The logo sits on a black square. Trim the black border, then place the shield in the middle of a
// square black tile. The shield takes up about 62% of the tile, so Android's round or squircle mask never cuts it.
const BG = { r: 0, g: 0, b: 0, alpha: 1 };
const SHIELD_SHARE = 0.62;

const shield = await sharp(src).trim({ background: '#000000', threshold: 24 }).toBuffer();

async function tile(size, share = SHIELD_SHARE) {
  const inner = Math.round(size * share);
  const resized = await sharp(shield)
    .resize({ width: inner, height: inner, fit: 'inside', background: BG })
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: BG } })
    .composite([{ input: resized, gravity: 'centre' }])
    .png();
}

const out = (name) => path.join(root, 'public', name);
const jobs = [
  ['meditrust-icon-192.png', 192, SHIELD_SHARE],
  ['meditrust-icon-512.png', 512, SHIELD_SHARE],
  ['apple-touch-icon.png', 180, 0.72], // iPhone adds its own rounded corners, so the shield can be a bit larger
  ['favicon-48.png', 48, 0.86],
];
for (const [name, size, share] of jobs) {
  await (await tile(size, share)).toFile(out(name));
  console.log('wrote public/' + name);
}
console.log('Done. Commit the new files in public/.');
