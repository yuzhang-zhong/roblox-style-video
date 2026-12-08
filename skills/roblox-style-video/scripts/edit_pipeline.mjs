#!/usr/bin/env node
/**
 * edit_pipeline.mjs
 * Zero-dependency "editing suite" for the local renderer (Node standard library + ffmpeg).
 *
 * - Quality profiles that decouple render resolution / animation rate from delivery
 *   resolution / frame rate (e.g. 360x640 plates at 12 fps -> 1080x1920 at 24 fps).
 * - An edit timeline with per-shot handles and real transitions (dissolve, dip to black or
 *   white, whip pan, smash cut, zoom-through, wipe).
 * - "Animate on twos, camera on ones": every output frame re-frames the nearest plate to the
 *   camera solved at that exact instant, so dolly / pan / zoom / handheld motion is smooth
 *   at 24-30 fps even when characters animate at 8-12 fps.
 * - Per-shot colour grades + vignette, ASS captions, Roblox BillboardGui chat bubbles and
 *   title cards rendered by libass at delivery resolution (crisp text at any render size).
 * - A synthesized score (chord progression, bass, arps, drums with energy curve), SFX bank,
 *   character voice blips, ducking, optional external music / voice-over, loudness normalize.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn, execFileSync } from "node:child_process";
import { TRANSITIONS, hash01, postCameraJitter, isCinematicCamera, projectPoint } from "./cinema_rig.mjs";

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------------------------------
// Quality profiles
// ---------------------------------------------------------------------------------------

export const QUALITY_PROFILES = {
  // renderFps "full" = characters animate on every delivered frame (no more "on twos" stutter).
  // Pass --render-fps 12 for a faster blocking preview.
  draft: { renderW: 270, renderH: 480, renderFps: "full", outW: 720, outH: 1280, maxSteps: 28, adaptive: true, aa: false, crf: 21, preset: "veryfast" },
  standard: { renderW: 360, renderH: 640, renderFps: "full", outW: 1080, outH: 1920, maxSteps: 34, adaptive: true, aa: false, crf: 18, preset: "medium" },
  high: { renderW: 540, renderH: 960, renderFps: "full", outW: 1080, outH: 1920, maxSteps: 40, adaptive: true, aa: true, crf: 17, preset: "slow" },
  ultra: { renderW: 720, renderH: 1280, renderFps: "full", outW: 1080, outH: 1920, maxSteps: 48, adaptive: true, aa: true, crf: 16, preset: "slow" }
};

/** Resolve the effective quality profile from spec + CLI overrides. */
export function resolveQualityProfile(spec = {}, overrides = {}) {
  const name = String(overrides.quality || spec.quality || "standard").toLowerCase();
  const base = { ...(QUALITY_PROFILES[name] || QUALITY_PROFILES.standard), name: QUALITY_PROFILES[name] ? name : "standard" };
  const fps = clamp(Number(overrides.fps || spec.fps) || 24, 12, 60);
  const wanted = overrides.renderFps || spec.renderFps || base.renderFps;
  const renderFps = wanted === "full" || !Number(wanted) ? fps : clamp(Number(wanted), 4, fps);
  const res = String(overrides.resolution || spec.resolution || "").toLowerCase();
  if (res === "720p") Object.assign(base, { outW: 720, outH: 1280 });
  if (res === "1080p") Object.assign(base, { outW: 1080, outH: 1920 });
  if (res === "1440p") Object.assign(base, { outW: 1440, outH: 2560 });
  return { ...base, fps, renderFps };
}

// ---------------------------------------------------------------------------------------
// Edit timeline
// ---------------------------------------------------------------------------------------

const OVERLAP_TRANSITIONS = new Set(["dissolve", "dip_black", "dip_white", "whip_left", "whip_right", "zoom_through", "wipe_left"]);

function transitionInto(shot = {}) {
  const raw = shot.transitionIn || shot.transition;
  const type = typeof raw === "object" && raw ? raw.type : raw;
  const key = TRANSITIONS[type] ? type : "cut";
  const sec = typeof raw === "object" && raw && raw.sec !== undefined ? Number(raw.sec) : TRANSITIONS[key].sec;
  return { type: key, sec: Math.max(0, sec || 0) };
}

/**
 * Build the edit timeline: absolute shot windows, centred transition overlaps, plate grids.
 * shotDurations comes from computeEpisodeTimingPlan so legacy timing rules stay identical.
 *
 * Plates sit exactly on delivered frame times (every frame at full rate, every Nth frame when
 * renderFps < fps), so the camera at a plate is the camera of the frame that shows it: no
 * half-frame offsets, no irregular plate picks, no parallax pops between plates.
 */
export function buildEditTimeline(spec = {}, shotDurations = [], profile = QUALITY_PROFILES.standard) {
  const shots = Array.isArray(spec.shots) ? spec.shots : [];
  const fps = profile.fps || 24;
  const renderFps = profile.renderFps === "full" || !Number(profile.renderFps) ? fps : Math.min(fps, Number(profile.renderFps));
  const plateStep = Math.max(1, Math.round(fps / renderFps));
  let cursor = 0;
  const entries = shots.map((shot, i) => {
    const dur = Math.max(0.2, Number(shotDurations[i]) || 3);
    const e = { index: i, start: cursor, end: cursor + dur, dur, transIn: i === 0 ? { type: "cut", sec: 0 } : transitionInto(shot) };
    cursor += dur;
    return e;
  });
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const next = entries[i + 1];
    if (e.transIn.sec > 0) e.transIn.sec = Math.min(e.transIn.sec, e.dur * 0.45, (entries[i - 1]?.dur || e.dur) * 0.45);
    e.overlapIn = OVERLAP_TRANSITIONS.has(e.transIn.type) ? e.transIn.sec : 0;
    e.hIn = e.overlapIn / 2;
    e.hOut = next && OVERLAP_TRANSITIONS.has(next.transIn.type) ? Math.min(next.transIn.sec, e.dur * 0.45, next.dur * 0.45) / 2 : 0;
    const n0 = Math.ceil((e.start - e.hIn) * fps - 1e-6);
    const n1 = Math.max(n0, Math.ceil((e.end + e.hOut) * fps - 1e-6) - 1);
    const frames = [];
    for (let n = n0; n <= n1; n += plateStep) frames.push(n);
    if (frames[frames.length - 1] !== n1) frames.push(n1);
    e.plateStep = plateStep;
    e.plateFrames = frames;
    e.plateCount = frames.length;
    e.plateTimes = frames.map((n) => n / fps - e.start);
  }
  return { shots: entries, totalSec: cursor, fps, renderFps: fps / plateStep, plateStep };
}

/** Which shots contribute to the output frame at absolute time T, and how. */
export function resolveFrameAt(timeline, T) {
  const shots = timeline.shots;
  let i = shots.findIndex((s) => T >= s.start && T < s.end);
  if (i < 0) i = T < 0 ? 0 : shots.length - 1;
  const cur = shots[i];
  const next = shots[i + 1];
  if (next && next.overlapIn > 0 && T >= next.start - next.overlapIn / 2) {
    const p = (T - (next.start - next.overlapIn / 2)) / next.overlapIn;
    return { a: i, b: i + 1, p: clamp(p, 0, 1), type: next.transIn.type, ta: T - cur.start, tb: T - next.start };
  }
  if (i > 0 && cur.overlapIn > 0 && T < cur.start + cur.overlapIn / 2) {
    const prev = shots[i - 1];
    const p = (T - (cur.start - cur.overlapIn / 2)) / cur.overlapIn;
    return { a: i - 1, b: i, p: clamp(p, 0, 1), type: cur.transIn.type, ta: T - prev.start, tb: T - cur.start };
  }
  const flash = cur.transIn.type === "smash_cut" && T - cur.start < Math.max(0.08, cur.transIn.sec) ? 1 - (T - cur.start) / Math.max(0.08, cur.transIn.sec) : 0;
  return { a: i, b: -1, p: 0, type: "none", ta: T - cur.start, flash };
}

