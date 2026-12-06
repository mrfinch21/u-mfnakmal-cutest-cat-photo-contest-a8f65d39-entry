// Mochi — an original kitten portrait, drawn pixel by pixel.
// Deterministic: no network, no clock, no unseeded randomness.
// Writes /output/entry.png — 1024x1024 PNG, at most 1 MiB.
//
// The picture is a hand-built vector-style illustration of a ginger kitten:
// huge glossy eyes, pink nose, tiny tongue, a bow on one ear, a yarn ball
// beside her paws. Every shape below is computed from fixed numbers, so
// every run produces byte-identical output.
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---------- deterministic PRNG (mulberry32, fixed seed) ----------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PRNG_SEED = 20261206; // fixed seed: same picture on every run
const rand = mulberry32(PRNG_SEED);

// ---------- framebuffer ----------
const fb = new Uint8Array(W * H * 4);
type RGB = [number, number, number];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4;
  const ia = 1 - a;
  fb[i] = Math.round(c[0] * a + fb[i] * ia);
  fb[i + 1] = Math.round(c[1] * a + fb[i + 1] * ia);
  fb[i + 2] = Math.round(c[2] * a + fb[i + 2] * ia);
  fb[i + 3] = 255;
}

function ellipse(
  cx: number, cy: number, rx: number, ry: number,
  c: RGB, alpha = 1,
): void {
  const x0 = Math.max(0, Math.floor(cx - rx - 2));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + 2));
  const y0 = Math.max(0, Math.floor(cy - ry - 2));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + 2));
  const rMin = Math.min(rx, ry);
  for (let y = y0; y <= y1; y++) {
    const dy = (y + 0.5 - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const d = Math.sqrt(dx * dx + dy * dy);
      const cov = clamp01(0.5 - (d - 1) * rMin);
      if (cov > 0) blend(x, y, c, alpha * cov);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, alpha = 1): void {
  ellipse(cx, cy, r, r, c, alpha);
}

type Pt = [number, number];

function triangle(a: Pt, b: Pt, c: Pt, col: RGB, alpha = 1): void {
  // Force counter-clockwise winding so interior distances are positive.
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let p0 = a, p1 = b, p2 = c;
  if (area < 0) { p1 = c; p2 = b; }
  const edgeDist = (u: Pt, v: Pt, x: number, y: number): number => {
    const ex = v[0] - u[0], ey = v[1] - u[1];
    const len = Math.hypot(ex, ey);
    return (ex * (y - u[1]) - ey * (x - u[0])) / len;
  };
  const x0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0]) - 2));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0]) + 2));
  const y0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1]) - 2));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1]) + 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = Math.min(
        edgeDist(p0, p1, px, py),
        edgeDist(p1, p2, px, py),
        edgeDist(p2, p0, px, py),
      );
      const cov = clamp01(d + 0.5);
      if (cov > 0) blend(x, y, col, alpha * cov);
    }
  }
}

function segDist(
  px: number, py: number, x1: number, y1: number, x2: number, y2: number,
): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function stroke(pts: Pt[], width: number, col: RGB, alpha = 1): void {
  const half = width / 2;
  for (let s = 0; s < pts.length - 1; s++) {
    const [x1, y1] = pts[s];
    const [x2, y2] = pts[s + 1];
    const x0 = Math.max(0, Math.floor(Math.min(x1, x2) - half - 2));
    const x1b = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + half + 2));
    const y0 = Math.max(0, Math.floor(Math.min(y1, y2) - half - 2));
    const y1b = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + half + 2));
    for (let y = y0; y <= y1b; y++) {
      for (let x = x0; x <= x1b; x++) {
        const d = segDist(x + 0.5, y + 0.5, x1, y1, x2, y2);
        const cov = clamp01(half + 0.5 - d);
        if (cov > 0) blend(x, y, col, alpha * cov);
      }
    }
  }
  // Round caps / joints.
  for (const [x, y] of pts) circle(x, y, half, col, alpha);
}

function quad(p0: Pt, p1: Pt, p2: Pt, n = 28): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

// ---------- palette ----------
const GINGER: RGB = [246, 168, 96];
const GINGER_DARK: RGB = [222, 138, 61];
const GINGER_DEEP: RGB = [201, 122, 46];
const CREAM: RGB = [255, 241, 220];
const PINK: RGB = [232, 126, 126];
const PINK_SOFT: RGB = [242, 160, 160];
const BROWN: RGB = [74, 50, 38];
const WHISKER: RGB = [122, 90, 64];

