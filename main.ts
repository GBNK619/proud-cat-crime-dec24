// Proud Cat, Obvious Crime Scene — a wordless 1024x1024 illustration.
// Deterministic pure-TypeScript rasterizer: no canvas, no image libraries,
// no randomness. Rendered at 2x and box-downsampled for clean edges.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = 1024;
const S = 2; // supersample factor
const W = OUT * S;
const H = OUT * S;
const px = new Uint8Array(W * H * 3);

type C = readonly [number, number, number];
const rgb = (hex: number): C => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

// ---- palette -------------------------------------------------------------
const WALL = rgb(0xf3dfC2);
const WALL_DOT = rgb(0xe9d2ac);
const FLOOR = rgb(0xb97e4e);
const FLOOR_D = rgb(0xa56c3e);
const BASEBOARD = rgb(0xe8dcc8);
const RUG = rgb(0x5f8a84);
const RUG_D = rgb(0x4d726c);
const SHADOW = rgb(0x8a5a34);
const CAT = rgb(0xef8f2e);
const CAT_D = rgb(0xc96a17);
const CAT_DD = rgb(0xa8540f);
const CREAM = rgb(0xfff1dc);
const PINK = rgb(0xe98aa5);
const NOSE = rgb(0xd95f7e);
const INK = rgb(0x3a2415);
const POT = rgb(0xc25e3a);
const POT_D = rgb(0x9e4726);
const POT_L = rgb(0xd97c52);
const SOIL = rgb(0x4a2f1d);
const SOIL_L = rgb(0x654228);
const LEAF = rgb(0x4e9a4e);
const LEAF_D = rgb(0x35703a);
const LEAF_L = rgb(0x74bd6a);

// ---- raster helpers (all coords in logical 1024 space) -------------------
function put(x: number, y: number, c: C): void {
  const ix = Math.round(x * S), iy = Math.round(y * S);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function box(x0: number, y0: number, x1: number, y1: number, c: C): void {
  for (let y = Math.floor(y0 * S); y < y1 * S; y++)
    for (let x = Math.floor(x0 * S); x < x1 * S; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 3;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
    }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: C, rot = 0): void {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const ext = Math.max(rx, ry) + 2;
  for (let y = cy - ext; y <= cy + ext; y += 1 / S)
    for (let x = cx - ext; x <= cx + ext; x += 1 / S) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) put(x, y, c);
    }
}
const disc = (cx: number, cy: number, r: number, c: C): void => ellipse(cx, cy, r, r, c);

function ring(cx: number, cy: number, rx: number, ry: number, wdt: number, c: C): void {
  const ext = Math.max(rx, ry) + wdt;
  for (let y = cy - ext; y <= cy + ext; y += 1 / S)
    for (let x = cx - ext; x <= cx + ext; x += 1 / S) {
      const u = (x - cx) / rx, v = (y - cy) / ry;
      const d = Math.sqrt(u * u + v * v);
      if (Math.abs(d - 1) * Math.min(rx, ry) <= wdt / 2) put(x, y, c);
    }
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, wdt: number, c: C): void {
  const ext = r + wdt;
  for (let y = cy - ext; y <= cy + ext; y += 1 / S)
    for (let x = cx - ext; x <= cx + ext; x += 1 / S) {
      const dx = x - cx, dy = y - cy;
      if (Math.abs(Math.hypot(dx, dy) - r) > wdt / 2) continue;
      let a = Math.atan2(dy, dx);
      while (a < a0) a += Math.PI * 2;
      if (a <= a1) put(x, y, c);
    }
}
function stroke(x0: number, y0: number, x1: number, y1: number, wdt: number, c: C): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * S * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, wdt / 2, c);
  }
}
type Pt = readonly [number, number];
function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, wdt: number, c: C): void {
  let prev: Pt = p0;
  for (let i = 1; i <= 160; i++) {
    const t = i / 160, u = 1 - t;
    const p: Pt = [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
    stroke(prev[0], prev[1], p[0], p[1], wdt, c);
    prev = p;
  }
}
function polygon(pts: Pt[], c: C): void {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (let y = minY; y <= maxY; y += 1 / S)
    for (let x = minX; x <= maxX; x += 1 / S) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) put(x, y, c);
    }
}
function roundedBox(x0: number, y0: number, x1: number, y1: number, r: number, c: C): void {
  box(x0 + r, y0, x1 - r, y1, c);
  box(x0, y0 + r, x1, y1 - r, c);
  disc(x0 + r, y0 + r, r, c); disc(x1 - r, y0 + r, r, c);
  disc(x0 + r, y1 - r, r, c); disc(x1 - r, y1 - r, r, c);
}

