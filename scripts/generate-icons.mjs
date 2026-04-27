import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const input = 'assets/icon.svg';
const outDir = 'public/icons';
const sizes = [16, 32, 48, 128];

await fs.mkdir(outDir, { recursive: true });

for (const size of sizes) {
  await sharp(input)
    .resize(size, size)
    .png()
    .toFile(path.join(outDir, `${size}.png`));
}

console.log('Icons generated in public/icons');