// ---------------------------------------------------------------------------------------
// PNG decode (for plates written by encodePNG or any 8-bit RGB/RGBA PNG)
// ---------------------------------------------------------------------------------------

export function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("Not a PNG");
  let pos = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  let bitDepth = 8;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) throw new Error(`Unsupported PNG format (depth ${bitDepth}, type ${colorType})`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  let rp = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[rp++];
    for (let x = 0; x < stride; x++) {
      const rawByte = raw[rp++];
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v;
      switch (filter) {
        case 1:
          v = rawByte + a;
          break;
        case 2:
          v = rawByte + b;
          break;
        case 3:
          v = rawByte + ((a + b) >> 1);
          break;
        case 4: {
          const pp = a + b - c;
          const pa = Math.abs(pp - a);
          const pb = Math.abs(pp - b);
          const pc = Math.abs(pp - c);
          v = rawByte + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default:
          v = rawByte;
      }
      cur[x] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      out[o] = cur[x * bpp];
      out[o + 1] = cur[x * bpp + 1];
      out[o + 2] = cur[x * bpp + 2];
      out[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255;
    }
    prev.set(cur);
  }
  return { width, height, rgba: out };
}

// ---------------------------------------------------------------------------------------
// Pixel operations (RGB float-free, Uint8 RGBA in / out)
// ---------------------------------------------------------------------------------------

/** Affine warp: dst(q) = src(M q + c), bilinear, edge clamped. */
function warpAffine(src, dst, W, H, m00, m01, m10, m11, cx, cy) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sx = m00 * x + m01 * y + cx;
      let sy = m10 * x + m11 * y + cy;
      sx = sx < 0 ? 0 : sx > W - 1.001 ? W - 1.001 : sx;
      sy = sy < 0 ? 0 : sy > H - 1.001 ? H - 1.001 : sy;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * W + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + W * 4;
      const i11 = i01 + 4;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = src[i00 + c] + (src[i10 + c] - src[i00 + c]) * fx;
        const bot = src[i01 + c] + (src[i11 + c] - src[i01 + c]) * fx;
        dst[o + c] = top + (bot - top) * fy;
      }
      dst[o + 3] = 255;
    }
  }
}

/**
 * Build the output->source affine map for: post jitter (rotJ, zoomJ, dJ) then plate
 * re-framing (similarity: a <- b with scale & rot).
 */
function composeFrameTransform(W, H, reframe, jitter) {
  const cxp = W / 2;
  const cyp = H / 2;
  // Step 1: q' = A1 (q - centre - dJ) + centre
  const cJ = Math.cos(-jitter.rot);
  const sJ = Math.sin(-jitter.rot);
  const zJ = 1 / (jitter.zoom || 1);
  const a1 = [cJ * zJ, -sJ * zJ, sJ * zJ, cJ * zJ];
  const dJx = jitter.dx * H;
  const dJy = jitter.dy * H;
  // Step 2: p = A2 (q' - b) + a
  const cR = Math.cos(-reframe.rot);
  const sR = Math.sin(-reframe.rot);
  const zR = 1 / (reframe.scale || 1);
  const a2 = [cR * zR, -sR * zR, sR * zR, cR * zR];
  // p = A2 A1 q + A2 (A1 (-centre - dJ) + centre - b) + a
  const m00 = a2[0] * a1[0] + a2[1] * a1[2];
  const m01 = a2[0] * a1[1] + a2[1] * a1[3];
  const m10 = a2[2] * a1[0] + a2[3] * a1[2];
  const m11 = a2[2] * a1[1] + a2[3] * a1[3];
  const ux = -cxp - dJx;
  const uy = -cyp - dJy;
  const vx = a1[0] * ux + a1[1] * uy + cxp - reframe.bx;
  const vy = a1[2] * ux + a1[3] * uy + cyp - reframe.by;
  const cx = a2[0] * vx + a2[1] * vy + reframe.ax;
  const cy = a2[2] * vx + a2[3] * vy + reframe.ay;
  return { m00, m01, m10, m11, cx, cy };
}

export const GRADES = {
  neutral: { gain: [1, 1, 1], lift: [0, 0, 0], sat: 1.0, contrast: 1.0 },
  pop: { gain: [1.03, 1.02, 1.0], lift: [0, 0, 0], sat: 1.16, contrast: 1.06 },
  warm: { gain: [1.07, 1.01, 0.9], lift: [6, 2, 0], sat: 1.06, contrast: 1.03 },
  cool: { gain: [0.92, 0.99, 1.08], lift: [0, 2, 8], sat: 0.98, contrast: 1.04 },
  night: { gain: [0.62, 0.7, 0.95], lift: [2, 4, 16], sat: 0.78, contrast: 1.08 },
  noir: { gain: [1, 1, 1], lift: [0, 0, 0], sat: 0.0, contrast: 1.18 },
  danger: { gain: [1.12, 0.84, 0.82], lift: [12, 0, 0], sat: 1.1, contrast: 1.12 },
  dream: { gain: [1.04, 0.98, 1.06], lift: [18, 12, 22], sat: 0.9, contrast: 0.9 },
  flashback: { gain: [1.06, 0.98, 0.84], lift: [20, 14, 4], sat: 0.45, contrast: 0.92 },
  horror: { gain: [0.78, 0.9, 0.86], lift: [0, 6, 4], sat: 0.6, contrast: 1.2 }
};

function buildVignetteMask(W, H, strength) {
  const mask = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = (x / W - 0.5) * 2;
      const ny = (y / H - 0.5) * 2;
      const r = Math.sqrt(nx * nx * 0.9 + ny * ny * 0.55);
      mask[y * W + x] = 1 - strength * clamp((r - 0.55) / 0.75, 0, 1) ** 1.6;
    }
  }
  return mask;
}