// ---- room: quiet warm wall, wood floor, one rug --------------------------
box(0, 0, 1024, 648, WALL);
for (let gy = 46; gy < 620; gy += 92)
  for (let gx = 46 + ((gy / 92) % 2) * 46; gx < 1024; gx += 92)
    disc(gx, gy, 5, WALL_DOT);
box(0, 648, 1024, 1024, FLOOR);
for (let i = 0; i < 5; i++) box(0, 648 + i * 76, 1024, 652 + i * 76, FLOOR_D);
for (const [sx, sy] of [[180, 700], [620, 700], [380, 776], [830, 776], [140, 852], [560, 852], [300, 928], [760, 928]] as Pt[])
  box(sx, sy, sx + 4, sy + 72, FLOOR_D);
box(0, 622, 1024, 652, BASEBOARD);
box(0, 622, 1024, 630, rgb(0xd8c8ab));
// soft window light patch on the wall, kept very quiet
polygon([[742, 40], [968, 40], [896, 470], [700, 470]], rgb(0xf8e9cb));

ellipse(512, 884, 478, 112, RUG);
ring(512, 884, 452, 96, 7, RUG_D);
ring(512, 884, 398, 78, 4, RUG_D);

// ground shadows
ellipse(688, 912, 250, 34, RUG_D);
ellipse(268, 852, 180, 24, SHADOW);

// ---- the crime: toppled terracotta pot, soil, uprooted plant -------------
// soil spill arcing out of the pot mouth toward the cat
ellipse(402, 846, 178, 46, SOIL);
ellipse(360, 820, 110, 38, SOIL);
ellipse(505, 858, 105, 32, SOIL_L);
ellipse(300, 848, 88, 30, SOIL);
for (const [x, y, r] of [[262, 800, 13], [330, 788, 10], [408, 796, 12], [478, 812, 9],
  [548, 842, 8], [232, 862, 10], [452, 884, 9], [576, 876, 6], [372, 878, 8]] as const)
  disc(x, y, r, SOIL);
// pot lying on its side, mouth facing right (toward the suspect)
polygon([[150, 668], [338, 622], [338, 800], [150, 772]], POT);
polygon([[150, 668], [338, 622], [338, 664], [150, 700]], POT_L);
polygon([[150, 736], [338, 752], [338, 800], [150, 772]], POT_D);
ellipse(150, 720, 26, 54, POT_D);            // base of the pot
ellipse(150, 720, 14, 36, POT);
ellipse(342, 711, 40, 92, POT_D);            // rim
ellipse(342, 711, 40, 92, POT);
ellipse(348, 711, 27, 76, rgb(0x6e3319));    // dark mouth
ellipse(354, 726, 20, 58, SOIL);             // soil still inside
stroke(200, 656, 192, 780, 7, POT_D);        // decorative bands
stroke(264, 640, 256, 794, 7, POT_D);
bezier([222, 700], [238, 718], [226, 736], [244, 752], 4, POT_D); // crack
// a broken shard that skidded away
polygon([[428, 764], [486, 786], [442, 806]], POT);
polygon([[428, 764], [486, 786], [460, 792]], POT_L);
// uprooted plant sprawled on the floor, roots bare
bezier([356, 742], [404, 694], [436, 716], [472, 676], 9, LEAF_D);
bezier([356, 756], [398, 772], [424, 748], [462, 766], 8, LEAF_D);
for (const [x, y] of [[356, 742], [350, 758], [362, 726]] as Pt[])
  bezier([x, y], [x - 26, y - 6], [x - 40, y + 14], [x - 58, y + 8], 4, rgb(0xc9a06a));
