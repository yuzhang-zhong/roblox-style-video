#!/usr/bin/env node
/**
 * compose_promo.mjs: cut the "Pick Your Quality" promo from real renders of one episode spec.
 *
 *   node examples/promo-quality-select/compose_promo.mjs \
 *     --spec examples/promo-quality-select/episode.json \
 *     --main <standard clear render .mp4> --fuzzy <same spec rendered with --style fuzzy .mp4> \
 *     --tiers draft=<mp4>,standard=<mp4>,high=<mp4>,ultra=<mp4>   (the ladder shot alone, one per --quality)
 *     --out promo.mp4 [--mag 745,790,216] [--grid 745,860] [--stymag 540,800,240]
 *
 * Every frame comes from the renderer; this script only chooses which render shows where:
 *   ladder shot  a wide, slowly orbiting shot (thin poles, floor grid, small faces: where resolution
 *                shows). draft -> standard -> high -> ultra, each wiping in over the last, with a
 *                x2.5 detail magnifier; then the same detail from all four tiers, x2, in a 2x2 grid
 *   style shot   a divider wipes from the clear finish to the fuzzy finish, with a x2 magnifier
 *                across the divider
 *   end card     the flags, over the last frame
 * Labels are ASS subtitles burned in by libass; the audio is the main render's soundtrack.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { computeEpisodeTimingPlan } from "../../scripts/render_preview.mjs";
import { buildEditTimeline, resolveFrameAt, resolveQualityProfile, resolveVideoEncoder, videoEncoderArgs } from "../../scripts/edit_pipeline.mjs";

const W = 1080, H = 1920, FPS = 24, FRAME = W * H * 3;
const arg = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const specPath = arg("--spec"), mainPath = arg("--main"), fuzzyPath = arg("--fuzzy"), outPath = path.resolve(arg("--out", "promo.mp4"));
const tiers = Object.fromEntries(String(arg("--tiers", "")).split(",").filter(Boolean).map((kv) => kv.split("=")));
for (const k of ["draft", "standard", "high", "ultra"]) if (!tiers[k]) throw new Error(`--tiers is missing ${k}`);
const [magX, magY, magS] = String(arg("--mag", "745,790,216")).split(",").map(Number);
const [gridX, gridY] = String(arg("--grid", "745,860")).split(",").map(Number);
const [styX, styY, styS] = String(arg("--stymag", "540,800,240")).split(",").map(Number);
const MAG_BOX = { d: 540, x0: 270, y0: 1320 };
const STY_BOX = { d: 480, x0: 300, y0: 1300 };
const END_SEC = 3.6;

// ---- Timeline: which shot every delivered frame shows (same function the encoder uses) ----
const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
const LAD = spec.shots.findIndex((s) => /ladder/i.test(s.role || ""));
const STY = spec.shots.findIndex((s) => /fuzzy/i.test(s.role || ""));
if (LAD < 0 || STY < 0) throw new Error("spec needs a 'Quality ladder' shot and a 'Clear vs fuzzy' shot");
const timeline = buildEditTimeline(spec, computeEpisodeTimingPlan(spec).shotDurations, resolveQualityProfile(spec, { quality: "standard" }));
const mainFrames = Math.max(1, Math.round(timeline.totalSec * FPS));
const endFrames = Math.round(END_SEC * FPS);
const ladStart = timeline.shots[LAD].start, styStart = timeline.shots[STY].start;
// Ladder segments in shot-local seconds.
const SEG = [["draft", 0, 2.5], ["standard", 2.5, 5], ["high", 5, 7.5], ["ultra", 7.5, 10.5]];
const STRIP_AT = 10.5;
const WIPE = 0.5;
const NAMES = ["draft", "standard", "high", "ultra"];

// ---- Frame-exact decoders ----
class Decoder {
  constructor(file) {
    this.ff = spawn("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${W}:${H}:flags=bicubic`, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { stdio: ["ignore", "pipe", "inherit"] });
    // Pull chunks with the stream's async iterator (it waits for real I/O). Re-attaching a
    // 'readable' listener per read instead re-fires on any partial buffer and starves the loop.
    this.chunks = this.ff.stdout[Symbol.asyncIterator]();
    this.pending = [];
    this.have = 0;
    this.ended = false;
    this.index = -1;
    this.frame = null;
  }
  async readOne() {
    while (this.have < FRAME && !this.ended) {
      const { value, done } = await this.chunks.next();
      if (done) this.ended = true;
      else {
        this.pending.push(value);
        this.have += value.length;
      }
    }
    if (this.have < FRAME) return null;
    const all = this.pending.length === 1 ? this.pending[0] : Buffer.concat(this.pending, this.have);
    const rest = all.subarray(FRAME);
    this.pending = rest.length ? [rest] : [];
    this.have = rest.length;
    return all.subarray(0, FRAME);
  }
  /** Frame k (forward only); holds the last frame past the end. */
  async at(k) {
    while (this.index < k) {
      const f = await this.readOne();
      if (!f) break;
      this.frame = f;
      this.index++;
    }
    return this.frame;
  }
  close() {
    this.ff.stdout.destroy();
    this.ff.kill();
  }
}

