// Tiny Robot Coffee Buddy — procedural painter (pure Node stdlib, no deps).
// Draws one square PNG of a tiny robot buddy holding a cup of coffee.
// Writes /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png).
// Deterministic: no clock, no randomness.

import * as fs from "node:fs";
import * as path from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const AA = 1.4; // anti-alias edge width in px

const buf = new Uint8ClampedArray(W * H * 4);

type RGB = [number, number, number];

const CREAM: RGB = [255, 246, 230];
const BG_TOP: RGB = [255, 233, 201];
const BG_BOT: RGB = [246, 201, 143];
const GLOW: RGB = [255, 248, 232];
const WOOD: RGB = [176, 123, 79];
const WOOD_DARK: RGB = [138, 90, 51];
const MINT: RGB = [95, 184, 166];
const MINT_DARK: RGB = [58, 138, 122];
const TEAL_DARK: RGB = [43, 96, 88];
const INK: RGB = [46, 42, 38];
const CORAL: RGB = [255, 138, 122];
const BLUSH: RGB = [255, 150, 130];
const TERRA: RGB = [201, 111, 74];
const TERRA_DARK: RGB = [170, 86, 52];
const FOAM: RGB = [255, 244, 224];
const BEAN: RGB = [122, 74, 43];
const GOLD: RGB = [245, 183, 84];
const WHITE: RGB = [255, 255, 255];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Smooth coverage from a signed distance: 1 well inside, 0 outside.
function cover(d: number): number {
  const t = clamp01(0.5 - d / (2 * AA));
  return t * t * (3 - 2 * t);
}

function blend(x: number, y: number, c: RGB, alpha: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || alpha <= 0) return;
  const i = (y * W + x) * 4;
  const a = alpha;
  buf[i] = Math.round(lerp(buf[i], c[0], a));
  buf[i + 1] = Math.round(lerp(buf[i + 1], c[1], a));
  buf[i + 2] = Math.round(lerp(buf[i + 2], c[2], a));
  buf[i + 3] = 255;
}

function disc(cx: number, cy: number, r: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(cx - r - AA));
  const x1 = Math.min(W - 1, Math.ceil(cx + r + AA));
  const y0 = Math.max(0, Math.floor(cy - r - AA));
  const y1 = Math.min(H - 1, Math.ceil(cy + r + AA));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r;
      const k = cover(d) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(cx - rx - AA));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + AA));
  const y0 = Math.max(0, Math.floor(cy - ry - AA));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + AA));
  const m = Math.min(rx, ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      const q = Math.sqrt(nx * nx + ny * ny);
      const d = (q - 1) * m;
      const k = cover(d) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

function rrect(x: number, y: number, w: number, h: number, r: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(x - AA));
  const x1 = Math.min(W - 1, Math.ceil(x + w + AA));
  const y0 = Math.max(0, Math.floor(y - AA));
  const y1 = Math.min(H - 1, Math.ceil(y + h + AA));
  const cx = x + w / 2;
  const cy = y + h / 2;
  const hx = w / 2 - r;
  const hy = h / 2 - r;
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const qx = Math.abs(px + 0.5 - cx) - hx;
      const qy = Math.abs(py + 0.5 - cy) - hy;
      const ax = Math.max(qx, 0);
      const ay = Math.max(qy, 0);
      const d = Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
      const k = cover(d) * alpha;
      if (k > 0) blend(px, py, c, k);
    }
  }
}