const leaf = (x: number, y: number, rot: number, c: C): void => {
  ellipse(x, y, 52, 22, c, rot);
  stroke(x - 44 * Math.cos(rot), y - 44 * Math.sin(rot),
         x + 44 * Math.cos(rot), y + 44 * Math.sin(rot), 4, LEAF_D);
};
leaf(482, 664, -0.5, LEAF);
leaf(442, 706, 0.35, LEAF_L);
leaf(470, 776, 0.15, LEAF);
leaf(414, 676, -0.9, LEAF_L);
leaf(498, 722, -0.15, LEAF_D);

// paw prints in the soil, leading straight to the suspect
function pawPrint(x: number, y: number, rot: number, c: C): void {
  ellipse(x, y, 15, 12, c, rot);
  for (const a of [-0.7, 0, 0.7]) {
    const tx = x + 19 * Math.sin(rot + a), ty = y - 17 * Math.cos(rot + a);
    ellipse(tx, ty, 6.5, 8, c, rot + a);
  }
}
pawPrint(262, 892, 1.1, SOIL);
pawPrint(338, 926, 1.3, SOIL_L);
pawPrint(420, 948, 1.05, SOIL);
pawPrint(496, 930, 1.25, SOIL_L);

// ---- the suspect: sitting tall, chest out, utterly serene ---------------
const CX = 688;
// haunches and upright torso
ellipse(CX, 768, 216, 148, CAT);
ellipse(CX, 592, 162, 228, CAT);
ellipse(CX - 148, 792, 74, 96, CAT, 0.25);   // hind leg L
ellipse(CX + 148, 792, 74, 96, CAT, -0.25);  // hind leg R
for (const s of [-1, 1]) {                    // haunch stripes
  stroke(CX + s * 176, 726, CX + s * 138, 762, 13, CAT_D);
  stroke(CX + s * 190, 786, CX + s * 150, 816, 13, CAT_D);
}
// tail curled neatly around the base, tip resting by the front paws
bezier([CX + 196, 800], [CX + 268, 886], [CX + 90, 938], [CX - 96, 918], 56, CAT_DD);
bezier([CX - 96, 918], [CX - 168, 908], [CX - 186, 876], [CX - 150, 856], 52, CAT_DD);
bezier([CX + 196, 800], [CX + 268, 886], [CX + 90, 938], [CX - 96, 918], 44, CAT);
bezier([CX - 96, 918], [CX - 168, 908], [CX - 186, 876], [CX - 150, 856], 40, CAT);
ellipse(CX - 148, 854, 30, 22, CREAM, -0.5); // cream tail tip
for (const [x, y] of [[CX + 238, 856], [CX + 168, 906], [CX + 66, 926], [CX - 40, 922]] as Pt[])
  stroke(x - 8, y - 18, x + 10, y + 16, 11, CAT_D);

// proud cream chest, pushed out
ellipse(CX, 636, 80, 182, CREAM);
ellipse(CX, 486, 82, 74, CREAM);
// front legs planted side by side, perfectly behaved
roundedBox(CX - 92, 642, CX - 22, 890, 32, CAT_DD);
roundedBox(CX + 22, 642, CX + 92, 890, 32, CAT_DD);
roundedBox(CX - 86, 648, CX - 28, 884, 28, CAT);
roundedBox(CX + 28, 648, CX + 86, 884, 28, CAT);
ellipse(CX - 57, 884, 50, 30, CAT_DD);
ellipse(CX + 57, 884, 50, 30, CAT_DD);
ellipse(CX - 57, 884, 44, 25, CREAM);
ellipse(CX + 57, 884, 44, 25, CREAM);
for (const s of [-1, 1]) for (const t of [-16, 0, 16])
  stroke(CX + s * 57 + t, 868, CX + s * 57 + t, 890, 4, CAT_D);
