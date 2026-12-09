// Dependency-free rasterization of our code-native app mark, matching icons/icon.svg.
import { deflateSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';
const crc32 = buffer => {
  let crc = 0xffffffff;
  for (const byte of buffer) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1)); }
  return (crc ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const name = Buffer.from(type), size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([size, name, data, crc]);
}
const circle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const rect = (x, y, l, t, w, h) => x >= l && x <= l + w && y >= t && y <= t + h;
function pixel(x, y) {
  if (circle(x, y, 383, 357, 15)) return [229, 158, 114];
  if (circle(x, y, 169, 156, 24) || rect(x, y, 149, 208, 40, 163)
    || rect(x, y, 263, 155, 40, 170) || rect(x, y, 229, 208, 129, 37)
    || rect(x, y, 303, 333, 55, 38)
    || (circle(x, y, 318, 316, 55) && x <= 318 && y >= 316 && !circle(x, y, 323, 313, 20))) return [244, 247, 245];
  return [18, 75, 66];
}
for (const size of [180, 192, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const rgb = [0, 0, 0];
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const sample = pixel((x + (sx + .5) / 2) * 512 / size, (y + (sy + .5) / 2) * 512 / size);
      sample.forEach((v, i) => { rgb[i] += v / 4; });
    }
    const offset = y * (size * 3 + 1) + 1 + x * 3;
    rgb.forEach((v, i) => { raw[offset + i] = Math.round(v); });
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 2;
  const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  await writeFile(new URL(`../icons/${size === 180 ? 'apple-touch-icon' : `icon-${size}`}.png`, import.meta.url), png);
}
console.log('Vytvořeny ikony 180, 192 a 512 px.');