const main = new Decoder(mainPath);
const fuzzy = new Decoder(fuzzyPath);
const tierDec = Object.fromEntries(Object.entries(tiers).map(([k, f]) => [k, new Decoder(f)]));

// ---- Pixel helpers ----
const out = Buffer.alloc(FRAME);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);
function fillRect(dst, x0, y0, w, h, r, g, b, a = 1) {
  for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) {
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) {
      const i = (y * W + x) * 3;
      dst[i] += (r - dst[i]) * a;
      dst[i + 1] += (g - dst[i + 1]) * a;
      dst[i + 2] += (b - dst[i + 2]) * a;
    }
  }
}
/** Magnify a sw x sh area of src (centre cx, cy) into the dw x dh box of dst at (x0, y0), bilinear. */
function magnifyRect(src, dst, cx, cy, sw, sh, x0, y0, dw, dh) {
  const kx = sw / dw, ky = sh / dh, sx0 = cx - sw / 2, sy0 = cy - sh / 2;
  for (let y = 0; y < dh; y++) {
    const fy = clamp(sy0 + (y + 0.5) * ky - 0.5, 0, H - 1.001), iy = Math.floor(fy), wy = fy - iy;
    for (let x = 0; x < dw; x++) {
      const fx = clamp(sx0 + (x + 0.5) * kx - 0.5, 0, W - 1.001), ix = Math.floor(fx), wx = fx - ix;
      const a = (iy * W + ix) * 3, b = a + 3, c = a + W * 3, e = c + 3, o = ((y0 + y) * W + x0 + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        dst[o + ch] = (src[a + ch] * (1 - wx) + src[b + ch] * wx) * (1 - wy) + (src[c + ch] * (1 - wx) + src[e + ch] * wx) * wy;
      }
    }
  }
}
const magnify = (src, dst, cx, cy, s, x0, y0, d) => magnifyRect(src, dst, cx, cy, s, s, x0, y0, d, d);
function magnifierFrame(dst, box) {
  const { d, x0, y0 } = box;
  fillRect(dst, x0 - 10, y0 - 10, d + 20, d + 20, 15, 23, 42, 0.55);
  fillRect(dst, x0 - 6, y0 - 6, d + 12, d + 12, 255, 255, 255);
  return box;
}
/** Copy columns [x0, x1) of src into dst. */
function copyCols(src, dst, x0, x1) {
  if (x1 <= x0) return;
  for (let y = 0; y < H; y++) src.copy(dst, (y * W + x0) * 3, (y * W + x0) * 3, (y * W + x1) * 3);
}
function divider(dst, xi) {
  if (xi <= 0 || xi >= W) return;
  fillRect(dst, xi - 5, 0, 10, H, 15, 23, 42, 0.35);
  fillRect(dst, xi - 3, 0, 6, H, 255, 255, 255);
}