function applyGrade(px, W, H, grade, vignette) {
  const g = GRADES[grade] || null;
  if (!g && !vignette) return;
  const gg = g || GRADES.neutral;
  for (let i = 0, k = 0; i < px.length; i += 4, k++) {
    let r = px[i];
    let gr = px[i + 1];
    let b = px[i + 2];
    if (g) {
      r = r * gg.gain[0] + gg.lift[0];
      gr = gr * gg.gain[1] + gg.lift[1];
      b = b * gg.gain[2] + gg.lift[2];
      const l = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      r = l + (r - l) * gg.sat;
      gr = l + (gr - l) * gg.sat;
      b = l + (b - l) * gg.sat;
      r = (r - 128) * gg.contrast + 128;
      gr = (gr - 128) * gg.contrast + 128;
      b = (b - 128) * gg.contrast + 128;
    }
    if (vignette) {
      const v = vignette[k];
      r *= v;
      gr *= v;
      b *= v;
    }
    px[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    px[i + 1] = gr < 0 ? 0 : gr > 255 ? 255 : gr;
    px[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
}

/** Horizontal box blur (motion blur for whip pans), radius in pixels. */
function blurHorizontal(src, dst, W, H, radius) {
  const r = Math.max(1, Math.round(radius));
  const span = 2 * r + 1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 4;
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[row + clamp(k, 0, W - 1) * 4 + c];
      for (let x = 0; x < W; x++) {
        dst[row + x * 4 + c] = acc / span;
        const add = clamp(x + r + 1, 0, W - 1);
        const sub = clamp(x - r, 0, W - 1);
        acc += src[row + add * 4 + c] - src[row + sub * 4 + c];
      }
    }
    for (let x = 0; x < W; x++) dst[row + x * 4 + 3] = 255;
  }
}

function shiftScale(src, dst, W, H, dxPx, scale) {
  const inv = 1 / scale;
  warpAffine(src, dst, W, H, inv, 0, 0, inv, W / 2 - (W / 2) * inv - dxPx * inv, H / 2 - (H / 2) * inv);
}

/** Composite a transition between two prepared frames into dst. */
function compositeTransition(A, B, dst, W, H, type, p, scratch) {
  const n = W * H * 4;
  const e = p * p * (3 - 2 * p);
  if (type === "dissolve") {
    for (let i = 0; i < n; i++) dst[i] = A[i] + (B[i] - A[i]) * e;
    return;
  }
  if (type === "dip_black" || type === "dip_white") {
    const col = type === "dip_white" ? 255 : 0;
    const src = p < 0.5 ? A : B;
    const k = p < 0.5 ? p / 0.5 : (1 - p) / 0.5;
    for (let i = 0; i < n; i++) dst[i] = (i & 3) === 3 ? 255 : src[i] + (col - src[i]) * k;
    return;
  }
  if (type === "whip_left" || type === "whip_right") {
    const dir = type === "whip_left" ? -1 : 1;
    const speed = Math.sin(Math.PI * p);
    const src = p < 0.5 ? A : B;
    const off = p < 0.5 ? dir * -W * 0.9 * (p / 0.5) ** 2 : dir * W * 0.9 * ((1 - p) / 0.5) ** 2;
    shiftScale(src, scratch, W, H, off, 1);
    blurHorizontal(scratch, dst, W, H, 2 + speed * W * 0.09);
    return;
  }
  if (type === "zoom_through") {
    if (p < 0.5) shiftScale(A, scratch, W, H, 0, 1 + 0.9 * (p / 0.5) ** 2);
    else shiftScale(B, scratch, W, H, 0, 1 + 0.5 * ((1 - p) / 0.5) ** 2);
    const flash = 1 - Math.abs(p - 0.5) / 0.5;
    for (let i = 0; i < n; i++) dst[i] = (i & 3) === 3 ? 255 : scratch[i] + (255 - scratch[i]) * flash * 0.35;
    return;
  }
  if (type === "wipe_left") {
    const edge = W * (1 - e);
    const soft = W * 0.06;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const k = clamp((x - edge + soft / 2) / soft, 0, 1);
        dst[i] = A[i] + (B[i] - A[i]) * k;
        dst[i + 1] = A[i + 1] + (B[i + 1] - A[i + 1]) * k;
        dst[i + 2] = A[i + 2] + (B[i + 2] - A[i + 2]) * k;
        dst[i + 3] = 255;
      }
    }
    return;
  }
  dst.set(p < 0.5 ? A : B);
}

// ---------------------------------------------------------------------------------------
// Frame source: plates -> graded, re-framed shot frames
// ---------------------------------------------------------------------------------------

/**
 * @param opts.timeline   buildEditTimeline result
 * @param opts.spec       episode spec
 * @param opts.platePath  (shotIdx, plateIdx) -> png path
 * @param opts.cameraAt   (shotIdx, phase, tSec) -> { cam, aimPoint }
 * @param opts.W, opts.H  render (plate) size
 */
// ---------------------------------------------------------------------------------------
// Render styles (--style clear | fuzzy)
// ---------------------------------------------------------------------------------------

/**
 * Same geometry, props, camera and acting; only the finish differs. "fuzzy" is the slight
 * softness of in-game footage, not a defocus: the delivered frame is resampled from about 55% of
 * its size with a bilinear filter (like a game rendering below screen resolution), plus a touch
 * of gaussian and a faint highlight glow. It runs in the encoder at delivery resolution, so every
 * quality gets the same amount, one set of plates gives both looks and captions stay sharp.
 */
export const RENDER_STYLES = {
  clear: { label: "Clear (sharp, promotional)", labelZh: "清晰版（锐利清爽，适合宣传）" },
  fuzzy: { label: "Fuzzy (slightly soft, like in-game footage)", labelZh: "模糊版（轻微柔和，像游戏实机画面）" }
};

const evenPx = (v) => Math.max(2, 2 * Math.round(v / 2));

/**
 * ffmpeg filter graph from [inLabel] to [outLabel]: upscale to delivery size, the style's finish,
 * then captions. clear = Mitchell (low-ringing) upscale + gentle sharpen; fuzzy = see above.
 */
export function deliveryFilterGraph(profile, style = "clear", assName = null, inLabel = "0:v", outLabel = "v") {
  const W = profile.outW, H = profile.outH, k = W / 1080;
  const up = `scale=${W}:${H}:flags=bicubic:param0=0.33:param1=0.33`;
  const tail = [...(assName ? [`ass=${assName}`] : []), "format=yuv420p"].join(",");
  if (normalizeRenderStyle(style) !== "fuzzy") return `[${inLabel}]${up},unsharp=3:3:0.35:3:3:0.0,${tail}[${outLabel}]`;
  return [
    `[${inLabel}]${up},scale=${evenPx(W * 0.55)}:${evenPx(H * 0.55)}:flags=area,scale=${W}:${H}:flags=bilinear,gblur=sigma=${(0.6 * k).toFixed(2)},format=gbrp,split[fz_a][fz_b]`,
    `[fz_b]scale=${evenPx(W / 4)}:${evenPx(H / 4)}:flags=area,colorlevels=rimin=0.62:gimin=0.62:bimin=0.62,gblur=sigma=${(5 * k).toFixed(2)},scale=${W}:${H}:flags=bilinear[fz_g]`,
    `[fz_a][fz_g]blend=all_mode=screen:all_opacity=0.16,${tail}[${outLabel}]`
  ].join(";");
}

export function normalizeRenderStyle(value) {
  const s = String(value || "clear").trim().toLowerCase();
  return ["fuzzy", "blur", "soft", "mohu", "模糊", "模糊版", "柔和"].includes(s) ? "fuzzy" : "clear";
}

/** Separable [1 2 1] / 4 tent filter of RGBA src into dst (sigma ~0.7 px), using tmp as scratch. */
function tentBlurInto(src, dst, tmp, W, H) {
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const l = (row + Math.max(0, x - 1)) * 4, c = (row + x) * 4, r = (row + Math.min(W - 1, x + 1)) * 4;
      for (let ch = 0; ch < 4; ch++) tmp[c + ch] = Math.round((src[l + ch] + 2 * src[c + ch] + src[r + ch]) / 4);
    }
  }
  for (let y = 0; y < H; y++) {
    const u = Math.max(0, y - 1) * W, m = y * W, d = Math.min(H - 1, y + 1) * W;
    for (let x = 0; x < W; x++) {
      const o = (m + x) * 4, a = (u + x) * 4, b = (d + x) * 4;
      for (let ch = 0; ch < 4; ch++) dst[o + ch] = Math.round((tmp[a + ch] + 2 * tmp[o + ch] + tmp[b + ch]) / 4);
    }
  }
  return dst;
}

/**
 * Apply a render style to a finished RGBA still (legacy showcase frames); "clear" returns the
 * buffer itself. Episode videos get the fuller fuzzy finish in the encoder (deliveryFilterGraph).
 */
export function applyRenderStyle(buf, w, h, style = "clear") {
  if (normalizeRenderStyle(style) !== "fuzzy") return buf;
  return tentBlurInto(buf, new Uint8Array(buf.length), new Uint8Array(buf.length), w, h);
}

