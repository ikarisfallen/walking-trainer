// Draws the app icons (icon-192.png, icon-512.png, apple-touch-icon.png) with no image library: four quarter notes
// walking upward on a dark background. Run from the repo root: node tools/make-icons.js
const fs = require('fs'), zlib = require('zlib');

const BG = [0x0f, 0x14, 0x1a], INK = [0x5b, 0x86, 0xf7], LINE = [0x2a, 0x36, 0x48];

// Everything is described on a 0..1 square and kept inside the middle 80%, the safe zone of a maskable icon.
const NOTES = [[0.26, 0.66], [0.42, 0.56], [0.58, 0.46], [0.74, 0.36]];
const HEAD_RX = 0.062, HEAD_RY = 0.046, TILT = -0.35, STEM_W = 0.016, STEM_H = 0.2;
const STAFF = [0.36, 0.46, 0.56, 0.66, 0.76], STAFF_W = 0.007;

function colourAt(x, y) {
  for (const [cx, cy] of NOTES) {
    const dx = x - cx, dy = y - cy, c = Math.cos(TILT), s = Math.sin(TILT);
    const u = (dx * c - dy * s) / HEAD_RX, v = (dx * s + dy * c) / HEAD_RY;
    if (u * u + v * v <= 1) return INK;
    const sx = cx + HEAD_RX * 0.86;
    if (x >= sx - STEM_W && x <= sx && y <= cy && y >= cy - STEM_H) return INK;
  }
  if (x > 0.14 && x < 0.86) for (const ly of STAFF) if (Math.abs(y - ly) <= STAFF_W / 2) return LINE;
  return BG;
}

function crc32(buf) {
  let c, crc = ~0;
  for (let i = 0; i < buf.length; i++) { c = (crc ^ buf[i]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; crc = (crc >>> 8) ^ c; }
  return ~crc >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size) {
  const SS = 4, raw = Buffer.alloc(size * (size * 3 + 1));
  for (let py = 0; py < size; py++) {
    const row = py * (size * 3 + 1); raw[row] = 0;
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) { const col = colourAt((px + (a + 0.5) / SS) / size, (py + (b + 0.5) / SS) / size); sum[0] += col[0]; sum[1] += col[1]; sum[2] += col[2]; }
      for (let k = 0; k < 3; k++) raw[row + 1 + px * 3 + k] = Math.round(sum[k] / (SS * SS));
    }
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(name, png(size));
  console.log(name, size);
}
