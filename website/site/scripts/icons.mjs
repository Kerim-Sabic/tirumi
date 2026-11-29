// Renders the favicon SVG to PNG icons and the 512 px logo used in JSON-LD.
import sharp from 'sharp';
import fs from 'node:fs';
const svg = fs.readFileSync('public/favicon.svg');
for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['logo-512.png', 512]]) {
  await sharp(svg, { density: Math.ceil((size / 32) * 72) }).resize(size, size).png().toFile(`public/${name}`);
  console.log(name);
}
