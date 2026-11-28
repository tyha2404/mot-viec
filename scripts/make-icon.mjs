// Draws the app icon (a marigold time disc with a wedge left) and the
// menu bar template icon as PNGs, without image libraries.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

function png(w, h, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// shade(x, y) in 0..1 coordinates returns [r, g, b, a] or null; 4x4 supersampling.
function render(size, shade) {
  const out = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const c = shade((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
          if (c) { r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3]; }
        }
      const i = (y * size + x) * 4;
      if (a > 0) { out[i] = r / a; out[i + 1] = g / a; out[i + 2] = b / a; }
      out[i + 3] = (a / (S * S)) * 255;
    }
  return out;
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// Angle clockwise from 12 o'clock, 0..1.
const turn = (dx, dy) => ((Math.atan2(dx, -dy) / (2 * Math.PI)) + 1) % 1;
const LEFT = 0.7; // fraction of the disc still to go

function inRoundedSquare(x, y, m, r) {
  const qx = Math.max(Math.abs(x - 0.5) - (0.5 - m - r), 0);
  const qy = Math.max(Math.abs(y - 0.5) - (0.5 - m - r), 0);
  return Math.hypot(qx, qy) <= r;
}

const ground = hex("#1C2030"), sun = hex("#F2A007"), dim = hex("#2D3346"), knob = hex("#EDEFF3");
const app = render(1024, (x, y) => {
  if (!inRoundedSquare(x, y, 0.08, 0.19)) return null;
  const dx = x - 0.5, dy = y - 0.5, d = Math.hypot(dx, dy);
  if (d < 0.045) return [...knob, 1];
  if (d < 0.3) return [...(turn(dx, dy) < LEFT ? sun : dim), 1];
  return [...ground, 1];
});
writeFileSync("src-tauri/icons/source.png", png(1024, 1024, app));

// Menu bar template icon: black + alpha, 44px (@2x of 22pt).
const tray = render(44, (x, y) => {
  const dx = x - 0.5, dy = y - 0.5, d = Math.hypot(dx, dy);
  if (d > 0.44) return null;
  if (d > 0.36) return [0, 0, 0, 1];
  if (d < 0.3 && turn(dx, dy) < LEFT) return [0, 0, 0, 1];
  return null;
});
writeFileSync("src-tauri/icons/tray.png", png(44, 44, tray));
console.log("icons written");