function capsule(x1: number, y1: number, x2: number, y2: number, rad: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(Math.min(x1, x2) - rad - AA));
  const x1b = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + rad + AA));
  const y0 = Math.max(0, Math.floor(Math.min(y1, y2) - rad - AA));
  const y1b = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + rad + AA));
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  for (let y = y0; y <= y1b; y++) {
    for (let x = x0; x <= x1b; x++) {
      const px = x + 0.5 - x1;
      const py = y + 0.5 - y1;
      let t = len2 === 0 ? 0 : (px * dx + py * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - t * dx, py - t * dy) - rad;
      const k = cover(d) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

function ring(cx: number, cy: number, r: number, thick: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(cx - r - thick - AA));
  const x1 = Math.min(W - 1, Math.ceil(cx + r + thick + AA));
  const y0 = Math.max(0, Math.floor(cy - r - thick - AA));
  const y1 = Math.min(H - 1, Math.ceil(cy + r + thick + AA));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - r) - thick / 2;
      const k = cover(d) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

// Arc of a ring: angles in radians, screen coords (y down, 0 = +x, PI/2 = down).
function arc(cx: number, cy: number, r: number, thick: number, a0: number, a1: number, c: RGB, alpha = 1): void {
  const x0 = Math.max(0, Math.floor(cx - r - thick - AA));
  const x1 = Math.min(W - 1, Math.ceil(cx + r + thick + AA));
  const y0 = Math.max(0, Math.floor(cy - r - thick - AA));
  const y1 = Math.min(H - 1, Math.ceil(cy + r + thick + AA));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - cx;
      const py = y + 0.5 - cy;
      let a = Math.atan2(py, px);
      if (a < 0) a += Math.PI * 2;
      if (a < a0 || a > a1) continue;
      const d = Math.abs(Math.hypot(px, py) - r) - thick / 2;
      const k = cover(d) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

// Convex polygon SDF (half-plane method).
function poly(pts: Array<[number, number]>, c: RGB, alpha = 1): void {
  let x0 = W;
  let x1 = 0;
  let y0 = H;
  let y1 = 0;
  for (const [px, py] of pts) {
    x0 = Math.min(x0, px);
    x1 = Math.max(x1, px);
    y0 = Math.min(y0, py);
    y1 = Math.max(y1, py);
  }
  x0 = Math.max(0, Math.floor(x0 - AA));
  x1 = Math.min(W - 1, Math.ceil(x1 + AA));
  y0 = Math.max(0, Math.floor(y0 - AA));
  y1 = Math.min(H - 1, Math.ceil(y1 + AA));
  const n = pts.length;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let d = -Infinity;
      let inside = true;
      for (let i = 0; i < n; i++) {
        const [ax, ay] = pts[i];
        const [bx, by] = pts[(i + 1) % n];
        const ex = bx - ax;
        const ey = by - ay;
        const len = Math.hypot(ex, ey);
        // Outward normal for clockwise winding (screen coords, y down).
        const nx = ey / len;
        const ny = -ex / len;
        const dist = (px - ax) * nx + (py - ay) * ny;
        if (dist > 0) inside = false;
        d = Math.max(d, dist);
      }
      // Signed distance approx: inside -> negative of min edge distance.
      let sd = d;
      if (inside) {
        let minD = Infinity;
        for (let i = 0; i < n; i++) {
          const [ax, ay] = pts[i];
          const [bx, by] = pts[(i + 1) % n];
          const ex = bx - ax;
          const ey = by - ay;
          const len2 = ex * ex + ey * ey;
          let t = len2 === 0 ? 0 : ((px - ax) * ex + (py - ay) * ey) / len2;
          t = Math.max(0, Math.min(1, t));
          minD = Math.min(minD, Math.hypot(px - (ax + t * ex), py - (ay + t * ey)));
        }
        sd = -minD;
      }
      const k = cover(sd) * alpha;
      if (k > 0) blend(x, y, c, k);
    }
  }
}

function heart(cx: number, cy: number, s: number, c: RGB, alpha = 1): void {
  // Two discs + downward triangle.
  disc(cx - s * 0.45, cy - s * 0.15, s * 0.55, c, alpha);
  disc(cx + s * 0.45, cy - s * 0.15, s * 0.55, c, alpha);
  poly(
    [
      [cx - s, cy - s * 0.05],
      [cx + s, cy - s * 0.05],
      [cx, cy + s * 1.05],
    ],
    c,
    alpha,
  );
}

