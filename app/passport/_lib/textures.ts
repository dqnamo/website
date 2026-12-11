// Everything printed on the passport is drawn here, on 2D canvases that the scene turns into
// textures: the cloth cover and its foil, the two pages you see when it's open, and the stamps.

import {
  WORDMARK_HEIGHT,
  WORDMARK_PATH,
  WORDMARK_WIDTH,
} from "./goodspeed-logo";
import type { Question, StampIcon } from "./questions";

// The pages and cover share one shape, 88 × 125 mm like a real passport.
export const PAGE_ASPECT = 88 / 125;
const TEX_W = 1024;
const TEX_H = Math.round(TEX_W / PAGE_ASPECT);

// Goodspeed's forest green.
export const COVER_COLOR = "#425a4a";
const INK = "#242f28";
// The emblem's centre on the cover, in texture coordinates (y counts up from the bottom).
export const EMBLEM_UV: [number, number] = [0.5, 1 - 684 / TEX_H];
export const COVER_ASPECT = TEX_H / TEX_W;
export const PAPER = "#d9e6dd";
const PAPER_INK = "#2d4a3e";
const FOIL = "#f1eee6";

export type Fonts = { sans: string; mono: string };

// The fonts come from next/font, as CSS variables on the passport's page.
function cssFont(source: Element, variable: string, fallback: string) {
  const value = getComputedStyle(source).getPropertyValue(variable).trim();
  return value || fallback;
}

export async function loadFonts(source: Element): Promise<Fonts> {
  const fonts = {
    sans: cssFont(source, "--font-sans", "sans-serif"),
    mono: cssFont(source, "--font-mono", "monospace"),
  };
  // Canvas text won't wait for a web font, so load every face we draw with first. Only the
  // first family in each stack: next/font's fallback face points at a local Arial, and where
  // there's no Arial that load fails at once and would cut the wait short.
  const primary = (stack: string) => stack.split(",")[0].trim();
  const faces = [
    `300 64px ${primary(fonts.sans)}`,
    `500 64px ${primary(fonts.sans)}`,
    `400 32px ${primary(fonts.mono)}`,
    `500 32px ${primary(fonts.mono)}`,
    `700 32px ${primary(fonts.mono)}`,
  ];
  await Promise.race([
    Promise.all(
      faces.map((font) =>
        document.fonts.load(font, "PASSPORT goodspeed 0123").catch(() => []),
      ),
    ),
    // Never hold the passport back for long over a font.
    new Promise((resolve) => window.setTimeout(resolve, 4000)),
  ]);
  return fonts;
}

export function stampDate(date = new Date()) {
  const month = date
    .toLocaleString("en-GB", { month: "short" })
    .slice(0, 3)
    .toUpperCase();
  return `${String(date.getDate()).padStart(2, "0")} ${month} ${date.getFullYear()}`;
}

// ── Small drawing helpers ────────────────────────────────────────────────────────────────────

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable");
  return { canvas, ctx };
}

function hash(x: number, y: number, seed: number) {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 668265263) ^
    Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Canvas letter-spacing isn't everywhere yet, so space the letters by hand.
function spacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number,
  align: "left" | "center" | "right" = "left",
) {
  const chars = [...text];
  const widths = chars.map((char) => ctx.measureText(char).width);
  const total =
    widths.reduce((sum, width) => sum + width, 0) +
    spacing * (chars.length - 1);
  let cursor =
    align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  ctx.save();
  ctx.textAlign = "left";
  chars.forEach((char, index) => {
    ctx.fillText(char, cursor, y);
    cursor += widths[index] + spacing;
  });
  ctx.restore();
  return total;
}

// Text set around a circle, centred on `angle`. Along the top it reads clockwise; along the
// bottom it runs the other way, so it still reads left to right with the letters upright.
function arcText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  spacing: number,
  bottom = false,
) {
  const chars = [...text];
  const widths = chars.map((char) => ctx.measureText(char).width + spacing);
  const sweep = widths.reduce((sum, width) => sum + width, 0) / radius;
  let travelled = 0;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  chars.forEach((char, index) => {
    const offset = (travelled + widths[index] / 2) / radius;
    const a = bottom ? angle + sweep / 2 - offset : angle - sweep / 2 + offset;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.rotate(bottom ? a - Math.PI / 2 : a + Math.PI / 2);
    ctx.fillText(char, 0, 0);
    ctx.restore();
    travelled += widths[index];
  });
  ctx.restore();
}