// ---------- 1. warm background: vertical gradient + soft glow ----------
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  // Stops: top #FFEEDD -> mid #FFD9AE -> bottom #F9BE8A.
  let r: number, g: number, b: number;
  if (t < 0.55) {
    const u = t / 0.55;
    r = 255 + (255 - 255) * u;
    g = 238 + (217 - 238) * u;
    b = 221 + (174 - 221) * u;
  } else {
    const u = (t - 0.55) / 0.45;
    r = 255 + (249 - 255) * u;
    g = 217 + (190 - 217) * u;
    b = 174 + (138 - 174) * u;
  }
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 640;
    const dy = (y - 430) / 640;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const glow = Math.max(0, 1 - dist);
    const add = glow * glow * 26;
    const i = (y * W + x) * 4;
    fb[i] = Math.min(255, Math.round(r + add));
    fb[i + 1] = Math.min(255, Math.round(g + add));
    fb[i + 2] = Math.min(255, Math.round(b + add));
    fb[i + 3] = 255;
  }
}

// ---------- 2. soft bokeh dots behind the cat ----------
for (let i = 0; i < 14; i++) {
  const bx = 40 + rand() * 944;
  const by = 30 + rand() * 964;
  const br = 26 + rand() * 58;
  circle(bx, by, br, [255, 255, 255], 0.04 + rand() * 0.05);
}

// ---------- 3. rug + tail + yarn ball (behind the body) ----------
// Rug.
ellipse(512, 1005, 470, 82, [229, 154, 107], 0.55);
// Tail curls up beside the body, tip flicking inward.
stroke(quad([800, 968], [912, 930], [906, 800], 30), 56, GINGER, 1);
stroke(quad([906, 800], [902, 730], [856, 706], 20), 56, GINGER, 1);
circle(856, 706, 28, GINGER, 1);
ellipse(856, 706, 28, 24, GINGER_DARK, 0.5);
// Yarn ball tucked beside the cat, mostly showing.
circle(880, 912, 52, [232, 106, 106], 1);
stroke(quad([838, 888], [880, 912], [922, 888], 24), 5, [196, 82, 82], 0.9);
stroke(quad([832, 922], [880, 942], [928, 920], 24), 5, [196, 82, 82], 0.9);
stroke(quad([880, 862], [880, 912], [880, 962], 24), 5, [196, 82, 82], 0.7);
circle(880, 912, 52, [255, 255, 255], 0.06);

// ---------- 4. body / shoulders ----------
ellipse(512, 920, 330, 250, GINGER, 1);
ellipse(512, 920, 330, 250, [255, 255, 255], 0.05);

// ---------- 5. ears (drawn first, head covers their bases) ----------
triangle([318, 350], [392, 218], [470, 372], GINGER, 1);
triangle([554, 372], [632, 218], [706, 350], GINGER, 1);
circle(392, 218, 16, GINGER, 1);
circle(632, 218, 16, GINGER, 1);
triangle([348, 336], [396, 262], [442, 352], PINK_SOFT, 1);
triangle([582, 352], [628, 262], [676, 336], PINK_SOFT, 1);

// ---------- 6. head ----------
ellipse(512, 512, 292, 262, GINGER, 1);
// Soft light on the forehead.
ellipse(512, 430, 190, 130, [255, 255, 255], 0.08);

// ---------- 7. fur speckle (subtle, seeded) ----------
for (let i = 0; i < 520; i++) {
  const sx = 225 + rand() * 574;
  const sy = 262 + rand() * 520;
  const inHead = ((sx - 512) / 292) ** 2 + ((sy - 512) / 262) ** 2 < 0.92;
  const inBody = ((sx - 512) / 330) ** 2 + ((sy - 920) / 250) ** 2 < 0.9 && sy > 660;
  if (!inHead && !inBody) continue;
  const light = rand() > 0.5;
  circle(sx, sy, 1 + rand() * 1.6, light ? [255, 194, 122] : GINGER_DEEP, 0.05 + rand() * 0.06);
}

// ---------- 8. tabby stripes ----------
const STRIPE: RGB = GINGER_DARK;
stroke(quad([470, 296], [478, 322], [472, 344], 12), 13, STRIPE, 0.8);
stroke(quad([512, 288], [512, 316], [512, 340], 12), 13, STRIPE, 0.8);
stroke(quad([554, 296], [546, 322], [552, 344], 12), 13, STRIPE, 0.8);
stroke(quad([296, 470], [322, 486], [344, 500], 12), 10, STRIPE, 0.45);
stroke(quad([300, 512], [326, 522], [346, 532], 12), 10, STRIPE, 0.45);
stroke(quad([728, 470], [702, 486], [680, 500], 12), 10, STRIPE, 0.45);
stroke(quad([724, 512], [698, 522], [678, 532], 12), 10, STRIPE, 0.45);

// ---------- 9. muzzle ----------
ellipse(512, 648, 132, 86, CREAM, 0.97);

// ---------- 10. eyes — big, glossy, kawaii ----------
function eye(cx: number, cy: number): void {
  ellipse(cx, cy, 60, 76, BROWN, 1); // outline
  ellipse(cx, cy, 52, 68, [231, 154, 46], 1); // amber iris
  ellipse(cx - 6, cy - 14, 30, 40, [246, 196, 83], 0.75); // iris light
  ellipse(cx, cy + 4, 20, 52, [36, 26, 18], 1); // pupil
  circle(cx - 18, cy - 28, 15, [255, 255, 255], 0.95); // big highlight
  circle(cx + 15, cy + 24, 7, [255, 255, 255], 0.9); // small highlight
  // Upper lash arc.
  stroke(quad([cx - 52, cy - 62], [cx, cy - 96], [cx + 52, cy - 62], 24), 7, BROWN, 1);
}
eye(398, 505);
eye(626, 505);