export function createFrameSource(opts) {
  const { timeline, spec, platePath, cameraAt, W, H } = opts;
  const cache = new Map();
  const getPlate = (s, k) => {
    const key = `${s}:${k}`;
    if (cache.has(key)) {
      const v = cache.get(key);
      cache.delete(key);
      cache.set(key, v);
      return v;
    }
    const decoded = decodePNG(fs.readFileSync(platePath(s, k)));
    if (decoded.width !== W || decoded.height !== H) throw new Error(`Plate size mismatch for shot ${s} plate ${k}`);
    cache.set(key, decoded.rgba);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return decoded.rgba;
  };
  const look = spec.look || {};
  const vignetteStrength = clamp(Number(look.vignette ?? 0.16), 0, 0.8);
  const vignette = vignetteStrength > 0 ? buildVignetteMask(W, H, vignetteStrength) : null;
  const plateCamCache = new Map();
  const plateCam = (s, k) => {
    const key = `${s}:${k}`;
    if (!plateCamCache.has(key)) {
      const e = timeline.shots[s];
      const t = e.plateTimes[k];
      plateCamCache.set(key, cameraAt(s, clamp(t / e.dur, 0, 1), t));
    }
    return plateCamCache.get(key);
  };

  /** Render shot s at local time t into dst. */
  const shotFrame = (s, t, dst) => {
    const e = timeline.shots[s];
    const shot = spec.shots[s] || {};
    // Hold each plate from its own frame until the next plate (exact frame at full rate).
    const nf = (t + e.start) * timeline.fps;
    let k = clamp(Math.floor((nf - e.plateFrames[0]) / e.plateStep + 1e-6), 0, e.plateCount - 1);
    if (k + 1 < e.plateCount && e.plateFrames[k + 1] <= nf + 1e-6) k++;
    const plate = getPlate(s, k);
    const from = plateCam(s, k);
    const to = cameraAt(s, clamp(t / e.dur, 0, 1), t);
    const camSpec = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
    const jitter = isCinematicCamera(camSpec) ? postCameraJitter(camSpec, t, e.dur, hash01(`shot${s}`) * 10) : { dx: 0, dy: 0, rot: 0, zoom: 1 };
    const ref = to.aimPoint || to.cam.ta;
    const a = projectPoint(ref, from.cam, W, H);
    const b = projectPoint(ref, to.cam, W, H);
    const scale = clamp(((to.cam.fov || 1.9) / Math.max(1e-3, b.depth)) / ((from.cam.fov || 1.9) / Math.max(1e-3, a.depth)), 0.5, 2);
    const reframe = { scale, rot: (Number(to.cam.roll) || 0) - (Number(from.cam.roll) || 0), ax: a.x, ay: a.y, bx: b.x, by: b.y };
    const identity = Math.abs(reframe.scale - 1) < 1e-4 && Math.abs(reframe.rot) < 1e-5 && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && jitter.zoom === 1 && !jitter.dx && !jitter.dy && !jitter.rot;
    if (identity) dst.set(plate);
    else {
      const m = composeFrameTransform(W, H, reframe, jitter);
      warpAffine(plate, dst, W, H, m.m00, m.m01, m.m10, m.m11, m.cx, m.cy);
    }
    applyGrade(dst, W, H, shot.grade || look.grade || null, vignette);
  };

  const A = new Uint8Array(W * H * 4);
  const B = new Uint8Array(W * H * 4);
  const S = new Uint8Array(W * H * 4);
  const out = new Uint8Array(W * H * 4);

  /** Composite the output frame at absolute time T; returns RGBA (reused buffer). */
  const frameAt = (T) => {
    const f = resolveFrameAt(timeline, T);
    if (f.b < 0) {
      shotFrame(f.a, f.ta, out);
      if (f.flash > 0) {
        const k = f.flash * 0.85;
        for (let i = 0; i < out.length; i += 4) {
          out[i] += (255 - out[i]) * k;
          out[i + 1] += (255 - out[i + 1]) * k;
          out[i + 2] += (255 - out[i + 2]) * k;
        }
      }
      return out;
    }
    shotFrame(f.a, f.ta, A);
    shotFrame(f.b, f.tb, B);
    compositeTransition(A, B, out, W, H, f.type, f.p, S);
    return out;
  };
  // The finish (clear / fuzzy) is applied by the encoder at delivery size: see deliveryFilterGraph.
  const style = normalizeRenderStyle(opts.style || spec.style || look.style);
  return { style, frameAt };
}

// ---------------------------------------------------------------------------------------
// Dialogue timing, captions, chat bubbles and title cards (ASS)
// ---------------------------------------------------------------------------------------

const CJK_RE = /[぀-ヿ㐀-鿿가-힯＀-￯]/;

/** Estimated reading / speaking time for a caption line. */
export function readingSeconds(text = "") {
  const s = String(text);
  let cjk = 0;
  for (const ch of s) if (CJK_RE.test(ch)) cjk++;
  const words = s.replace(/[぀-ヿ㐀-鿿가-힯＀-￯]/g, " ").split(/\s+/).filter(Boolean).length;
  return clamp(0.5 + cjk / 4.6 + words / 2.7, 0.9, 6.5);
}

/** Absolute dialogue events for the whole timeline (sequential inside each shot). */
export function collectDialogue(spec, timeline) {
  const events = [];
  (spec.shots || []).forEach((shot, i) => {
    const e = timeline.shots[i];
    if (!e) return;
    const lines = Array.isArray(shot.dialogue) ? shot.dialogue : [];
    let cursor = 0.15;
    for (const ln of lines) {
      if (!ln) continue;
      const text = ln.zh || ln.text || ln.en || "";
      const start = ln.start !== undefined ? Number(ln.start) : cursor;
      const dur = ln.dur !== undefined ? Number(ln.dur) : readingSeconds(text);
      const end = Math.min(e.dur + e.hOut, start + dur);
      events.push({ shot: i, speaker: ln.speaker || "", zh: ln.zh || "", en: ln.en || "", text, start: e.start + start, end: e.start + Math.max(start + 0.4, end), bubble: Boolean(ln.bubble), audio: ln.audio || "", emotion: ln.emotion || "" });
      cursor = Math.max(cursor, start + dur + 0.12);
    }
  });
  return events;
}

function assTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function assEscape(text = "") {
  return String(text).replace(/\\/g, "＼").replace(/\{/g, "（").replace(/\}/g, "）").replace(/\r?\n/g, "\\N");
}

function textUnits(text) {
  let u = 0;
  for (const ch of String(text)) u += CJK_RE.test(ch) ? 1 : ch === " " ? 0.32 : 0.56;
  return u;
}

/** Wrap text into lines of at most maxUnits (CJK char = 1 unit, latin ~0.56). */
export function wrapText(text, maxUnits) {
  const s = String(text || "").trim();
  if (textUnits(s) <= maxUnits) return [s];
  const tokens = s.match(/[぀-ヿ㐀-鿿가-힯＀-￯][，。！？、：；”’）》]?|[^\s぀-ヿ㐀-鿿가-힯＀-￯]+\s*|\s+/g) || [s];
  const total = textUnits(s);
  const lineCount = Math.ceil(total / maxUnits);
  const target = total / lineCount;
  const lines = [];
  let cur = [];
  const PUNCT = /[，。！？、：；,.!?;:…]\s*$/;
  for (const tk of tokens) {
    const curText = cur.join("");
    if (curText && textUnits(curText + tk) > target + 0.6 && lines.length < lineCount - 1 && PUNCT.test(tk) && textUnits(curText + tk) <= maxUnits) {
      // The overflowing token closes a phrase and still fits: keep it, break after it.
      lines.push((curText + tk).trim());
      cur = [];
    } else if (curText && textUnits(curText + tk) > target + 0.6 && lines.length < lineCount - 1) {
      // Prefer breaking right after punctuation if it is not too early in the line.
      let cut = cur.length;
      for (let j = cur.length - 1; j > 0; j--) {
        if (PUNCT.test(cur[j]) && textUnits(cur.slice(0, j + 1).join("")) >= target * 0.55) {
          cut = j + 1;
          break;
        }
      }
      lines.push(cur.slice(0, cut).join("").trim());
      cur = [...cur.slice(cut), tk];
      cur[0] = cur[0].trimStart();
    } else cur.push(tk);
  }
  if (cur.join("").trim()) lines.push(cur.join("").trim());
  return lines;
}