const wordmark = () => new Path2D(WORDMARK_PATH);

// The goodspeed wordmark at a given height, centred on (cx, cy).
function drawWordmark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  height: number,
) {
  const scale = height / WORDMARK_HEIGHT;
  ctx.save();
  ctx.translate(cx - (WORDMARK_WIDTH * scale) / 2, cy - height / 2);
  ctx.scale(scale, scale);
  ctx.fill(wordmark());
  ctx.restore();
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// ── Paper ────────────────────────────────────────────────────────────────────────────────────

// Fine wavy security lines, a faint rosette, and the odd red and blue fibre in the paper.
function securityPaper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
) {
  const random = seededRandom(seed);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = "rgb(46 104 82 / 0.09)";
  for (let k = 0; k < 52; k += 1) {
    ctx.beginPath();
    for (let x = -12; x <= w + 12; x += 6) {
      const y =
        (k / 51) * h +
        20 * Math.sin(x / 72 + k * 0.45) +
        8 * Math.sin(x / 23 - k * 0.8);
      if (x === -12) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const cx = w / 2;
  const cy = h * 0.52;
  ctx.strokeStyle = "rgb(46 104 82 / 0.07)";
  for (let ring = 0; ring < 30; ring += 1) {
    ctx.beginPath();
    for (let step = 0; step <= 720; step += 1) {
      const a = (step / 720) * Math.PI * 2;
      const r =
        120 +
        ring * 7 +
        24 * Math.sin(a * 9 + ring * 0.32) +
        10 * Math.sin(a * 23 - ring * 0.2);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (step === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  ctx.lineWidth = 1.4;
  ctx.lineCap = "round";
  for (let fibre = 0; fibre < 46; fibre += 1) {
    const x = random() * w;
    const y = random() * h;
    const length = 8 + random() * 14;
    const a = random() * Math.PI * 2;
    ctx.strokeStyle =
      random() > 0.5 ? "rgb(214 80 80 / 0.38)" : "rgb(70 104 214 / 0.38)";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(a + 0.8) * length * 0.6,
      y + Math.sin(a + 0.8) * length * 0.6,
      x + Math.cos(a) * length,
      y + Math.sin(a) * length,
    );
    ctx.stroke();
  }
  ctx.restore();

  // A little tooth so the paper isn't flat.
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const n =
        (hash(x, y, seed) - 0.5) * 9 +
        (valueNoise(x / 40, y / 40, seed) - 0.5) * 6;
      data[i] += n;
      data[i + 1] += n;
      data[i + 2] += n;
    }
  }
  ctx.putImageData(image, 0, 0);
}

// ── Cover ────────────────────────────────────────────────────────────────────────────────────

// The foil artwork, drawn once per layer: once in silver for the colour, once as "shiny metal"
// for the roughness and metalness, and once pressed in for the bump.
function coverFoil(ctx: CanvasRenderingContext2D, fonts: Fonts, ink: string) {
  const w = TEX_W;
  ctx.save();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textBaseline = "middle";
  const cx = w / 2;

  // PASSPORT, the emblem and the wordmark stand on the centre line with the same gap between
  // each, the emblem just above the middle; the chip sits apart at the foot.
  ctx.font = `300 78px ${fonts.sans}`;
  spacedText(ctx, "PASSPORT", cx, 348, 16, "center");

  // The emblem: a dial, and a curve with its handles out, as a drawing tool would show it.
  const cy = (1 - EMBLEM_UV[1]) * TEX_H;
  const R = 178;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, R - 22, 0, Math.PI * 2);
  ctx.stroke();
  for (let tick = 0; tick < 60; tick += 1) {
    const a = (tick / 60) * Math.PI * 2;
    const inner = tick % 5 === 0 ? R - 20 : R - 13;
    ctx.lineWidth = tick % 5 === 0 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
    ctx.stroke();
  }
  const s = R * 0.92;
  const p0 = [cx - 0.6 * s, cy + 0.42 * s];
  const p1 = [cx + 0.08 * s, cy + 0.42 * s];
  const p2 = [cx - 0.08 * s, cy - 0.42 * s];
  const p3 = [cx + 0.6 * s, cy - 0.42 * s];
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.moveTo(p3[0], p3[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
  ctx.stroke();
  for (const [x, y] of [p1, p2]) {
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y] of [p0, p3]) {
    ctx.fillRect(x - 13, y - 13, 26, 26);
  }

  drawWordmark(ctx, cx, 1038, 92);

  // The chip symbol at the foot, like an e-passport's.
  const chipY = 1352;
  ctx.lineWidth = 3.5;
  roundedRect(ctx, cx - 38, chipY - 22, 76, 44, 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, chipY, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 38, chipY);
  ctx.lineTo(cx - 11, chipY);
  ctx.moveTo(cx + 11, chipY);
  ctx.lineTo(cx + 38, chipY);
  ctx.stroke();
  ctx.restore();
}

// Pebble grain, like the leatherette on a real passport: rounded pebbles, creased where they
// meet, with a finer tooth over everything. Worked out once as a tile of heights from 0 to 1
// that wraps at its edges, then pressed into each of the cover's layers.
const GRAIN_SIZE = 512;
const GRAIN_CELLS = 54;
let grainTile: Float32Array | null = null;

function leatherGrain() {
  if (grainTile) return grainTile;
  const size = GRAIN_SIZE;
  const cells = GRAIN_CELLS;
  const step = size / cells;
  const points = new Float32Array(cells * cells * 2);
  for (let cy = 0; cy < cells; cy += 1) {
    for (let cx = 0; cx < cells; cx += 1) {
      const i = (cy * cells + cx) * 2;
      points[i] = (cx + 0.1 + 0.8 * hash(cx, cy, 21)) * step;
      points[i + 1] = (cy + 0.1 + 0.8 * hash(cx, cy, 22)) * step;
    }
  }
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const gx = Math.floor(x / step);
      const gy = Math.floor(y / step);
      let nearest = Number.POSITIVE_INFINITY;
      let second = Number.POSITIVE_INFINITY;
      let owner = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const cx = gx + dx;
          const cy = gy + dy;
          const wx = (cx + cells) % cells;
          const wy = (cy + cells) % cells;
          const i = (wy * cells + wx) * 2;
          const px = points[i] + (cx - wx) * step;
          const py = points[i + 1] + (cy - wy) * step;
          const d = (px - x) ** 2 + (py - y) ** 2;
          if (d < nearest) {
            second = nearest;
            nearest = d;
            owner = wy * cells + wx;
          } else if (d < second) {
            second = d;
          }
        }
      }
      const toCentre = Math.sqrt(nearest);
      const toCrease = Math.sqrt(second) - toCentre;
      // A soft crease between pebbles, a gentle dome on each, and no two pebbles quite as tall.
      const crease = smoothstep(0, step * 0.62, toCrease);
      const dome = 1 - 0.3 * smoothstep(0, step * 0.8, toCentre);
      const tall = 0.72 + 0.28 * hash(owner, 0, 24);
      heights[y * size + x] = crease * dome * tall * 0.9 + hash(x, y, 23) * 0.1;
    }
  }
  grainTile = heights;
  return heights;
}