// ---- Composite one output frame ----
async function composite(f) {
  if (f >= mainFrames) {
    // End card: the last frame, darkened and softened, under the flags.
    const last = await main.at(mainFrames - 1);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3, j = ((y & ~7) * W + (x & ~7)) * 3;
        for (let ch = 0; ch < 3; ch++) out[i + ch] = (last[i + ch] * 0.25 + last[j + ch] * 0.75) * 0.32 + 12;
      }
    }
    return out;
  }
  const base = await main.at(f);
  const fz = await fuzzy.at(f);
  const r = resolveFrameAt(timeline, f / FPS);
  if (r.b < 0 && r.a === LAD) {
    const u = r.ta, k = Math.round(u * FPS);
    const frames = {};
    for (const name of NAMES) frames[name] = await tierDec[name].at(k);
    if (u >= STRIP_AT) {
      // The same detail from all four tiers, x2, in a 2x2 grid; the quadrants pop in one by one.
      frames.ultra.copy(out);
      for (let c = 0; c < 4; c++) {
        if (u < STRIP_AT + c * 0.15) continue;
        magnifyRect(frames[NAMES[c]], out, gridX, gridY, 270, 480, (c % 2) * 540, Math.floor(c / 2) * 960, 540, 960);
      }
      fillRect(out, 538, 0, 4, H, 255, 255, 255);
      fillRect(out, 0, 958, W, 4, 255, 255, 255);
      return out;
    }
    // Current tier, wiping in from the left over the previous one at each step.
    const segI = Math.max(0, SEG.findIndex(([, a, b]) => u >= a && u < b));
    const cur = frames[NAMES[segI]];
    const prev = segI > 0 ? frames[NAMES[segI - 1]] : cur;
    const w = segI > 0 ? smooth(clamp((u - SEG[segI][1]) / WIPE, 0, 1)) : 1;
    const xi = Math.round(W * w);
    prev.copy(out);
    copyCols(cur, out, 0, xi);
    divider(out, xi);
    if (u >= 0.4) {
      magnifierFrame(out, MAG_BOX);
      magnify(xi >= W / 2 ? cur : prev, out, magX, magY, magS, MAG_BOX.x0, MAG_BOX.y0, MAG_BOX.d);
    }
    return out;
  }
  if (r.b < 0 && r.a === STY) {
    // Divider: all clear -> half / half -> all fuzzy.
    const v = r.ta;
    const X = v < 1.3 ? W : v < 2.3 ? W - (W / 2) * smooth((v - 1.3) / 1.0) : v < 5.7 ? W / 2 : v < 6.7 ? (W / 2) * (1 - smooth((v - 5.7) / 1.0)) : 0;
    const xi = Math.round(X);
    base.copy(out);
    copyCols(fz, out, xi, W);
    divider(out, xi);
    if (xi > 0 && xi < W) {
      fillRect(out, xi - 26, H / 2 - 26, 52, 52, 255, 255, 255);
      fillRect(out, xi - 16, H / 2 - 4, 32, 8, 15, 23, 42);
    }
    if (v >= 2.3 && v < 5.7) {
      // x2 across the divider: left half of the box from the clear cut, right half from the fuzzy one.
      const { d, x0, y0 } = magnifierFrame(out, STY_BOX);
      magnify(base, out, styX, styY, styS, x0, y0, d);
      const half = Buffer.alloc(FRAME);
      magnify(fz, half, styX, styY, styS, x0, y0, d);
      for (let y = y0; y < y0 + d; y++) half.copy(out, (y * W + x0 + d / 2) * 3, (y * W + x0 + d / 2) * 3, (y * W + x0 + d) * 3);
      fillRect(out, x0 + d / 2 - 2, y0, 4, d, 255, 255, 255);
    }
    return out;
  }
  base.copy(out);
  return out;
}