function roundedBubblePath(w, h, r, tail) {
  // ASS drawing in local pixel space, origin top-left; optional tail at bottom centre (tx).
  const k = r * 0.45;
  const parts = [`m ${r} 0`, `l ${w - r} 0`, `b ${w - k} 0 ${w} ${k} ${w} ${r}`, `l ${w} ${h - r}`, `b ${w} ${h - k} ${w - k} ${h} ${w - r} ${h}`];
  if (tail) {
    const tx = clamp(tail.x, r + tail.w, w - r - tail.w);
    parts.push(`l ${tx + tail.w} ${h}`, `l ${tx + tail.dx} ${h + tail.h}`, `l ${tx - tail.w} ${h}`);
  }
  parts.push(`l ${r} ${h}`, `b ${k} ${h} 0 ${h - k} 0 ${h - r}`, `l 0 ${r}`, `b 0 ${k} ${k} 0 ${r} 0`);
  return parts.join(" ");
}

/**
 * Build the ASS subtitle document.
 * @param opts.headAnchor  (shotIdx, castId, phase) -> {x, y, visible} in output pixels
 */
export function buildAssSubtitles(spec, timeline, opts = {}) {
  const OW = opts.outW || 1080;
  const OH = opts.outH || 1920;
  const font = (spec.look && spec.look.font) || opts.font || "Microsoft YaHei";
  const captionMode = String(spec.captions || "zh").toLowerCase();
  const capSize = Math.round(OH * 0.045);
  const enSize = Math.round(OH * 0.027);
  const bubbleSize = Math.round(OH * 0.03);
  const marginV = Math.round(OH * 0.165);
  const lines = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${OW}`,
    `PlayResY: ${OH}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Caption,${font},${capSize},&H00FFFFFF,&H00FFFFFF,&H00101010,&H78000000,-1,0,0,0,100,100,1,0,1,${Math.round(OH * 0.0034)},${Math.round(OH * 0.0016)},2,${Math.round(OW * 0.07)},${Math.round(OW * 0.07)},${marginV},1`,
    `Style: CaptionEn,${font},${enSize},&H00F1F5F9,&H00FFFFFF,&H00101010,&H78000000,0,0,0,0,100,100,0,0,1,${Math.round(OH * 0.0026)},${Math.round(OH * 0.0012)},2,${Math.round(OW * 0.07)},${Math.round(OW * 0.07)},${marginV},1`,
    `Style: BubbleBox,${font},20,&H00FFFFFF,&H00FFFFFF,&H00303030,&H64000000,0,0,0,0,100,100,0,0,1,${Math.max(2, Math.round(OH * 0.0018))},${Math.round(OH * 0.002)},7,0,0,0,1`,
    `Style: BubbleText,${font},${bubbleSize},&H00262626,&H00262626,&H00FFFFFF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1`,
    `Style: Title,${font},${Math.round(OH * 0.056)},&H00FFFFFF,&H00FFFFFF,&H00101010,&H96000000,-1,0,0,0,100,100,2,0,1,${Math.round(OH * 0.004)},${Math.round(OH * 0.002)},5,40,40,0,1`,
    `Style: TitleSub,${font},${Math.round(OH * 0.028)},&H00E2E8F0,&H00FFFFFF,&H00101010,&H96000000,0,0,0,0,100,100,1,0,1,${Math.round(OH * 0.0026)},0,5,40,40,0,1`,
    `Style: Hook,${font},${Math.round(OH * 0.047)},&H0015CCFA,&H00FFFFFF,&H00101010,&H96000000,-1,0,0,0,100,100,1,0,1,${Math.round(OH * 0.0045)},${Math.round(OH * 0.002)},8,50,50,${Math.round(OH * 0.11)},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
  ];
  const ev = (layer, start, end, style, text, marginV = 0) =>
    lines.push(`Dialogue: ${layer},${assTime(start)},${assTime(end)},${style},,0,0,${Math.round(marginV)},,${text}`);

  // Hook text (first seconds, top safe zone).
  const hook = spec.hookText;
  if (hook) {
    const txt = typeof hook === "string" ? hook : hook.zh || hook.en || "";
    if (txt) ev(5, 0, Math.min(timeline.totalSec, Number(hook.sec) || 2.6), "Hook", `{\\fad(120,200)}${wrapText(assEscape(txt), 11).join("\\N")}`);
  }

  // Captions.
  const dialogue = collectDialogue(spec, timeline);
  if (captionMode !== "none") {
    for (const d of dialogue) {
      if (d.bubble && captionMode !== "always") continue;
      const zh = d.zh || (captionMode === "en" ? "" : d.text);
      const primary = captionMode === "en" ? d.en || d.text : zh || d.en;
      if (!primary) continue;
      const wrapped = wrapText(assEscape(primary), CJK_RE.test(primary) ? 13 : 20).join("\\N");
      const speaker = opts.speakerLabel && d.speaker ? `{\\c&H0015CCFA&}${assEscape(opts.speakerLabel(d.speaker))}：{\\r}` : "";
      const enLines = captionMode === "zh+en" && d.en && zh ? wrapText(assEscape(d.en), 26) : [];
      // Bilingual: English sits on the baseline, Chinese is lifted above it (never overlapping).
      const lift = enLines.length ? enLines.length * enSize * 1.25 + capSize * 0.25 : 0;
      ev(2, d.start, d.end, "Caption", `{\\fad(60,90)}${speaker}${wrapped}`, marginV + lift);
      if (enLines.length) ev(2, d.start, d.end, "CaptionEn", `{\\fad(60,90)}${enLines.join("\\N")}`, marginV);
    }
  }

  // Bubbles: explicit bubble lines + legacy per-shot chatEn.
  const bubbles = dialogue.filter((d) => d.bubble).map((d) => ({ shot: d.shot, speaker: d.speaker, text: d.zh || d.en || d.text, start: d.start, end: d.end }));
  (spec.shots || []).forEach((shot, i) => {
    const e = timeline.shots[i];
    if (!e || !shot.chatEn) return;
    const lead = (Array.isArray(shot.actors) && shot.actors[0] && shot.actors[0].castId) || (spec.cast && spec.cast[0] && spec.cast[0].id) || "";
    bubbles.push({ shot: i, speaker: shot.chatSpeaker || lead, text: shot.chatEn, start: e.start + Math.min(0.2, e.dur * 0.1), end: e.end - Math.min(0.15, e.dur * 0.05) });
  });
  for (const bb of bubbles) {
    const e = timeline.shots[bb.shot];
    const midPhase = clamp((bb.start + bb.end) / 2 - e.start, 0, e.dur) / e.dur;
    const anchor = typeof opts.headAnchor === "function" ? opts.headAnchor(bb.shot, bb.speaker, midPhase) : null;
    const textLines = wrapText(assEscape(bb.text), CJK_RE.test(bb.text) ? 10 : 18);
    const maxUnits = Math.max(...textLines.map((l) => textUnits(l)));
    const pad = Math.round(bubbleSize * 0.55);
    const w = Math.round(Math.max(bubbleSize * 2.4, maxUnits * bubbleSize * 1.02 + pad * 2));
    const h = Math.round(textLines.length * bubbleSize * 1.22 + pad * 1.6);
    const tailH = Math.round(bubbleSize * 0.7);
    let x;
    let y;
    let tail = null;
    if (anchor && anchor.visible) {
      x = clamp(anchor.x - w / 2, OW * 0.04, OW * 0.96 - w);
      y = clamp(anchor.y - h - tailH - OH * 0.012, OH * 0.075, OH * 0.62);
      tail = { x: clamp(anchor.x - x, w * 0.2, w * 0.8), w: Math.round(bubbleSize * 0.35), h: tailH, dx: 0 };
    } else {
      x = (OW - w) / 2;
      y = OH * 0.1;
    }
    const drawing = roundedBubblePath(w, h, Math.round(Math.min(h / 2, bubbleSize * 0.7)), tail);
    ev(3, bb.start, bb.end, "BubbleBox", `{\\fad(70,110)\\pos(${Math.round(x)},${Math.round(y)})\\p1}${drawing}{\\p0}`);
    ev(4, bb.start, bb.end, "BubbleText", `{\\fad(70,110)\\pos(${Math.round(x + w / 2)},${Math.round(y + h / 2)})}${textLines.join("\\N")}`);
  }

  // Title cards (chapter / time skip / location).
  (spec.shots || []).forEach((shot, i) => {
    const e = timeline.shots[i];
    const tc = shot.titleCard;
    if (!e || !tc) return;
    const main = typeof tc === "string" ? tc : tc.zh || tc.en || "";
    const sub = typeof tc === "object" ? (tc.zh && tc.en ? tc.en : tc.sub || "") : "";
    const end = e.start + Math.min(e.dur, Number(tc.sec) || Math.min(2.2, e.dur));
    const yMain = Math.round(OH * (tc.position === "center" ? 0.46 : 0.3));
    // Long cards wrap inside the 9:16 frame (the title font fits ~8 CJK characters per line).
    const mainLines = main ? wrapText(assEscape(main), 8) : [];
    const subLines = sub ? wrapText(assEscape(sub), 17) : [];
    const subY = yMain + Math.round(OH * 0.05) + Math.round(((mainLines.length - 1) * OH * 0.062 + (Math.max(1, subLines.length) - 1) * OH * 0.031) / 2);
    if (main) ev(6, e.start + 0.05, end, "Title", `{\\fad(160,220)\\pos(${OW / 2},${yMain})}${mainLines.join("\\N")}`);
    if (sub) ev(6, e.start + 0.05, end, "TitleSub", `{\\fad(160,220)\\pos(${OW / 2},${subY})}${subLines.join("\\N")}`);
  });

  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------------------