// The grain across a whole canvas, worked out once and shared by the cover's colour, surface
// and bump layers.
const fieldCache = new Map<string, Float32Array>();

function grainField(w: number, h: number, seed: number) {
  const key = `${w}x${h}:${seed}`;
  const cached = fieldCache.get(key);
  if (cached) return cached;
  const grain = leatherGrain();
  const field = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const row = (y % GRAIN_SIZE) * GRAIN_SIZE;
    for (let x = 0; x < w; x += 1) {
      // Real hide is uneven: the grain is deeper in some places than others.
      const depth = 0.6 + 0.6 * valueNoise(x / 170, y / 170, seed);
      field[y * w + x] = 0.5 + (grain[row + (x % GRAIN_SIZE)] - 0.5) * depth;
    }
  }
  fieldCache.set(key, field);
  return field;
}

// Press the grain into a canvas. `press` gets each pixel's height and changes its channels.
function pressGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  press: (data: Uint8ClampedArray, i: number, height: number) => void,
) {
  const field = grainField(w, h, seed);
  const image = ctx.getImageData(0, 0, w, h);
  for (let p = 0; p < field.length; p += 1) {
    press(image.data, p * 4, field[p]);
  }
  ctx.putImageData(image, 0, 0);
}

// Colour: the creases hold a little shadow, and the dye isn't perfectly even.
function shadeGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
) {
  pressGrain(ctx, w, h, seed, (data, i, height) => {
    const x = (i / 4) % w;
    const y = Math.floor(i / 4 / w);
    const k =
      (0.86 + 0.2 * height) *
      (0.96 + 0.08 * valueNoise(x / 90, y / 90, seed + 3));
    data[i] *= k;
    data[i + 1] *= k;
    data[i + 2] *= k;
  });
}