// ---------- 11. nose, mouth, tiny tongue ----------
triangle([484, 596], [540, 596], [512, 624], PINK, 1);
circle(484, 596, 6, PINK, 1);
circle(540, 596, 6, PINK, 1);
circle(512, 624, 6, PINK, 1);
stroke(quad([512, 626], [494, 652], [470, 660], 16), 6, [107, 74, 53], 1);
stroke(quad([512, 626], [530, 652], [554, 660], 16), 6, [107, 74, 53], 1);
ellipse(512, 670, 16, 19, [242, 151, 151], 1); // tongue peeking out

// ---------- 12. blush ----------
ellipse(332, 622, 42, 24, PINK_SOFT, 0.55);
ellipse(692, 622, 42, 24, PINK_SOFT, 0.55);

// ---------- 13. whiskers ----------
for (const s of [-1, 1]) {
  const m = (x: number) => 512 + s * (x - 512);
  stroke(quad([m(392), 612], [m(320), 596], [m(248), 572], 20), 4, WHISKER, 0.65);
  stroke(quad([m(388), 632], [m(314), 632], [m(242), 630], 20), 4, WHISKER, 0.65);
  stroke(quad([m(392), 652], [m(322), 668], [m(258), 688], 20), 4, WHISKER, 0.65);
}

// ---------- 14. soft shadow under the cat, then front paws ----------
ellipse(512, 988, 380, 52, [120, 70, 40], 0.1);
ellipse(408, 948, 105, 62, CREAM, 1);
ellipse(616, 948, 105, 62, CREAM, 1);
stroke(quad([408, 906], [408, 930], [408, 952], 10), 4, [217, 160, 102], 0.8);
stroke(quad([448, 908], [448, 930], [448, 950], 10), 4, [217, 160, 102], 0.8);
stroke(quad([576, 908], [576, 930], [576, 950], 10), 4, [217, 160, 102], 0.8);
stroke(quad([616, 906], [616, 930], [616, 952], 10), 4, [217, 160, 102], 0.8);

// ---------- 15. bow on the right ear ----------
triangle([688, 318], [640, 292], [648, 344], PINK, 1);
triangle([688, 318], [736, 292], [728, 344], PINK, 1);
circle(688, 318, 13, [217, 95, 95], 1);
circle(688, 318, 13, [255, 255, 255], 0.12);

// ---------- 16. vignette ----------
for (let y = 0; y < H; y++) {
  const dy = (y - 512) / 720;
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 720;
    const r = Math.sqrt(dx * dx + dy * dy);
    if (r > 0.78) {
      const f = 1 - 0.07 * ((r - 0.78) / 0.22) ** 2;
      const i = (y * W + x) * 4;
      fb[i] = Math.round(fb[i] * f);
      fb[i + 1] = Math.round(fb[i + 1] * f);
      fb[i + 2] = Math.round(fb[i + 2] * f);
    }
  }
}

// ---------- PNG encode (per-row filter selection + zlib level 9) ----------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function encodePNG(): Buffer {
  const stride = W * 4;
  const rows: Buffer[] = [];
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < H; y++) {
    const raw = Buffer.from(fb.buffer, fb.byteOffset + y * stride, stride);
    const candidates: Buffer[] = [];
    for (let f = 0; f <= 4; f++) {
      const out = Buffer.alloc(stride);
      for (let i = 0; i < stride; i++) {
        const left = i >= 4 ? raw[i - 4] : 0;
        const up = prev[i];
        const upLeft = i >= 4 ? prev[i - 4] : 0;
        let pred = 0;
        if (f === 1) pred = left;
        else if (f === 2) pred = up;
        else if (f === 3) pred = (left + up) >> 1;
        else if (f === 4) pred = paeth(left, up, upLeft);
        out[i] = (raw[i] - pred) & 0xff;
      }
      candidates.push(out);
    }
    let best = 0, bestScore = Infinity;
    for (let f = 0; f <= 4; f++) {
      let score = 0;
      const cand = candidates[f];
      for (let i = 0; i < stride; i++) {
        const v = cand[i] < 128 ? cand[i] : cand[i] - 256;
        score += v < 0 ? -v : v;
      }
      if (score < bestScore) { bestScore = score; best = f; }
    }
    rows.push(Buffer.concat([Buffer.from([best]), candidates[best]]));
    prev.set(raw);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const idat = deflateSync(Buffer.concat(rows), { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- main ----------
const png = encodePNG();
mkdirSync("/output", { recursive: true });
writeFileSync("/output/entry.png", png);
const sha = createHash("sha256").update(png).digest("hex");
console.log(JSON.stringify({ path: "/output/entry.png", bytes: png.length, sha256: sha }));