// Soundtrack synthesis
// ---------------------------------------------------------------------------------------

const SR = 44100;

function makeRng(seed = 1) {
  let s = (Math.floor(seed * 2147483646) || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const PROGRESSIONS = {
  comedy: { root: 261.63, chords: [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]], bpm: 118 },
  cozy: { root: 261.63, chords: [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]], bpm: 96 },
  drama: { root: 220.0, chords: [[0, "min"], [8, "maj"], [3, "maj"], [10, "maj"]], bpm: 84 },
  tension: { root: 220.0, chords: [[0, "min"], [0, "min"], [8, "maj"], [7, "maj"]], bpm: 76 },
  action: { root: 220.0, chords: [[0, "min"], [10, "maj"], [8, "maj"], [10, "maj"]], bpm: 136 },
  horror: { root: 207.65, chords: [[0, "min"], [1, "maj"], [0, "min"], [6, "dim"]], bpm: 68 }
};

const semi = (f, n) => f * Math.pow(2, n / 12);
function chordTones(rootHz, quality) {
  const third = quality === "maj" ? 4 : 3;
  const fifth = quality === "dim" ? 6 : 7;
  return [rootHz, semi(rootHz, third), semi(rootHz, fifth)];
}

function addTone(buf, startSec, durSec, freqFn, amp, envFn, wave = "sine") {
  const s0 = Math.floor(startSec * SR);
  const n = Math.floor(durSec * SR);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const idx = s0 + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SR;
    phase += (2 * Math.PI * freqFn(t)) / SR;
    let w;
    if (wave === "square") w = Math.sin(phase) > 0 ? 0.6 : -0.6;
    else if (wave === "tri") w = (2 / Math.PI) * Math.asin(Math.sin(phase));
    else if (wave === "soft") w = Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
    else w = Math.sin(phase);
    buf[idx] += w * amp * envFn(t, durSec);
  }
}

function addNoise(buf, startSec, durSec, amp, envFn, rng, color = "white", sweep = null) {
  const s0 = Math.floor(startSec * SR);
  const n = Math.floor(durSec * SR);
  let lp = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const idx = s0 + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SR;
    let x = rng() * 2 - 1;
    if (color === "high") {
      const y = x - prev;
      prev = x;
      x = y * 0.6;
    } else if (color === "low" || sweep) {
      const cutoff = sweep ? sweep(t, durSec) : 0.08;
      lp += (x - lp) * clamp(cutoff, 0.002, 1);
      x = lp * (sweep ? 1.6 : 2.2);
    }
    buf[idx] += x * amp * envFn(t, durSec);
  }
}

const envDecay = (k) => (t) => Math.exp(-t * k);
const envAD = (a, k) => (t) => (t < a ? t / a : Math.exp(-(t - a) * k));
const envBell = (t, d) => Math.sin(Math.PI * clamp(t / d, 0, 1)) ** 2;