function sparkle(cx: number, cy: number, s: number, c: RGB, alpha = 1): void {
  capsule(cx - s, cy, cx + s, cy, s * 0.28, c, alpha);
  capsule(cx, cy - s, cx, cy + s, s * 0.28, c, alpha);
  disc(cx, cy, s * 0.3, c, alpha);
}

function coffeeBean(cx: number, cy: number, rx: number, ry: number, deg: number, c: RGB, slit: RGB): void {
  // Ellipse rotated by deg: approximate by drawing ellipse then slit capsules.
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x0 = Math.max(0, Math.floor(cx - rx - AA));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + AA));
  const y0 = Math.max(0, Math.floor(cy - ry - AA));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + AA));
  const m = Math.min(rx, ry);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const lx = dx * cos + dy * sin;
      const ly = -dx * sin + dy * cos;
      const q = Math.sqrt((lx / rx) ** 2 + (ly / ry) ** 2);
      const d = (q - 1) * m;
      const k = cover(d);
      if (k > 0) blend(x, y, c, k);
    }
  }
  // Curved slit: two short capsules forming a shallow S along the long axis.
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const half = rx * 0.55;
  capsule(cx - ux * half, cy - uy * half, cx, cy - 4, 3.5, slit, 0.9);
  capsule(cx, cy - 4, cx + ux * half, cy + uy * half, 3.5, slit, 0.9);
}

// ---------- scene ----------