// one front paw is dusted with soil. Coincidence, surely.
disc(CX - 72, 876, 13, SOIL);
disc(CX - 46, 892, 9, SOIL_L);
disc(CX - 88, 894, 7, SOIL);

// ears (behind head)
polygon([[CX - 138, 268], [CX - 118, 108], [CX - 18, 196]], CAT);
polygon([[CX + 138, 268], [CX + 118, 108], [CX + 18, 196]], CAT);
polygon([[CX - 116, 244], [CX - 106, 150], [CX - 44, 204]], PINK);
polygon([[CX + 116, 244], [CX + 106, 150], [CX + 44, 204]], PINK);
disc(CX - 114, 112, 8, CAT_DD);             // ear tufts
disc(CX + 114, 112, 8, CAT_DD);

// head
ellipse(CX, 322, 168, 148, CAT);
ellipse(CX - 96, 392, 66, 52, CAT);          // cheeks
ellipse(CX + 96, 392, 66, 52, CAT);
ellipse(CX, 408, 88, 58, CREAM);             // muzzle
// forehead tabby stripes
for (const [dx, len] of [[-52, 44], [0, 56], [52, 44]] as const)
  stroke(CX + dx, 196, CX + dx * 0.8, 196 + len, 13, CAT_D);
for (const s of [-1, 1]) {
  stroke(CX + s * 148, 330, CX + s * 108, 342, 11, CAT_D); // cheek stripes
  stroke(CX + s * 142, 376, CX + s * 106, 382, 11, CAT_D);
}
// a smudge of soil on one cheek — the only witness statement
disc(CX - 128, 398, 17, SOIL);
disc(CX - 108, 416, 11, SOIL_L);
disc(CX - 142, 420, 8, SOIL);

// serene half-closed eyes: lids lowered, brows serenely raised
for (const s of [-1, 1]) {
  bezier([CX + s * 34, 322], [CX + s * 62, 344], [CX + s * 96, 344], [CX + s * 120, 318], 10, INK);
  bezier([CX + s * 44, 282], [CX + s * 74, 268], [CX + s * 102, 270], [CX + s * 118, 284], 7, CAT_DD);
}
// nose and a small, deeply satisfied smirk
polygon([[CX - 17, 382], [CX + 17, 382], [CX, 402]], NOSE);
stroke(CX, 402, CX, 416, 6, INK);
bezier([CX, 416], [CX - 14, 432], [CX - 36, 432], [CX - 48, 418], 7, INK);
bezier([CX, 416], [CX + 18, 434], [CX + 44, 430], [CX + 58, 408], 7, INK); // smirk lifts higher
disc(CX - 52, 402, 15, rgb(0xf6b183));       // faint proud blush
disc(CX + 52, 402, 15, rgb(0xf6b183));
// whiskers, unbothered
for (const s of [-1, 1]) {
  stroke(CX + s * 70, 398, CX + s * 196, 382, 4, rgb(0x8a6a4a));
  stroke(CX + s * 72, 414, CX + s * 198, 416, 4, rgb(0x8a6a4a));
  stroke(CX + s * 68, 430, CX + s * 188, 450, 4, rgb(0x8a6a4a));
}

// ---- downsample 2x -> 1024 and encode PNG --------------------------------
const raw = Buffer.alloc(OUT * (OUT * 3 + 1));
for (let y = 0; y < OUT; y++) {
  const row = y * (OUT * 3 + 1);
  raw[row] = 0; // filter: none
  for (let x = 0; x < OUT; x++) {
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let dy = 0; dy < S; dy++)
        for (let dx = 0; dx < S; dx++)
          sum += px[((y * S + dy) * W + x * S + dx) * 3 + ch];
      raw[row + 1 + x * 3 + ch] = Math.round(sum / (S * S));
    }
  }
}
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OUT, 0);
ihdr.writeUInt32BE(OUT, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // color type: RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
console.log(`wrote ${outPath}: ${OUT}x${OUT}, ${png.length} bytes (${(png.length / 1024).toFixed(1)} KiB, limit 1024 KiB)`);
if (png.length > 1024 * 1024) throw new Error("entry.png exceeds 1 MiB");