// ---- Labels (ASS, libass) ----
const t = (sec) => {
  const cs = Math.max(0, Math.round(sec * 100));
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
const ev = [];
const add = (a, b, style, text, tags = "") => ev.push(`Dialogue: 1,${t(a)},${t(b)},${style},,0,0,0,,${tags}${text}`);
const GOLD = "&H15CCFA&", WHITE = "&HFFFFFF&", GREY = "&HB8A394&";
const TIERS = [
  ["草稿 Draft", "270×480 渲染 → 720p", "出片最快，先看走位和节奏"],
  ["标准 Standard", "360×640 渲染 → 1080p", "日常发布的默认档"],
  ["高清 High", "540×960 渲染 → 1080p", "加边缘抗锯齿，轮廓更干净"],
  ["超清 Ultra", "720×1280 渲染 → 1080p", "细节拉满，适合宣传和封面"]
];
const pills = (cur) => ["草稿", "标准", "高清", "超清"].map((n, i) => `{\\c${i === cur ? GOLD : GREY}}${n}`).join("{\\c&H8B7A6B&}  ·  ");
SEG.forEach(([, a, b], i) => {
  const A = ladStart + a, B = ladStart + b;
  add(A, B, "Tier", TIERS[i][0], "{\\an8\\pos(540,150)\\fad(120,0)}");
  add(A, B, "TierSub", `${TIERS[i][1]}\\N${TIERS[i][2]}`, "{\\an8\\pos(540,268)\\fad(120,0)}");
  add(A, B, "Pills", pills(i), "{\\an8\\pos(540,410)}");
  if (b > 0.4) add(Math.max(A, ladStart + 0.4), B, "Mag", "细节放大 ×2.5", `{\\an2\\pos(540,${MAG_BOX.y0 - 18})}`);
});
[["草稿", "270×480"], ["标准", "360×640"], ["高清", "540×960"], ["超清", "720×1280"]].forEach(([n, res], c) =>
  add(ladStart + STRIP_AT + 0.15 * c, ladStart + 13.5, "Strip", `${n}  {\\fs34}${res}`, `{\\an8\\pos(${270 + (c % 2) * 540},${36 + Math.floor(c / 2) * 960})\\fad(120,0)}`));
add(ladStart + STRIP_AT + 0.6, ladStart + 13.5, "Flag", "同一处细节 · 四档放大 ×2", "{\\an5\\pos(540,960)\\fad(150,0)}");
add(styStart, styStart + 1.3, "Tier", "清晰版 Clear", "{\\an8\\pos(540,150)\\fad(120,0)}");
add(styStart, styStart + 1.3, "TierSub", "锐利清爽，适合宣传", "{\\an8\\pos(540,268)\\fad(120,0)}");
add(styStart + 2.3, styStart + 5.7, "Side", "清晰版", "{\\an8\\pos(270,170)\\fad(150,100)}");
add(styStart + 2.3, styStart + 5.7, "Side", "模糊版", "{\\an8\\pos(810,170)\\fad(150,100)}");
add(styStart + 6.7, styStart + 8, "Tier", "模糊版 Fuzzy", "{\\an8\\pos(540,150)\\fad(120,0)}");
add(styStart + 6.7, styStart + 8, "TierSub", "轻微柔和，像游戏实机画面", "{\\an8\\pos(540,268)\\fad(120,0)}");
add(styStart + 2.5, styStart + 5.7, "Mag", "分割线放大 ×2", `{\\an2\\pos(540,${STY_BOX.y0 - 18})\\fad(150,100)}`);
add(styStart, styStart + 8, "Flag", "--style clear | fuzzy　换风格不用重渲染", "{\\an2\\pos(540,1890)}");
const endA = mainFrames / FPS, endB = endA + END_SEC;
add(endA, endB, "End", "画质，你来选", "{\\an5\\pos(540,700)\\fad(200,0)}");
add(endA + 0.25, endB, "EndFlag", `{\\c${GOLD}}--quality{\\c${WHITE}}  draft · standard · high · ultra`, "{\\an5\\pos(540,900)\\fad(200,0)}");
add(endA + 0.45, endB, "EndFlag", `{\\c${GOLD}}--style{\\c${WHITE}}  clear · fuzzy`, "{\\an5\\pos(540,990)\\fad(200,0)}");
add(endA + 0.7, endB, "EndSub", "roblox-style-video · 一个剧本，任意画质", "{\\an5\\pos(540,1160)\\fad(200,0)}");
const font = "Microsoft YaHei";
const ass = [
  "[Script Info]", "ScriptType: v4.00+", `PlayResX: ${W}`, `PlayResY: ${H}`, "WrapStyle: 2", "ScaledBorderAndShadow: yes", "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  `Style: Tier,${font},96,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,2,0,1,7,3,8,40,40,0,1`,
  `Style: TierSub,${font},44,&H00F5EEE2,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,0,0,1,4,2,8,40,40,0,1`,
  `Style: Pills,${font},50,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,1,0,1,4,2,8,40,40,0,1`,
  `Style: Mag,${font},38,&H0015CCFA,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,1,0,1,4,1,2,40,40,0,1`,
  `Style: Strip,${font},46,&H0015CCFA,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,1,0,1,4,2,8,10,10,0,1`,
  `Style: Side,${font},64,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,2,0,1,6,2,8,10,10,0,1`,
  `Style: Flag,${font},40,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H78000000,-1,0,0,0,100,100,0,0,3,14,0,2,40,40,0,1`,
  `Style: End,${font},120,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,4,0,1,7,3,5,40,40,0,1`,
  `Style: EndFlag,Consolas,44,&H00FFFFFF,&H00FFFFFF,&H00241A0F,&H96000000,-1,0,0,0,100,100,0,0,1,4,2,5,40,40,0,1`,
  `Style: EndSub,${font},42,&H00E2E8F0,&H00FFFFFF,&H00241A0F,&H96000000,0,0,0,0,100,100,1,0,1,3,1,5,40,40,0,1`,
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ...ev
].join("\n");
const workDir = path.dirname(outPath);
fs.mkdirSync(workDir, { recursive: true });
const assName = `${path.basename(outPath, ".mp4")}.labels.ass`;
fs.writeFileSync(path.join(workDir, assName), "﻿" + ass, "utf8");

// ---- Encode ----
const total = mainFrames + endFrames;
const enc = spawn(
  "ffmpeg",
  [
    "-y", "-v", "error",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "pipe:0",
    "-i", path.resolve(mainPath),
    "-filter_complex", `[0:v]ass=${assName},format=yuv420p[v];[1:a]apad=pad_dur=${END_SEC},afade=t=out:st=${(endA + 1.2).toFixed(2)}:d=${(END_SEC - 1.2).toFixed(2)}[a]`,
    "-map", "[v]", "-map", "[a]",
    // libx264, or the best encoder this ffmpeg has (--encoder <name> picks one).
    ...videoEncoderArgs(resolveVideoEncoder(arg("--encoder", "")), { preset: "slow", crf: 17, tune: "animation", width: W, height: H, fps: FPS }),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-t", (total / FPS).toFixed(3), "-movflags", "+faststart", outPath
  ],
  { cwd: workDir, stdio: ["pipe", "inherit", "inherit"] }
);
const done = new Promise((resolve, reject) => {
  enc.on("error", reject);
  enc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
});
const t0 = Date.now();
for (let f = 0; f < total; f++) {
  const frame = await composite(f);
  if (!enc.stdin.write(Buffer.from(frame))) await new Promise((r) => enc.stdin.once("drain", r));
  if (f % 240 === 0) console.log(`  frame ${f}/${total} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
enc.stdin.end();
await done;
for (const d of [main, fuzzy, ...Object.values(tierDec)]) d.close();
console.log(`Promo: ${outPath} (${(total / FPS).toFixed(1)}s; ladder at ${ladStart.toFixed(2)}s, clear/fuzzy at ${styStart.toFixed(2)}s)`);