/** Sound-effect bank. Unknown names fall back to a soft click. */
export function addSfx(buf, name, at, rng) {
  const n = String(name || "").toLowerCase();
  switch (n) {
    case "whoosh":
    case "swoosh":
      addNoise(buf, at, 0.38, 0.55, envBell, rng, "low", (t, d) => 0.02 + 0.25 * Math.sin(Math.PI * (t / d)));
      break;
    case "impact":
    case "thud":
      addTone(buf, at, 0.42, (t) => 95 * Math.exp(-t * 6) + 38, 0.85, envDecay(9), "soft");
      addNoise(buf, at, 0.12, 0.35, envDecay(30), rng, "low");
      break;
    case "pop":
      addTone(buf, at, 0.09, (t) => 520 + 2400 * t * 10, 0.4, envDecay(40));
      break;
    case "boing":
      addTone(buf, at, 0.5, (t) => 220 + 380 * (t / 0.5) + 30 * Math.sin(t * 60), 0.45, envDecay(5));
      break;
    case "chime":
    case "ding":
      addTone(buf, at, 0.9, () => 1046.5, 0.32, envAD(0.004, 4));
      addTone(buf, at + 0.11, 0.9, () => 1568, 0.22, envAD(0.004, 4.5));
      break;
    case "clack":
      addTone(buf, at, 0.16, () => 920, 0.35, envDecay(34));
      addTone(buf, at, 0.16, () => 410, 0.3, envDecay(28));
      break;
    case "siren":
      addTone(buf, at, 1.3, (t) => (Math.floor(t * 4) % 2 === 0 ? 660 : 520), 0.22, (t, d) => clamp(1 - t / d, 0, 1), "tri");
      break;
    case "buzz":
    case "wrong":
      addTone(buf, at, 0.55, () => 140, 0.32, envDecay(3), "square");
      break;
    case "drop":
      addTone(buf, at, 0.75, (t) => Math.max(110, 680 - 680 * (t / 0.75)), 0.4, envDecay(3));
      break;
    case "win":
    case "success":
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => addTone(buf, at + i * 0.11, 0.5, () => f, 0.3, envAD(0.005, 6), "tri"));
      break;
    case "fail":
    case "sad_trombone":
      [392, 370, 349, 311].forEach((f, i) => addTone(buf, at + i * 0.32, i === 3 ? 0.9 : 0.34, (t) => f + (i === 3 ? 6 * Math.sin(t * 30) : 0), 0.26, envAD(0.02, i === 3 ? 1.6 : 4), "square"));
      break;
    case "record_scratch":
      addNoise(buf, at, 0.42, 0.45, envDecay(5), rng, "low", (t) => 0.05 + 0.4 * Math.abs(Math.sin(t * 38)));
      break;
    case "footstep":
    case "step":
      addTone(buf, at, 0.08, () => 85, 0.35, envDecay(45), "soft");
      break;
    case "heartbeat":
      addTone(buf, at, 0.16, () => 60, 0.75, envDecay(22), "soft");
      addTone(buf, at + 0.22, 0.16, () => 55, 0.6, envDecay(22), "soft");
      break;
    case "sparkle":
    case "magic":
      for (let i = 0; i < 7; i++) addTone(buf, at + i * 0.06, 0.25, () => 1400 + rng() * 1800, 0.12, envDecay(14));
      break;
    case "riser":
      addNoise(buf, at, 1.6, 0.4, (t, d) => (t / d) ** 2, rng, "low", (t, d) => 0.01 + 0.4 * (t / d));
      addTone(buf, at, 1.6, (t) => 200 + 600 * (t / 1.6) ** 2, 0.12, (t, d) => (t / d) ** 2, "tri");
      break;
    case "glitch":
      for (let i = 0; i < 6; i++) addTone(buf, at + i * 0.045, 0.04, () => 300 + rng() * 2000, 0.25, () => 1, "square");
      break;
    case "laugh":
    case "giggle":
      for (let i = 0; i < 5; i++) addTone(buf, at + i * 0.12, 0.09, (t) => 520 - i * 18 + 40 * Math.sin(t * 80), 0.2, envAD(0.01, 18), "tri");
      break;
    default:
      addTone(buf, at, 0.3, () => 640, 0.3, envDecay(10));
  }
}

function addMusic(buf, totalSec, energyAt, cueAt, mood, rng) {
  const prog = PROGRESSIONS[mood] || PROGRESSIONS.comedy;
  const bpm = prog.bpmOverride || prog.bpm;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const bars = Math.ceil(totalSec / bar) + 1;
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    if (t0 >= totalSec) break;
    const [off, qual] = prog.chords[b % prog.chords.length];
    const rootHz = semi(prog.root, off);
    const tones = chordTones(rootHz, qual);
    const eBar = energyAt(t0 + bar / 2);
    const muted = (t) => cueAt(t) === "stop";
    const gate = (env) => (t, d) => (muted(t0 + t) ? 0 : env(t, d));
    // Pad
    for (const f of tones) addTone(buf, t0, bar + 0.05, () => f / 2, 0.035 + 0.02 * eBar, gate((t, d) => clamp(t / 0.25, 0, 1) * clamp((d - t) / 0.2, 0, 1)), "soft");
    for (let q = 0; q < 8; q++) {
      const tb = t0 + q * (beat / 2);
      const eNow = energyAt(tb);
      if (muted(tb)) continue;
      if (eNow > 0.25 && (q % 4 === 0 || (eNow > 0.75 && q % 2 === 0))) addTone(buf, tb, beat * 0.9, () => rootHz / 4, 0.2, envAD(0.005, 5), "soft");
      if (eNow > 0.35 && q % 4 === 0) addTone(buf, tb, 0.22, (t) => 45 + 90 * Math.exp(-t * 30), 0.5, envDecay(16));
      if (eNow > 0.7 && q % 4 === 2) {
        addNoise(buf, tb, 0.18, 0.16, envDecay(24), rng, "white");
        addTone(buf, tb, 0.12, () => 190, 0.1, envDecay(26));
      }
      if (eNow > 0.5) addNoise(buf, tb, 0.05, 0.05, envDecay(85), rng, "high");
      if (eNow > 0.55) {
        const f = tones[(q + b) % 3] * (q % 4 === 3 ? 2 : 1);
        addTone(buf, tb, beat * 0.45, () => f, 0.03 + 0.02 * eNow, envAD(0.004, 9), "tri");
      }
    }
  }
}

/** Decode any audio file to mono float32 @ 44.1 kHz via ffmpeg. */
function decodeAudioFile(file) {
  const out = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", String(SR), "pipe:1"], { maxBuffer: 1024 * 1024 * 512 });
  return new Float32Array(out.buffer, out.byteOffset, Math.floor(out.length / 4));
}

/**
 * Build the episode soundtrack as a 16-bit mono WAV buffer.
 * Score + SFX + voice blips (or external voice-over files) with dialogue ducking.
 */
