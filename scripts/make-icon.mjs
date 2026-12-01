// Draws the app icon (the time disc as an engraved dial on rag paper, its
// time left in the printer's vermilion) and the menu bar template icon as
// PNGs, without image libraries.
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

// Signed distance to the rounded square of margin m and corner radius r.
function roundedSquare(x, y, m, r) {
  const qx = Math.abs(x - 0.5) - (0.5 - m - r);
  const qy = Math.abs(y - 0.5) - (0.5 - m - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Distance from p to the segment from the centre along angle `a` (turns), length len.
function toRay(dx, dy, a, len) {
  const ux = Math.sin(a * 2 * Math.PI), uy = -Math.cos(a * 2 * Math.PI);
  const t = Math.min(Math.max(dx * ux + dy * uy, 0), len);
  return Math.hypot(dx - ux * t, dy - uy * t);
}

// The app's own tokens (src/styles.css, light scheme).
const paper = hex("#F4ECD8"), face = hex("#FBF6E9"), ink = hex("#2A2119"), sun = hex("#A8321E"), drained = hex("#E8DCC3");
const laid = hex("#E9DFC7"), chain = hex("#E2D6BA");
const M = 0.085, CORNER = 0.19; // tile margin and corner, as macOS icons
const R = 0.335; // disc rim
const RI = 0.272; // wedge radius
const W = 0.019; // ink line width
const app = render(1024, (x, y) => {
  const sd = roundedSquare(x, y, M, CORNER);
  // A soft shadow under the tile, as the system icons have.
  if (sd > 0) {
    const s = roundedSquare(x, y - 0.012, M, CORNER);
    const a = 0.32 * Math.exp(-Math.max(s, 0) / 0.012);
    return a > 0.004 ? [0, 0, 0, a] : null;
  }
  const dx = x - 0.5, dy = y - 0.5, d = Math.hypot(dx, dy), t = turn(dx, dy);
  // The page: rag paper with laid and chain lines, inside a printed double
  // rule, and a hairline edge.
  if (sd > -0.006) return [...hex("#CDBB97"), 1];
  if (d > R + W / 2) {
    const near = (v, step, w) => { const f = (((v / step) % 1) + 1) % 1; return Math.min(f, 1 - f) * step < w; };
    if (Math.abs(sd + 0.035) < 0.006 || Math.abs(sd + 0.052) < 0.0022) return [...ink, 1];
    if (near(x - 0.5, 0.12, 0.0022)) return [...chain, 1];
    if (near(y, 0.012, 0.0014)) return [...laid, 1];
    return [...paper, 1];
  }
  // The rim and the hour ticks.
  if (Math.abs(d - R) <= W / 2) return [...ink, 1];
  if (Math.abs(d - (R - 0.026)) <= W / 5) return [...ink, 1];
  const hour = Math.round(t * 12) / 12;
  if (d > R - 0.05 && d < R - 0.012 && toRay(dx, dy, hour, 1) < W / 2.2) return [...ink, 1];
  // The centre knob.
  if (d < 0.016) return [...face, 1];
  if (d < 0.046) return [...ink, 1];
  // The wedge, outlined in ink like the disc in the app.
  const inWedge = t < LEFT;
  if (d <= RI + W / 2) {
    if (toRay(dx, dy, 0, RI) < W / 2 || toRay(dx, dy, LEFT, RI) < W / 2) return [...ink, 1];
    if (inWedge && Math.abs(d - RI) <= W / 2) return [...ink, 1];
    if (d <= RI) return [...(inWedge ? sun : drained), 1];
  }
  return [...face, 1];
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