export function drawCover(fonts: Fonts) {
  const color = makeCanvas(TEX_W, TEX_H);
  color.ctx.fillStyle = COVER_COLOR;
  color.ctx.fillRect(0, 0, TEX_W, TEX_H);
  shadeGrain(color.ctx, TEX_W, TEX_H, 11);
  coverFoil(color.ctx, fonts, FOIL);

  // Green is roughness and blue is metalness, the channels three.js reads them from. Red is
  // free, so it marks where the foil is, for the holographic shader.
  const surface = makeCanvas(TEX_W, TEX_H);
  surface.ctx.fillStyle = "rgb(0 205 0)";
  surface.ctx.fillRect(0, 0, TEX_W, TEX_H);
  // The tops of the pebbles are worn a little smoother than the creases.
  pressGrain(surface.ctx, TEX_W, TEX_H, 11, (data, i, height) => {
    data[i + 1] = 236 - 56 * height;
  });
  coverFoil(surface.ctx, fonts, "rgb(255 64 60)");

  const bump = makeCanvas(TEX_W, TEX_H);
  pressGrain(bump.ctx, TEX_W, TEX_H, 11, (data, i, height) => {
    const v = 110 + 100 * height;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  });
  // Stamping the foil presses it below the grain, and flat.
  coverFoil(bump.ctx, fonts, "rgb(70 70 70)");

  return { color: color.canvas, surface: surface.canvas, bump: bump.canvas };
}