function paint(): void {
  // Background: warm vertical gradient.
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    const r = lerp(BG_TOP[0], BG_BOT[0], t);
    const g = lerp(BG_TOP[1], BG_BOT[1], t);
    const b = lerp(BG_TOP[2], BG_BOT[2], t);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
      buf[i + 3] = 255;
    }
  }

  // Soft sun glow behind the robot.
  disc(512, 500, 430, GLOW, 0.55);
  disc(512, 500, 330, GLOW, 0.5);

  // Floating coffee beans and sparkles (background layer).
  coffeeBean(252, 318, 30, 20, -25, BEAN, [70, 40, 22]);
  coffeeBean(786, 296, 28, 19, 30, BEAN, [70, 40, 22]);
  coffeeBean(176, 636, 26, 17, 15, BEAN, [70, 40, 22]);
  coffeeBean(852, 560, 27, 18, -40, BEAN, [70, 40, 22]);
  sparkle(300, 238, 16, GOLD, 0.9);
  sparkle(742, 226, 14, GOLD, 0.9);
  sparkle(196, 470, 12, WHITE, 0.85);
  sparkle(836, 420, 13, WHITE, 0.85);

  // Wooden table band.
  for (let y = 830; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      buf[i] = WOOD[0];
      buf[i + 1] = WOOD[1];
      buf[i + 2] = WOOD[2];
    }
  }
  capsule(0, 830, W, 830, 5, WOOD_DARK, 0.9);
  capsule(60, 905, 420, 895, 4, WOOD_DARK, 0.35);
  capsule(620, 940, 980, 928, 4, WOOD_DARK, 0.35);
  capsule(120, 975, 700, 968, 4, WOOD_DARK, 0.3);

  // Soft shadow under the robot.
  ellipse(512, 872, 250, 34, [90, 55, 30], 0.22);

  // ---- robot ----
  // Antenna.
  capsule(512, 306, 512, 218, 6, MINT_DARK);
  coffeeBean(512, 196, 26, 18, -30, BEAN, [70, 40, 22]);

  // Ears.
  disc(372, 412, 17, CORAL);
  disc(652, 412, 17, CORAL);

  // Head.
  rrect(372, 300, 280, 222, 62, CREAM);
  // Head top shine.
  ellipse(512, 316, 110, 16, WHITE, 0.5);

  // Eyes: big glossy dark eyes with sparkles.
  disc(452, 405, 34, INK);
  disc(572, 405, 34, INK);
  disc(441, 392, 11, WHITE);
  disc(561, 392, 11, WHITE);
  disc(464, 419, 5, WHITE, 0.9);
  disc(584, 419, 5, WHITE, 0.9);
  // Eyebrows.
  capsule(424, 348, 474, 340, 5, INK);
  capsule(550, 340, 600, 348, 5, INK);
  // Cheeks.
  ellipse(414, 468, 27, 16, BLUSH, 0.75);
  ellipse(610, 468, 27, 16, BLUSH, 0.75);
  // Smile.
  arc(512, 428, 48, 10, (25 * Math.PI) / 180, (155 * Math.PI) / 180, INK);

  // Neck.
  rrect(488, 512, 48, 26, 10, MINT_DARK);

  // Body.
  rrect(392, 530, 240, 262, 56, MINT);
  // Belly panel.
  rrect(436, 576, 152, 168, 42, CREAM);
  // Buttons.
  disc(512, 612, 10, CORAL);
  disc(512, 652, 10, GOLD);
  disc(512, 692, 10, MINT_DARK);

  // Legs and feet.
  rrect(440, 778, 58, 62, 18, MINT_DARK);
  rrect(526, 778, 58, 62, 18, MINT_DARK);
  ellipse(469, 842, 34, 14, TEAL_DARK);
  ellipse(555, 842, 34, 14, TEAL_DARK);

  // Left arm waving down.
  capsule(404, 596, 338, 692, 17, MINT);
  disc(334, 696, 19, MINT);

  // Right arm reaching to the cup.
  capsule(620, 596, 686, 640, 18, MINT);

  // ---- coffee cup (held in front) ----
  // Cup body: trapezoid, top wider.
  poly(
    [
      [658, 560],
      [802, 560],
      [788, 712],
      [672, 712],
    ],
    TERRA,
  );
  // Saucer grounding the cup.
  ellipse(730, 714, 78, 12, TERRA_DARK);
  // Cup rim + foam.
  ellipse(730, 560, 72, 16, TERRA_DARK);
  ellipse(730, 556, 66, 13, FOAM);
  // Heart on the cup.
  heart(730, 652, 27, FOAM, 0.95);
  // Handle: ring on the right side.
  ring(804, 640, 31, 13, TERRA);
  // Hand gripping the cup's left edge.
  disc(668, 644, 20, MINT);
  disc(668, 644, 8, MINT_DARK, 0.5);

  // Steam curls above the cup.
  const steam = (cx: number, base: number, top: number, amp: number, phase: number): void => {
    const steps = 14;
    let px = cx;
    let py = base;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const y = base + (top - base) * t;
      const x = cx + Math.sin(t * 5.2 + phase) * amp * (0.4 + t);
      capsule(px, py, x, y, 6, WHITE, 0.75);
      px = x;
      py = y;
    }
  };
  steam(706, 550, 470, 12, 0.4);
  steam(742, 550, 462, 12, 2.1);
  steam(724, 550, 440, 10, 4.0);

  // Foreground sparkles + tiny heart near the cup.
  sparkle(838, 500, 12, GOLD, 0.9);
  sparkle(636, 470, 10, WHITE, 0.85);
  heart(812, 452, 13, CORAL, 0.9);

  // Gentle vignette.
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - W / 2) / (W / 2);
      const dy = (y + 0.5 - H / 2) / (H / 2);
      const r = Math.sqrt(dx * dx + dy * dy);
      const f = 1 - 0.09 * clamp01((r - 0.62) / 0.45);
      const i = (y * W + x) * 4;
      buf[i] = Math.round(buf[i] * f);
      buf[i + 1] = Math.round(buf[i + 1] * f);
      buf[i + 2] = Math.round(buf[i + 2] * f);
    }
  }
}

// ---------- PNG encode ----------

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) {
    const off = y * (W * 4 + 1);
    raw[off] = 0; // filter None
    Buffer.from(buf.buffer, y * W * 4, W * 4).copy(raw, off + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function main(): void {
  paint();
  const png = encodePNG();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
}

main();