export function buildSoundtrack(spec, timeline, opts = {}) {
  const totalSec = Math.max(1, timeline.totalSec);
  const n = Math.ceil(totalSec * SR) + SR;
  const music = new Float32Array(n);
  const fx = new Float32Array(n);
  const voice = new Float32Array(n);
  const audio = spec.audio || {};
  const rng = makeRng(hash01(spec.slug || spec.titleEn || "episode") + 0.1234);
  const mood = String(audio.mood || spec.tone || "comedy").toLowerCase();
  const shots = spec.shots || [];

  // Energy curve: explicit per-shot music.energy, else derived from story position.
  const energyPoints = timeline.shots.map((e, i) => {
    const m = shots[i] && shots[i].music;
    const pos = e.start / totalSec;
    const fallback = pos < 0.06 ? 0.7 : pos < 0.3 ? 0.45 : pos < 0.78 ? 0.45 + (pos - 0.3) * 0.9 : pos < 0.92 ? 0.95 : 0.5;
    return { t: e.start, end: e.end, e: clamp(Number(m && m.energy !== undefined ? m.energy : fallback), 0, 1), cue: (m && m.cue) || "" };
  });
  const energyAt = (t) => {
    const idx = energyPoints.findIndex((p) => t >= p.t && t < p.end);
    const cur = energyPoints[idx < 0 ? energyPoints.length - 1 : idx];
    const prev = energyPoints[Math.max(0, (idx < 0 ? energyPoints.length - 1 : idx) - 1)];
    const k = clamp((t - cur.t) / 0.5, 0, 1);
    return mix(prev.e, cur.e, k);
  };
  const cueAt = (t) => {
    const p = energyPoints.find((q) => t >= q.t && t < q.end);
    return p ? p.cue : "";
  };

  if (audio.score !== false && !audio.music) {
    const prog = PROGRESSIONS[mood] || PROGRESSIONS.comedy;
    if (audio.bpm) prog.bpmOverride = Number(audio.bpm);
    addMusic(music, totalSec, energyAt, cueAt, mood, rng);
    delete prog.bpmOverride;
  }
  // Music cues that are effects (hit / riser / drop).
  for (const p of energyPoints) {
    if (p.cue === "hit") {
      addSfx(fx, "impact", p.t, rng);
      addNoise(fx, p.t, 1.2, 0.18, envDecay(3), rng, "high");
    } else if (p.cue === "riser") addSfx(fx, "riser", Math.max(0, p.end - 1.6), rng);
    else if (p.cue === "drop") addSfx(fx, "drop", p.t, rng);
  }

  // SFX: shot.sfx [{cue, at}] | shot.sfxCue (legacy, at shot start) + transition whooshes.
  if (audio.sfx !== false) {
    shots.forEach((shot, i) => {
      const e = timeline.shots[i];
      if (!e) return;
      const list = Array.isArray(shot.sfx) ? shot.sfx : shot.sfxCue ? [{ cue: shot.sfxCue, at: 0 }] : [];
      for (const s of list) {
        const cue = typeof s === "string" ? s : s.cue;
        const at = typeof s === "string" ? 0 : Number(s.at) || 0;
        if (cue) addSfx(fx, cue, e.start + at, rng);
      }
      const tt = e.transIn.type;
      if (tt === "whip_left" || tt === "whip_right" || tt === "zoom_through") addSfx(fx, "whoosh", e.start - e.overlapIn / 2, rng);
      if (tt === "smash_cut") addSfx(fx, "impact", e.start, rng);
      // Footsteps for walking / running actors.
      for (const ac of Array.isArray(shot.actors) ? shot.actors : []) {
        const travelling = ac.fromPos && ac.toPos && Math.hypot(ac.toPos[0] - ac.fromPos[0], ac.toPos[2] - ac.fromPos[2]) > 0.15;
        if (!travelling && !["walk", "run", "sprint"].includes(ac.pose)) continue;
        const rate = ac.pose === "run" || ac.pose === "sprint" ? 3.0 : 1.9;
        for (let t = 0.1; t < e.dur; t += 1 / rate) addSfx(fx, "footstep", e.start + t, rng);
      }
    });
  }

  // Dialogue: external voice-over files or character voice blips.
  const dialogue = collectDialogue(spec, timeline);
  const cast = Array.isArray(spec.cast) ? spec.cast : [];
  const baseDir = opts.baseDir || process.cwd();
  for (const d of dialogue) {
    if (d.audio) {
      try {
        const pcm = decodeAudioFile(path.resolve(baseDir, d.audio));
        const s0 = Math.floor(d.start * SR);
        for (let i = 0; i < pcm.length && s0 + i < voice.length; i++) voice[s0 + i] += pcm[i];
        continue;
      } catch (err) {
        console.warn(`WARN: could not decode voice file ${d.audio}: ${err.message}`);
      }
    }
    if (audio.blips === false) continue;
    const member = cast.find((c) => c.id === d.speaker) || {};
    const pitch = Number(member.voicePitch) || 210 + hash01(d.speaker || "x") * 220;
    const syll = [];
    for (const ch of String(d.text)) {
      if (CJK_RE.test(ch)) syll.push(ch);
      else if (/[A-Za-z0-9]/.test(ch)) {
        if (!syll.length || syll[syll.length - 1] !== "~") syll.push("~");
      } else if (/[，。！？,.!?…]/.test(ch)) syll.push(" ");
    }
    const count = Math.max(1, syll.length);
    const span = Math.max(0.3, d.end - d.start - 0.1);
    const step = clamp(span / count, 0.07, 0.17);
    let t = d.start;
    const emoBoost = /angry|shout|shock|panic/.test(d.emotion) ? 1.25 : /sad|cry/.test(d.emotion) ? 0.82 : 1;
    for (const s of syll) {
      if (t > d.end) break;
      if (s !== " ") {
        const f = pitch * emoBoost * (0.9 + rng() * 0.25);
        addTone(voice, t, step * 0.8, (tt) => f * (1 - tt * 0.6), 0.16, envAD(0.006, 18), "square");
      }
      t += step;
    }
  }

  // Mix with ducking under dialogue.
  const duck = new Float32Array(n).fill(1);
  for (const d of dialogue) {
    const a = Math.floor((d.start - 0.15) * SR);
    const b = Math.floor((d.end + 0.2) * SR);
    for (let i = Math.max(0, a); i < Math.min(n, b); i++) duck[i] = 0.5;
  }
  let g = 1;
  const pcm = new Int16Array(Math.ceil(totalSec * SR));
  const musicGain = Number(audio.scoreVolume ?? 0.75);
  for (let i = 0; i < pcm.length; i++) {
    g += (duck[i] - g) * 0.0008;
    let x = music[i] * musicGain * g + fx[i] * 0.9 + voice[i] * 0.85;
    x = Math.tanh(x * 1.1) / Math.tanh(1.1);
    pcm[i] = clamp(Math.round(x * 30000), -32767, 32767);
  }
  const header = Buffer.alloc(44);
  const byteLen = pcm.length * 2;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + byteLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(byteLen, 40);
  return Buffer.concat([header, Buffer.from(pcm.buffer)]);
}

// ---------------------------------------------------------------------------------------
// Encode
// ---------------------------------------------------------------------------------------

export function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-hide_banner", "-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Stream composited frames into ffmpeg: upscale to delivery size with the style's finish
 * (deliveryFilterGraph; lanczos + strong unsharp drew dark/bright halos around characters),
 * libass subtitles at delivery resolution, loudness-normalized AAC audio.
 */
export async function encodeEpisode(opts) {
  const { frameSource, timeline, W, H, profile, workDir, assName, wavName, mp4Path, musicFile, musicVolume } = opts;
  const fps = profile.fps;
  const totalFrames = Math.max(1, Math.round(timeline.totalSec * fps));
  const videoGraph = deliveryFilterGraph(profile, opts.style || frameSource.style || "clear", assName);
  const args = ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(fps), "-i", "pipe:0"];
  let audioFilter = "";
  if (wavName) args.push("-i", wavName);
  if (musicFile) {
    args.push("-stream_loop", "-1", "-i", musicFile);
    audioFilter = `[2:a]volume=${Number(musicVolume ?? 0.35)},aformat=channel_layouts=mono[m];[1:a][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]`;
  } else if (wavName) {
    audioFilter = "[1:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]";
  }
  args.push("-filter_complex", `${videoGraph}${audioFilter ? `;${audioFilter}` : ""}`, "-map", "[v]");
  if (audioFilter) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000");
  args.push("-c:v", "libx264", "-preset", profile.preset || "medium", "-crf", String(profile.crf || 18), "-tune", "animation", "-profile:v", "high", "-r", String(fps), "-t", timeline.totalSec.toFixed(3), "-movflags", "+faststart", mp4Path);

  const ff = spawn("ffmpeg", args, { cwd: workDir, stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((resolve, reject) => {
    ff.on("error", reject);
    ff.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
  const rgb = Buffer.alloc(W * H * 3);
  const t0 = Date.now();
  for (let f = 0; f < totalFrames; f++) {
    const rgba = frameSource.frameAt(f / fps);
    for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
      rgb[j] = rgba[i];
      rgb[j + 1] = rgba[i + 1];
      rgb[j + 2] = rgba[i + 2];
    }
    if (!ff.stdin.write(Buffer.from(rgb))) await new Promise((r) => ff.stdin.once("drain", r));
    if (opts.onProgress && f % Math.max(1, fps * 2) === 0) opts.onProgress(f, totalFrames, Date.now() - t0);
  }
  ff.stdin.end();
  await done;
  return { totalFrames };
}

export function makePreviewGif(mp4Path, gifPath, opts = {}) {
  const maxSec = Number(opts.maxSec) || 15;
  const width = Number(opts.width) || 270;
  const fps = Number(opts.fps) || 12;
  execFileSync(
    "ffmpeg",
    ["-y", "-v", "error", "-t", String(maxSec), "-i", mp4Path, "-vf", `fps=${fps},scale=${width}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, gifPath],
    { stdio: "inherit" }
  );
}