// The same grain for the back and the edges, as a tile to repeat.
export function drawCloth() {
  const size = GRAIN_SIZE;
  const color = makeCanvas(size, size);
  color.ctx.fillStyle = COVER_COLOR;
  color.ctx.fillRect(0, 0, size, size);
  const grain = leatherGrain();
  const image = color.ctx.getImageData(0, 0, size, size);
  const bump = color.ctx.createImageData(size, size);
  for (let i = 0; i < grain.length; i += 1) {
    const k = 0.86 + 0.2 * grain[i];
    image.data[i * 4] *= k;
    image.data[i * 4 + 1] *= k;
    image.data[i * 4 + 2] *= k;
    const v = 110 + 100 * grain[i];
    bump.data[i * 4] = v;
    bump.data[i * 4 + 1] = v;
    bump.data[i * 4 + 2] = v;
    bump.data[i * 4 + 3] = 255;
  }
  color.ctx.putImageData(image, 0, 0);
  const height = makeCanvas(size, size);
  height.ctx.putImageData(bump, 0, 0);
  return { color: color.canvas, bump: height.canvas };
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────

// The inside of the front cover: the holder's details, filled in for whoever's visiting.
export function drawDataPage(fonts: Fonts, issued: string) {
  const { canvas, ctx } = makeCanvas(TEX_W, TEX_H);
  securityPaper(ctx, TEX_W, TEX_H, 3);
  const margin = 76;

  ctx.fillStyle = PAPER_INK;
  ctx.textBaseline = "middle";
  ctx.font = `500 28px ${fonts.mono}`;
  spacedText(ctx, "PASSPORT", margin, 120, 4);
  spacedText(ctx, "P · GSS", TEX_W - margin, 120, 4, "right");
  ctx.fillRect(margin, 156, TEX_W - margin * 2, 2);

  // The photo, a blank silhouette.
  const photo = { x: margin, y: 200, w: 300, h: 380 };
  ctx.fillStyle = "rgb(46 104 82 / 0.12)";
  roundedRect(ctx, photo.x, photo.y, photo.w, photo.h, 10);
  ctx.fill();
  ctx.fillStyle = "rgb(46 104 82 / 0.22)";
  ctx.beginPath();
  ctx.arc(photo.x + photo.w / 2, photo.y + 150, 66, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(
    photo.x + photo.w / 2,
    photo.y + photo.h + 10,
    128,
    150,
    0,
    Math.PI,
    0,
  );
  ctx.fill();

  const fields: Array<[string, string]> = [
    ["Surname", "VISITOR"],
    ["Given names", "CURIOUS"],
    ["Nationality", "THE INTERNET"],
    ["Date of issue", issued],
    ["Authority", "GOODSPEED.STUDIO"],
  ];
  const fx = photo.x + photo.w + 40;
  fields.forEach(([label, value], index) => {
    const y = photo.y + 18 + index * 76;
    ctx.fillStyle = "rgb(45 74 62 / 0.62)";
    ctx.font = `400 19px ${fonts.mono}`;
    spacedText(ctx, label.toUpperCase(), fx, y, 2);
    ctx.fillStyle = PAPER_INK;
    ctx.font = `500 31px ${fonts.mono}`;
    spacedText(ctx, value, fx, y + 34, 1.5);
  });

  // A signature, roughly.
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(margin + 20, 690);
  ctx.bezierCurveTo(margin + 60, 610, margin + 90, 720, margin + 130, 660);
  ctx.bezierCurveTo(margin + 160, 620, margin + 170, 700, margin + 210, 668);
  ctx.bezierCurveTo(margin + 250, 640, margin + 270, 690, margin + 330, 655);
  ctx.stroke();
  ctx.fillStyle = "rgb(45 74 62 / 0.4)";
  ctx.fillRect(margin, 712, 420, 2);
  ctx.fillStyle = "rgb(45 74 62 / 0.62)";
  ctx.font = `400 19px ${fonts.mono}`;
  spacedText(ctx, "HOLDER'S SIGNATURE", margin, 742, 2);

  ctx.fillStyle = "rgb(45 74 62 / 0.75)";
  ctx.font = `300 30px ${fonts.sans}`;
  ctx.textBaseline = "top";
  const lines = ["Collect a stamp for every", "question you get right."];
  lines.forEach((line, index) => {
    ctx.fillText(line, margin, 860 + index * 44);
  });

  // The machine-readable zone along the foot.
  ctx.fillStyle = "rgb(255 255 255 / 0.32)";
  ctx.fillRect(0, TEX_H - 250, TEX_W, 250);
  ctx.fillStyle = "#1f2b25";
  ctx.font = `500 34px ${fonts.mono}`;
  ctx.textBaseline = "middle";
  const mrz = [
    "P<GSSVISITOR<<CURIOUS<<<<<<<<<<<<<<<<<<<<<<<",
    `0012026<<4GSS${issued.slice(-2)}12110<<<<<<<<<<<<<<<<<<<<<6`,
  ];
  mrz.forEach((line, index) => {
    const chars = [...line].slice(0, 44);
    const step = (TEX_W - margin * 2) / chars.length;
    chars.forEach((char, c) => {
      ctx.textAlign = "center";
      ctx.fillText(char, margin + step * (c + 0.5), TEX_H - 170 + index * 72);
    });
  });
  return canvas;
}

// The page the stamps land on.
export function drawVisaPage(fonts: Fonts) {
  const { canvas, ctx } = makeCanvas(TEX_W, TEX_H);
  securityPaper(ctx, TEX_W, TEX_H, 7);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  drawWordmark(ctx, TEX_W / 2, 104, 44);
  ctx.fillStyle = "rgb(45 74 62 / 0.55)";
  ctx.font = `400 20px ${fonts.mono}`;
  spacedText(ctx, "VISAS · STAMPS", TEX_W / 2, 160, 4, "center");
  spacedText(ctx, "03", TEX_W / 2, TEX_H - 64, 4, "center");
  return canvas;
}

// Page edges, seen from the side: a stack of off-white sheets.
export function drawPageEdges() {
  const { canvas, ctx } = makeCanvas(32, 128);
  for (let y = 0; y < 128; y += 1) {
    const shade = 236 - (y % 3 === 0 ? 16 : 0) - Math.floor(hash(0, y, 9) * 8);
    ctx.fillStyle = `rgb(${shade} ${shade - 4} ${shade - 14})`;
    ctx.fillRect(0, y, 32, 1);
  }
  return canvas;
}

// ── Stamps ───────────────────────────────────────────────────────────────────────────────────

const STAMP_SIZE = 512;

function stampIcon(
  ctx: CanvasRenderingContext2D,
  icon: StampIcon,
  cx: number,
  cy: number,
  size: number,
  fonts: Fonts,
) {
  ctx.save();
  ctx.lineWidth = size * 0.085;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const h = size / 2;
  switch (icon) {
    case "curve": {
      ctx.beginPath();
      ctx.moveTo(cx - h, cy + h * 0.7);
      ctx.bezierCurveTo(
        cx + h * 0.1,
        cy + h * 0.7,
        cx - h * 0.1,
        cy - h * 0.7,
        cx + h,
        cy - h * 0.7,
      );
      ctx.stroke();
      ctx.lineWidth = size * 0.04;
      ctx.beginPath();
      ctx.moveTo(cx - h, cy + h * 0.7);
      ctx.lineTo(cx + h * 0.1, cy + h * 0.7);
      ctx.moveTo(cx + h, cy - h * 0.7);
      ctx.lineTo(cx - h * 0.1, cy - h * 0.7);
      ctx.stroke();
      for (const [x, y] of [
        [cx + h * 0.1, cy + h * 0.7],
        [cx - h * 0.1, cy - h * 0.7],
      ]) {
        ctx.beginPath();
        ctx.arc(x, y, size * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "timer": {
      ctx.beginPath();
      ctx.arc(cx, cy + h * 0.12, h * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy + h * 0.12);
      ctx.lineTo(cx + h * 0.36, cy - h * 0.22);
      ctx.moveTo(cx - h * 0.2, cy - h * 0.92);
      ctx.lineTo(cx + h * 0.2, cy - h * 0.92);
      ctx.moveTo(cx, cy - h * 0.92);
      ctx.lineTo(cx, cy - h * 0.66);
      ctx.stroke();
      break;
    }
    case "swatches": {
      const r = h * 0.5;
      for (const [x, y] of [
        [cx, cy - h * 0.34],
        [cx - h * 0.38, cy + h * 0.3],
        [cx + h * 0.38, cy + h * 0.3],
      ]) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      break;
    }
    case "glyph": {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `500 ${size * 0.95}px ${fonts.sans}`;
      ctx.fillText("Aa", cx, cy + size * 0.04);
      break;
    }
    case "braces": {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${size * 0.95}px ${fonts.mono}`;
      ctx.fillText("{ }", cx, cy);
      break;
    }
  }
  ctx.restore();
}

// Real ink never lands evenly: press harder in some places, miss specks in others.
function inkGrain(ctx: CanvasRenderingContext2D, seed: number) {
  const size = STAMP_SIZE;
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const alpha = data[i + 3];
      if (alpha === 0) continue;
      const pressure = 0.7 + 0.3 * valueNoise(x / 150, y / 150, seed);
      const mottle = valueNoise(x / 8, y / 8, seed + 7);
      let k = pressure * (0.8 + 0.2 * mottle);
      if (mottle < 0.2) k *= 0.4;
      if (hash(x, y, seed + 13) < 0.07) k *= 0.25;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.min(255, alpha * k);
    }
  }
  ctx.putImageData(image, 0, 0);
}

// Each stamp is drawn in white, so the scene can tint it with the question's ink.
export function drawStamp(
  question: Question,
  fonts: Fonts,
  date: string,
  seed: number,
) {
  const { canvas, ctx } = makeCanvas(STAMP_SIZE, STAMP_SIZE);
  const { stamp } = question;
  const c = STAMP_SIZE / 2;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  switch (stamp.shape) {
    case "rect": {
      ctx.lineWidth = 15;
      roundedRect(ctx, 36, 96, 440, 320, 34);
      ctx.stroke();
      ctx.lineWidth = 4;
      roundedRect(ctx, 58, 118, 396, 276, 20);
      ctx.stroke();
      ctx.font = `500 26px ${fonts.mono}`;
      spacedText(ctx, date.slice(0, 6), 84, 150, 2);
      spacedText(ctx, "+++", 428, 150, 4, "right");
      stampIcon(ctx, stamp.icon, c, 236, 104, fonts);
      ctx.font = `700 50px ${fonts.mono}`;
      spacedText(ctx, stamp.title, c, 330, 6, "center");
      ctx.font = `500 22px ${fonts.mono}`;
      spacedText(ctx, stamp.caption, c, 372, 4, "center");
      break;
    }
    case "round": {
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.arc(c, c, 226, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(c, c, 200, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c, c, 136, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `700 30px ${fonts.mono}`;
      arcText(ctx, stamp.caption, c, c, 168, -Math.PI / 2, 5);
      ctx.font = `500 26px ${fonts.mono}`;
      arcText(ctx, date, c, c, 168, Math.PI / 2, 5, true);
      ctx.font = `700 34px ${fonts.mono}`;
      ctx.fillText("★", c - 168, c);
      ctx.fillText("★", c + 168, c);
      stampIcon(ctx, stamp.icon, c, c - 34, 92, fonts);
      ctx.font = `700 44px ${fonts.mono}`;
      ctx.fillText(stamp.title, c, c + 62);
      break;
    }
    case "hex": {
      const hexagon = (r: number) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (Math.PI / 3) * i;
          const x = c + Math.cos(a) * r;
          const y = c + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
      };
      ctx.lineWidth = 14;
      hexagon(232);
      ctx.stroke();
      ctx.lineWidth = 4;
      hexagon(204);
      ctx.stroke();
      stampIcon(ctx, stamp.icon, c, c - 72, 104, fonts);
      ctx.font = `700 52px ${fonts.mono}`;
      spacedText(ctx, stamp.title, c, c + 34, 5, "center");
      ctx.fillRect(c - 110, c + 72, 220, 4);
      ctx.font = `500 24px ${fonts.mono}`;
      spacedText(ctx, stamp.caption, c, c + 106, 4, "center");
      ctx.font = `500 20px ${fonts.mono}`;
      spacedText(ctx, date, c, c + 142, 3, "center");
      break;
    }
    case "oval": {
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.ellipse(c, c, 236, 170, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(c, c, 210, 146, 0, 0, Math.PI * 2);
      ctx.stroke();
      stampIcon(ctx, stamp.icon, c, c - 72, 70, fonts);
      ctx.font = `700 54px ${fonts.mono}`;
      spacedText(ctx, stamp.title, c, c + 4, 4, "center");
      ctx.font = `500 24px ${fonts.mono}`;
      spacedText(ctx, stamp.caption, c, c + 56, 4, "center");
      ctx.font = `500 20px ${fonts.mono}`;
      spacedText(ctx, date, c, c + 94, 3, "center");
      break;
    }
    case "ticket": {
      const x = 40;
      const y = 112;
      const w = 432;
      const h = 288;
      const notch = 34;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(x + notch, y);
      ctx.lineTo(x + w - notch, y);
      ctx.arc(x + w, y, notch, Math.PI, Math.PI / 2, true);
      ctx.lineTo(x + w, y + h - notch);
      ctx.arc(x + w, y + h, notch, -Math.PI / 2, Math.PI, true);
      ctx.lineTo(x + notch, y + h);
      ctx.arc(x, y + h, notch, 0, -Math.PI / 2, true);
      ctx.lineTo(x, y + notch);
      ctx.arc(x, y, notch, Math.PI / 2, 0, true);
      ctx.closePath();
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      roundedRect(ctx, x + 28, y + 26, w - 56, h - 52, 6);
      ctx.stroke();
      ctx.setLineDash([]);
      stampIcon(ctx, stamp.icon, x + 104, y + 92, 66, fonts);
      ctx.font = `700 104px ${fonts.mono}`;
      ctx.textAlign = "left";
      ctx.fillText(stamp.title, x + 170, y + 104);
      ctx.font = `500 26px ${fonts.mono}`;
      spacedText(ctx, stamp.caption, c, y + 190, 5, "center");
      ctx.font = `500 20px ${fonts.mono}`;
      spacedText(ctx, date, c, y + 228, 3, "center");
      break;
    }
  }

  inkGrain(ctx, seed);
  return canvas;
}
