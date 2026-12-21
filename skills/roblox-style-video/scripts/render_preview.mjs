#!/usr/bin/env node
/**
 * render_preview.mjs
 * Blocky R6 / Chibi Studio 3D Preview & Set Renderer (Zero External Dependencies).
 *
 * Implements canonical blocky proportions (1 stud = 0.34 world units):
 * - Torso: 2.0 x 2.0 x 1.0 studs with 0.08 stud bevel + 3D collar/hoodie/pocket/cuffs
 * - Emblem: Original trademark-free geometric triangle / star / heart / moon badges
 * - Head:  1:1 barrel-beveled cylinder (R=0.64, H=1.24 studs) with flat 2D face decals
 * - Hair:  Full-coverage scalp dome + sculpted 3D hair locks / twin pigtails / 5-point crown
 * - Limbs: Flush 0.98 x 2.0 x 0.98 stud solid rectangular arms & legs + multi-part hand props
 * - World: Smooth architectural floor shaders (zero raised circular Lego floor bumps) + multi-part 3D props.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";
import crypto from "node:crypto";
import { describeCamera, ease, hash01, isCinematicCamera, projectPoint, solveCinematicCamera } from "./cinema_rig.mjs";
import {
  FLOOR_Y,
  compileAttachment,
  customBackdropEnv,
  customBackdropPlacements,
  evalInstance,
  instanceCenter,
  instanceFocus,
  isAssetPlacement,
  normalizePalette,
  placeInstance,
  resolveCustomBackdrop
} from "./scene_kit.mjs";
import {
  buildAssSubtitles,
  buildEditTimeline,
  buildSoundtrack,
  createFrameSource,
  encodeEpisode,
  finishStill,
  hasFfmpeg,
  makePreviewGif,
  planShotDurations,
  prepareFinish,
  resolveEpisodeStyle,
  resolveFinish,
  resolveQualityProfile,
  stripEmphasis,
  encodeDepth,
  RENDER_STYLES,
  normalizeRenderStyle,
  applyRenderStyle
} from "./edit_pipeline.mjs";

export { RENDER_STYLES, normalizeRenderStyle, applyRenderStyle };

// --style for the built-in showcase stills (episodes resolve theirs in the edit stage, where
// the default is cinematic).
let ACTIVE_RENDER_STYLE = "clear";
export function setRenderStyle(value) {
  ACTIVE_RENDER_STYLE = normalizeRenderStyle(value);
  return ACTIVE_RENDER_STYLE;
}
export function getRenderStyle() {
  return ACTIVE_RENDER_STYLE;
}
import { GESTURES, perform, speakingWindows } from "./acting.mjs";
import { BOUNCE_CHANNELS, buildBounceTrack } from "./spring_motion.mjs";
import { colorway, describeLook, episodeLookSeed, isAutoTheme, resolveCastLooks, shadeRGB as lookShade, splitVariant } from "./look_kit.mjs";
import { EXTRA_FACE_IDS, normalizeFaceId, paintExtraFace } from "./face_library.mjs";
import { compileWorld, sidewalk as worldSidewalk, traceWorld, worldFloorShade, worldGround, worldSky } from "./world_kit.mjs";
import { ARM_PAINTERS, CAST_LIBRARY_IDS, EXTRA_HAT_SET, LEG_PAINTERS, TORSO_PAINTERS, addBackItem, addExtraHat, castPalette, paintTorsoDetails } from "./cast_library.mjs";
const EXTRA_FACE_SET = new Set(EXTRA_FACE_IDS);
// Faces whose eyes are printed shut, crossed or hidden: a blink would read wrong on them.
const NO_BLINK_FACES = new Set(["dizzy", "laugh", "joy_tears", "cry_loud", "dead", "sleeping", "yawn", "cool", "happy"]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Math.hypot is 3-5x slower than sqrt in V8 and sits on the SDF hot path.
const hyp2 = (a, b) => Math.sqrt(a * a + b * b);
const hyp3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function v3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}
const add3 = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub3 = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul3 = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len3 = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
const norm3 = (a) => {
  const l = len3(a) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};
const cross3 = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
});

function rotY(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: c * p.x + s * p.z, y: p.y, z: -s * p.x + c * p.z };
}
function rotX(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: p.x, y: c * p.y - s * p.z, z: s * p.y + c * p.z };
}
function rotZ(p, ang) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return { x: c * p.x - s * p.y, y: s * p.x + c * p.y, z: p.z };
}

function sdRoundBox(p, b, r) {
  const qx = Math.abs(p.x) - b.x + r;
  const qy = Math.abs(p.y) - b.y + r;
  const qz = Math.abs(p.z) - b.z + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const oz = Math.max(qz, 0);
  return hyp3(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

function sdRoundedCylinder(p, ra, rb, h) {
  const dx = hyp2(p.x, p.z) - ra + rb;
  const dy = Math.abs(p.y) - h + rb;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + hyp2(ox, oy) - rb;
}

function sdSphere(p, r) {
  return len3(p) - r;
}

function sdTaperedCapsule(p, a, b, r1, r2) {
  const pa = sub3(p, a);
  const ba = sub3(b, a);
  const baba = dot3(ba, ba) || 1e-6;
  const h = clamp(dot3(pa, ba) / baba, 0, 1);
  const r = r1 + (r2 - r1) * h;
  return len3(sub3(pa, mul3(ba, h))) - r;
}

function sdLegoCClaw(p, scale = 1.0) {
  const q = mul3(p, 1 / scale);
  const qRot = rotX(q, Math.PI / 2);
  const dOuter = sdRoundedCylinder(qRot, 0.16, 0.03, 0.10);
  const dInner = sdRoundedCylinder(qRot, 0.08, 0.01, 0.18);
  const dSlot = sdRoundBox(sub3(q, v3(0, -0.12, 0)), v3(0.07, 0.12, 0.18), 0.01);
  return Math.max(dOuter, -Math.min(dInner, dSlot)) * scale;
}

class SceneHit {
  constructor() {
    this.d = 1e9;
    this.color = [128, 128, 128];
    this.roughness = 0.35;
    this.id = 0;
  }
  add(d, color, roughness = 0.35, id = 1) {
    if (d < this.d) {
      this.d = d;
      this.color = color;
      this.roughness = roughness;
      this.id = id;
    }
    return this;
  }
  merge(other) {
    if (other && other.d < this.d) {
      this.d = other.d;
      this.color = other.color;
      this.roughness = other.roughness;
      this.id = other.id;
    }
    return this;
  }
}

// ---------- Classic Roblox 2D face decals ----------
// Ported from the v1.7.0 classic face set. What keeps them Roblox and not Lego or anime:
// 1. Eyes are CLOSE-SET tall black pills near the bridge (u ~ +-0.175, v ~ +0.42) with wide clean
//    cheeks; wide-spaced round dots read as a Lego minifigure.
// 2. Mouths are filled variable-width crescents (Chill, Winning Smile) or a deep narrow U (Smile),
//    never a thin uniform tube.
// 3. Man Face, Winning Smile (grin), Shocked, Crybaby (tears), Meanie (angry), Dizzy, Stare
//    (deadpan), Sleepy, Chill and Smirk follow the classic geometry.
// Gaze, brows, blinks and talking are layered on top the way Roblox animates faces: by swapping
// decals. A blink is a closed-lid decal for a few frames, a talking mouth is a half-open / open
// decal per syllable (faceMod.mouth 0 / 0.5 / 1), never a morphing lip.
// u, v: planar head coordinates (x / 0.2125, y / 0.2125) on the front quadrant of the head.
const FACE_INK = [4, 5, 7];
const FACE_WHITE = [255, 255, 255];
const FACE_SILVER = [192, 200, 212];
const FACE_TEAR = [18, 158, 255];
const FACE_TEAR_GLOW = [165, 236, 255];
const FACE_TONGUE = [196, 58, 74];
const FACE_AA = 0.018;
/** Classic 12 decals drawn here; the expanded set comes from face_library.mjs. */
export const CLASSIC_FACE_EXPRESSIONS = ["smile", "grin", "smirk", "shocked", "tears", "angry", "slam", "deadpan", "sleepy", "dizzy", "chill", "man_face"];
export const FACE_EXPRESSIONS = [...CLASSIC_FACE_EXPRESSIONS, ...EXTRA_FACE_IDS];
const FACE_EXPRESSION_SET = new Set(FACE_EXPRESSIONS);
/** A face id as the renderer draws it: classic ids as written, spoken aliases ("xd", "heart-eyes") mapped. */
export function canonicalFace(raw) {
  if (FACE_EXPRESSION_SET.has(raw)) return raw;
  return normalizeFaceId(raw) || raw;
}

function sdSeg2D(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay + 1e-8), 0, 1);
  return hyp2(pax - bax * h, pay - bay * h);
}

function blendRGB(base, over, alpha) {
  if (alpha <= 0) return base;
  if (alpha >= 1) return over;
  return [base[0] + (over[0] - base[0]) * alpha, base[1] + (over[1] - base[1]) * alpha, base[2] + (over[2] - base[2]) * alpha];
}

function scaleRGB(col, k) {
  return [clamp(col[0] * k, 0, 255), clamp(col[1] * k, 0, 255), clamp(col[2] * k, 0, 255)];
}

/**
 * Canonical Roblox head mesh (SpecialMesh Head, scale 1.25): a barrel-rounded cylinder 1.25 studs
 * wide and tall (ra = h = 0.2125, rb = ra / 2). Hats reuse it with a small bulge.
 */
function sdRobloxHead(p, ra = 0.2125, rb = 0.10625, h = 0.2125, bulge = 0.0) {
  const yn = clamp(p.y / h, -1, 1);
  const rEff = ra + bulge * (1 - yn * yn);
  const dx = hyp2(p.x, p.z) - rEff + rb;
  const dy = Math.abs(p.y) - h + rb;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return (Math.min(Math.max(dx, dy), 0) + hyp2(ox, oy) - rb) * 0.92;
}

/** Face decal colour at planar head coordinates (u, v) over the skin colour. */
/**
 * Face decal plus the look's face features (faceMod.features): blush, freckles, a beard and a
 * mustache print under the expression; glasses and sunglasses print over it.
 */
export function evalFaceDecal(u, v, skinCol, expression = "smile", faceMod = {}) {
  const feats = faceMod.features;
  if (!feats || !feats.length) return evalFaceDecalBase(u, v, skinCol, expression, faceMod);
  if (Math.abs(u) > 0.95 || Math.abs(v) > 0.95) return skinCol;
  let base = skinCol;
  const fur = faceMod.featureColor || [66, 42, 28];
  const soft = (sd, w = 0.012) => clamp(0.5 - sd / w, 0, 1);
  if (feats.includes("blush")) {
    for (const s of [-1, 1]) {
      const a = soft(hyp2((u - s * 0.46) / 0.15, (v + 0.1) / 0.085) - 1, 0.25) * 0.55;
      if (a > 0) base = blendRGB(base, [244, 130, 146], a);
    }
  }
  if (feats.includes("freckles")) {
    for (const s of [-1, 1]) {
      for (const [fx, fy] of [[0.36, -0.02], [0.47, 0.03], [0.44, -0.1], [0.55, -0.04]]) {
        const a = soft(hyp2(u - s * fx, v - fy) - 0.022, 0.01);
        if (a > 0) base = blendRGB(base, scaleRGB(skinCol, 0.7), a * 0.9);
      }
    }
  }
  if (feats.includes("beard")) {
    const edge = -0.2 - 0.16 * (1 - Math.min(1, (u / 0.78) * (u / 0.78)));
    const a = soft(v - edge, 0.03) * soft(Math.abs(u) - 0.8, 0.03);
    if (a > 0) base = blendRGB(base, fur, a);
  }
  if (feats.includes("mustache")) {
    for (const s of [-1, 1]) {
      const a = soft(hyp2((u - s * 0.14) / 0.17, (v + 0.2 - Math.abs(u) * 0.14) / 0.065) - 1, 0.2);
      if (a > 0) base = blendRGB(base, fur, a);
    }
  }
  let col = evalFaceDecalBase(u, v, base, expression, faceMod);
  const sun = feats.includes("sunglasses");
  if (sun || feats.includes("glasses")) {
    for (const s of [-1, 1]) {
      const qx = Math.abs(u - s * 0.27) - 0.15;
      const qy = Math.abs(v - 0.34) - 0.115;
      const dBox = Math.min(Math.max(qx, qy), 0) + hyp2(Math.max(qx, 0), Math.max(qy, 0)) - 0.03;
      if (sun && dBox < 0) col = blendRGB([22, 26, 34], [120, 132, 150], clamp((v - 0.34 + (u - s * 0.27) * 0.5) * 3 + 0.2, 0, 0.35));
      const ring = soft(Math.abs(dBox) - 0.022, 0.012);
      if (ring > 0) col = blendRGB(col, FACE_INK, ring);
    }
    const bridge = soft(sdSeg2D(u, v, -0.09, 0.37, 0.09, 0.37) - 0.02, 0.012);
    if (bridge > 0) col = blendRGB(col, FACE_INK, bridge);
  }
  return col;
}

function evalFaceDecalBase(u, v, skinCol, expression = "smile", faceMod = {}) {
  if (Math.abs(u) > 0.85 || Math.abs(v) > 0.85) return skinCol;

  const ink = FACE_INK;
  const white = FACE_WHITE;
  const gx = clamp(Number(faceMod.gazeX) || 0, -1, 1);
  const gy = clamp(Number(faceMod.gazeY) || 0, -1, 1);
  const browMode = String(faceMod.brows || "").toLowerCase();
  const blink = Number(faceMod.blink) > 0.5 && !NO_BLINK_FACES.has(expression);
  const talk = Number(faceMod.mouth) || 0;
  const talking = talk > 0.2;
  const open = talk > 0.75;

  let col = skinCol;
  const paint = (sd, overCol, opacity = 1.0) => {
    const a = clamp(0.5 - sd / FACE_AA, 0, 1) * opacity;
    if (a > 0.002) col = blendRGB(col, overCol, a);
  };
  const seg = (ax, ay, bx, by, r) => paint(sdSeg2D(u, v, ax, ay, bx, by) - r, ink, 1.0);
  const ellipseSD = (px, py, rx, ry) => (hyp2(px / rx, py / ry) - 1.0) * Math.min(rx, ry);
  // Blink: the open-eye decal swaps for a short closed-lid arc on the eye line (follows the gaze).
  const lid = (cx, cy, rx) => {
    const x0 = cx + gx * 0.03;
    const w = rx + 0.016;
    const k = clamp(u - x0, -w, w);
    paint(hyp2(u - x0 - k, v - (cy - 0.012 - 0.02 * (k / w) * (k / w))) - 0.022, ink, 1.0);
  };
  // Talking: a half-open / open mouth decal. A D hanging from a top line (lift curls the corners
  // up, tilt slants it), or with arch an arch over a flat bottom line (crying, wailing).
  const talkMouth = (cx, lineY, w, depth, o = {}) => {
    const du = u - cx;
    if (Math.abs(du) > w + 0.05) return;
    const hh = depth * (open ? 1 : 0.55);
    const line = lineY + (o.lift || 0) * (du / w) * (du / w) + (o.tilt || 0) * du;
    const yy = v - line;
    const d = Math.max(ellipseSD(du, yy, w, hh), o.arch ? -yy : yy);
    paint(d, ink, 1.0);
    if (o.teeth && !o.arch) paint(Math.max(d + 0.024, line - 0.058 - v), white, 1.0);
    if (open) paint(Math.max(d + 0.03, ellipseSD(du, o.arch ? yy - hh * 0.15 : yy + hh * 0.85, w * 0.52, hh * 0.42)), FACE_TONGUE, 1.0);
  };

  // Optional acting brows (planar head UV space).
  const drawCustomBrows = (eyeX = 0.22, baseY = 0.58) => {
    if (!browMode || browMode === "none") return false;
    if (browMode === "left-up-right-down" || browMode === "asymmetrical") {
      seg(-eyeX - 0.11, baseY + 0.02, -eyeX + 0.095, baseY + 0.08, 0.022);
      seg(eyeX - 0.095, baseY - 0.03, eyeX + 0.115, baseY + 0.015, 0.022);
    } else if (browMode === "right-up-left-down") {
      seg(-eyeX - 0.115, baseY + 0.015, -eyeX + 0.095, baseY - 0.03, 0.022);
      seg(eyeX - 0.095, baseY + 0.08, eyeX + 0.11, baseY + 0.02, 0.022);
    } else if (browMode === "furrowed") {
      seg(-eyeX - 0.11, baseY + 0.045, -eyeX + 0.10, baseY - 0.055, 0.026);
      seg(eyeX - 0.10, baseY - 0.055, eyeX + 0.11, baseY + 0.045, 0.026);
    } else if (browMode === "worried") {
      seg(-eyeX - 0.11, baseY - 0.035, -eyeX + 0.095, baseY + 0.065, 0.022);
      seg(eyeX - 0.095, baseY + 0.065, eyeX + 0.11, baseY - 0.035, 0.022);
    } else if (browMode === "raised") {
      for (const s of [-1, 1]) {
        const bx = u - s * eyeX;
        const arch = baseY + 0.05 - bx * bx * 3.0;
        paint(Math.max(Math.abs(v - arch) - 0.020, Math.abs(bx) - 0.11), ink, 1.0);
      }
    } else if (browMode === "flat") {
      seg(-eyeX - 0.11, baseY, -eyeX + 0.11, baseY, 0.022);
      seg(eyeX - 0.11, baseY, eyeX + 0.11, baseY, 0.022);
    }
    return true;
  };

  if (expression === "man_face") {
    for (const s of [-1, 1]) {
      seg(s * 0.11, 0.395, s * 0.42, 0.430, 0.030);
      seg(s * 0.42, 0.430, s * 0.58, 0.370, 0.022);
      if (blink) {
        lid(s * 0.345, 0.215, 0.17);
        continue;
      }
      seg(s * 0.13, 0.320, s * 0.44, 0.340, 0.010);
      const ex = (u - s * 0.345) * s;
      const ey = v - 0.215;
      const topY = 0.062 - ex * ex * 0.95 - (ex > 0 ? ex * 0.07 : 0);
      const botY = -0.056 + ex * ex * 0.55;
      const dEye = Math.max(ey - topY, botY - ey, Math.abs(ex) - 0.175);
      paint(dEye - 0.017, ink, 1.0);
      paint(dEye, white, 1.0);
      paint(Math.max(Math.abs(ey - topY) - 0.020, Math.abs(ex) - 0.188), ink, 1.0);
      const px = (u - s * 0.345) - gx * 0.055;
      const py = ey - gy * 0.018 - 0.002;
      paint(Math.max(dEye, ellipseSD(px, py, 0.058, 0.056)), ink, 1.0);
      paint(Math.max(dEye, ellipseSD(px + 0.018, py - 0.016, 0.016, 0.016)), white, 0.92);
    }
    if (talking) {
      talkMouth(0.03, -0.37, 0.25, 0.2, { tilt: 0.12 });
    } else {
      const uM = clamp(u, -0.34, 0.36);
      const mY = -0.420 + Math.max(0, uM + 0.12) * Math.max(0, uM + 0.12) * 0.48;
      paint(hyp2(u - uM, v - mY) - 0.022, ink, 1.0);
    }
    seg(-0.345, -0.460, -0.340, -0.380, 0.017);
    const dimT = clamp((v - (-0.51)) / 0.36, 0, 1);
    const dimX = 0.42 + dimT * 0.14 + dimT * dimT * 0.02;
    const dimY = -0.51 + dimT * 0.36;
    paint(hyp2(u - dimX, v - dimY) - 0.014, ink, 0.92);
    return col;
  }

  if (expression === "chill") {
    for (const s of [-1, 1]) {
      if (blink) {
        lid(s * 0.175, 0.43, 0.072);
        continue;
      }
      const ex = u - (s * 0.175 + gx * 0.045);
      const ey = v - (0.425 + gy * 0.025);
      const dHalf = Math.max(ellipseSD(ex, ey, 0.072, 0.095), ey - 0.020);
      const dLid = sdSeg2D(ex, ey, -0.082, 0.020, 0.082, 0.020) - 0.016;
      paint(Math.min(dHalf, dLid), ink, 1.0);
    }
    drawCustomBrows(0.185, 0.56);
    if (talking) {
      talkMouth(0, -0.42, 0.33, 0.2, { lift: 0.1 });
    } else {
      const uC = clamp(u, -0.38, 0.38);
      const tC = uC / 0.38;
      const topArc = -0.455 + tC * tC * 0.175;
      const botArc = -0.570 + tC * tC * 0.290;
      paint(Math.max(v - topArc, botArc - v, Math.abs(u) - 0.385), ink, 1.0);
    }
    return col;
  }

  if (expression === "smirk") {
    for (const s of [-1, 1]) {
      if (blink) {
        lid(s * 0.165, 0.375, 0.06);
        continue;
      }
      const ex = u - (s * 0.165 + gx * 0.045);
      const ey = v - (0.375 + gy * 0.025);
      const ang = s * 0.44;
      const rx = Math.cos(ang) * ex - Math.sin(ang) * ey;
      const ry = Math.sin(ang) * ex + Math.cos(ang) * ey;
      paint(ellipseSD(rx, ry, 0.056, 0.092), ink, 1.0);
    }
    if (!drawCustomBrows(0.18, 0.57)) {
      const bl = u + 0.185;
      paint(Math.max(Math.abs(v - (0.515 - bl * bl * 4.2)) - 0.022, Math.abs(bl) - 0.110), ink, 1.0);
      const br = u - 0.185;
      paint(Math.max(Math.abs(v - (0.575 + br * 0.20 - br * br * 3.0)) - 0.024, Math.abs(br) - 0.135), ink, 1.0);
    }
    if (talking) {
      talkMouth(0.03, -0.37, 0.28, 0.2, { tilt: 0.26, lift: 0.06 });
    } else {
      const uC = clamp(u, -0.37, 0.39);
      const tC = (uC - 0.02) / 0.38;
      const lift = uC * 0.28;
      const topArc = -0.385 + lift + tC * tC * 0.180;
      const botArc = -0.485 + lift + tC * tC * 0.280;
      paint(Math.max(v - topArc, botArc - v, u < -0.375 ? -0.375 - u : u - 0.395), ink, 1.0);
    }
    return col;
  }

  if (expression === "grin") {
    for (const s of [-1, 1]) {
      if (blink) {
        lid(s * 0.315, 0.285, 0.1);
      } else {
        const ex = u - (s * 0.315 + gx * 0.048);
        const ey = v - (0.285 + gy * 0.026);
        paint(ellipseSD(ex, ey, 0.102, 0.182), ink, 1.0);
        paint(ellipseSD(ex, ey, 0.090, 0.168), white, 1.0);
        paint(ellipseSD(ex, ey - 0.008, 0.076, 0.148), ink, 1.0);
        paint(ellipseSD(ex + 0.024, ey - 0.062, 0.020, 0.036), white, 0.96);
      }
      if (!browMode || browMode === "none") {
        const bx = u - s * 0.315;
        paint(Math.max(Math.abs(v - (0.545 - bx * bx * 3.8)) - 0.020, Math.abs(bx) - 0.105), ink, 1.0);
      }
    }
    drawCustomBrows(0.315, 0.56);
    if (talking) {
      talkMouth(0, -0.36, 0.4, 0.26, { lift: 0.12, teeth: true });
    } else {
      const uG = clamp(u, -0.425, 0.425);
      const tG = uG / 0.425;
      const topArc = -0.395 + tG * tG * 0.175;
      const botArc = -0.575 + tG * tG * 0.355;
      const dGrin = Math.max(v - topArc, botArc - v, Math.abs(u) - 0.430);
      paint(dGrin - 0.022, ink, 1.0);
      paint(dGrin, white, 1.0);
      paint(Math.max(dGrin, v - (botArc + 0.042)), FACE_SILVER, 0.72);
    }
    return col;
  }

  if (expression === "deadpan") {
    for (const s of [-1, 1]) {
      if (blink) {
        lid(s * 0.18, 0.415, 0.068);
        continue;
      }
      const ex = u - (s * 0.180 + gx * 0.065);
      const ey = v - (0.415 + gy * 0.032);
      paint(ellipseSD(ex, ey, 0.068, 0.135), ink, 1.0);
      if (hyp2(gx, gy) > 0.15) {
        paint(sdSeg2D(u - s * 0.180, v - 0.525, -0.105, 0.0, 0.105, 0.0) - 0.020, ink, 1.0);
      }
    }
    drawCustomBrows(0.180, 0.58);
    if (talking) {
      talkMouth(0, -0.34, 0.26, 0.13);
    } else {
      const uS = clamp(u, -0.385, 0.385);
      const barHalfH = 0.044 + (Math.abs(uS) / 0.385) * 0.018;
      paint(Math.max(Math.abs(v + 0.375) - barHalfH, Math.abs(u) - 0.390), ink, 1.0);
    }
    return col;
  }

  if (expression === "sleepy") {
    for (const s of [-1, 1]) {
      const exC = u - s * 0.225;
      const eyC = v - 0.255;
      if (blink) {
        lid(s * 0.225, 0.3, 0.115);
        continue;
      }
      const dSclera = ellipseSD(exC, eyC, 0.115, 0.145);
      const lidY = 0.090 - s * exC * 0.14;
      const dOpen = Math.max(dSclera, eyC - lidY);
      paint(dOpen - 0.022, ink, 1.0);
      paint(dOpen, white, 1.0);
      paint(sdSeg2D(exC, eyC, -0.125, lidY + s * 0.016, 0.125, lidY - s * 0.016) - 0.022, ink, 1.0);
      const px = exC - gx * 0.058;
      const py = eyC - gy * 0.042 + 0.010;
      paint(Math.max(dOpen, ellipseSD(px, py, 0.054, 0.062)), ink, 1.0);
    }
    drawCustomBrows(0.225, 0.48);
    if (talking) {
      paint(ellipseSD(u, v + 0.33, 0.1, open ? 0.1 : 0.06), ink, 1.0);
    } else {
      const uE = clamp(u, -0.175, 0.175);
      paint(hyp2(u - uE, v - (-0.310 - uE * uE * 1.1)) - 0.028, ink, 1.0);
    }
    return col;
  }

  if (expression === "shocked") {
    for (const s of [-1, 1]) {
      const lx = u - s * 0.195;
      if (blink) {
        lid(s * 0.195, 0.345, 0.072);
      } else {
        const ex = u - (s * 0.195 + gx * 0.052);
        const ey = v - (0.345 + gy * 0.032);
        paint(ellipseSD(ex, ey, 0.072, 0.142), ink, 1.0);
        paint(Math.max(Math.abs(v - (0.160 + lx * lx * 3.8)) - 0.014, Math.abs(lx) - 0.070), ink, 0.85);
      }
      if (!browMode || browMode === "none") {
        paint(Math.max(Math.abs(v - (0.575 - lx * lx * 3.8)) - 0.024, Math.abs(lx) - 0.098), ink, 1.0);
      }
    }
    drawCustomBrows(0.195, 0.58);
    // The shocked bell mouth is already open: talking pumps its height.
    const bellH = 0.365 * (talking ? (open ? 1.0 : 0.72) : 1.0);
    const my = v + 0.545;
    const dBell = Math.max(ellipseSD(u, my, 0.255, bellH), -my);
    paint(dBell - 0.020, ink, 1.0);
    const dTeeth = Math.max(dBell + 0.028, my - 0.080, 0.018 - my);
    paint(dTeeth, white, 1.0);
    return col;
  }

  if (expression === "tears") {
    for (const s of [-1, 1]) {
      const tx = u - s * (0.245 + Math.sin(v * 16.0) * 0.018);
      if (v < 0.24 && v > -0.08) {
        const wTear = mix(0.026, 0.048, clamp((0.24 - v) / 0.32, 0, 1));
        paint(Math.abs(tx) - wTear, FACE_TEAR, 0.98);
        paint(Math.abs(tx + s * 0.010) - wTear * 0.36, FACE_TEAR_GLOW, 0.88);
      }
      paint(ellipseSD(u - s * 0.265, v + 0.14, 0.028, 0.045), FACE_TEAR, 0.96);
      if (blink) {
        lid(s * 0.185, 0.37, 0.072);
        continue;
      }
      const ex = u - (s * 0.185 + gx * 0.040);
      const ey = v - (0.370 + gy * 0.022);
      const ang = -s * 0.16;
      const rx = Math.cos(ang) * ex - Math.sin(ang) * ey;
      const ry = Math.sin(ang) * ex + Math.cos(ang) * ey;
      paint(ellipseSD(rx, ry, 0.072, 0.140), ink, 1.0);
    }
    if (!drawCustomBrows(0.185, 0.57)) {
      seg(-0.310, 0.515, -0.105, 0.610, 0.024);
      seg(0.105, 0.610, 0.310, 0.515, 0.024);
    }
    if (talking) {
      talkMouth(0, -0.56, 0.28, 0.3, { arch: true });
    } else {
      const uF = clamp(u, -0.265, 0.265);
      const fY = -0.325 - uF * uF * 1.45;
      paint(hyp2(u - uF, v - fY) - 0.095, ink, 1.0);
    }
    return col;
  }

  if (expression === "angry" || expression === "slam") {
    if (!drawCustomBrows(0.24, 0.56)) {
      seg(-0.145, 0.580, 0.0, 0.280, 0.044);
      seg(0.0, 0.280, 0.145, 0.580, 0.044);
    }
    for (const s of [-1, 1]) {
      if (blink) {
        lid(s * 0.255, 0.315, 0.09);
        continue;
      }
      const ex = u - (s * 0.255 + gx * 0.040);
      const ey = v - (0.315 + gy * 0.022);
      paint(ellipseSD(ex, ey, 0.090, 0.080), ink, 1.0);
    }
    if (talking) {
      talkMouth(0, -0.34, 0.3, 0.22, { teeth: true, lift: -0.04 });
    } else {
      const uA = clamp(u, -0.36, 0.36);
      paint(hyp2(u - uA, v - (-0.420 + Math.cos(uA * 3.5) * 0.018)) - 0.034, ink, 1.0);
      const fangTop = -0.145 - Math.abs(u - 0.255) * 2.25;
      const dFang = Math.max(v - fangTop, -0.430 - v, 0.135 - u, u - 0.340);
      paint(dFang - 0.026, ink, 1.0);
      paint(dFang, white, 1.0);
    }
    return col;
  }

  if (expression === "dizzy") {
    const dLeft = ellipseSD(u + 0.175, v - 0.420, 0.165, 0.165);
    const dRight = ellipseSD(u - 0.155, v - 0.420, 0.155, 0.155);
    paint(Math.min(dLeft, dRight), ink, 1.0);
    paint(ellipseSD(u + 0.125, v - 0.370, 0.046, 0.046), white, 1.0);
    paint(ellipseSD(u - 0.120, v - 0.475, 0.042, 0.042), white, 1.0);
    drawCustomBrows(0.22, 0.62);
    if (talking) {
      paint(ellipseSD(u, v + 0.25, 0.11, open ? 0.11 : 0.065), ink, 1.0);
    } else {
      const uD = clamp(u, -0.36, 0.34);
      const wv = -0.225 + Math.sin(uD * 9.2) * 0.036;
      paint(hyp2(u - uD, v - wv) - 0.032, ink, 1.0);
    }
    return col;
  }

  // Expanded library (heart eyes, XD, sus, KO, ...) - same flat ink style, see face_library.mjs.
  if (EXTRA_FACE_SET.has(expression)) {
    paintExtraFace(expression, { u, v, paint, seg, lid, talkMouth, drawCustomBrows, ellipseSD, gx, gy, blink, talking, open, browMode });
    return col;
  }

  // Classic Roblox Smile `:)`: tall close-set vertical black ovals + deep narrow U smile.
  for (const s of [-1, 1]) {
    if (blink) {
      lid(s * 0.175, 0.42, 0.064);
      continue;
    }
    const ex = u - (s * 0.175 + gx * 0.050);
    const ey = v - (0.420 + gy * 0.026);
    paint(ellipseSD(ex, ey, 0.064, 0.128), ink, 1.0);
  }
  drawCustomBrows(0.175, 0.58);
  if (talking) {
    talkMouth(0, -0.31, 0.24, 0.28, { lift: 0.06 });
  } else {
    const uS = clamp(u, -0.375, 0.375);
    const tS = uS / 0.375;
    const deepU = -0.555 + Math.pow(Math.abs(tS), 2.15) * 0.345;
    paint(hyp2(u - uS, v - deepU) - 0.042, ink, 1.0);
  }
  return col;
}

// ---------- Cast palettes (classic Roblox shirts / pants per outfitStyle) ----------
const CAST_DEFAULTS = {
  accent: [255, 255, 255],
  shoes: null,
  sleeves: "long",
  outfitStyle: "hoodie",
  hairStyle: "bald",
  hairColor: null,
  hat: null,
  details: []
};

const CAST_PRESETS = {
  noob: { skin: [245, 205, 48], top: [13, 105, 172], trim: [10, 82, 138], pants: [164, 189, 71], sleeves: "none", outfitStyle: "classic_noob" },
  guest: { skin: [242, 243, 243], top: [28, 32, 42], trim: [18, 22, 30], accent: [239, 68, 68], pants: [24, 30, 40], shoes: [244, 247, 250], outfitStyle: "guest_jacket", hat: "cap_red", details: ["triangle", "cuffs"] },
  bacon: { skin: [232, 230, 224], top: [36, 38, 44], trim: [20, 118, 198], pants: [34, 40, 48], shoes: [28, 32, 38], outfitStyle: "bacon_moto", hairStyle: "bacon", hairColor: [132, 70, 30], details: ["cuffs"] },
  builderman: { skin: [245, 205, 48], top: [245, 118, 24], trim: [194, 68, 16], pants: [34, 62, 128], shoes: [71, 85, 105], outfitStyle: "zip_hoodie", hat: "hardhat_yellow", details: ["hood", "kangaroo", "cuffs"] },
  obby: { skin: [245, 205, 48], top: [0, 162, 232], trim: [12, 74, 138], pants: [30, 41, 59], shoes: [248, 250, 252], sleeves: "short", outfitStyle: "jersey", hat: "cap_red", details: ["triangle", "speed_coil"] },
  y2k: { skin: [255, 218, 178], top: [240, 110, 178], trim: [214, 68, 142], pants: [118, 168, 236], shoes: [255, 255, 255], hairStyle: "pigtails", hairColor: [68, 36, 24], hat: "crown", details: ["hood", "kangaroo", "heart"] },
  chef: { skin: [252, 212, 168], top: [252, 250, 242], trim: [196, 112, 32], accent: [51, 65, 85], pants: [58, 70, 88], shoes: [248, 250, 252], outfitStyle: "chef", hat: "toque_white", details: ["cuffs"] },
  "base-gray": { skin: [203, 213, 225], top: [148, 163, 184], trim: [100, 116, 139], accent: [226, 232, 240], pants: [100, 116, 139], sleeves: "none", outfitStyle: "plain" },
  police: { skin: [252, 212, 168], top: [30, 56, 128], trim: [18, 32, 78], accent: [250, 204, 21], pants: [24, 34, 68], shoes: [20, 26, 38], outfitStyle: "police", hat: "cap_navy", details: ["cuffs", "star_gold"] },
  zombie: { skin: [116, 166, 98], top: [105, 64, 40], trim: [78, 46, 28], accent: [132, 204, 22], pants: [51, 65, 85], sleeves: "none", outfitStyle: "zombie" },
  clerk: { skin: [252, 212, 168], top: [16, 168, 118], trim: [10, 128, 88], pants: [30, 41, 59], shoes: [248, 250, 252], sleeves: "short", outfitStyle: "jersey", hat: "cap_red", details: ["triangle"] },
  commuter: { skin: [253, 224, 152], top: [240, 136, 174], trim: [208, 96, 140], pants: [236, 241, 248], shoes: [56, 189, 248], hairStyle: "messy", hairColor: [88, 48, 36], details: ["hood", "kangaroo", "cuffs", "triangle"] },
  theo: { skin: [252, 212, 168], top: [52, 148, 238], trim: [34, 114, 198], pants: [42, 52, 68], shoes: [246, 249, 252], hairStyle: "messy", hairColor: [108, 52, 24], details: ["hood", "kangaroo", "cuffs", "moon"] }
};

// Expanded character library (doctor, ninja, knight, hanfu scholar, ...): see cast_library.mjs.
for (const id of CAST_LIBRARY_IDS) if (!CAST_PRESETS[id]) CAST_PRESETS[id] = castPalette(id);
export const CAST_THEMES = Object.keys(CAST_PRESETS);

function getCastPreset(theme = "theo") {
  return { ...CAST_DEFAULTS, ...(CAST_PRESETS[theme] || CAST_PRESETS.theo) };
}

// ---------- Chunky Roblox hair (rounded blocks, three tones) ----------
// [pos, half size, rotation xyz, bevel, tone -1/0/1] in head-local space.
const HAIR_CHUNKS_BASE = [
  [[0, 0.184, -0.018], [0.224, 0.066, 0.221], [0, 0, 0], 0.048, 0],
  [[0, 0.038, -0.145], [0.220, 0.150, 0.091], [0, 0, 0], 0.032, -1]
];
const HAIR_CHUNKS_STYLE = {
  bacon: [
    [[-0.115, 0.178, 0.138], [0.110, 0.048, 0.072], [0.14, 0.16, 0], 0.025, 1],
    [[0.015, 0.192, 0.146], [0.108, 0.050, 0.078], [0.12, -0.08, 0], 0.025, 0],
    [[0.125, 0.172, 0.132], [0.105, 0.046, 0.071], [0.14, -0.18, 0], 0.025, 1],
    [[-0.135, 0.250, -0.015], [0.082, 0.046, 0.178], [-0.18, 0.12, 0.12], 0.024, -1],
    [[0.005, 0.264, -0.010], [0.088, 0.050, 0.188], [-0.16, 0, 0], 0.026, 1],
    [[0.140, 0.248, -0.015], [0.082, 0.046, 0.178], [-0.18, -0.12, -0.12], 0.024, -1],
    [[-0.220, 0.085, 0.005], [0.046, 0.122, 0.115], [0, 0, -0.08], 0.024, 0],
    [[0.220, 0.085, 0.005], [0.046, 0.122, 0.115], [0, 0, 0.08], 0.024, 0]
  ],
  messy: [
    [[-0.115, 0.184, 0.142], [0.112, 0.045, 0.071], [0.12, 0.14, 0], 0.024, 1],
    [[0.035, 0.190, 0.150], [0.115, 0.048, 0.074], [0.14, -0.10, 0], 0.024, 0],
    [[0.145, 0.174, 0.128], [0.090, 0.043, 0.067], [0.10, -0.20, 0], 0.023, 1],
    [[-0.045, 0.252, 0.022], [0.125, 0.043, 0.145], [-0.12, 0.10, 0.08], 0.026, 1],
    [[0.105, 0.244, -0.020], [0.108, 0.040, 0.135], [-0.14, -0.12, -0.10], 0.024, 0],
    [[-0.216, 0.084, 0.012], [0.040, 0.098, 0.100], [0, 0, -0.04], 0.022, -1],
    [[0.216, 0.084, 0.012], [0.040, 0.098, 0.100], [0, 0, 0.04], 0.022, -1]
  ],
  // Looks (look_kit): buzz is the bare cap; the rest add fringes, lengths, tails and puffs.
  buzz: [],
  short: [
    [[0, 0.176, 0.150], [0.205, 0.044, 0.066], [0.14, 0, 0], 0.024, 1],
    [[-0.214, 0.096, 0.020], [0.036, 0.070, 0.095], [0, 0, -0.04], 0.020, 0],
    [[0.214, 0.096, 0.020], [0.036, 0.070, 0.095], [0, 0, 0.04], 0.020, 0]
  ],
  spiky: [
    [[-0.130, 0.272, 0.080], [0.050, 0.090, 0.050], [0.35, 0, 0.45], 0.018, 1],
    [[0.000, 0.300, 0.100], [0.052, 0.100, 0.052], [0.45, 0, 0], 0.018, 0],
    [[0.130, 0.272, 0.080], [0.050, 0.090, 0.050], [0.35, 0, -0.45], 0.018, 1],
    [[-0.090, 0.300, -0.070], [0.050, 0.095, 0.050], [-0.25, 0, 0.3], 0.018, 0],
    [[0.090, 0.300, -0.070], [0.050, 0.095, 0.050], [-0.25, 0, -0.3], 0.018, 1],
    [[0.000, 0.176, 0.152], [0.200, 0.040, 0.062], [0.14, 0, 0], 0.022, 0],
    [[-0.214, 0.090, 0.010], [0.036, 0.080, 0.100], [0, 0, -0.04], 0.020, -1],
    [[0.214, 0.090, 0.010], [0.036, 0.080, 0.100], [0, 0, 0.04], 0.020, -1]
  ],
  curly: [
    [[-0.150, 0.250, 0.090], [0.095, 0.090, 0.095], [0, 0, 0], 0.088, 1],
    [[0.000, 0.285, 0.050], [0.105, 0.095, 0.105], [0, 0, 0], 0.095, 0],
    [[0.150, 0.250, 0.090], [0.095, 0.090, 0.095], [0, 0, 0], 0.088, 1],
    [[-0.180, 0.240, -0.100], [0.100, 0.095, 0.100], [0, 0, 0], 0.092, 0],
    [[0.180, 0.240, -0.100], [0.100, 0.095, 0.100], [0, 0, 0], 0.092, 0],
    [[0.000, 0.260, -0.170], [0.110, 0.100, 0.100], [0, 0, 0], 0.095, -1],
    [[-0.245, 0.090, -0.030], [0.075, 0.095, 0.095], [0, 0, 0], 0.07, 0],
    [[0.245, 0.090, -0.030], [0.075, 0.095, 0.095], [0, 0, 0], 0.07, 0],
    [[-0.200, 0.060, -0.180], [0.080, 0.090, 0.080], [0, 0, 0], 0.075, -1],
    [[0.200, 0.060, -0.180], [0.080, 0.090, 0.080], [0, 0, 0], 0.075, -1],
    [[-0.080, 0.200, 0.175], [0.070, 0.055, 0.055], [0, 0, 0], 0.052, 1],
    [[0.080, 0.200, 0.175], [0.070, 0.055, 0.055], [0, 0, 0], 0.052, 1]
  ],
  long: [
    [[-0.090, 0.182, 0.146], [0.125, 0.045, 0.070], [0.12, 0.10, 0.04], 0.024, 1],
    [[0.110, 0.178, 0.140], [0.105, 0.043, 0.068], [0.12, -0.12, -0.04], 0.024, 0],
    [[-0.226, -0.020, 0.010], [0.042, 0.215, 0.120], [0, 0, -0.03], 0.026, 0],
    [[0.226, -0.020, 0.010], [0.042, 0.215, 0.120], [0, 0, 0.03], 0.026, 0],
    [[0.000, -0.090, -0.168], [0.226, 0.270, 0.075], [0.06, 0, 0], 0.03, -1]
  ],
  bob: [
    [[0.000, 0.178, 0.152], [0.205, 0.048, 0.066], [0.10, 0, 0], 0.026, 1],
    [[-0.228, 0.020, 0.040], [0.046, 0.150, 0.125], [0, 0, -0.06], 0.028, 0],
    [[0.228, 0.020, 0.040], [0.046, 0.150, 0.125], [0, 0, 0.06], 0.028, 0],
    [[0.000, -0.010, -0.168], [0.230, 0.185, 0.076], [0, 0, 0], 0.03, -1]
  ],
  ponytail: [
    [[-0.090, 0.180, 0.148], [0.120, 0.044, 0.068], [0.12, 0.12, 0], 0.024, 1],
    [[0.100, 0.176, 0.142], [0.110, 0.042, 0.066], [0.12, -0.12, 0], 0.024, 0],
    [[-0.216, 0.090, 0.010], [0.038, 0.085, 0.100], [0, 0, -0.04], 0.020, -1],
    [[0.216, 0.090, 0.010], [0.038, 0.085, 0.100], [0, 0, 0.04], 0.020, -1],
    [[0.000, 0.150, -0.262], [0.052, 0.050, 0.045], [0, 0, 0], 0.03, -1],
    [[0.000, -0.020, -0.300], [0.060, 0.165, 0.058], [-0.22, 0, 0], 0.05, 0]
  ],
  bun: [
    [[0.000, 0.178, 0.150], [0.205, 0.044, 0.066], [0.14, 0, 0], 0.024, 1],
    [[-0.214, 0.096, 0.020], [0.036, 0.072, 0.095], [0, 0, -0.04], 0.020, 0],
    [[0.214, 0.096, 0.020], [0.036, 0.072, 0.095], [0, 0, 0.04], 0.020, 0],
    [[0.000, 0.315, -0.075], [0.095, 0.075, 0.095], [0, 0, 0], 0.075, 1]
  ],
  side_part: [
    [[0.060, 0.205, 0.140], [0.160, 0.050, 0.075], [0.18, -0.10, -0.16], 0.026, 1],
    [[-0.150, 0.188, 0.130], [0.072, 0.040, 0.066], [0.10, 0.12, 0.10], 0.022, 0],
    [[0.020, 0.250, 0.010], [0.170, 0.040, 0.160], [-0.08, 0, -0.08], 0.026, 0],
    [[-0.214, 0.096, 0.015], [0.036, 0.075, 0.095], [0, 0, -0.04], 0.020, -1],
    [[0.214, 0.096, 0.015], [0.036, 0.075, 0.095], [0, 0, 0.04], 0.020, -1]
  ],
  pigtails: [
    [[-0.105, 0.176, 0.140], [0.115, 0.045, 0.070], [0.12, 0.14, 0], 0.024, 1],
    [[0.105, 0.176, 0.140], [0.115, 0.045, 0.070], [0.12, -0.14, 0], 0.024, 1],
    [[-0.214, 0.062, 0.020], [0.039, 0.108, 0.091], [0, 0, -0.05], 0.020, 0],
    [[0.214, 0.062, 0.020], [0.039, 0.108, 0.091], [0, 0, 0.05], 0.020, 0],
    [[-0.295, -0.010, -0.025], [0.058, 0.155, 0.062], [0.05, 0, 0.26], 0.032, 0],
    [[0.295, -0.010, -0.025], [0.058, 0.155, 0.062], [0.05, 0, -0.26], 0.032, 0]
  ]
};
export const HAIR_STYLES = Object.keys(HAIR_CHUNKS_STYLE);
// Per-chunk sin / cos resolved once (the hair SDF runs for every sample near a head).
const toChunk = ([pos, sz, rot, bev, tone]) => ({
  px: pos[0], py: pos[1], pz: pos[2], sx: sz[0], sy: sz[1], sz: sz[2], rot, bev, tone,
  cy: Math.cos(-rot[1]), sy1: Math.sin(-rot[1]), cx: Math.cos(-rot[0]), sx1: Math.sin(-rot[0]), cz: Math.cos(-rot[2]), sz1: Math.sin(-rot[2])
});
const HAIR_CHUNK_LISTS = Object.fromEntries(HAIR_STYLES.map((k) => [k, [...HAIR_CHUNKS_BASE, ...HAIR_CHUNKS_STYLE[k]].map(toChunk)]));
/** Hair chunks of a style (base cap + style chunks), for the GPU flattening. */
export function hairChunks(style) {
  return HAIR_CHUNK_LISTS[style] || null;
}
const HAIR_TONES = new Map();
export function hairTones(baseColor) {
  let t = HAIR_TONES.get(baseColor);
  if (!t) {
    t = [scaleRGB(baseColor, 0.84), baseColor, scaleRGB(baseColor, 1.12)];
    HAIR_TONES.set(baseColor, t);
  }
  return t;
}

/** Nearest hair chunk: { d, color }. pHead is head-local. */
function evalHairSDF(pHead, style, baseColor, driftMode) {
  const chunks = HAIR_CHUNK_LISTS[style];
  if (!chunks || driftMode !== "none") return { d: 1e9, color: baseColor };
  // Early-out only well away from the chunks, so near-surface distances stay exact (GPU parity).
  const dBound = hyp3(pHead.x, pHead.y, pHead.z) - 0.46;
  if (dBound > 0.2) return { d: dBound, color: baseColor };
  const tones = hairTones(baseColor);
  let bestD = 1e9;
  let bestTone = 0;
  for (const c of chunks) {
    let x = pHead.x - c.px;
    let y = pHead.y - c.py;
    let z = pHead.z - c.pz;
    if (c.rot[1]) {
      const nx = c.cy * x + c.sy1 * z;
      z = -c.sy1 * x + c.cy * z;
      x = nx;
    }
    if (c.rot[0]) {
      const ny = c.cx * y - c.sx1 * z;
      z = c.sx1 * y + c.cx * z;
      y = ny;
    }
    if (c.rot[2]) {
      const nx = c.cz * x - c.sz1 * y;
      y = c.sz1 * x + c.cz * y;
      x = nx;
    }
    const d = sdBox3(x, y, z, c.sx, c.sy, c.sz, c.bev);
    if (d < bestD) {
      bestD = d;
      bestTone = c.tone;
    }
  }
  return { d: bestD, color: tones[bestTone + 1] };
}

// ---------- Classic Roblox Shirt & Pants surface textures (flush, painted, never extra bricks) ----------
function evalTorsoClothing(pTorso, pal) {
  let col = pal.top;
  const tx = pTorso.x / 0.34; // [-1, 1]
  const ty = pTorso.y / 0.34; // [-1, 1]
  const isFront = pTorso.z > 0.145;
  const isBack = pTorso.z < -0.145;
  const style = pal.outfitStyle || "hoodie";
  const details = pal.details || [];

  if (style === "classic_noob" || style === "plain") return col;

  // Ribbed hem band / side shading common on classic shirts
  if (ty < -0.78) {
    const rib = Math.sin(tx * 42.0) > 0 ? 0.90 : 0.84;
    col = style === "bacon_moto" ? [42, 42, 48] : scaleRGB(pal.trim, rib);
  } else if (Math.abs(tx) > 0.88) {
    col = scaleRGB(col, 0.92);
  }

  // Curved crew / hood neckline on the top edge
  if (isFront && ty > 0.86 && Math.abs(tx) < 0.34) {
    if (hyp2(tx / 0.30, (ty - 1.04) / 0.18) < 1.0) col = style === "bacon_moto" ? pal.skin : scaleRGB(pal.trim, 0.84);
  }

  if (style === "bacon_moto" && isFront) {
    // Bacon Hair classic shirt: dark open jacket over a bright blue tee.
    const teeHalfW = ty > 0.55 ? 0.25 + (ty - 0.55) * 0.20 : 0.25;
    if (Math.abs(tx) < teeHalfW && ty > -0.86) {
      col = pal.trim;
      if (ty > 0.84 && Math.abs(tx) < 0.22) col = pal.skin;
      else if (hyp2(tx / 0.14, (ty - 0.08) / 0.16) < 1.0) col = [14, 56, 96];
    } else if (Math.abs(Math.abs(tx) - teeHalfW) < 0.048 && ty > -0.86) {
      col = [22, 24, 28];
    } else if (ty > -0.60 && ty < -0.52 && Math.abs(tx) > 0.44 && Math.abs(tx) < 0.80) {
      col = [24, 26, 32];
    }
    return col;
  }

  if (style === "guest_jacket" && isFront) {
    if (Math.abs(tx) < 0.022 && ty > -0.80) col = [54, 62, 76];
    if (Math.abs(tx) > 0.80 && Math.abs(tx) < 0.88) col = [226, 232, 240];
  }

  if (style === "zip_hoodie" && isFront) {
    if (Math.abs(tx) < 0.025 && ty > -0.82) col = [52, 60, 74];
    if (ty > -0.74 && ty < -0.26 && Math.abs(tx) < 0.62 && Math.abs(tx) > 0.06) {
      const edge = Math.abs(ty + 0.26) < 0.032 || Math.abs(Math.abs(tx) - 0.62) < 0.032;
      col = edge ? scaleRGB(pal.trim, 0.82) : scaleRGB(pal.top, 0.93);
    }
  }

  if (style === "hoodie" && isFront) {
    // Printed drawstrings (not on heart sweaters) and kangaroo pocket
    if (details.includes("hood") && !details.includes("heart") && ty > 0.22 && ty < 0.82) {
      if (Math.abs(Math.abs(tx) - 0.19) < 0.030) col = ty < 0.30 ? [180, 190, 204] : pal.accent;
    }
    if (details.includes("kangaroo") && ty > -0.76 && ty < -0.26) {
      const pocketTopW = 0.46 + clamp((-0.26 - ty) * 0.42, 0, 0.16);
      if (Math.abs(tx) < pocketTopW) {
        const isSeam = Math.abs(ty + 0.26) < 0.035 || Math.abs(Math.abs(tx) - pocketTopW) < 0.035;
        col = isSeam ? scaleRGB(pal.trim, 0.82) : scaleRGB(pal.top, 0.93);
      }
    }
  }

  if (style === "jersey") {
    if (isFront && ty > 0.78 && Math.abs(tx) < 0.32) {
      const vDepth = 0.99 - Math.abs(tx) * 0.62;
      if (Math.abs(ty - vDepth) < 0.045) col = pal.accent;
    }
    if (Math.abs(tx) > 0.86) col = pal.accent;
  }

  if (style === "police" && isFront) {
    if (Math.abs(tx) < 0.075 && ty > -0.42 && ty < 0.84) col = [16, 22, 36];
    if (ty > 0.20 && ty < 0.48 && Math.abs(Math.abs(tx) - 0.46) < 0.20) col = Math.abs(ty - 0.44) < 0.04 ? [18, 32, 74] : scaleRGB(pal.top, 0.88);
    if (ty < -0.64 && ty > -0.88) col = Math.abs(tx) < 0.14 ? [226, 232, 240] : [18, 22, 30];
  }

  if (style === "chef" && isFront) {
    if (ty < -0.22) {
      col = ty > -0.34 ? scaleRGB(pal.trim, 0.84) : pal.trim;
    } else if (Math.abs(Math.abs(tx) - 0.24) < 0.055 && Math.abs((((ty + 0.1) * 4.5) % 1) - 0.5) < 0.22) {
      col = [42, 50, 64];
    }
  }

  if (style === "zombie" && isFront) {
    if (ty < -0.68 && Math.sin(tx * 18) > 0.1) col = pal.trim;
  }
  const extraTorso = TORSO_PAINTERS[style];
  if (extraTorso) col = extraTorso(tx, ty, isFront, isBack, pal, col);
  if (details.length) col = paintTorsoDetails(tx, ty, isFront, isBack, pal, col);

  // Look tops (look_kit): patterns first, then the garment's own print over them.
  if (details.includes("stripes") && ty > -0.78 && !(isFront && ty > 0.86 && Math.abs(tx) < 0.34)) {
    if (Math.floor((ty + 1) * 5.5) % 2 === 1) col = pal.accent;
  }
  if (details.includes("plaid") && ty > -0.78) {
    const bx = Math.floor((tx + 1) * 4) % 2 === 1;
    const by = Math.floor((ty + 1) * 4) % 2 === 1;
    if (bx && by) col = scaleRGB(pal.top, 0.66);
    else if (bx || by) col = blendRGB(pal.top, pal.accent, 0.35);
  }
  if (style === "jacket" && isFront) {
    // Open jacket over a tee in the accent colour.
    if (Math.abs(tx) < 0.28 && ty > -0.86) col = ty > 0.82 && Math.abs(tx) < 0.2 ? pal.skin : pal.accent;
    else if (Math.abs(Math.abs(tx) - 0.28) < 0.05 && ty > -0.86) col = scaleRGB(pal.top, 0.74);
  }
  if (style === "suit" && isFront) {
    // Lapels open in a V over a white shirt, a tie in the accent colour.
    const vHalf = ty > -0.25 ? 0.05 + (ty + 0.25) * 0.27 : -1;
    if (Math.abs(tx) < vHalf) col = Math.abs(tx) < 0.055 - (ty > 0.82 ? 0 : 0) && ty < 0.9 ? pal.accent : [244, 244, 240];
    else if (Math.abs(Math.abs(tx) - vHalf) < 0.035) col = scaleRGB(pal.top, 0.72);
    if (Math.abs(tx) < 0.06 && ty < -0.25 && ty > -0.42) col = pal.accent;
    if (hyp2(tx, ty + 0.6) < 0.04) col = scaleRGB(pal.top, 0.6);
  }
  if (style === "tank" && isFront && ty > 0.4 && Math.abs(tx) < 0.16 + (ty - 0.4) * 0.5) col = pal.skin;
  if (style === "dress") {
    if (Math.abs(ty + 0.22) < 0.035) col = scaleRGB(pal.top, 0.78);
    else if (ty < -0.22 && Math.sin(tx * 14) > 0.75) col = scaleRGB(pal.top, 0.92);
  }
  if (details.includes("overalls")) {
    const strap = Math.abs(Math.abs(tx) - 0.4) < 0.08 && ty >= 0.25;
    if ((isFront && Math.abs(tx) < 0.52 && ty < 0.25) || strap || ty < -0.42) col = Math.abs(Math.abs(tx) - 0.52) < 0.03 && ty < 0.25 && ty > -0.42 ? scaleRGB(pal.pants, 0.8) : pal.pants;
    if (isFront && (hyp2(tx - 0.4, ty - 0.2) < 0.045 || hyp2(tx + 0.4, ty - 0.2) < 0.045)) col = [234, 190, 64];
  }
  if (details.includes("buttons") && isFront && ty < 0.86) {
    if (Math.abs(tx) < 0.018) col = scaleRGB(col, 0.78);
    for (const by of [0.55, 0.2, -0.15, -0.5]) if (hyp2(tx - 0.045, ty - by) < 0.032) col = [236, 236, 230];
  }
  if (details.includes("collar") && isFront && ty > 0.74 && Math.abs(tx) > 0.04 && Math.abs(tx) < 0.36 && ty - 0.74 < (0.36 - Math.abs(tx)) * 0.9) {
    col = blendRGB(pal.top, [255, 255, 255], 0.3);
  }
  if (details.includes("belt") && ty > -0.64 && ty < -0.5) col = Math.abs(tx) < 0.09 && isFront ? [222, 176, 52] : [52, 36, 26];

  if (isBack && details.includes("hood") && ty > 0.36 && Math.abs(tx) < 0.58) {
    const isOutline = Math.abs(ty - 0.36) < 0.04 || Math.abs(Math.abs(tx) - 0.58) < 0.04;
    col = isOutline ? scaleRGB(pal.trim, 0.82) : scaleRGB(pal.top, 0.94);
  }

  // Trademark-free chest emblems
  if (isFront) {
    if (details.includes("triangle")) {
      const ty0 = 0.44 - ty;
      if (ty0 >= 0 && ty0 <= 0.46 && Math.abs(tx) <= ty0 * 0.58) col = [248, 250, 252];
    }
    if (details.includes("star_gold")) {
      const sx = tx + 0.46;
      const sy = ty - 0.36;
      const starR = 0.13 + 0.06 * Math.cos(Math.atan2(sy, sx) * 5);
      if (hyp2(sx, sy) < starR) col = [250, 204, 21];
    }
    if (details.includes("heart")) {
      const hx = tx / 0.24;
      const hy = (ty - 0.18) / 0.24;
      if (hyp2(hx, hy - Math.sqrt(Math.abs(hx)) * 0.55) < 0.85) col = [255, 255, 255];
    }
    if (details.includes("moon")) {
      if (hyp2(tx + 0.44, ty - 0.34) < 0.18 && hyp2(tx + 0.36, ty - 0.38) > 0.135) col = [253, 224, 71];
    }
  }
  return col;
}

function evalArmClothing(pArm, pal) {
  const extraArm = ARM_PAINTERS[pal.outfitStyle];
  if (extraArm && pal.sleeves !== "none" && pal.sleeves !== "short") return extraArm(pArm, pal);
  // pArm.y in [-0.34, +0.34] (hand end at -0.34)
  if (pal.sleeves === "none") return pal.skin;
  if (pal.sleeves === "short") {
    if (pArm.y > 0.08) {
      if (pArm.y < 0.125) return scaleRGB(pal.trim, 0.88);
      if (pal.outfitStyle === "jersey" && Math.abs(pArm.z) < 0.045) return pal.accent;
      return pal.top;
    }
    return pal.skin;
  }
  // Long sleeves painted on the flush 1x2x1 arm block
  if (pArm.y < -0.205) return pal.skin;
  if (pArm.y < -0.145) return scaleRGB(pal.outfitStyle === "bacon_moto" ? [48, 48, 54] : pal.trim, 0.92);
  if (pal.outfitStyle === "guest_jacket" && Math.abs(pArm.z) < 0.036) return [226, 232, 240];
  if (Math.abs(pArm.y + 0.02) < 0.012) return scaleRGB(pal.top, 0.96);
  return pal.top;
}

function evalLegClothing(pLeg, pal) {
  const extraLeg = LEG_PAINTERS[pal.outfitStyle];
  if (extraLeg && pal.legStyle !== "shorts" && pal.legStyle !== "skirt") return extraLeg(pLeg, pal);
  // pLeg.y in [-0.34, +0.34]: classic pants with flush painted sneakers (no protruding shoes)
  if (pal.outfitStyle === "classic_noob" || pal.outfitStyle === "plain") return pal.pants;
  let col = pal.pants;
  // Shorts / skirt (look_kit): bare leg below the hem, shoes still painted on.
  if ((pal.legStyle === "shorts" || pal.legStyle === "skirt") && !(pal.shoes && pLeg.y < -0.195)) {
    const hem = pal.legStyle === "skirt" ? 0.05 : -0.02;
    if (pLeg.y < hem) return Math.abs(pLeg.y - hem + 0.012) < 0.012 ? scaleRGB(pal.skin, 0.9) : pal.skin;
  }
  if (pLeg.y > 0.285) col = scaleRGB(pal.pants, 0.80);
  else if (pLeg.z > 0.145 && pLeg.y > 0.14 && pLeg.y < 0.24 && Math.abs(pLeg.x) > 0.09) col = scaleRGB(pal.pants, 0.88);
  if (Math.abs(pLeg.y + 0.02) < 0.022) col = scaleRGB(col, 0.93);
  if (pal.shoes && pLeg.y < -0.195) {
    if (pLeg.y < -0.285) col = [245, 248, 252];
    else if (pLeg.y < -0.268) col = [42, 50, 64];
    else {
      col = pal.shoes;
      if (pLeg.z > 0.145 && Math.abs(pLeg.x) < 0.062) col = Math.floor((pLeg.y + 0.27) * 58) % 2 === 0 ? [255, 255, 255] : scaleRGB(pal.shoes, 0.72);
    }
  }
  return col;
}

function evalHandPropSDF(hit, pArmLocal, propType) {
  if (!propType) return;
  if (propType === "mug") {
    const pm = sub3(pArmLocal, v3(0, -0.46, 0.22));
    hit.add(sdRoundedCylinder(pm, 0.10, 0.018, 0.13), [239, 68, 68], 0.18, 8);
    hit.add(sdRoundedCylinder(sub3(pm, v3(0, 0.115, 0)), 0.082, 0.008, 0.022), [68, 36, 20], 0.35, 8);
    const pHandle = rotY(sub3(pm, v3(0.095, 0, 0)), Math.PI / 2);
    const dHandle = Math.max(
      sdRoundedCylinder(rotX(pHandle, Math.PI / 2), 0.068, 0.012, 0.018),
      -sdRoundedCylinder(rotX(pHandle, Math.PI / 2), 0.040, 0.008, 0.04)
    );
    hit.add(dHandle, [255, 255, 255], 0.22, 8);
  } else if (propType === "cola") {
    const pc = sub3(pArmLocal, v3(0, -0.46, 0.21));
    const dCan = sdRoundedCylinder(pc, 0.092, 0.018, 0.14);
    const col = Math.abs(pc.y) < 0.048 ? [239, 68, 68] : [146, 64, 14];
    hit.add(dCan, col, 0.16, 8);
    hit.add(sdRoundedCylinder(sub3(pc, v3(0, 0.135, 0)), 0.084, 0.008, 0.014), [226, 232, 240], 0.12, 8);
  } else if (propType === "boba") {
    const pb = sub3(pArmLocal, v3(0, -0.46, 0.22));
    hit.add(sdRoundedCylinder(pb, 0.092, 0.015, 0.125), [251, 182, 206], 0.16, 8);
    hit.add(sdSphere(sub3(pb, v3(0, 0.11, 0)), 0.09), [255, 255, 255], 0.14, 8);
    hit.add(sdRoundedCylinder(rotZ(sub3(pb, v3(0.015, 0.19, 0)), -0.18), 0.018, 0.004, 0.085), [56, 189, 248], 0.2, 8);
  } else if (propType === "flashlight") {
    // Extends forward along -Y of arm when armPitch > 0 (+1.15)
    const pf = sub3(pArmLocal, v3(0, -0.60, 0.03));
    hit.add(sdRoundedCylinder(pf, 0.054, 0.012, 0.14), [51, 65, 85], 0.28, 8);
    hit.add(sdRoundedCylinder(sub3(pf, v3(0, -0.14, 0)), 0.082, 0.014, 0.045), [30, 41, 59], 0.22, 8);
    hit.add(sdRoundedCylinder(sub3(pf, v3(0, -0.185, 0)), 0.068, 0.008, 0.012), [254, 240, 138], 0.03, 8);
  } else if (propType === "sword") {
    // Tilted -1.25 around X so +Y of sword points UP-AND-FORWARD when armPitch > 0 (+1.15..+1.35)
    const ps = rotX(sub3(pArmLocal, v3(0, -0.50, 0.05)), -1.25);
    hit.add(sdRoundedCylinder(sub3(ps, v3(0, -0.05, 0)), 0.034, 0.008, 0.09), [29, 78, 216], 0.30, 8);
    hit.add(sdSphere(sub3(ps, v3(0, -0.15, 0)), 0.044), [250, 204, 21], 0.16, 8);
    hit.add(sdRoundBox(sub3(ps, v3(0, 0.05, 0)), v3(0.145, 0.026, 0.038), 0.010), [250, 204, 21], 0.16, 8);
    hit.add(sdRoundBox(sub3(ps, v3(0, 0.40, 0)), v3(0.038, 0.34, 0.015), 0.007), [226, 232, 240], 0.10, 8);
  } else if (propType === "pencil") {
    const pp = rotZ(rotX(sub3(pArmLocal, v3(0, -0.50, 0.20)), 1.15), 0.35);
    hit.add(sdRoundedCylinder(pp, 0.024, 0.005, 0.14), [250, 204, 21], 0.28, 8);
    hit.add(sdRoundedCylinder(sub3(pp, v3(0, -0.15, 0)), 0.025, 0.006, 0.028), [244, 114, 182], 0.32, 8);
    hit.add(sdTaperedCapsule(pp, v3(0, 0.14, 0), v3(0, 0.20, 0), 0.024, 0.005), [30, 41, 59], 0.35, 8);
  } else if (propType === "kettle") {
    const pk = sub3(pArmLocal, v3(0, -0.48, 0.22));
    hit.add(sdRoundedCylinder(pk, 0.115, 0.025, 0.13), [226, 232, 240], 0.14, 8);
    hit.add(sdRoundedCylinder(sub3(pk, v3(0, 0.14, 0)), 0.085, 0.012, 0.022), [30, 41, 59], 0.25, 8);
    hit.add(sdTaperedCapsule(pk, v3(0, 0.02, 0.08), v3(0, 0.14, 0.22), 0.028, 0.016), [203, 213, 225], 0.14, 8);
  } else if (propType === "ramen_cup") {
    const pr = sub3(pArmLocal, v3(0, -0.46, 0.22));
    const dCup = sdRoundedCylinder(pr, 0.105, 0.018, 0.13);
    const col = Math.abs(pr.y) < 0.045 ? [239, 68, 68] : [255, 255, 255];
    hit.add(dCup, col, 0.22, 8);
    hit.add(sdRoundedCylinder(sub3(pr, v3(0, 0.125, 0)), 0.092, 0.008, 0.015), [250, 204, 21], 0.32, 8);
  } else if (propType === "mystery_egg") {
    const pe = sub3(pArmLocal, v3(0, -0.48, 0.24));
    const qEgg = v3(pe.x / 0.14, pe.y / 0.18, pe.z / 0.14);
    const dEgg = (len3(qEgg) - 1.0) * 0.14;
    const isStripe = Math.abs(pe.y) < 0.025 || Math.abs(pe.x) < 0.02;
    hit.add(dEgg, isStripe ? [56, 189, 248] : [248, 250, 252], isStripe ? 0.04 : 0.16, 8);
  } else if (propType === "soda_pack") {
    const ps = sub3(pArmLocal, v3(0, -0.48, 0.22));
    hit.add(sdRoundBox(ps, v3(0.14, 0.09, 0.10), 0.02), [14, 165, 233], 0.18, 8);
    hit.add(sdRoundBox(sub3(ps, v3(0, 0.095, 0)), v3(0.12, 0.018, 0.08), 0.008), [250, 204, 21], 0.20, 8);
  } else if (propType === "price_tag") {
    const pt = sub3(pArmLocal, v3(0, -0.52, 0.18));
    hit.add(sdRoundBox(pt, v3(0.09, 0.055, 0.015), 0.008), [250, 204, 21], 0.18, 8);
    hit.add(sdRoundBox(sub3(pt, v3(0, 0, 0.012)), v3(0.065, 0.016, 0.008), 0.004), [239, 68, 68], 0.20, 8);
  }
}

// The avatar SDF is evaluated millions of times per frame: resolve the palette once per
// (theme, customPalette, noAccessories) combination instead of rebuilding it per sample.
const PALETTE_CACHE = new Map();
const CUSTOM_PALETTE_IDS = new WeakMap();
let customPaletteSeq = 0;
function resolveAvatarPalette(theme, customPalette, noAccessories) {
  let customKey = "";
  if (customPalette && typeof customPalette === "object") {
    if (!CUSTOM_PALETTE_IDS.has(customPalette)) CUSTOM_PALETTE_IDS.set(customPalette, ++customPaletteSeq);
    customKey = String(CUSTOM_PALETTE_IDS.get(customPalette));
  }
  const key = `${theme}|${customKey}|${noAccessories ? 1 : 0}`;
  let pal = PALETTE_CACHE.get(key);
  if (!pal) {
    const basePal = getCastPreset(theme);
    const mergedPal = customPalette ? { ...basePal, ...customPalette } : basePal;
    pal = noAccessories
      ? { ...mergedPal, hat: null, back: null, details: (mergedPal.details || []).filter((d) => d !== "speed_coil") }
      : mergedPal;
    PALETTE_CACHE.set(key, pal);
  }
  return pal;
}

// Roblox R6 head: centre 1.5 studs above the torso centre (sunk 0.125 studs into it), 1.25-stud mesh.
export const AVATAR_HEAD_Y = 0.69;
const HEAD_RA = 0.2125;
const HEAD_RB = 0.10625;
const HEAD_H = 0.2125;

// Shared early-out result (callers only read it through SceneHit.merge / .d).
const AVATAR_MISS = { d: 1e9, color: [0, 0, 0], roughness: 0.5, id: 0 };

// ---------- Allocation-free avatar fast path ----------
// The avatar SDF is ~75% of render time. The declarative builder builds each actor's config
// once per frame, so everything that only depends on the pose (palette flags, the sin/cos of
// every joint angle) is resolved once into a "rig" and the per-sample code below works on
// plain numbers instead of allocating dozens of {x,y,z} objects and calling Math.sin/cos 16+
// times per sample. Results are bit-identical to evalAvatarSDFLegacy (same operation order).
const sdBox3 = (x, y, z, bx, by, bz, r) => {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const qz = Math.abs(z) - bz + r;
  const ox = qx > 0 ? qx : 0;
  const oy = qy > 0 ? qy : 0;
  const oz = qz > 0 ? qz : 0;
  return hyp3(ox, oy, oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
const sdCyl3 = (x, y, z, ra, rb, h) => {
  const dx = hyp2(x, z) - ra + rb;
  const dy = Math.abs(y) - h + rb;
  const ox = dx > 0 ? dx : 0;
  const oy = dy > 0 ? dy : 0;
  return Math.min(Math.max(dx, dy), 0) + hyp2(ox, oy) - rb;
};
const COL_BADGE_WHITE = [248, 250, 252];
const COL_STAR_GOLD = [250, 204, 21];
const COL_HEART = [255, 255, 255];
const COL_MOON = [253, 224, 71];
const COL_BAG_CYAN = [14, 165, 233];
const COL_BAG_PURPLE = [168, 85, 247];
const COL_POCKET_CYAN = [56, 189, 248];
const COL_POCKET_PURPLE = [192, 132, 252];
const COL_ZIP = [250, 204, 21];
const COL_JET = [241, 245, 249];
const COL_FLAME = [251, 146, 60];
const COL_COIL = [255, 45, 65];
const COL_TIE = [244, 114, 182];

/** Precompute everything about an avatar config that does not depend on the sample point. */
export function buildAvatarRig(cfg = {}) {
  const driftMode = cfg.driftMode || "none";
  if (driftMode !== "none") return null;
  const pos = cfg.pos || { x: 0, y: 0, z: 0 };
  const num = (v, d) => (v === undefined ? d : v);
  const roll = num(cfg.roll, 0);
  const yaw = num(cfg.yaw, 0);
  const bodyPitch = num(cfg.bodyPitch, 0);
  const waistPitch = num(cfg.waistPitch, 0);
  const headYaw = num(cfg.headYaw, 0);
  const headPitch = num(cfg.headPitch, 0);
  const armLPitch = num(cfg.armLPitch, -0.1);
  const armRPitch = num(cfg.armRPitch, -0.15);
  const legLPitch = num(cfg.legLPitch, 0);
  const legRPitch = num(cfg.legRPitch, 0);
  // Arm abduction (+ = out to the side) and head tilt from the acting layer.
  const armLRoll = num(cfg.armLRoll, 0);
  const armRRoll = num(cfg.armRRoll, 0);
  const headRoll = num(cfg.headRoll, 0);
  const theme = num(cfg.theme, "theo");
  const customPalette = num(cfg.customPalette, null);
  const noAccessories = num(cfg.noAccessories, false);
  const pal = cfg.__pal || resolveAvatarPalette(theme, customPalette, noAccessories);
  const details = pal.details || [];
  const handPropL = num(cfg.handPropL, null);
  const handPropR = num(cfg.handPropR, null);
  const hasMug = num(cfg.hasMug, false);
  const detachRightArm = num(cfg.detachRightArm, false);
  const backProp = noAccessories ? null : num(cfg.backProp, null);
  return {
    px: pos.x,
    py: pos.y,
    pz: pos.z,
    roll,
    rc: Math.cos(-roll),
    rs: Math.sin(-roll),
    yc: Math.cos(-yaw),
    ys: Math.sin(-yaw),
    bodyPitch,
    bc: Math.cos(-bodyPitch),
    bs: Math.sin(-bodyPitch),
    wc: Math.cos(-waistPitch),
    ws: Math.sin(-waistPitch),
    hpc: Math.cos(-headPitch),
    hps: Math.sin(-headPitch),
    hyc: Math.cos(-headYaw),
    hys: Math.sin(-headYaw),
    armC: [Math.cos(armLPitch), Math.cos(armRPitch)],
    armS: [Math.sin(armLPitch), Math.sin(armRPitch)],
    legC: [Math.cos(legLPitch), Math.cos(legRPitch)],
    legS: [Math.sin(legLPitch), Math.sin(legRPitch)],
    armRoll: armLRoll !== 0 || armRRoll !== 0,
    armRc: [Math.cos(armLRoll), Math.cos(armRRoll)],
    armRs: [Math.sin(-armLRoll), Math.sin(armRRoll)],
    headRoll,
    hrc: Math.cos(headRoll),
    hrs: Math.sin(headRoll),
    // Half width of the avatar bound: arms raised to the side reach further out.
    bndX: Math.max(0.82, 0.7 + 0.72 * Math.max(Math.abs(Math.sin(armLRoll)), Math.abs(Math.sin(armRRoll)))),
    wideReach: detachRightArm || handPropL === "sword" || handPropR === "sword" || Boolean(cfg.__attach),
    boundR: cfg.__attach ? Math.max(2.35, 1.35 + cfg.__attach.reach) : 2.35,
    att: cfg.__attach || null,
    detachRightArm,
    pal,
    triangle: details.includes("triangle"),
    starGold: details.includes("star_gold"),
    heart: details.includes("heart"),
    moon: details.includes("moon"),
    hood: details.includes("hood"),
    kangaroo: details.includes("kangaroo"),
    speedCoil: details.includes("speed_coil"),
    backProp,
    expression: canonicalFace(num(cfg.expression, "smile")),
    faceMod: { gazeX: num(cfg.gazeX, 0), gazeY: num(cfg.gazeY, 0), brows: num(cfg.brows, ""), blink: num(cfg.blink, 0), mouth: num(cfg.mouth, 0), features: pal.features || null, featureColor: pal.hairColor || null },
    propL: handPropL,
    propR: handPropR || (hasMug ? "mug" : null),
    bevel: 0.026,
    // R15: split UpperTorso / LowerTorso and hinged elbows / knees (same pitch sign as the limbs).
    r15: String(num(cfg.rig, "r6")).toLowerCase() === "r15",
    elbC: [Math.cos(num(cfg.elbowLPitch, 0)), Math.cos(num(cfg.elbowRPitch, 0))],
    elbS: [Math.sin(num(cfg.elbowLPitch, 0)), Math.sin(num(cfg.elbowRPitch, 0))],
    kneeC: [Math.cos(num(cfg.kneeLPitch, 0)), Math.cos(num(cfg.kneeRPitch, 0))],
    kneeS: [Math.sin(num(cfg.kneeLPitch, 0)), Math.sin(num(cfg.kneeRPitch, 0))]
  };
}

function evalAvatarFast(pWorld, rig) {
  let x = pWorld.x - rig.px;
  let y = pWorld.y - rig.py;
  let z = pWorld.z - rig.pz;
  if (rig.roll !== 0) {
    const y0 = y + 0.82;
    const x1 = rig.rc * x - rig.rs * y0;
    const y1 = rig.rs * x + rig.rc * y0;
    x = x1;
    y = y1 + -0.82;
  }
  {
    const x1 = rig.yc * x + rig.ys * z;
    const z1 = -rig.ys * x + rig.yc * z;
    x = x1;
    z = z1;
  }
  if (rig.bodyPitch !== 0) {
    const y0 = y + 0.78;
    const y1 = rig.bc * y0 - rig.bs * z;
    const z1 = rig.bs * y0 + rig.bc * z;
    y = y1 + -0.78;
    z = z1;
  }

  let dBound;
  if (rig.wideReach) {
    dBound = Math.sqrt(x * x + y * y + z * z) - rig.boundR;
  } else {
    const bx = Math.abs(x) - rig.bndX;
    const by = Math.abs(y - 0.22) - 1.22;
    const bz = Math.abs(z) - 1.18;
    dBound = hyp3(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0);
  }
  if (dBound > 0.22) {
    AVATAR_MISS.d = dBound;
    return AVATAR_MISS;
  }

  const pal = rig.pal;
  const bevel = rig.bevel;
  const hit = new SceneHit();

  // Waist pivot -> upper body
  const wy0 = y + 0.16;
  const ux = x;
  const uy = rig.wc * wy0 - rig.ws * z + -0.16;
  const uz = rig.ws * wy0 + rig.wc * z;

  // 1. Torso (2 x 2 x 1 studs) with the classic shirt painted flush on its faces
  const tx = ux;
  const ty = uy - 0.18;
  const tz = uz;
  const dTorso = rig.r15
    ? Math.min(sdBox3(tx, ty - 0.095, tz, 0.34, 0.242, 0.17, bevel), sdBox3(tx, ty + 0.245, tz, 0.336, 0.092, 0.168, bevel))
    : sdBox3(tx, ty, tz, 0.34, 0.34, 0.17, bevel);
  if (dTorso < hit.d) hit.add(dTorso, dTorso < 0.015 ? evalTorsoClothing({ x: tx, y: ty, z: tz }, pal) : pal.top, 0.42, 2);

  // Low-profile rear hood collar behind the neck (drawstrings and pocket are painted, not bricks)
  if (rig.hood) hit.add(sdBox3(ux, uy - 0.515, uz + 0.125, 0.21, 0.042, 0.075, 0.018), pal.trim, 0.45, 2);

  const att = rig.att;
  if (att && att.torso.length) for (const a of att.torso) evalInstance(hit, tx, ty, tz, a);

  const backProp = rig.backProp;
  if (backProp === "backpack_purple" || backProp === "backpack_cyan") {
    const isCyan = backProp === "backpack_cyan";
    const bx = ux;
    const by = uy - 0.18;
    const bz = uz + 0.26;
    hit.add(sdBox3(bx, by, bz, 0.23, 0.25, 0.11, 0.035), isCyan ? COL_BAG_CYAN : COL_BAG_PURPLE, 0.32, 3);
    hit.add(sdBox3(bx, by + 0.07, bz + 0.095, 0.16, 0.11, 0.045, 0.022), isCyan ? COL_POCKET_CYAN : COL_POCKET_PURPLE, 0.28, 3);
    hit.add(sdBox3(bx, by - 0.26, bz, 0.07, 0.03, 0.025, 0.01), COL_ZIP, 0.2, 3);
  } else if (backProp === "jetpack") {
    const jy = uy - 0.2;
    const jz = uz + 0.25;
    hit.add(Math.min(sdCyl3(ux + 0.12, jy, jz, 0.085, 0.02, 0.22), sdCyl3(ux - 0.12, jy, jz, 0.085, 0.02, 0.22)), COL_JET, 0.22, 3);
    hit.add(Math.min(sdCyl3(ux + 0.12, jy + 0.22, jz, 0.055, 0.01, 0.03), sdCyl3(ux - 0.12, jy + 0.22, jz, 0.055, 0.01, 0.03)), COL_FLAME, 0.08, 3);
  }

  if (pal.back) addBackItem(hit, ux, uy, uz, pal, SDF_KIT);

  // 2. Hidden neck socket: the head sits flush on the torso like the R6 Neck joint (no Lego peg)
  hit.add(sdCyl3(ux, uy - 0.522, uz, 0.105, 0.012, 0.026), pal.skin, 0.3, 4);

  // 3. Head: Roblox head mesh (1.25 studs), centre 1.5 studs above the torso centre (pitch, yaw, tilt)
  const h0y = uy - AVATAR_HEAD_Y;
  const h1y = rig.hpc * h0y - rig.hps * uz;
  const h1z = rig.hps * h0y + rig.hpc * uz;
  let hx = rig.hyc * ux + rig.hys * h1z;
  let hy = h1y;
  const hz = -rig.hys * ux + rig.hyc * h1z;
  if (rig.headRoll !== 0) {
    // Head tilt about a point just above the neck.
    const hy0 = hy + 0.18;
    const nx = rig.hrc * hx + rig.hrs * hy0;
    hy = -rig.hrs * hx + rig.hrc * hy0 - 0.18;
    hx = nx;
  }
  const dHead = sdCyl3(hx, hy, hz, HEAD_RA, HEAD_RB, HEAD_H);
  if (dHead < hit.d) {
    let hCol = pal.skin;
    // Planar face decal on the front quadrant of the head mesh (|azimuth| <= 45 deg).
    if (dHead < 0.015 && hz > 0.02 && Math.abs(hx) <= hz * 1.05) hCol = evalFaceDecal(hx / HEAD_RA, hy / HEAD_RA, hCol, rig.expression, rig.faceMod);
    hit.add(dHead, hCol, 0.28, 4);
  }

  if (pal.hairColor || pal.hat) {
    const pHeadLocal = { x: hx, y: hy, z: hz };
    if (pal.hairColor) {
      const hair = evalHairSDF(pHeadLocal, pal.hairStyle, pal.hairColor, "none");
      hit.add(hair.d, hair.color, 0.34, 5);
      if (pal.hairStyle === "pigtails") {
        // Hair ties: short cylinders lying along x
        const dTieL = sdCyl3(hy - 0.115, hx + 0.245, hz + 0.02, 0.046, 0.008, 0.018);
        const dTieR = sdCyl3(hy - 0.115, hx - 0.245, hz + 0.02, 0.046, 0.008, 0.018);
        hit.add(Math.min(dTieL, dTieR), COL_TIE, 0.22, 5);
      }
    }
    if (pal.hat) addAvatarHat(hit, pHeadLocal, pal.hat, pal.hatColor);
  }
  if (att && att.head.length) for (const a of att.head) evalInstance(hit, hx, hy, hz, a);

  // 5. Arms
  for (let si = 0; si < 2; si++) {
    const side = si === 0 ? -1 : 1;
    if (side === 1 && rig.detachRightArm) continue;
    const c = rig.armC[si];
    const s = rig.armS[si];
    const sx0 = ux - side * 0.51;
    const sy0 = uy - 0.38;
    let ax = sx0;
    let ay = c * sy0 - s * uz;
    const az = s * sy0 + c * uz;
    if (rig.armRoll) {
      // Abduction about the shoulder's front axis (after the pitch): arms out / in.
      const rc = rig.armRc[si];
      const rs = rig.armRs[si];
      const nx = rc * ax + rs * ay;
      ay = -rs * ax + rc * ay;
      ax = nx;
    }
    const amy = ay + 0.2;
    if (rig.r15) {
      // UpperArm + LowerArm/Hand hinged at the elbow (arm centre).
      const dUp = sdBox3(ax, amy - 0.172, az, 0.165, 0.166, 0.165, bevel * 0.85);
      if (dUp < hit.d) hit.add(dUp, dUp < 0.015 ? evalArmClothing({ x: ax, y: amy, z: az }, pal) : pal.top, 0.42, 6);
      const ec = rig.elbC[si], es = rig.elbS[si];
      const ey = ec * amy - es * az, ez = es * amy + ec * az;
      const dLo = sdBox3(ax, ey + 0.172, ez, 0.163, 0.166, 0.163, bevel * 0.85);
      if (dLo < hit.d) hit.add(dLo, dLo < 0.015 ? evalArmClothing({ x: ax, y: ey, z: ez }, pal) : pal.skin, ey < -0.205 ? 0.32 : 0.42, 7);
    } else {
      const dArm = sdBox3(ax, amy, az, 0.166, 0.34, 0.166, bevel * 0.85);
      if (dArm < hit.d) hit.add(dArm, dArm < 0.015 ? evalArmClothing({ x: ax, y: amy, z: az }, pal) : pal.top, amy < -0.205 ? 0.32 : 0.42, 6);
    }
    if (side === 1 && rig.speedCoil) {
      for (const cy of SPEED_COIL_YS) {
        const cyy = ay - cy;
        const dCoil = Math.max(sdCyl3(ax, cyy, az, 0.195, 0.018, 0.026), -sdCyl3(ax, cyy, az, 0.155, 0.01, 0.05));
        hit.add(dCoil, COL_COIL, 0.08, 8);
      }
    }
    const prop = si === 0 ? rig.propL : rig.propR;
    if (prop) evalHandPropSDF(hit, { x: ax, y: ay, z: az }, prop);
    if (att) {
      const held = si === 0 ? att.hand_l : att.hand_r;
      for (const a of held) {
        if (a.upright) {
          // Undo the arm pitch around the grip so a held cup / phone / sign stays upright.
          const dy = ay - a.ty;
          const dz = az - a.tz;
          evalInstance(hit, ax, a.ty + c * dy + s * dz, a.tz - s * dy + c * dz, a);
        } else {
          evalInstance(hit, ax, ay, az, a);
        }
      }
    }
  }

  // 6. Legs
  for (let si = 0; si < 2; si++) {
    const side = si === 0 ? -1 : 1;
    const c = rig.legC[si];
    const s = rig.legS[si];
    const hx0 = x - side * 0.172;
    const hy0 = y + 0.16;
    const lx = hx0;
    const ly = c * hy0 - s * z;
    const lz = s * hy0 + c * z;
    const lyc = ly + 0.34;
    if (rig.r15) {
      // UpperLeg + LowerLeg/Foot hinged at the knee (leg centre).
      const dUp = sdBox3(lx, lyc - 0.172, lz, 0.166, 0.166, 0.166, bevel * 0.85);
      if (dUp < hit.d) hit.add(dUp, dUp < 0.015 ? evalLegClothing({ x: lx, y: lyc, z: lz }, pal) : pal.pants, 0.45, 9);
      const kc = rig.kneeC[si], ks = rig.kneeS[si];
      const ky = kc * lyc - ks * lz, kz = ks * lyc + kc * lz;
      const dLo = sdBox3(lx, ky + 0.172, kz, 0.165, 0.166, 0.165, bevel * 0.85);
      if (dLo < hit.d) hit.add(dLo, dLo < 0.015 ? evalLegClothing({ x: lx, y: ky, z: kz }, pal) : pal.pants, 0.45, 9);
    } else {
      const dLeg = sdBox3(lx, lyc, lz, 0.167, 0.34, 0.167, bevel * 0.85);
      if (dLeg < hit.d) hit.add(dLeg, dLeg < 0.015 ? evalLegClothing({ x: lx, y: lyc, z: lz }, pal) : pal.pants, 0.45, 9);
    }
  }
  return hit;
}
const SPEED_COIL_YS = [-0.08, -0.2, -0.32];

// Hats sit on the Roblox head mesh (domes reuse its barrel shape, cut flat above the brow line).
const HAT_RED = [220, 38, 38];
const HAT_YELLOW = [246, 198, 36];
const HAT_YELLOW_RIM = [226, 168, 22];
const HAT_GOLD = [250, 204, 21];
const HAT_WHITE = [254, 254, 254];
const HAT_NAVY = [28, 54, 126];
const HAT_NAVY_BRIM = [15, 23, 42];
const SDF_KIT = { v3, sub3, rotX, rotY, rotZ, sdRoundBox, sdRoundedCylinder, sdSphere, sdTaperedCapsule, sdRobloxHead };

function addAvatarHat(hit, pHeadLocal, hat, hatColor = null) {
  const p = pHeadLocal;
  if (EXTRA_HAT_SET.has(hat)) {
    addExtraHat(hit, p, hat, hatColor, SDF_KIT);
    return;
  }
  if (hat === "cap") {
    const c = hatColor || HAT_RED;
    const dDome = Math.max(sdRobloxHead(sub3(p, v3(0, 0.150, -0.005)), 0.236, 0.082, 0.105, 0.008), -(p.y - 0.122));
    const dBrim = sdRoundBox(rotX(sub3(p, v3(0, 0.128, 0.215)), 0.10), v3(0.186, 0.014, 0.125), 0.008);
    hit.add(dDome, c, 0.3, 5);
    hit.add(Math.min(dBrim, sdSphere(sub3(p, v3(0, 0.260, -0.005)), 0.018)), scaleRGB(c, 0.78), 0.26, 5);
  } else if (hat === "beanie") {
    const c = hatColor || [52, 60, 76];
    const dDome = Math.max(sdRobloxHead(sub3(p, v3(0, 0.165, -0.01)), 0.236, 0.09, 0.12, 0.01), -(p.y - 0.11));
    const dCuff = sdRoundedCylinder(sub3(p, v3(0, 0.13, -0.01)), 0.238, 0.014, 0.032);
    hit.add(dDome, c, 0.62, 5);
    hit.add(dCuff, scaleRGB(c, 0.8), 0.62, 5);
    hit.add(sdSphere(sub3(p, v3(0, 0.31, -0.01)), 0.05), blendRGB(c, [255, 255, 255], 0.55), 0.7, 5);
  } else if (hat === "tophat") {
    const c = hatColor || [30, 32, 38];
    const dBrim = sdRoundedCylinder(sub3(p, v3(0, 0.205, 0)), 0.29, 0.01, 0.012);
    const dCrown = sdRoundedCylinder(sub3(p, v3(0, 0.335, 0)), 0.175, 0.012, 0.13);
    hit.add(Math.min(dBrim, dCrown), c, 0.24, 5);
    hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.245, 0)), 0.179, 0.006, 0.03), [196, 40, 50], 0.3, 5);
  } else if (hat === "headphones") {
    const c = hatColor || [244, 246, 250];
    const dBand = Math.max(Math.abs(hyp2(p.x, p.y - 0.02) - 0.262) - 0.018, Math.abs(p.z) - 0.035, -p.y + 0.02);
    const dCups = Math.min(sdRoundBox(sub3(p, v3(-0.245, 0.0, 0.0)), v3(0.04, 0.085, 0.075), 0.03), sdRoundBox(sub3(p, v3(0.245, 0.0, 0.0)), v3(0.04, 0.085, 0.075), 0.03));
    hit.add(dBand, c, 0.22, 5);
    hit.add(dCups, scaleRGB(c, 0.86), 0.22, 5);
  } else if (hat === "bow") {
    const c = hatColor || [240, 96, 150];
    const q = sub3(p, v3(0.12, 0.245, 0.06));
    const dWings = Math.min(sdRoundBox(rotZ(sub3(q, v3(-0.065, 0, 0)), 0.35), v3(0.06, 0.04, 0.03), 0.02), sdRoundBox(rotZ(sub3(q, v3(0.065, 0, 0)), -0.35), v3(0.06, 0.04, 0.03), 0.02));
    hit.add(Math.min(dWings, sdSphere(q, 0.035)), c, 0.25, 5);
  } else if (hat === "cap_red") {
    const dDome = Math.max(sdRobloxHead(sub3(p, v3(0, 0.150, -0.005)), 0.236, 0.082, 0.105, 0.008), -(p.y - 0.122));
    const dBrim = sdRoundBox(rotX(sub3(p, v3(0, 0.128, 0.215)), 0.10), v3(0.186, 0.014, 0.125), 0.008);
    const dBtn = sdSphere(sub3(p, v3(0, 0.260, -0.005)), 0.018);
    hit.add(Math.min(dDome, dBrim, dBtn), HAT_RED, 0.28, 5);
  } else if (hat === "hardhat_yellow") {
    const dDome = Math.max(sdRobloxHead(sub3(p, v3(0, 0.156, 0)), 0.234, 0.084, 0.106, 0.008), -(p.y - 0.120));
    const dRidge = sdRoundBox(sub3(p, v3(0, 0.262, 0)), v3(0.030, 0.022, 0.195), 0.008);
    const dBrim = sdRoundedCylinder(sub3(p, v3(0, 0.128, 0.024)), 0.254, 0.012, 0.016);
    hit.add(dDome, HAT_YELLOW, 0.20, 5);
    hit.add(Math.min(dRidge, dBrim), HAT_YELLOW_RIM, 0.18, 5);
  } else if (hat === "crown") {
    const dBase = Math.max(
      sdRoundedCylinder(sub3(p, v3(0, 0.245, 0.005)), 0.150, 0.010, 0.030),
      -sdRoundedCylinder(sub3(p, v3(0, 0.255, 0.005)), 0.120, 0.006, 0.048)
    );
    let dSpikes = dBase;
    for (let k = 0; k < 5; k++) {
      const a = (k * Math.PI * 2) / 5 + Math.PI / 2;
      const bx = Math.cos(a) * 0.134;
      const bz = Math.sin(a) * 0.134 + 0.005;
      dSpikes = Math.min(dSpikes, sdTaperedCapsule(p, v3(bx, 0.250, bz), v3(bx * 1.05, 0.330, bz * 1.05), 0.028, 0.006));
    }
    hit.add(dSpikes, HAT_GOLD, 0.14, 5);
  } else if (hat === "toque_white") {
    const dBand = sdRoundedCylinder(sub3(p, v3(0, 0.185, 0)), 0.228, 0.014, 0.056);
    const dPuff = sdRobloxHead(sub3(p, v3(0, 0.295, 0)), 0.260, 0.085, 0.105, 0.016);
    hit.add(Math.min(dBand, dPuff), HAT_WHITE, 0.26, 5);
  } else if (hat === "cap_navy") {
    const dDome = Math.max(sdRobloxHead(sub3(p, v3(0, 0.150, -0.005)), 0.238, 0.078, 0.104, 0.008), -(p.y - 0.122));
    const dBrim = sdRoundBox(rotX(sub3(p, v3(0, 0.128, 0.215)), 0.12), v3(0.186, 0.014, 0.125), 0.008);
    const dBadge = sdRoundBox(sub3(p, v3(0, 0.184, 0.236)), v3(0.026, 0.028, 0.010), 0.006);
    hit.add(dDome, HAT_NAVY, 0.30, 5);
    hit.add(dBrim, HAT_NAVY_BRIM, 0.20, 5);
    hit.add(dBadge, HAT_GOLD, 0.14, 5);
  }
}
/**
 * Evaluate one avatar. Configs built by the declarative builder carry a precomputed __rig
 * (allocation-free fast path); anything else (drift demos, legacy one-off configs) takes the
 * original path.
 */
export function evalAvatarSDF(pWorld, cfg = {}) {
  const rig = cfg.__rig;
  if (rig) return evalAvatarFast(pWorld, rig);
  return evalAvatarSDFLegacy(pWorld, cfg);
}

function evalAvatarSDFLegacy(pWorld, cfg = {}) {
  const {
    pos = v3(0, 0, 0),
    yaw = 0,
    roll = 0,
    bodyPitch = 0,
    waistPitch = 0,
    headYaw = 0,
    headPitch = 0,
    armLPitch = -0.1,
    armRPitch = -0.15,
    legLPitch = 0,
    legRPitch = 0,
    expression = "smile",
    gazeX = 0,
    gazeY = 0,
    brows = "",
    theme = "theo",
    customPalette = null,
    noAccessories = false,
    driftMode = "none",
    hasMug = false,
    handPropL = null,
    handPropR = null,
    backProp = null,
    detachRightArm = false,
    blink = 0,
    mouth = 0
  } = cfg;

  let p = sub3(pWorld, pos);
  if (roll !== 0) {
    p = add3(rotZ(sub3(p, v3(0, -0.82, 0)), -roll), v3(0, -0.82, 0));
  }
  p = rotY(p, -yaw);
  if (bodyPitch !== 0) {
    p = add3(rotX(sub3(p, v3(0, -0.78, 0)), -bodyPitch), v3(0, -0.78, 0));
  }

  // Conservative bound: a local-space box that encloses every pose (arms raised overhead,
  // legs pitched for sitting, hand props held forward, hats). Long reach cases fall back
  // to the original sphere. Returning the bound distance early is what keeps the
  // ray-marcher affordable at video frame rates.
  const wideReach = detachRightArm || driftMode !== "none" || handPropL === "sword" || handPropR === "sword";
  let dBound;
  if (wideReach) {
    dBound = len3(p) - 2.35;
  } else {
    const bx = Math.abs(p.x) - 0.82;
    const by = Math.abs(p.y - 0.22) - 1.22;
    const bz = Math.abs(p.z) - 1.18;
    dBound = hyp3(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0);
  }
  if (dBound > 0.22) {
    AVATAR_MISS.d = dBound;
    return AVATAR_MISS;
  }

  const pal = cfg.__pal || resolveAvatarPalette(theme, customPalette, noAccessories);
  const effectiveBackProp = noAccessories ? null : backProp;

  const hit = new SceneHit();
  const bevel = driftMode === "minecraft-voxel" ? 0.002 : 0.026;

  const pWaist = rotX(sub3(p, v3(0, -0.16, 0)), -waistPitch);
  const pUpper = add3(pWaist, v3(0, -0.16, 0));

  // 1. Torso (2.0 x 2.0 x 1.0 studs) with the classic shirt painted flush on its faces
  const pTorso = sub3(pUpper, v3(0, 0.18, 0));
  const dTorso = sdRoundBox(pTorso, v3(0.34, 0.34, 0.17), bevel);
  if (dTorso < hit.d) hit.add(dTorso, dTorso < 0.015 ? evalTorsoClothing(pTorso, pal) : pal.top, 0.42, 2);

  if (pal.details.includes("hood")) {
    hit.add(sdRoundBox(sub3(pUpper, v3(0, 0.515, -0.125)), v3(0.21, 0.042, 0.075), 0.018), pal.trim, 0.45, 2);
  }

  if (effectiveBackProp === "backpack_purple" || effectiveBackProp === "backpack_cyan") {
    const isCyan = effectiveBackProp === "backpack_cyan";
    const pBag = sub3(pUpper, v3(0, 0.18, -0.26));
    hit.add(sdRoundBox(pBag, v3(0.23, 0.25, 0.11), 0.035), isCyan ? [14, 165, 233] : [168, 85, 247], 0.32, 3);
    hit.add(sdRoundBox(sub3(pBag, v3(0, -0.07, -0.095)), v3(0.16, 0.11, 0.045), 0.022), isCyan ? [56, 189, 248] : [192, 132, 252], 0.28, 3);
    hit.add(sdRoundBox(sub3(pBag, v3(0, 0.26, 0)), v3(0.07, 0.03, 0.025), 0.01), [250, 204, 21], 0.2, 3);
  } else if (effectiveBackProp === "jetpack") {
    const pjL = sub3(pUpper, v3(-0.12, 0.20, -0.25));
    const pjR = sub3(pUpper, v3(0.12, 0.20, -0.25));
    hit.add(Math.min(sdRoundedCylinder(pjL, 0.085, 0.02, 0.22), sdRoundedCylinder(pjR, 0.085, 0.02, 0.22)), [241, 245, 249], 0.22, 3);
    hit.add(Math.min(sdRoundedCylinder(sub3(pjL, v3(0, -0.22, 0)), 0.055, 0.01, 0.03), sdRoundedCylinder(sub3(pjR, v3(0, -0.22, 0)), 0.055, 0.01, 0.03)), [251, 146, 60], 0.08, 3);
  }

  if (pal.back) addBackItem(hit, pUpper.x, pUpper.y, pUpper.z, pal, SDF_KIT);

  // 2. Hidden neck socket (head sits flush on the torso)
  hit.add(sdRoundedCylinder(sub3(pUpper, v3(0, 0.522, 0)), 0.105, 0.012, 0.026), pal.skin, 0.3, 4);

  // 3. Head (Roblox head mesh)
  const pHeadLocal = rotY(rotX(sub3(pUpper, v3(0, AVATAR_HEAD_Y, 0)), -headPitch), -headYaw);
  const dHead =
    driftMode === "minecraft-voxel"
      ? sdRoundBox(pHeadLocal, v3(0.22, 0.22, 0.22), 0.002)
      : sdRoundedCylinder(pHeadLocal, HEAD_RA, HEAD_RB, HEAD_H);

  if (dHead < hit.d) {
    let hCol = pal.skin;
    if (driftMode === "minecraft-voxel") {
      const vx = Math.floor((pHeadLocal.x + 2) * 10);
      const vy = Math.floor((pHeadLocal.y + 2) * 10);
      const vz = Math.floor((pHeadLocal.z + 2) * 10);
      if ((vx + vy + vz) % 2 === 0) {
        hCol = [hCol[0] - 32, hCol[1] - 32, hCol[2] - 24];
      }
    }
    if (dHead < 0.015 && pHeadLocal.z > 0.02 && Math.abs(pHeadLocal.x) <= pHeadLocal.z * 1.05) {
      hCol = evalFaceDecal(pHeadLocal.x / HEAD_RA, pHeadLocal.y / HEAD_RA, hCol, expression, { gazeX, gazeY, brows, blink, mouth, features: pal.features || null, featureColor: pal.hairColor || null });
    }
    hit.add(dHead, hCol, 0.28, 4);
  }

  if (driftMode === "human-fingers") {
    hit.add(sdRoundBox(sub3(pHeadLocal, v3(0, 0.0, 0.24)), v3(0.038, 0.058, 0.075), 0.02), [235, 165, 130], 0.35, 4);
  }
  if (driftMode === "lego-studs") {
    const dStud = sdRoundedCylinder(sub3(pHeadLocal, v3(0, 0.245, 0)), 0.115, 0.012, 0.065);
    const dShL = sdRoundedCylinder(sub3(pUpper, v3(-0.51, 0.56, 0)), 0.075, 0.01, 0.05);
    const dShR = sdRoundedCylinder(sub3(pUpper, v3(0.51, 0.56, 0)), 0.075, 0.01, 0.05);
    hit.add(Math.min(dStud, dShL, dShR), [250, 204, 21], 0.18, 4);
  }

  if (driftMode === "none") {
    if (pal.hairColor) {
      const hair = evalHairSDF(pHeadLocal, pal.hairStyle, pal.hairColor, driftMode);
      hit.add(hair.d, hair.color, 0.34, 5);
      if (pal.hairStyle === "pigtails") {
        const dTieL = sdRoundedCylinder(rotZ(sub3(pHeadLocal, v3(-0.245, 0.115, -0.02)), Math.PI / 2), 0.046, 0.008, 0.018);
        const dTieR = sdRoundedCylinder(rotZ(sub3(pHeadLocal, v3(0.245, 0.115, -0.02)), Math.PI / 2), 0.046, 0.008, 0.018);
        hit.add(Math.min(dTieL, dTieR), [244, 114, 182], 0.22, 5);
      }
    }
    if (pal.hat) addAvatarHat(hit, pHeadLocal, pal.hat, pal.hatColor);
  }

  // 5. Left & Right Arms (flush 1x2x1 blocks with the sleeve painted on)
  for (const side of [-1, 1]) {
    if (side === 1 && detachRightArm) continue;
    const pitch = side < 0 ? armLPitch : armRPitch;
    const pShoulder = sub3(pUpper, v3(side * 0.51, 0.38, 0));
    const pArmLocal = rotX(pShoulder, pitch);
    const pArm = sub3(pArmLocal, v3(0, -0.20, 0));
    const dArm = sdRoundBox(pArm, v3(0.166, 0.34, 0.166), bevel * 0.85);
    if (dArm < hit.d) hit.add(dArm, dArm < 0.015 ? evalArmClothing(pArm, pal) : pal.top, pArm.y < -0.205 ? 0.32 : 0.42, 6);

    if (pal.details.includes("speed_coil") && side === 1 && driftMode === "none") {
      for (const cy of [-0.08, -0.20, -0.32]) {
        const pCoil = sub3(pArmLocal, v3(0, cy, 0));
        const dCoil = Math.max(
          sdRoundedCylinder(pCoil, 0.195, 0.018, 0.026),
          -sdRoundedCylinder(pCoil, 0.155, 0.01, 0.05)
        );
        hit.add(dCoil, [255, 45, 65], 0.08, 8);
      }
    }

    const pHandEnd = sub3(pArmLocal, v3(0, -0.56, 0));
    if (driftMode === "human-fingers") {
      let dFingers = sdRoundBox(pHandEnd, v3(0.10, 0.06, 0.055), 0.015);
      for (let f = -2; f <= 2; f++) {
        const pf = sub3(pHandEnd, v3(f * 0.04, -0.11, 0));
        dFingers = Math.min(dFingers, sdRoundBox(pf, v3(0.014, 0.07, 0.015), 0.007));
      }
      hit.add(dFingers, [235, 165, 130], 0.35, 7);
    } else if (driftMode === "lego-studs") {
      hit.add(sdLegoCClaw(sub3(pArmLocal, v3(0, -0.60, 0)), 0.85), [250, 204, 21], 0.18, 7);
    }

    if (driftMode === "none") {
      const activeProp = side < 0 ? handPropL : handPropR || (hasMug ? "mug" : null);
      evalHandPropSDF(hit, pArmLocal, activeProp);
    }
  }

  // 6. Left & Right Legs (classic pants with flush painted sneakers)
  for (const side of [-1, 1]) {
    const pitch = side < 0 ? legLPitch : legRPitch;
    const pHip = sub3(p, v3(side * 0.172, -0.16, 0));
    const pLegLocal = rotX(pHip, pitch);
    const pLeg = sub3(pLegLocal, v3(0, -0.34, 0));
    const dLeg = sdRoundBox(pLeg, v3(0.167, 0.34, 0.167), bevel * 0.85);
    if (dLeg < hit.d) hit.add(dLeg, dLeg < 0.015 ? evalLegClothing(pLeg, pal) : pal.pants, 0.45, 9);
  }

  return hit;
}

// ---------- Smooth Architectural Floor Shaders (Zero Circular Lego Floor Studs!) ----------
function evalFloorSurface(fp, floorStyle, col1, col2, phase = 0.5) {
  if (floorStyle === "sidewalk") return worldSidewalk(fp.x, fp.z, col1, col2);
  if (floorStyle === "wood_planks") {
    const plankW = 0.26;
    const row = Math.floor(fp.z / plankW);
    const fz = fp.z / plankW - row;
    const stagger = (row & 1) * 0.52;
    const colIdx = Math.floor((fp.x + stagger) / 1.05);
    const fx = (fp.x + stagger) / 1.05 - colIdx;
    const isSeam = fz < 0.045 || fz > 0.955 || fx < 0.022 || fx > 0.978;
    const grain = Math.sin(fp.x * 16 + row * 2.7) * 5;
    const base = (row + colIdx) & 1 ? col1 : col2;
    const mul = isSeam ? 0.76 : 1.0;
    return [clamp((base[0] + grain) * mul, 0, 255), clamp((base[1] + grain * 0.8) * mul, 0, 255), clamp((base[2] + grain * 0.5) * mul, 0, 255)];
  }
  if (floorStyle === "checker_tile") {
    const sz = 0.42;
    const gx = Math.floor(fp.x / sz);
    const gz = Math.floor(fp.z / sz);
    const fx = fp.x / sz - gx;
    const fz = fp.z / sz - gz;
    const isGrout = fx < 0.035 || fx > 0.965 || fz < 0.035 || fz > 0.965;
    const base = (gx + gz) & 1 ? col1 : col2;
    return isGrout ? [base[0] * 0.84, base[1] * 0.84, base[2] * 0.84] : base;
  }
  if (floorStyle === "asphalt_street") {
    if (fp.z < -0.58) {
      const isCurb = fp.z > -0.68;
      if (isCurb) return [203, 213, 225];
      const seam = Math.abs((fp.x / 0.65) - Math.round(fp.x / 0.65)) < 0.025;
      return seam ? [168, 178, 192] : [214, 222, 232];
    }
    if (Math.abs(fp.z - 0.16) < 0.042 && Math.abs(((fp.x + phase * 0.4) % 0.68 + 0.68) % 0.68 - 0.34) < 0.19) {
      return [250, 204, 21];
    }
    if (Math.abs(fp.z + 0.52) < 0.028) return [241, 245, 249];
    const noise = Math.sin(fp.x * 23) * Math.cos(fp.z * 23) * 3;
    return [col1[0] + noise, col1[1] + noise, col1[2] + noise];
  }
  if (floorStyle === "plain_carpet") {
    // Wall-to-wall carpet in the set's own colours: a soft woven fleck, no runner border.
    const pat = Math.abs(Math.sin(fp.x * 9) * Math.sin(fp.z * 9)) > 0.55;
    return pat ? col1 : col2;
  }
  if (floorStyle === "hotel_carpet") {
    const ax = Math.abs(fp.x);
    if (ax > 0.82) {
      const seam = Math.abs((fp.x / 0.22) - Math.round(fp.x / 0.22)) < 0.05;
      return seam ? [68, 36, 18] : [96, 52, 26];
    }
    if (ax > 0.73) return [234, 179, 8];
    const pat = Math.abs(Math.sin(fp.x * 9) * Math.sin(fp.z * 9)) > 0.55;
    return pat ? [153, 27, 27] : [127, 29, 29];
  }
  if (floorStyle === "molten_lava") {
    const w = Math.sin(fp.x * 3.8 + phase * 6.28) + Math.cos(fp.z * 3.4 - phase * 6.28);
    if (w > 0.65) return [254, 240, 138];
    if (w > -0.25) return [249, 115, 22];
    return [220, 38, 38];
  }
  if (floorStyle === "grass_lawn") {
    const patch = Math.sin(fp.x * 2.6) * Math.cos(fp.z * 2.4) > 0;
    return patch ? col1 : col2;
  }
  if (floorStyle === "runway_gloss") {
    const ax = Math.abs(fp.x);
    if (ax > 0.88 && ax < 0.98) return [244, 114, 182];
    if (ax >= 0.98) return [30, 27, 75];
    const panel = Math.floor(fp.z / 0.65) & 1;
    return panel ? col1 : col2;
  }
  if (floorStyle === "sand_court") {
    if (fp.z > 0.44 && fp.z < 0.64) {
      const cx = Math.floor(fp.x / 0.16);
      const cz = Math.floor((fp.z - 0.44) / 0.10);
      return (cx + cz) & 1 ? [248, 250, 252] : [225, 29, 72];
    }
    if (Math.abs(Math.abs(fp.x) - 1.15) < 0.03) return [254, 249, 195];
    const ripple = Math.sin(fp.x * 5 + fp.z * 7) * 4;
    return [col1[0] + ripple, col1[1] + ripple, col1[2] + ripple];
  }
  const cellSize = floorStyle === "plaza_pavers" ? 0.48 : 0.34;
  const gx = Math.floor(fp.x / cellSize);
  const gz = Math.floor(fp.z / cellSize);
  const fx = fp.x / cellSize - gx - 0.5;
  const fz = fp.z / cellSize - gz - 0.5;
  const base = (gx + gz) & 1 ? col1 : col2;
  const isSeam = Math.abs(fx) > 0.468 || Math.abs(fz) > 0.468;
  return isSeam ? [base[0] * 0.88, base[1] * 0.88, base[2] * 0.88] : base;
}

/**
 * Ray-march one viewport into an RGBA buffer.
 *
 * camCfg options beyond the camera itself:
 * - roll      camera roll in radians (dutch angle / handheld roll)
 * - adaptive  trace a 2px coarse grid first and only trace the remaining pixels whose
 *             surrounding samples disagree (object id or colour). Flat plastic surfaces
 *             interpolate exactly, edges and decal strokes are still traced (~2-3x faster).
 * - aa        supersample pixels on object silhouettes (4 extra rays) to remove stair-steps
 *             before the delivery upscale.
 * - maxSteps  ray-march step budget.
 * - depthAlpha  store camera distance (along the view axis) in the alpha channel as
 *             encodeDepth() codes instead of 255. Episode animation plates use it for depth of
 *             field; stills that are composited as images keep an opaque alpha.
 */
export function render3DViewport(width, height, sceneFn, camCfg = {}) {
  const buf = new Uint8Array(width * height * 4);
  const ro = camCfg.ro || v3(0, 0.32, 3.15);
  const ta = camCfg.ta || v3(0, 0.08, 0);
  const fov = camCfg.fov || 1.9;
  const bgTop = camCfg.bgTop || [125, 198, 252];
  const bgBot = camCfg.bgBot || [224, 242, 254];
  const floorY = camCfg.floorY === undefined ? -0.86 : camCfg.floorY;
  const floorStyle = camCfg.floorStyle || "studio_grid";
  const floorPhase = camCfg.phase ?? 0.5;
  const floorColor1 = camCfg.floorColor1 || [154, 168, 188];
  const floorColor2 = camCfg.floorColor2 || [142, 156, 178];
  const maxSteps = camCfg.maxSteps || 34;
  const roll = Number(camCfg.roll) || 0;
  const wantDepth = Boolean(camCfg.depthAlpha);
  // The world around the stage (scripts/world_kit.mjs): streets, houses, corridors, rooms.
  const world = camCfg.world ? compileWorld(camCfg.world, { floorY: floorY ?? -0.86, tSec: Number(camCfg.tSec) || 0 }) : null;
  const hazeCol = world ? [bgBot[0], bgBot[1], bgBot[2]] : null;
  const hazeK = world ? world.opts.haze : 0;
  const floorReach = world ? 90.0 : 14.0;

  const fw = norm3(sub3(ta, ro));
  let rt = norm3(cross3(fw, v3(0, 1, 0)));
  let up = cross3(rt, fw);
  if (roll !== 0) {
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    const rt2 = add3(mul3(rt, c), mul3(up, s));
    up = add3(mul3(up, c), mul3(rt, -s));
    rt = rt2;
  }

  const keyLight = norm3(v3(0.58, 0.82, 0.68));
  const fillLight = norm3(v3(-0.65, 0.35, 0.55));
  const rimLight = norm3(v3(-0.55, 0.55, -0.75));

  const calcNormal = (p, centerDist) => {
    const e = 0.0025;
    const d0 = centerDist ?? sceneFn(p).d;
    const dx = sceneFn(v3(p.x + e, p.y, p.z)).d - d0;
    const dy = sceneFn(v3(p.x, p.y + e, p.z)).d - d0;
    const dz = sceneFn(v3(p.x, p.y, p.z + e)).d - d0;
    return norm3(v3(dx, dy, dz));
  };

  const calcSoftShadow = (orig, dir) => {
    const h1 = sceneFn(add3(orig, mul3(dir, 0.10))).d;
    const h2 = sceneFn(add3(orig, mul3(dir, 0.28))).d;
    const h3 = sceneFn(add3(orig, mul3(dir, 0.54))).d;
    const m = Math.min(h1 * 9.0, h2 * 4.8, h3 * 2.5);
    return clamp(0.58 + 0.42 * m, 0.58, 1.0);
  };

  const aspect = width / height;
  const ocx = ro.x;
  const ocy = ro.y - 0.05;
  const ocz = ro.z;
  const cSphere = ocx * ocx + ocy * ocy + ocz * ocz - 4.4 * 4.4;

  // Shade one continuous pixel position (fx, fy measured in pixels, pixel centres at +0.5).
  // Writes [r, g, b, alpha] into out and returns a surface id (-1 sky, -2 floor, >0 object id).
  const shade = (fx, fy, out) => {
    let dist = 0;
    const ny = 1 - (2 * fy) / height;
    const vGrad = clamp((fy - 0.5) / height, 0, 1);
    const nx = ((2 * fx) / width - 1) * aspect;
    const rd = norm3(add3(add3(mul3(rt, nx), mul3(up, ny)), mul3(fw, fov)));

    let r = mix(bgTop[0], bgBot[0], vGrad);
    let g = mix(bgTop[1], bgBot[1], vGrad);
    let b = mix(bgTop[2], bgBot[2], vGrad);
    let surfaceId = -1;
    if (world && rd.y > 0) {
      const sky = worldSky(world, rd, [r, g, b]);
      r = sky[0];
      g = sky[1];
      b = sky[2];
    }

    const bSphere = ocx * rd.x + ocy * rd.y + ocz * rd.z;
    const disc = bSphere * bSphere - cSphere;

    let t = disc > 0 ? Math.max(0.2, -bSphere - Math.sqrt(disc)) : 99.0;
    let tMax = disc > 0 ? Math.min(9.5, -bSphere + Math.sqrt(disc)) : 0.0;
    let tf = -1;
    if (floorY !== null && rd.y < -0.001) {
      tf = (floorY - ro.y) / rd.y;
      if (tf > 0 && tf < tMax) {
        tMax = tf + 0.01;
      }
    }
    const wh = world ? traceWorld(world, ro, rd, hazeCol) : null;
    if (wh && wh.t < tMax) tMax = wh.t + 0.01;

    let hit = null;
    if (disc > 0 && tMax > 0.2) {
      let exhausted = true;
      for (let step = 0; step < maxSteps; step++) {
        if (t > tMax) {
          exhausted = false;
          break;
        }
        const pos = add3(ro, mul3(rd, t));
        const res = sceneFn(pos);
        if (res.d < 0.0045) {
          hit = { pos, res, t };
          exhausted = false;
          break;
        }
        t += res.d;
      }
      // A ray that grazes a silhouette creeps along the surface in tiny steps and runs out of
      // budget before reaching the wall behind it; drawing the sky colour there is what produced
      // the dark outline around characters. Keep marching with a minimum step so the ray escapes
      // the grazing zone and lands on whatever is really behind the edge.
      if (exhausted && !hit) {
        for (let extra = 0; extra < 48 && t <= tMax; extra++) {
          const pos = add3(ro, mul3(rd, t));
          const res = sceneFn(pos);
          if (res.d < 0.0045) {
            hit = { pos, res, t };
            break;
          }
          t += Math.max(res.d, 0.006 + 0.0025 * t);
        }
      }
    }

    if (hit && (tf <= 0 || hit.t <= tf) && (!wh || hit.t <= wh.t)) {
      surfaceId = hit.res.id || 1;
      dist = hit.t;
      const rough = hit.res.roughness ?? 0.32;
      if (rough <= 0.06) {
        const base = hit.res.color;
        r = clamp(base[0] * 1.06 + 18, 0, 255);
        g = clamp(base[1] * 1.06 + 18, 0, 255);
        b = clamp(base[2] * 1.06 + 18, 0, 255);
      } else if (hit.res.id === 19 || hit.res.id === 38 || hit.res.id === 44 || hit.res.id === 63 || hit.res.id === 89 || hit.res.id === 114 || hit.res.id === 121) {
        // Flat architectural backdrop walls: fast analytical +Z normal lighting (skips 4 extra SDF evaluations per pixel!)
        const sh = calcSoftShadow(v3(hit.pos.x, hit.pos.y, hit.pos.z + 0.03), keyLight);
        const wallLit = 0.52 + 0.44 * sh;
        const base = hit.res.color;
        r = clamp(base[0] * wallLit, 0, 255);
        g = clamp(base[1] * wallLit, 0, 255);
        b = clamp(base[2] * wallLit, 0, 255);
      } else {
        const N = calcNormal(hit.pos, hit.res.d);
        const V = mul3(rd, -1);
        const sh = dot3(N, keyLight) > 0 ? calcSoftShadow(add3(hit.pos, mul3(N, 0.015)), keyLight) : 0.56;
        const keyDiff = Math.max(0, dot3(N, keyLight)) * sh;
        const fillDiff = Math.max(0, dot3(N, fillLight)) * 0.26;
        const skyAmb = 0.40 + 0.14 * (0.5 + 0.5 * N.y);
        const aoSample = sceneFn(add3(hit.pos, mul3(N, 0.055))).d / 0.055;
        const ao = clamp(0.72 + 0.28 * aoSample, 0.66, 1.0);

        const lighting = (skyAmb + keyDiff * 0.60 + fillDiff) * ao;

        const H = norm3(add3(keyLight, V));
        const specPow = rough < 0.24 ? 42 : 24;
        const specStrength = (rough < 0.24 ? 0.30 : 0.11) * sh;
        const spec = Math.pow(Math.max(0, dot3(N, H)), specPow) * specStrength;

        const fresnel = Math.pow(1 - Math.max(0, dot3(N, V)), 3.2);
        const rim = fresnel * Math.max(0, dot3(N, rimLight)) * 0.18;

        const base = hit.res.color;
        r = clamp(base[0] * lighting + 255 * spec + 245 * rim, 0, 255);
        g = clamp(base[1] * lighting + 252 * spec + 248 * rim, 0, 255);
        b = clamp(base[2] * lighting + 245 * spec + 255 * rim, 0, 255);
      }
    } else if (wh && (tf <= 0 || wh.t < tf)) {
      surfaceId = wh.id;
      dist = wh.t;
      r = clamp(wh.color[0], 0, 255);
      g = clamp(wh.color[1], 0, 255);
      b = clamp(wh.color[2], 0, 255);
    } else if (tf > 0 && tf < floorReach && floorY !== null) {
      surfaceId = -2;
      dist = tf;
      const fp = add3(ro, mul3(rd, tf));
      const groundCol = world ? worldGround(world, fp) : null;
      if (groundCol) surfaceId = -3;
      let tileCol = groundCol || evalFloorSurface(fp, floorStyle, floorColor1, floorColor2, floorPhase);
      if (world) tileCol = worldFloorShade(world, fp, rd, tileCol);
      const floorShadow =
        floorStyle === "molten_lava"
          ? 1.0
          : Math.abs(fp.x) < 1.8 && Math.abs(fp.z) < 1.6
          ? calcSoftShadow(v3(fp.x, floorY + 0.02, fp.z), keyLight)
          : 1.0;
      const fade = world ? 1.0 : Math.exp(-0.052 * tf * tf);
      if (world) {
        const hz = 1 - Math.exp(-hazeK * tf);
        tileCol = [mix(tileCol[0] * floorShadow, hazeCol[0], hz) / floorShadow, mix(tileCol[1] * floorShadow, hazeCol[1], hz) / floorShadow, mix(tileCol[2] * floorShadow, hazeCol[2], hz) / floorShadow];
      }
      r = mix(r, clamp(tileCol[0] * floorShadow, 0, 255), fade);
      g = mix(g, clamp(tileCol[1] * floorShadow, 0, 255), fade);
      b = mix(b, clamp(tileCol[2] * floorShadow, 0, 255), fade);
    }

    out[0] = r;
    out[1] = g;
    out[2] = b;
    // Depth along the view axis (0 = sky), so the plane of focus is flat like a real lens's.
    out[3] = wantDepth ? encodeDepth(dist * dot3(rd, fw)) : 255;
    return surfaceId;
  };

  const ids = new Int32Array(width * height);
  const px3 = [0, 0, 0, 255];
  const writePixel = (px, py, id) => {
    const idx = (py * width + px) * 4;
    buf[idx] = px3[0];
    buf[idx + 1] = px3[1];
    buf[idx + 2] = px3[2];
    buf[idx + 3] = px3[3];
    ids[py * width + px] = id;
  };

  const adaptive = Boolean(camCfg.adaptive) && width >= 8 && height >= 8;
  if (!adaptive) {
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const id = shade(px + 0.5, py + 0.5, px3);
        writePixel(px, py, id);
      }
    }
  } else {
    const xs = [];
    for (let x = 0; x < width; x += 2) xs.push(x);
    if (xs[xs.length - 1] !== width - 1) xs.push(width - 1);
    const ys = [];
    for (let y = 0; y < height; y += 2) ys.push(y);
    if (ys[ys.length - 1] !== height - 1) ys.push(height - 1);
    const onGridX = new Uint8Array(width);
    const onGridY = new Uint8Array(height);
    for (const x of xs) onGridX[x] = 1;
    for (const y of ys) onGridY[y] = 1;

    for (const py of ys) {
      for (const px of xs) {
        const id = shade(px + 0.5, py + 0.5, px3);
        writePixel(px, py, id);
      }
    }

    const threshold = Number(camCfg.adaptiveThreshold) || 9;
    for (let py = 0; py < height; py++) {
      const j = Math.min(Math.floor(py / 2), ys.length - 2);
      const y0 = ys[j];
      const y1 = ys[j + 1];
      const wy = y1 > y0 ? (py - y0) / (y1 - y0) : 0;
      for (let px = 0; px < width; px++) {
        if (onGridX[px] && onGridY[py]) continue;
        const i = Math.min(Math.floor(px / 2), xs.length - 2);
        const x0 = xs[i];
        const x1 = xs[i + 1];
        const wx = x1 > x0 ? (px - x0) / (x1 - x0) : 0;
        const k00 = y0 * width + x0;
        const k10 = y0 * width + x1;
        const k01 = y1 * width + x0;
        const k11 = y1 * width + x1;
        const id = ids[k00];
        let uniform = ids[k10] === id && ids[k01] === id && ids[k11] === id;
        if (uniform) {
          for (let c = 0; c < 3 && uniform; c++) {
            const a = buf[k00 * 4 + c];
            const b2 = buf[k10 * 4 + c];
            const c2 = buf[k01 * 4 + c];
            const d2 = buf[k11 * 4 + c];
            const hi = Math.max(a, b2, c2, d2);
            const lo = Math.min(a, b2, c2, d2);
            if (hi - lo > threshold) uniform = false;
          }
        }
        if (uniform) {
          for (let c = 0; c < 3; c++) {
            const top = buf[k00 * 4 + c] * (1 - wx) + buf[k10 * 4 + c] * wx;
            const bot = buf[k01 * 4 + c] * (1 - wx) + buf[k11 * 4 + c] * wx;
            px3[c] = top * (1 - wy) + bot * wy;
          }
          if (wantDepth) {
            const top = buf[k00 * 4 + 3] * (1 - wx) + buf[k10 * 4 + 3] * wx;
            const bot = buf[k01 * 4 + 3] * (1 - wx) + buf[k11 * 4 + 3] * wx;
            px3[3] = top * (1 - wy) + bot * wy + 0.5;
          } else px3[3] = 255;
          writePixel(px, py, id);
        } else {
          const sid = shade(px + 0.5, py + 0.5, px3);
          writePixel(px, py, sid);
        }
      }
    }
  }

  if (camCfg.aa) {
    // Silhouette-only supersampling: average 4 jittered rays where the surface id changes
    // (colour only: the pixel keeps the depth of its centre ray).
    const acc = [0, 0, 0];
    const sub = [0, 0, 0, 255];
    const offsets = [
      [-0.25, -0.25],
      [0.25, -0.25],
      [-0.25, 0.25],
      [0.25, 0.25]
    ];
    const edge = new Uint8Array(width * height);
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const k = py * width + px;
        const id = ids[k];
        if ((px > 0 && ids[k - 1] !== id) || (px < width - 1 && ids[k + 1] !== id) || (py > 0 && ids[k - width] !== id) || (py < height - 1 && ids[k + width] !== id)) {
          edge[k] = 1;
        }
      }
    }
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const k = py * width + px;
        if (!edge[k]) continue;
        acc[0] = buf[k * 4];
        acc[1] = buf[k * 4 + 1];
        acc[2] = buf[k * 4 + 2];
        for (const [ox, oy] of offsets) {
          shade(px + 0.5 + ox, py + 0.5 + oy, sub);
          acc[0] += sub[0];
          acc[1] += sub[1];
          acc[2] += sub[2];
        }
        buf[k * 4] = acc[0] / 5;
        buf[k * 4 + 1] = acc[1] / 5;
        buf[k * 4 + 2] = acc[2] / 5;
      }
    }
  }
  return buf;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

// ---------- Multi-Part Architectural & Prop Helpers (100% Lipschitz-Continuous SDF Bounds!) ----------
function addBedroomBackdrop(hit, p) {
  if (p.z - (-0.75) > hit.d) return;
  const dWall = sdRoundBox(sub3(p, v3(0, 0.35, -1.05)), v3(2.8, 1.55, 0.06), 0.01);
  if (dWall < hit.d) {
    const wCol = p.y < -0.22 ? [241, 245, 249] : [219, 234, 254];
    hit.add(dWall, wCol, 0.48, 19);
  }
  const pw = sub3(p, v3(-0.78, 0.56, -0.97));
  if (len3(pw) - 0.62 <= hit.d) {
    hit.add(sdRoundBox(pw, v3(0.38, 0.38, 0.03), 0.015), [255, 255, 255], 0.30, 19);
    const dGlass = sdRoundBox(sub3(pw, v3(0, 0, 0.014)), v3(0.32, 0.32, 0.022), 0.008);
    if (dGlass < hit.d) {
      const isMullion = Math.abs(pw.x) < 0.026 || Math.abs(pw.y) < 0.026;
      hit.add(dGlass, isMullion ? [255, 255, 255] : [125, 211, 252], isMullion ? 0.30 : 0.05, 19);
    }
  }
  const ps = sub3(p, v3(0.76, 0.62, -0.90));
  if (len3(ps) - 0.52 <= hit.d) {
    hit.add(sdRoundBox(ps, v3(0.34, 0.028, 0.11), 0.01), [180, 124, 78], 0.38, 19);
    hit.add(sdRoundBox(sub3(ps, v3(-0.16, 0.11, 0)), v3(0.038, 0.085, 0.08), 0.008), [239, 68, 68], 0.32, 19);
    hit.add(sdRoundBox(sub3(ps, v3(-0.07, 0.12, 0)), v3(0.038, 0.095, 0.08), 0.008), [59, 130, 246], 0.32, 19);
    hit.add(sdRoundBox(sub3(ps, v3(0.02, 0.10, 0)), v3(0.038, 0.075, 0.08), 0.008), [16, 185, 129], 0.32, 19);
  }
}

function addDetailedDesk(hit, p, deskY = -0.40) {
  const pd = sub3(p, v3(0, deskY, 0.42));
  if (len3(pd) - 1.65 > hit.d) return;
  hit.add(sdRoundBox(pd, v3(1.32, 0.052, 0.56), 0.02), [176, 120, 74], 0.38, 20);
  hit.add(sdRoundBox(sub3(pd, v3(0, -0.09, -0.02)), v3(1.22, 0.055, 0.48), 0.015), [146, 96, 56], 0.42, 20);
  const lx = Math.abs(pd.x) - 1.14;
  const lz = Math.abs(pd.z) - 0.42;
  hit.add(sdRoundBox(v3(lx, pd.y + 0.26, lz), v3(0.055, 0.24, 0.055), 0.012), [226, 232, 240], 0.30, 20);
  hit.add(sdRoundBox(sub3(pd, v3(0.72, -0.09, 0.47)), v3(0.14, 0.02, 0.02), 0.008), [250, 204, 21], 0.18, 20);
  const pm = sub3(pd, v3(0.86, 0.14, -0.06));
  if (len3(pm) - 0.22 <= hit.d) {
    hit.add(sdRoundedCylinder(pm, 0.085, 0.015, 0.095), [239, 68, 68], 0.18, 20);
    hit.add(sdRoundedCylinder(sub3(pm, v3(0, 0.085, 0)), 0.068, 0.006, 0.015), [68, 36, 20], 0.35, 20);
  }
}

function addTwinBellAlarmClock(hit, p, center, squash = 1.0, tilt = 0.0) {
  const q0 = sub3(p, center);
  if (len3(q0) - 0.38 > hit.d) return;
  const q = rotZ(q0, tilt);
  const qs = v3(q.x, q.y / squash, q.z);
  const qCyl = rotX(qs, Math.PI / 2);
  hit.add(sdRoundedCylinder(qCyl, 0.175, 0.026, 0.072), [225, 29, 72], 0.22, 21);
  // Note: rotX(qs, PI/2) maps +Z (toward camera) to -Y in cylinder coords!
  const dDial = sdRoundedCylinder(add3(qCyl, v3(0, 0.018, 0)), 0.138, 0.008, 0.068);
  if (dDial < hit.d) {
    let dCol = [255, 255, 255];
    if (qs.z > 0.05) {
      const r = hyp2(qs.x, qs.y);
      const handMin = Math.abs(qs.x) < 0.015 && qs.y > -0.01 && qs.y < 0.105;
      const handHr = Math.abs(qs.x * 0.65 - qs.y * 0.76) < 0.016 && qs.x < 0.01 && qs.y < 0.01 && r < 0.084;
      const ticks = r > 0.106 && r < 0.126 && (Math.abs(qs.x) < 0.015 || Math.abs(qs.y) < 0.015);
      if (handMin || handHr || r < 0.022 || ticks) dCol = [15, 23, 42];
    }
    hit.add(dDial, dCol, 0.18, 22);
  }
  const dBellL = sdSphere(sub3(q, v3(-0.125, 0.195 * squash, 0)), 0.058);
  const dBellR = sdSphere(sub3(q, v3(0.125, 0.195 * squash, 0)), 0.058);
  hit.add(Math.min(dBellL, dBellR), [250, 204, 21], 0.12, 23);
  hit.add(sdRoundedCylinder(sub3(q, v3(0, 0.205 * squash, 0)), 0.016, 0.005, 0.045), [226, 232, 240], 0.16, 23);
  const dFootL = sdRoundedCylinder(rotZ(sub3(q, v3(-0.10, -0.175 * squash, 0)), 0.45), 0.022, 0.006, 0.042);
  const dFootR = sdRoundedCylinder(rotZ(sub3(q, v3(0.10, -0.175 * squash, 0)), -0.45), 0.022, 0.006, 0.042);
  hit.add(Math.min(dFootL, dFootR), [226, 232, 240], 0.20, 23);
}

function addOpenLaptop(hit, p, baseCenter) {
  const q = sub3(p, baseCenter);
  if (len3(q) - 0.62 > hit.d) return;
  const dBase = sdRoundBox(q, v3(0.35, 0.020, 0.24), 0.012);
  if (dBase < hit.d) {
    let bCol = [226, 232, 240];
    if (q.y > 0.012 && Math.abs(q.x) < 0.28 && q.z > -0.16 && q.z < 0.08) {
      const kx = Math.abs(((q.x + 1) * 18) % 1 - 0.5);
      const kz = Math.abs(((q.z + 1) * 18) % 1 - 0.5);
      if (kx < 0.38 && kz < 0.38) bCol = [30, 41, 59];
    }
    hit.add(dBase, bCol, 0.22, 24);
  }
  const pScr = rotX(sub3(q, v3(0, 0.22, 0.22)), -0.22);
  const dLid = sdRoundBox(pScr, v3(0.35, 0.22, 0.016), 0.012);
  if (dLid < hit.d) {
    let sCol = [51, 65, 85];
    if (pScr.z < -0.008 && Math.abs(pScr.x) < 0.31 && Math.abs(pScr.y) < 0.18) {
      sCol = [224, 242, 254];
      if (Math.abs(pScr.x) < 0.24 && (Math.abs(pScr.y - 0.08) < 0.026 || Math.abs(pScr.y) < 0.026 || Math.abs(pScr.y + 0.08) < 0.026)) {
        sCol = [244, 63, 94];
      }
    }
    hit.add(dLid, sCol, pScr.z < -0.008 ? 0.06 : 0.25, 25);
  }
}

export function buildAlarmMeltdownScene(shotIndex, phase = 0.5) {
  const bedroomBgTop = [147, 197, 253];
  const bedroomBgBot = [241, 245, 249];
  const woodFloor1 = [198, 146, 96];
  const woodFloor2 = [182, 130, 82];

  if (shotIndex === 0) {
    const shake = Math.sin(phase * Math.PI * 8) * 0.05;
    const popY = mix(-0.16, 0.04, smoothstep(0, 0.65, phase));
    return {
      cam: {
        ro: v3(0.12 + shake * 0.25, 0.54, 2.52 - phase * 0.16),
        ta: v3(0, 0.30, 0.12),
        fov: 1.9,
        bgTop: bedroomBgTop,
        bgBot: bedroomBgBot,
        floorY: -0.86,
        floorStyle: "wood_planks",
        floorColor1: woodFloor1,
        floorColor2: woodFloor2
      },
      sceneFn: (p) => {
        const hit = new SceneHit();
        hit.merge(
          evalAvatarSDF(p, {
            pos: v3(0.18, popY, -0.10),
            yaw: -0.16,
            armLPitch: -0.85,
            armRPitch: -0.85,
            expression: "shocked",
            theme: "theo"
          })
        );
        addBedroomBackdrop(hit, p);
        addDetailedDesk(hit, p, -0.38);
        addTwinBellAlarmClock(hit, p, v3(-0.34, -0.13 + Math.abs(shake) * 1.1, 0.48), 1.0, shake * 2.0);
        return hit;
      }
    };
  }

  if (shotIndex === 1) {
    const slamT = smoothstep(0.1, 0.65, phase);
    const armAngle = mix(-2.0, -0.82, slamT);
    const squash = mix(1.0, 0.45, slamT);
    return {
      cam: {
        ro: v3(0.88, 0.46, 2.62),
        ta: v3(-0.02, 0.16, 0.15),
        fov: 1.9,
        bgTop: bedroomBgTop,
        bgBot: bedroomBgBot,
        floorY: -0.86,
        floorStyle: "wood_planks",
        floorColor1: woodFloor1,
        floorColor2: woodFloor2
      },
      sceneFn: (p) => {
        const hit = new SceneHit();
        hit.merge(
          evalAvatarSDF(p, {
            pos: v3(0.24, 0.0, -0.02),
            yaw: -0.38,
            waistPitch: slamT * 0.18,
            armRPitch: armAngle,
            armLPitch: -0.25,
            expression: "slam",
            theme: "theo"
          })
        );
        addBedroomBackdrop(hit, p);
        addDetailedDesk(hit, p, -0.42);
        addTwinBellAlarmClock(hit, p, v3(-0.24, -0.24, 0.46), squash, 0);
        return hit;
      }
    };
  }

  if (shotIndex === 2) {
    return {
      cam: {
        ro: v3(Math.sin(phase * 0.6 - 0.3) * 0.38, 0.52, 2.52),
        ta: v3(0, 0.24, 0.12),
        fov: 1.9,
        bgTop: bedroomBgTop,
        bgBot: bedroomBgBot,
        floorY: -0.86,
        floorStyle: "wood_planks",
        floorColor1: woodFloor1,
        floorColor2: woodFloor2
      },
      sceneFn: (p) => {
        const hit = new SceneHit();
        hit.merge(
          evalAvatarSDF(p, {
            pos: v3(0, -0.02, -0.10),
            yaw: 0,
            headPitch: Math.sin(phase * Math.PI * 4) * 0.04,
            armLPitch: -0.78,
            armRPitch: -0.78,
            expression: "tears",
            theme: "theo"
          })
        );
        addBedroomBackdrop(hit, p);
        addDetailedDesk(hit, p, -0.42);
        addOpenLaptop(hit, p, v3(-0.04, -0.34, 0.38));
        return hit;
      }
    };
  }

  const dropT = smoothstep(0.05, 0.55, phase);
  const bounce = phase > 0.55 ? Math.abs(Math.sin((phase - 0.55) * Math.PI * 5)) * 0.1 * (1 - phase) : 0;
  const pitch90 = mix(0.1, 1.22, dropT) - bounce;
  return {
    cam: {
      ro: v3(0.95, 1.08, 2.62),
      ta: v3(0, 0.06, 0.18),
      fov: 1.9,
      bgTop: bedroomBgTop,
      bgBot: bedroomBgBot,
      floorY: -0.86,
      floorStyle: "wood_planks",
      floorColor1: woodFloor1,
      floorColor2: woodFloor2
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0, -0.02, -0.12),
          yaw: 0,
          waistPitch: pitch90,
          armLPitch: -0.38,
          armRPitch: -0.38,
          expression: "dizzy",
          theme: "theo"
        })
      );
      addBedroomBackdrop(hit, p);
      addDetailedDesk(hit, p, -0.42);
      addOpenLaptop(hit, p, v3(-0.04, -0.34, 0.42));
      return hit;
    }
  };
}

export function buildObbySkyScene(shotIndex, phase = 0.5) {
  const jumpArc = Math.sin(phase * Math.PI) * 0.42;
  const runSwing = Math.sin(phase * Math.PI * 2) * 0.68;
  return {
    cam: {
      ro: v3(shotIndex === 1 ? 1.25 : -0.55, 0.56 + shotIndex * 0.05, 2.95),
      ta: v3(0, 0.04, 0),
      fov: 1.88,
      bgTop: [38, 166, 242],
      bgBot: [219, 240, 255],
      floorY: null
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(mix(-0.36, 0.36, phase), jumpArc, 0),
          yaw: 0.48,
          armLPitch: runSwing,
          armRPitch: -runSwing,
          legLPitch: -runSwing,
          legRPitch: runSwing,
          expression: shotIndex === 2 ? "shocked" : "grin",
          theme: "obby",
          backProp: "jetpack"
        })
      );
      const p1 = sub3(p, v3(-0.56, -0.84, 0));
      hit.add(sdRoundBox(p1, v3(0.50, 0.075, 0.50), 0.025), [244, 114, 182], 0.22, 30);
      hit.add(sdRoundBox(sub3(p1, v3(0, -0.08, 0)), v3(0.46, 0.045, 0.46), 0.018), [248, 250, 252], 0.28, 30);

      const p2 = sub3(p, v3(0.56, -0.68, 0));
      const c2 = shotIndex === 3 ? [51, 65, 85] : [52, 211, 153];
      hit.add(sdRoundBox(p2, v3(0.52, 0.075, 0.52), 0.025), c2, 0.22, 31);
      hit.add(sdRoundBox(sub3(p2, v3(0, -0.08, 0)), v3(0.48, 0.045, 0.48), 0.018), [248, 250, 252], 0.28, 31);

      if (shotIndex >= 2) {
        const pr = sub3(p2, v3(0, 0.08, 0));
        const dRing = Math.max(sdRoundedCylinder(pr, 0.30, 0.01, 0.014), -sdRoundedCylinder(pr, 0.21, 0.008, 0.03));
        hit.add(dRing, [56, 189, 248], 0.05, 31);
        const pole = sub3(p2, v3(0.36, 0.52, -0.32));
        hit.add(sdRoundedCylinder(pole, 0.024, 0.005, 0.46), [226, 232, 240], 0.2, 31);
        hit.add(sdSphere(sub3(pole, v3(0, 0.48, 0)), 0.045), [250, 204, 21], 0.14, 31);
        const waveZ = Math.sin(phase * Math.PI * 4 + p.x * 6) * 0.03;
        hit.add(sdRoundBox(sub3(pole, v3(0.16, 0.32, waveZ)), v3(0.15, 0.10, 0.016), 0.008), [34, 197, 94], 0.25, 31);
      }

      if (shotIndex === 2) {
        hit.add(sdRoundBox(sub3(p, v3(0.06, -0.54, 0)), v3(0.075, 0.042, 0.48), 0.014), [255, 42, 62], 0.04, 32);
      }

      if (Math.min(p.z - (-0.75), p.y - (-1.10)) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(-1.25, -0.35, -1.25)), v3(0.36, 0.06, 0.36), 0.02), [250, 204, 21], 0.25, 33);
        hit.add(sdRoundBox(sub3(p, v3(1.30, 0.05, -1.35)), v3(0.36, 0.06, 0.36), 0.02), [168, 85, 247], 0.25, 33);
        const pc1 = sub3(p, v3(-0.75, -1.35, -0.65));
        hit.add(Math.min(sdRoundBox(pc1, v3(0.45, 0.12, 0.28), 0.08), sdRoundBox(sub3(pc1, v3(0.12, 0.10, 0)), v3(0.26, 0.11, 0.22), 0.07)), [255, 255, 255], 0.45, 34);
        const pc2 = sub3(p, v3(0.85, -1.42, -0.85));
        hit.add(sdRoundBox(pc2, v3(0.48, 0.12, 0.28), 0.08), [255, 255, 255], 0.45, 34);
      }
      return hit;
    }
  };
}

export function buildDuoComedyScene(shotIndex, phase = 0.5) {
  const spinY = shotIndex === 1 ? phase * Math.PI * 2 : 0.24;
  const leftX = shotIndex === 1 ? -0.48 : -0.64;
  const rightX = shotIndex === 1 ? 0.52 : 0.64;
  return {
    cam: {
      ro: v3(0, 0.30, 3.48),
      ta: v3(0, 0.06, 0),
      fov: 1.9,
      bgTop: [165, 180, 252],
      bgBot: [238, 242, 255],
      floorY: -0.86,
      floorStyle: "plaza_pavers",
      floorColor1: [226, 232, 240],
      floorColor2: [208, 218, 232]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(leftX - 0.04, 0, 0.05),
          yaw: spinY,
          rig: "r15",
          armLPitch: 0.04,
          armRPitch: 0.36,
          armLRoll: 0.03,
          armRRoll: 0.04,
          elbowRPitch: 0.25,
          expression: shotIndex === 2 ? "shocked" : shotIndex === 3 ? "deadpan" : "smirk",
          theme: "y2k",
          handPropR: "boba",
          backProp: "backpack_purple"
        })
      );
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(rightX, 0, 0),
          yaw: -0.22,
          roll: shotIndex === 2 ? -0.24 : shotIndex === 3 ? -0.16 : 0,
          headYaw: shotIndex === 3 ? 0.20 : 0,
          armLPitch: 0,
          armRPitch: 0,
          legLPitch: 0,
          legRPitch: 0,
          expression: shotIndex === 3 ? "deadpan" : "smile",
          theme: "noob"
        })
      );
      if (p.z - (-0.60) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.35, -1.18)), v3(2.8, 1.5, 0.06), 0.01), [254, 249, 242], 0.45, 38);
        const pAwning = rotX(sub3(p, v3(-0.35, 0.98, -0.96)), 0.38);
        const dAwn = sdRoundBox(pAwning, v3(0.95, 0.05, 0.24), 0.02);
        if (dAwn < hit.d) {
          const stripe = Math.floor((p.x + 2) / 0.18) & 1;
          hit.add(dAwn, stripe ? [244, 114, 182] : [255, 255, 255], 0.32, 38);
        }
        hit.add(sdRoundBox(sub3(p, v3(-0.35, 0.18, -1.10)), v3(0.62, 0.62, 0.03), 0.02), [186, 230, 253], 0.14, 38);
        const pt = sub3(p, v3(1.28, -0.64, -0.88));
        if (len3(pt) - 0.65 <= hit.d) {
          hit.add(sdRoundedCylinder(pt, 0.16, 0.02, 0.18), [194, 106, 62], 0.42, 39);
          hit.add(sdSphere(sub3(pt, v3(0, 0.34, 0)), 0.24), [74, 222, 128], 0.38, 39);
        }
      }
      return hit;
    }
  };
}

export function buildCozyCafeScene(shotIndex, phase = 0.5) {
  const popY = shotIndex === 0 ? mix(-0.15, 0.02, smoothstep(0, 0.65, phase)) : 0.0;
  const armWave = shotIndex === 3 ? -0.95 - Math.sin(phase * Math.PI * 4) * 0.25 : -0.72;
  return {
    cam: {
      ro: v3(shotIndex === 1 ? 0.52 : -0.32, 0.54, 2.65),
      ta: v3(0, 0.18, 0.15),
      fov: 1.9,
      bgTop: [254, 243, 199],
      bgBot: [255, 251, 235],
      floorY: -0.86,
      floorStyle: "wood_planks",
      floorColor1: [214, 178, 138],
      floorColor2: [196, 158, 118]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0, popY, -0.12),
          yaw: shotIndex === 1 ? -0.22 : 0.12,
          armLPitch: -0.55,
          armRPitch: armWave,
          expression: shotIndex === 3 ? "grin" : "smile",
          theme: "chef"
        })
      );
      if (p.z - (-0.48) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.35, -1.02)), v3(2.8, 1.5, 0.06), 0.01), [254, 243, 199], 0.48, 44);
        const pm = sub3(p, v3(0.68, 0.62, -0.93));
        hit.add(sdRoundBox(pm, v3(0.42, 0.28, 0.025), 0.012), [146, 96, 56], 0.38, 44);
        hit.add(sdRoundBox(sub3(pm, v3(0, 0, 0.015)), v3(0.36, 0.22, 0.015), 0.008), [30, 41, 59], 0.42, 44);
        for (const lx of [-0.68, 0.68]) {
          hit.add(sdRoundedCylinder(sub3(p, v3(lx, 1.18, -0.62)), 0.012, 0.003, 0.24), [71, 85, 105], 0.3, 44);
          hit.add(sdRoundedCylinder(sub3(p, v3(lx, 0.96, -0.62)), 0.12, 0.03, 0.055), [251, 191, 36], 0.05, 44);
        }
      }
      hit.add(sdRoundBox(sub3(p, v3(0, -0.56, 0.44)), v3(1.32, 0.26, 0.42), 0.022), [180, 124, 82], 0.38, 40);
      hit.add(sdRoundBox(sub3(p, v3(0, -0.30, 0.44)), v3(1.36, 0.035, 0.45), 0.015), [255, 251, 235], 0.22, 40);

      const pe = sub3(p, v3(-0.76, -0.09, 0.42));
      if (len3(pe) - 0.42 <= hit.d) {
        hit.add(sdRoundBox(pe, v3(0.20, 0.18, 0.18), 0.025), [110, 231, 183], 0.20, 45);
        hit.add(sdRoundBox(sub3(pe, v3(0, 0.06, 0.16)), v3(0.15, 0.05, 0.04), 0.01), [226, 232, 240], 0.12, 45);
        hit.add(sdRoundedCylinder(rotX(sub3(pe, v3(0, -0.02, 0.24)), Math.PI / 2), 0.022, 0.006, 0.08), [30, 41, 59], 0.25, 45);
      }

      const pdc = sub3(p, v3(0.76, -0.14, 0.44));
      if (len3(pdc) - 0.40 <= hit.d) {
        hit.add(sdRoundBox(pdc, v3(0.24, 0.13, 0.18), 0.018), [224, 242, 254], 0.10, 45);
        hit.add(sdRoundedCylinder(sub3(pdc, v3(0, -0.03, 0)), 0.11, 0.018, 0.055), [244, 114, 182], 0.25, 45);
      }

      hit.add(sdRoundBox(sub3(p, v3(-0.08, -0.25, 0.44)), v3(0.32, 0.018, 0.22), 0.01), [251, 207, 232], 0.22, 41);
      const pc = rotY(sub3(p, v3(-0.14, -0.19, 0.44)), 0.35);
      if (len3(pc) - 0.24 <= hit.d) {
        const dCr = Math.min(
          sdRoundBox(pc, v3(0.085, 0.048, 0.062), 0.028),
          Math.min(
            sdRoundBox(rotY(sub3(pc, v3(-0.09, -0.005, 0.035)), 0.45), v3(0.065, 0.038, 0.048), 0.022),
            sdRoundBox(rotY(sub3(pc, v3(0.09, -0.005, 0.035)), -0.45), v3(0.065, 0.038, 0.048), 0.022)
          )
        );
        hit.add(dCr, [245, 158, 11], 0.24, 42);
      }

      const cupX = shotIndex === 2 ? mix(0.10, 0.32, phase) : 0.14;
      const pl = sub3(p, v3(cupX, -0.15, 0.46));
      if (len3(pl) - 0.20 <= hit.d) {
        const dCup = sdRoundedCylinder(pl, 0.072, 0.012, 0.092);
        const cCol = Math.abs(pl.y) < 0.038 ? [180, 124, 78] : [255, 255, 255];
        hit.add(dCup, cCol, 0.20, 42);
        hit.add(sdRoundedCylinder(sub3(pl, v3(0, 0.088, 0)), 0.064, 0.006, 0.012), [245, 222, 179], 0.30, 42);
      }

      if (shotIndex === 3) {
        for (const cx of [-0.36, 0.0, 0.36]) {
          const pc2 = rotY(sub3(p, v3(cx, 1.05 + Math.sin(phase * 6 + cx) * 0.06, 0.12)), phase * 3.14);
          const dCoin = sdRoundedCylinder(rotX(pc2, Math.PI / 2), 0.095, 0.015, 0.026);
          hit.add(dCoin, [250, 204, 21], 0.10, 43);
        }
      }
      return hit;
    }
  };
}

export function buildRunwayDropScene(shotIndex, phase = 0.5) {
  const isTransformed = shotIndex >= 2;
  const jumpY = shotIndex === 1 ? Math.sin(phase * Math.PI) * 0.45 : 0.0;
  return {
    cam: {
      ro: v3(shotIndex === 3 ? 0.58 : 0, shotIndex === 2 ? 0.10 : 0.28, 2.95),
      ta: v3(0, 0.14, 0),
      fov: 1.9,
      bgTop: isTransformed ? [126, 34, 206] : [148, 163, 184],
      bgBot: isTransformed ? [244, 114, 182] : [226, 232, 240],
      floorY: -0.86,
      floorStyle: "runway_gloss",
      floorColor1: isTransformed ? [232, 196, 255] : [186, 198, 214],
      floorColor2: isTransformed ? [216, 172, 252] : [168, 182, 200]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0, jumpY, 0.05),
          yaw: shotIndex === 1 ? phase * Math.PI * 2 : shotIndex === 3 ? 0.32 : 0,
          headPitch: shotIndex === 0 ? 0.16 : 0,
          armLPitch: isTransformed ? -0.45 : 0,
          armRPitch: isTransformed ? -0.82 : 0,
          expression: shotIndex === 0 ? "deadpan" : shotIndex === 1 ? "shocked" : "smirk",
          theme: isTransformed ? "y2k" : "base-gray",
          handPropR: isTransformed ? "boba" : null
        })
      );
      hit.add(sdRoundedCylinder(sub3(p, v3(0, -0.80, 0.05)), 0.78, 0.025, 0.055), [30, 41, 59], 0.22, 50);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, -0.74, 0.05)), 0.68, 0.022, 0.038), isTransformed ? [244, 114, 182] : [226, 232, 240], isTransformed ? 0.08 : 0.22, 50);

      if (p.z - (-0.82) <= hit.d) {
        const pa = sub3(p, v3(0, 0.25, -1.05));
        const dArch = Math.max(
          sdRoundedCylinder(rotX(pa, Math.PI / 2), 1.18, 0.03, 0.05),
          -sdRoundedCylinder(rotX(pa, Math.PI / 2), 1.02, 0.02, 0.09),
          -(pa.y + 0.85)
        );
        hit.add(dArch, isTransformed ? [56, 189, 248] : [203, 213, 225], isTransformed ? 0.04 : 0.28, 51);
        const psb = sub3(p, v3(0, 1.22, -0.92));
        if (len3(psb) - 0.68 <= hit.d) {
          hit.add(sdRoundBox(psb, v3(0.58, 0.11, 0.035), 0.02), [30, 27, 75], 0.25, 52);
          for (let i = -2; i <= 2; i++) {
            const dStar = sdSphere(sub3(psb, v3(i * 0.20, 0, 0.035)), 0.055);
            hit.add(dStar, isTransformed ? [250, 204, 21] : [100, 116, 139], isTransformed ? 0.04 : 0.35, 52);
          }
        }
      }
      return hit;
    }
  };
}

export function buildBurntPizzaScene(shotIndex, phase = 0.5) {
  const fallRoll = shotIndex === 3 ? smoothstep(0, 0.65, phase) * 1.38 : 0;
  return {
    cam: {
      ro: v3(shotIndex === 3 ? -0.28 : 0, shotIndex === 1 ? 0.45 : shotIndex === 3 ? 0.56 : 0.36, shotIndex === 1 ? 2.25 : shotIndex === 3 ? 3.45 : 2.88),
      ta: v3(shotIndex === 3 ? -0.25 : 0, shotIndex === 3 ? -0.18 : 0.16, 0.1),
      fov: 1.9,
      bgTop: shotIndex === 1 ? [51, 65, 85] : [186, 230, 253],
      bgBot: shotIndex === 1 ? [100, 116, 139] : [241, 245, 249],
      floorY: -0.86,
      floorStyle: "checker_tile",
      floorColor1: [241, 245, 249],
      floorColor2: [148, 163, 184]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      const detachArm = shotIndex === 2;
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(shotIndex === 3 ? 0.62 : 0, 0, -0.06),
          yaw: 0,
          roll: fallRoll,
          armLPitch: -0.85,
          armRPitch: -0.85,
          expression: "smile",
          theme: "chef",
          detachRightArm: detachArm
        })
      );
      if (p.z - (-0.62) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.35, -1.08)), v3(2.8, 1.5, 0.06), 0.01), shotIndex === 1 ? [71, 85, 105] : [226, 232, 240], 0.42, 63);
        const po = sub3(p, v3(-0.78, 0.05, -0.88));
        if (len3(po) - 1.12 <= hit.d) {
          hit.add(sdRoundBox(po, v3(0.46, 0.58, 0.20), 0.025), [180, 83, 52], 0.48, 63);
          hit.add(sdRoundedCylinder(sub3(po, v3(0, 0.78, -0.02)), 0.11, 0.015, 0.25), [100, 116, 139], 0.35, 63);
          hit.add(sdRoundBox(sub3(po, v3(0, 0.02, 0.16)), v3(0.28, 0.20, 0.08), 0.03), [24, 24, 27], 0.5, 63);
          hit.add(sdRoundBox(sub3(po, v3(0, -0.08, 0.17)), v3(0.20, 0.06, 0.06), 0.02), [251, 146, 60], 0.04, 63);
        }
      }

      hit.add(sdRoundBox(sub3(p, v3(0, -0.58, 0.48)), v3(1.18, 0.26, 0.42), 0.02), [203, 213, 225], 0.34, 60);
      hit.add(sdRoundBox(sub3(p, v3(0, -0.34, 0.48)), v3(1.22, 0.035, 0.45), 0.015), [248, 250, 252], 0.22, 60);
      hit.add(sdRoundBox(sub3(p, v3(-0.72, -0.28, 0.46)), v3(0.24, 0.028, 0.24), 0.008), [217, 164, 108], 0.45, 60);

      const pp = sub3(p, v3(-0.04, -0.28, 0.46));
      hit.add(sdRoundedCylinder(pp, 0.28, 0.014, 0.018), [148, 163, 184], 0.16, 61);
      hit.add(sdRoundedCylinder(sub3(pp, v3(0, 0.028, 0)), 0.235, 0.024, 0.028), [38, 32, 28], 0.62, 62);
      hit.add(sdRoundedCylinder(sub3(pp, v3(0, 0.036, 0)), 0.185, 0.012, 0.024), [20, 18, 16], 0.68, 62);
      for (const [tx, tz] of [[-0.08, -0.05], [0.07, -0.06], [0.02, 0.08], [-0.06, 0.07]]) {
        hit.add(sdRoundedCylinder(sub3(pp, v3(tx, 0.054, tz)), 0.038, 0.006, 0.010), [68, 28, 24], 0.55, 62);
      }
      if (shotIndex !== 1) {
        for (let k = 0; k < 3; k++) {
          const sy = 0.18 + ((phase * 0.45 + k * 0.22) % 0.65);
          const sx = Math.sin(phase * 5 + k * 2) * 0.05;
          hit.add(sdRoundBox(sub3(pp, v3(sx, sy, 0)), v3(0.045, 0.045, 0.045), 0.018), [148, 163, 184], 0.52, 62);
        }
      }
      if (detachArm) {
        const pa = rotY(rotZ(sub3(p, v3(0.54, -0.20, 0.48)), 1.48), 0.35);
        hit.add(sdRoundBox(pa, v3(0.155, 0.26, 0.155), 0.022), [255, 251, 235], 0.40, 6);
        hit.add(sdRoundBox(sub3(pa, v3(0, -0.28, 0)), v3(0.15, 0.065, 0.15), 0.02), [252, 208, 162], 0.32, 7);
      }
      return hit;
    }
  };
}

export function buildTornadoTowerScene(shotIndex, phase = 0.5) {
  const sway = shotIndex === 3 ? 0 : Math.sin(phase * Math.PI * 4) * 0.07;
  const hopY = shotIndex === 2 ? Math.sin(phase * Math.PI) * 0.38 : 0;
  return {
    cam: {
      ro: v3(shotIndex === 1 ? 0.62 : -0.32, 0.48, 3.12),
      ta: v3(0, 0.08, 0),
      fov: 1.88,
      bgTop: shotIndex === 3 ? [56, 189, 248] : [51, 65, 85],
      bgBot: shotIndex === 3 ? [224, 242, 254] : [148, 163, 184],
      floorY: -1.32,
      floorStyle: "grass_lawn",
      floorColor1: [74, 222, 128],
      floorColor2: [34, 197, 94]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(sway, hopY + 0.05, 0),
          yaw: shotIndex === 0 ? -0.35 : 0.15,
          armLPitch: shotIndex === 3 ? -2.4 : -0.65,
          armRPitch: shotIndex === 0 ? -1.45 : -0.85,
          legLPitch: shotIndex === 2 ? -0.45 : 0,
          legRPitch: shotIndex === 2 ? 0.45 : 0,
          expression: shotIndex === 3 ? "grin" : shotIndex === 2 ? "tears" : "shocked",
          theme: "guest"
        })
      );
      const tx = sway * 0.5;
      const deckW = shotIndex >= 2 ? 0.42 : 0.72;
      hit.add(sdRoundBox(sub3(p, v3(tx, -0.74, 0)), v3(deckW, 0.08, 0.62), 0.022), [34, 197, 94], 0.32, 70);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          hit.add(sdRoundBox(sub3(p, v3(tx + sx * (deckW - 0.08), -1.06, sz * 0.48)), v3(0.065, 0.32, 0.065), 0.012), [146, 96, 56], 0.42, 70);
        }
      }
      if (shotIndex < 2) {
        hit.add(sdRoundBox(sub3(p, v3(tx, -0.44, 0.54)), v3(0.66, 0.042, 0.042), 0.012), [250, 204, 21], 0.24, 71);
        hit.add(sdRoundBox(sub3(p, v3(tx - 0.58, -0.55, 0.54)), v3(0.04, 0.14, 0.04), 0.01), [250, 204, 21], 0.24, 71);
        hit.add(sdRoundBox(sub3(p, v3(tx + 0.58, -0.55, 0.54)), v3(0.04, 0.14, 0.04), 0.01), [250, 204, 21], 0.24, 71);
      }
      if (shotIndex < 3 && p.z - (-0.42) <= hit.d) {
        for (let i = 0; i < 6; i++) {
          const ry = -0.75 + i * 0.38;
          const rad = 0.16 + i * 0.085;
          const ox = -0.98 + Math.sin(phase * Math.PI * 4 + i * 1.1) * 0.11;
          hit.add(sdRoundedCylinder(sub3(p, v3(ox, ry, -1.18)), rad, 0.055, 0.14), i & 1 ? [51, 65, 85] : [71, 85, 105], 0.55, 72);
        }
        const ang = phase * Math.PI * 4;
        const deb1 = rotZ(sub3(p, v3(-0.95 + Math.cos(ang) * 0.55, 0.45, -0.95 + Math.sin(ang) * 0.35)), ang);
        hit.add(sdRoundBox(deb1, v3(0.18, 0.04, 0.08), 0.01), [250, 204, 21], 0.3, 72);
        const deb2 = rotX(sub3(p, v3(-0.55, 0.85, -0.85)), -ang);
        hit.add(sdRoundBox(deb2, v3(0.16, 0.04, 0.12), 0.01), [34, 197, 94], 0.3, 72);
      }
      const pt = sub3(p, v3(1.22, -0.95, -0.92));
      if (len3(pt) - 0.65 <= hit.d) {
        hit.add(sdRoundedCylinder(sub3(pt, v3(0, -0.18, 0)), 0.075, 0.01, 0.20), [120, 72, 42], 0.45, 73);
        hit.add(sdTaperedCapsule(pt, v3(0, -0.02, 0), v3(0, 0.42, 0), 0.28, 0.04), [22, 163, 74], 0.4, 73);
      }
      return hit;
    }
  };
}

export function buildPoliceChaseScene(shotIndex, phase = 0.5) {
  const runSwing = Math.sin(phase * Math.PI * 4) * 0.76;
  const tripPitch = shotIndex === 2 ? smoothstep(0.1, 0.7, phase) * 1.15 : shotIndex === 3 ? 1.45 : 0;
  const sirenFlash = Math.sin(phase * Math.PI * 6) > 0;
  return {
    cam: {
      ro: v3(shotIndex === 1 ? 0.18 : 0, 0.36, 3.52),
      ta: v3(0, 0.04, 0),
      fov: 1.88,
      bgTop: sirenFlash && shotIndex < 3 ? [96, 165, 250] : [147, 197, 253],
      bgBot: [226, 232, 240],
      floorY: -0.86,
      floorStyle: "asphalt_street",
      phase,
      floorColor1: [64, 76, 94],
      floorColor2: [51, 65, 85]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0.62, shotIndex === 3 ? -0.35 : 0, 0.14),
          yaw: shotIndex === 3 ? 0 : 0.45,
          waistPitch: tripPitch,
          armLPitch: shotIndex >= 2 ? -0.5 : runSwing,
          armRPitch: -0.95,
          legLPitch: shotIndex >= 2 ? 0 : -runSwing,
          legRPitch: shotIndex >= 2 ? 0 : runSwing,
          expression: shotIndex === 0 ? "smirk" : shotIndex === 3 ? "deadpan" : "shocked",
          theme: "noob"
        })
      );
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(-0.66, 0, -0.04),
          yaw: 0.38,
          armLPitch: shotIndex === 3 ? 0 : -runSwing,
          armRPitch: shotIndex === 3 ? -0.4 : runSwing,
          legLPitch: shotIndex === 3 ? 0 : runSwing,
          legRPitch: shotIndex === 3 ? 0 : -runSwing,
          expression: "angry",
          theme: "police"
        })
      );

      const pc = sub3(p, v3(-1.05, -0.52, -0.92));
      if (len3(pc) - 0.82 <= hit.d) {
        hit.add(sdRoundBox(pc, v3(0.56, 0.18, 0.28), 0.03), [15, 23, 42], 0.22, 82);
        hit.add(sdRoundBox(sub3(pc, v3(-0.04, 0.24, 0)), v3(0.32, 0.14, 0.25), 0.028), [248, 250, 252], 0.22, 82);
        hit.add(sdRoundBox(sub3(pc, v3(0.14, 0.23, 0)), v3(0.16, 0.10, 0.255), 0.015), [125, 211, 252], 0.10, 82);
        hit.add(sdRoundBox(sub3(pc, v3(-0.06, 0.40, 0.08)), v3(0.06, 0.035, 0.06), 0.01), [239, 68, 68], sirenFlash ? 0.03 : 0.3, 82);
        hit.add(sdRoundBox(sub3(pc, v3(-0.06, 0.40, -0.08)), v3(0.06, 0.035, 0.06), 0.01), [59, 130, 246], !sirenFlash ? 0.03 : 0.3, 82);
        for (const wx of [-0.34, 0.34]) {
          const pw = rotX(sub3(pc, v3(wx, -0.18, 0.26)), Math.PI / 2);
          hit.add(sdRoundedCylinder(pw, 0.13, 0.02, 0.05), [15, 23, 42], 0.45, 82);
        }
      }
      const ph = sub3(p, v3(1.15, 0.02, -1.25));
      if (len3(ph) - 1.05 <= hit.d) {
        hit.add(sdRoundBox(ph, v3(0.58, 0.52, 0.28), 0.02), [254, 243, 199], 0.45, 83);
        hit.add(sdRoundBox(sub3(ph, v3(0, 0.62, 0)), v3(0.64, 0.14, 0.32), 0.03), [239, 68, 68], 0.38, 83);
        hit.add(sdRoundBox(sub3(ph, v3(-0.18, 0.08, 0.27)), v3(0.16, 0.16, 0.02), 0.01), [125, 211, 252], 0.12, 83);
      }

      if (shotIndex < 3) {
        const cashY = shotIndex === 2 ? 0.58 + phase * 0.32 : 0.06;
        const pb = sub3(p, v3(0.84, cashY, 0.38));
        if (len3(pb) - 0.30 <= hit.d) {
          hit.add(sdRoundBox(pb, v3(0.145, 0.13, 0.12), 0.045), [34, 197, 94], 0.28, 80);
          hit.add(sdRoundBox(sub3(pb, v3(0, 0, 0.105)), v3(0.08, 0.04, 0.025), 0.008), [254, 240, 138], 0.22, 80);
          hit.add(sdRoundedCylinder(sub3(pb, v3(0, 0.15, 0)), 0.055, 0.012, 0.035), [22, 163, 74], 0.32, 80);
        }
      }
      if (shotIndex >= 2) {
        const phy = sub3(p, v3(0.98, -0.62, 0.28));
        if (len3(phy) - 0.38 <= hit.d) {
          hit.add(sdRoundedCylinder(phy, 0.105, 0.02, 0.21), [239, 68, 68], 0.22, 81);
          hit.add(sdSphere(sub3(phy, v3(0, 0.21, 0)), 0.098), [250, 204, 21], 0.18, 81);
          hit.add(sdRoundedCylinder(rotZ(sub3(phy, v3(0, 0.06, 0)), Math.PI / 2), 0.042, 0.008, 0.155), [250, 204, 21], 0.18, 81);
        }
      }
      if (shotIndex === 3 && Math.abs(p.z - 0.80) - 0.08 <= hit.d) {
        for (const bx of [-0.9, -0.45, 0.0, 0.45, 0.9]) {
          hit.add(sdRoundedCylinder(sub3(p, v3(bx, 0.15, 0.80)), 0.028, 0.005, 1.15), [100, 116, 139], 0.18, 84);
        }
        hit.add(sdRoundBox(sub3(p, v3(0, 0.72, 0.80)), v3(1.15, 0.032, 0.035), 0.008), [71, 85, 105], 0.2, 84);
      }
      return hit;
    }
  };
}

export function buildDoorsHallwayScene(shotIndex, phase = 0.5) {
  const flickerDark = shotIndex === 1 && Math.sin(phase * Math.PI * 6) < 0;
  const isDark = flickerDark || shotIndex >= 2;
  return {
    cam: {
      ro: v3(0.12, 0.34, 2.88),
      ta: v3(0, 0.12, 0),
      fov: 1.9,
      bgTop: isDark ? [15, 23, 42] : [58, 40, 32],
      bgBot: isDark ? [30, 41, 59] : [98, 68, 52],
      floorY: -0.86,
      floorStyle: "hotel_carpet",
      floorColor1: [120, 53, 15],
      floorColor2: [96, 42, 12]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(shotIndex === 3 ? 0.56 : -0.22, 0, 0.12),
          yaw: shotIndex === 3 ? 2.65 : -0.18,
          headYaw: shotIndex === 2 ? -0.68 : 0,
          armLPitch: -0.15,
          armRPitch: shotIndex === 3 ? 0.45 : 1.18,
          expression: shotIndex >= 1 ? "shocked" : "deadpan",
          theme: "theo",
          handPropR: shotIndex < 3 ? "flashlight" : null
        })
      );
      if (p.z - (-0.45) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.32, -0.92)), v3(2.8, 1.5, 0.06), 0.01), isDark ? [38, 28, 26] : [78, 52, 38], 0.48, 89);
        const pd = sub3(p, v3(-0.22, 0.06, -0.78));
        if (len3(pd) - 1.12 <= hit.d) {
          hit.add(sdRoundBox(pd, v3(0.48, 0.92, 0.065), 0.018), [92, 52, 28], 0.42, 90);
          hit.add(sdRoundBox(sub3(pd, v3(0, 0, 0.025)), v3(0.40, 0.84, 0.055), 0.015), [128, 76, 44], 0.42, 90);
          hit.add(sdRoundBox(sub3(pd, v3(0, 0.62, 0.075)), v3(0.14, 0.065, 0.018), 0.01), [250, 204, 21], 0.14, 91);
          hit.add(sdSphere(sub3(pd, v3(0.30, -0.04, 0.095)), 0.046), [250, 204, 21], 0.14, 91);
        }
        const pw = sub3(p, v3(0.76, 0.08, -0.68));
        if (len3(pw) - 1.12 <= hit.d) {
          const dCloset = sdRoundBox(pw, v3(0.42, 0.94, 0.18), 0.02);
          const louver = Math.sin(pw.y * 28) > 0.35 && Math.abs(pw.x) < 0.34 && Math.abs(pw.y) < 0.72;
          hit.add(dCloset, louver ? [68, 38, 22] : [110, 66, 38], 0.44, 90);
        }
        const ps = sub3(p, v3(-0.92, 0.68, -0.82));
        hit.add(sdRoundedCylinder(ps, 0.075, 0.015, 0.09), isDark ? [71, 85, 105] : [254, 240, 138], isDark ? 0.35 : 0.04, 91);
      }
      if (shotIndex === 2) {
        const pe = sub3(p, v3(0.36, 0.56, -0.45));
        hit.add(sdSphere(pe, 0.28), [15, 23, 42], 0.65, 93);
        const dEyeL = sdSphere(sub3(pe, v3(-0.085, 0.04, 0.25)), 0.045);
        const dEyeR = sdSphere(sub3(pe, v3(0.085, 0.04, 0.25)), 0.045);
        hit.add(Math.min(dEyeL, dEyeR), [255, 255, 255], 0.02, 93);
      }
      return hit;
    }
  };
}

export function buildSwordDuelScene(shotIndex, phase = 0.5) {
  const jumpY = shotIndex === 1 ? Math.sin(phase * Math.PI) * 0.36 : 0;
  const slashPitch = shotIndex === 1 ? 1.28 + Math.sin(phase * Math.PI * 2) * 0.28 : shotIndex === 3 ? 0.95 : 1.15;
  const leftX = shotIndex === 1 ? -0.52 : -0.68;
  const rightX = shotIndex === 1 ? 0.52 : shotIndex === 2 ? 0.80 : 0.68;
  return {
    cam: {
      ro: v3(0, 0.34, 3.62),
      ta: v3(0, 0.08, 0),
      fov: 1.88,
      bgTop: [249, 115, 22],
      bgBot: [254, 215, 170],
      floorY: -1.04,
      floorStyle: "molten_lava",
      phase,
      floorColor1: [239, 68, 68],
      floorColor2: [249, 115, 22]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(leftX, jumpY, 0),
          yaw: 0.72,
          armRPitch: slashPitch,
          expression: shotIndex === 3 ? "smile" : shotIndex === 1 ? "angry" : "smirk",
          theme: "builderman",
          handPropR: shotIndex === 3 ? "cola" : "sword"
        })
      );
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(rightX, jumpY, 0),
          yaw: -0.72,
          roll: shotIndex === 2 ? -0.18 : 0,
          armLPitch: slashPitch,
          expression: shotIndex === 2 ? "shocked" : shotIndex === 3 ? "smile" : "grin",
          theme: "noob",
          handPropL: shotIndex === 3 ? "cola" : "sword"
        })
      );
      hit.add(sdRoundBox(sub3(p, v3(0, -0.82, 0)), v3(1.32, 0.12, 0.54), 0.022), [148, 163, 184], 0.36, 100);
      hit.add(sdRoundBox(sub3(p, v3(0, -0.70, -0.48)), v3(1.32, 0.05, 0.05), 0.012), [100, 116, 139], 0.38, 100);
      for (const side of [-1, 1]) {
        const pt = sub3(p, v3(side * 1.38, -0.22, -0.62));
        if (len3(pt) - 0.95 <= hit.d) {
          hit.add(sdRoundBox(pt, v3(0.28, 0.68, 0.28), 0.02), [100, 116, 139], 0.42, 100);
          hit.add(sdRoundBox(sub3(pt, v3(-0.14, 0.74, 0.14)), v3(0.08, 0.08, 0.08), 0.01), [148, 163, 184], 0.4, 100);
          hit.add(sdRoundBox(sub3(pt, v3(0.14, 0.74, 0.14)), v3(0.08, 0.08, 0.08), 0.01), [148, 163, 184], 0.4, 100);
        }
      }
      if (shotIndex === 1) {
        const ps = sub3(p, v3(0, 0.46 + jumpY, 0.22));
        const dSpark = Math.min(
          sdRoundBox(rotZ(ps, 0.78), v3(0.16, 0.028, 0.028), 0.01),
          sdRoundBox(rotZ(ps, -0.78), v3(0.16, 0.028, 0.028), 0.01)
        );
        hit.add(dSpark, [254, 240, 138], 0.02, 102);
      }
      return hit;
    }
  };
}

export function buildExamPanicScene(shotIndex, phase = 0.5) {
  const scribble = shotIndex === 2 ? Math.sin(phase * Math.PI * 8) * 0.24 : 0;
  const slumpPitch = shotIndex === 3 ? -0.34 : 0.08;
  return {
    cam: {
      ro: v3(shotIndex === 2 ? 0.58 : 0, 0.50, 2.65),
      ta: v3(0, 0.18, 0.12),
      fov: 1.9,
      bgTop: [219, 234, 254],
      bgBot: [254, 249, 195],
      floorY: -0.86,
      floorStyle: "checker_tile",
      floorColor1: [226, 232, 240],
      floorColor2: [208, 216, 228]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0, -0.02, -0.08),
          yaw: scribble * 0.3,
          waistPitch: slumpPitch,
          armLPitch: shotIndex === 1 ? -2.2 : shotIndex === 3 ? 0 : -0.85,
          armRPitch: shotIndex === 1 ? -2.2 : shotIndex === 3 ? 0 : -0.85 + scribble,
          expression: shotIndex === 0 ? "smile" : shotIndex === 1 ? "shocked" : shotIndex === 2 ? "angry" : "dizzy",
          theme: "bacon",
          handPropR: shotIndex === 2 ? "pencil" : null
        })
      );
      if (p.z - (-0.75) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.35, -0.96)), v3(2.8, 1.5, 0.06), 0.01), [254, 249, 232], 0.48, 114);
        const pcb = sub3(p, v3(-0.28, 0.52, -0.88));
        if (len3(pcb) - 0.98 <= hit.d) {
          hit.add(sdRoundBox(pcb, v3(0.84, 0.42, 0.028), 0.012), [146, 96, 56], 0.4, 114);
          const dSlate = sdRoundBox(sub3(pcb, v3(0, 0, 0.016)), v3(0.78, 0.36, 0.018), 0.008);
          if (dSlate < hit.d) {
            const chalkLine = Math.abs(pcb.x + 0.25) < 0.36 && (Math.abs(pcb.y - 0.12) < 0.012 || Math.abs(pcb.y - 0.02) < 0.012);
            hit.add(dSlate, chalkLine ? [241, 245, 249] : [20, 83, 45], 0.45, 114);
          }
        }
        const pck = sub3(p, v3(0.82, 0.78, -0.86));
        if (len3(pck) - 0.26 <= hit.d) {
          const qc = rotX(pck, Math.PI / 2);
          hit.add(sdRoundedCylinder(qc, 0.17, 0.015, 0.028), [225, 29, 72], 0.22, 112);
          const dDial = sdRoundedCylinder(add3(qc, v3(0, 0.014, 0)), 0.135, 0.008, 0.026);
          if (dDial < hit.d) {
            const hand = (Math.abs(pck.x) < 0.012 && pck.y > -0.01 && pck.y < 0.095) || (Math.abs(pck.y) < 0.012 && pck.x > -0.01 && pck.x < 0.075);
            hit.add(dDial, hand ? [15, 23, 42] : [255, 255, 255], 0.18, 113);
          }
        }
      }

      addDetailedDesk(hit, p, -0.40);
      const pbk = sub3(p, v3(-0.74, -0.29, 0.36));
      if (len3(pbk) - 0.34 <= hit.d) {
        hit.add(sdRoundBox(pbk, v3(0.18, 0.038, 0.22), 0.01), [37, 99, 235], 0.32, 115);
        hit.add(sdRoundBox(sub3(pbk, v3(0.02, 0.075, -0.01)), v3(0.17, 0.035, 0.21), 0.01), [225, 29, 72], 0.32, 115);
      }
      const pp = sub3(p, v3(0, -0.335, 0.42));
      const dPaper = sdRoundBox(pp, v3(0.28, 0.009, 0.32), 0.004);
      if (dPaper < hit.d) {
        let pCol = [255, 255, 255];
        if (pp.y > 0.004 && Math.abs(pp.x) < 0.22) {
          if (pp.z < -0.20 && pp.z > -0.25 && pp.x > 0.08) pCol = [239, 68, 68];
          else if (Math.abs(((pp.z + 1) * 18) % 1 - 0.5) < 0.16 && Math.abs(pp.z) < 0.20) pCol = [100, 116, 139];
        }
        hit.add(dPaper, pCol, 0.26, 111);
      }
      if (shotIndex !== 2) {
        const pPen = rotY(rotZ(sub3(p, v3(0.36, -0.32, 0.42)), Math.PI / 2), 0.25);
        hit.add(sdRoundedCylinder(pPen, 0.018, 0.004, 0.14), [250, 204, 21], 0.28, 115);
      }
      if (shotIndex === 1) {
        hit.add(sdRoundBox(rotZ(sub3(p, v3(-0.62, 0.72, 0.12)), 0.2), v3(0.085, 0.085, 0.085), 0.02), [250, 204, 21], 0.12, 116);
        hit.add(sdRoundBox(rotZ(sub3(p, v3(0.62, 0.76, 0.12)), -0.2), v3(0.085, 0.085, 0.085), 0.02), [250, 204, 21], 0.12, 116);
      }
      return hit;
    }
  };
}

export function buildRedLightScene(shotIndex, phase = 0.5) {
  const isRed = shotIndex === 1 || shotIndex === 2;
  const stride = isRed ? 0.64 : Math.sin(phase * Math.PI * 4) * 0.62;
  const wobble = shotIndex === 2 ? Math.sin(phase * Math.PI * 6) * 0.08 : 0;
  return {
    cam: {
      ro: v3(0, 0.36, 3.92),
      ta: v3(0, 0.06, 0),
      fov: 1.88,
      bgTop: isRed ? [244, 63, 94] : [52, 211, 153],
      bgBot: [254, 243, 199],
      floorY: -0.86,
      floorStyle: "sand_court",
      floorColor1: [234, 198, 138],
      floorColor2: [218, 180, 118]
    },
    sceneFn: (p) => {
      const hit = new SceneHit();
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(-0.78, isRed ? 0.14 : 0, 0.05),
          yaw: 0.12,
          waistPitch: shotIndex === 3 ? 0.42 : 0,
          armLPitch: -stride,
          armRPitch: stride,
          legLPitch: stride,
          legRPitch: -stride * 0.5,
          expression: isRed ? "shocked" : "grin",
          theme: "obby"
        })
      );
      hit.merge(
        evalAvatarSDF(p, {
          pos: v3(0.78, isRed ? 0.12 : 0, 0.05),
          yaw: -0.12,
          roll: wobble,
          waistPitch: shotIndex === 3 ? 0.42 : 0,
          armLPitch: stride,
          armRPitch: -stride,
          legLPitch: -stride * 0.5,
          legRPitch: stride,
          expression: isRed ? "shocked" : "grin",
          theme: "noob"
        })
      );
      if (p.z - (-0.75) <= hit.d) {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.25, -1.32)), v3(2.8, 1.5, 0.06), 0.01), isRed ? [254, 205, 211] : [186, 230, 253], 0.48, 121);
        const psig = sub3(p, v3(0, 0.35, -0.95));
        if (len3(psig) - 1.25 <= hit.d) {
          hit.add(sdRoundedCylinder(sub3(psig, v3(0, -0.45, 0)), 0.042, 0.008, 0.78), [51, 65, 85], 0.3, 122);
          hit.add(sdRoundBox(sub3(psig, v3(0, 0.42, 0)), v3(0.16, 0.26, 0.11), 0.025), [15, 23, 42], 0.25, 122);
          hit.add(sdSphere(sub3(psig, v3(0, 0.53, 0.095)), 0.075), isRed ? [255, 42, 62] : [71, 24, 32], isRed ? 0.02 : 0.45, 122);
          hit.add(sdSphere(sub3(psig, v3(0, 0.31, 0.095)), 0.075), !isRed ? [34, 238, 128] : [20, 64, 42], !isRed ? 0.02 : 0.45, 122);
        }
      }
      return hit;
    }
  };
}

export function renderRawPanelSet(tmpDir, force = false, shardIdx = 0, shardCount = 1, onlyPrefixes = null, shotsOnly = false) {
  fs.mkdirSync(tmpDir, { recursive: true });
  let taskCounter = 0;
  const writePng = (name, w, h, computeFn) => {
    if (shotsOnly && !/_shot_[0-3]\.png$/.test(name)) return;
    if (onlyPrefixes && !onlyPrefixes.some((p) => name.startsWith(p + "_"))) return;
    const myTask = taskCounter++;
    if (myTask % shardCount !== shardIdx) return;
    const outPath = path.join(tmpDir, name);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) return;
    const buf = applyRenderStyle(computeFn(), w, h, ACTIVE_RENDER_STYLE);
    fs.writeFileSync(outPath, encodePNG(w, h, buf));
  };

  const studioCam = {
    ro: v3(0, 0.22, 2.75),
    ta: v3(0, 0.04, 0),
    fov: 1.95,
    bgTop: [219, 234, 254],
    bgBot: [241, 245, 249],
    floorY: -0.86,
    floorStyle: "studio_grid",
    floorColor1: [182, 194, 210],
    floorColor2: [168, 182, 198]
  };

  const turnAngles = [
    ["turn_front.png", 0.0, true],
    ["turn_3q.png", 0.68, true],
    ["turn_side.png", 1.52, true]
  ];
  for (const [fname, yaw, mug] of turnAngles) {
    writePng(fname, 420, 520, () =>
      render3DViewport(
        420,
        520,
        (p) => evalAvatarSDF(p, { yaw, hasMug: mug, theme: "theo", expression: "smile" }),
        studioCam
      )
    );
  }

  const driftModes = [
    ["drift_1_fingers.png", "human-fingers", "shocked"],
    ["drift_2_lego.png", "lego-studs", "deadpan"],
    ["drift_3_voxel.png", "minecraft-voxel", "deadpan"],
    ["drift_4_locked.png", "none", "smile"]
  ];
  for (const [fname, dMode, expr] of driftModes) {
    writePng(fname, 320, 420, () =>
      render3DViewport(
        320,
        420,
        (p) =>
          evalAvatarSDF(p, {
            yaw: 0.36,
            headPitch: dMode === "lego-studs" ? 0.14 : 0,
            armLPitch: -0.48,
            armRPitch: -0.58,
            driftMode: dMode,
            expression: expr,
            theme: "theo"
          }),
        { ...studioCam, ro: v3(0, 0.26, 2.68), ta: v3(0, 0.08, 0) }
      )
    );
  }

  const classicAvatars = [
    ["avatar_noob.png", "noob", "smile", false],
    ["avatar_guest.png", "guest", "grin", false],
    ["avatar_bacon.png", "bacon", "smile", false],
    ["avatar_builderman.png", "builderman", "smirk", false],
    ["avatar_obby.png", "obby", "grin", false],
    ["avatar_theo.png", "theo", "smile", true]
  ];
  for (const [fname, thm, expr, mug] of classicAvatars) {
    writePng(fname, 260, 340, () =>
      render3DViewport(
        260,
        340,
        (p) => evalAvatarSDF(p, { yaw: 0.32, armLPitch: -0.22, armRPitch: -0.42, theme: thm, expression: expr, hasMug: mug }),
        { ...studioCam, ro: v3(0, 0.24, 2.72), ta: v3(0, 0.05, 0) }
      )
    );
  }

  const classicFaces = [
    ["face_smile.png", "smile"],
    ["face_deadpan.png", "deadpan"],
    ["face_smirk.png", "smirk"],
    ["face_grin.png", "grin"],
    ["face_shocked.png", "shocked"],
    ["face_tears.png", "tears"],
    ["face_angry.png", "angry"],
    ["face_dizzy.png", "dizzy"],
    ["face_chill.png", "chill"],
    ["face_man.png", "man_face"]
  ];
  for (const [fname, expr] of classicFaces) {
    writePng(fname, 220, 220, () =>
      render3DViewport(
        220,
        220,
        (p) => evalAvatarSDF(p, { yaw: 0.12, theme: "noob", expression: expr }),
        { ...studioCam, ro: v3(0, 0.72, 1.28), ta: v3(0, 0.69, 0), floorY: null }
      )
    );
  }

  const suites = [
    ["alarm", buildAlarmMeltdownScene],
    ["obby", buildObbySkyScene],
    ["duo", buildDuoComedyScene],
    ["cafe", buildCozyCafeScene],
    ["runway", buildRunwayDropScene],
    ["pizza", buildBurntPizzaScene],
    ["tornado", buildTornadoTowerScene],
    ["chase", buildPoliceChaseScene],
    ["doors", buildDoorsHallwayScene],
    ["sword", buildSwordDuelScene],
    ["exam", buildExamPanicScene],
    ["redlight", buildRedLightScene]
  ];

  for (const [prefix, builder] of suites) {
    for (let s = 0; s < 4; s++) {
      writePng(`${prefix}_shot_${s}.png`, 360, 640, () => {
        const { cam, sceneFn } = builder(s, 0.55);
        return render3DViewport(360, 640, sceneFn, cam);
      });
    }
    let frameIdx = 0;
    for (let s = 0; s < 4; s++) {
      for (let f = 0; f < 6; f++) {
        const phase = (f + 0.5) / 6;
        const idx = frameIdx++;
        writePng(`${prefix}_anim_${String(idx).padStart(2, "0")}.png`, 270, 480, () => {
          const { cam, sceneFn } = builder(s, phase);
          return render3DViewport(270, 480, sceneFn, cam);
        });
      }
    }
  }
}

export function buildBoardsManifest(rawDir) {
  const showcaseDir = path.join(ROOT, "assets", "showcase");
  const alarmDir = path.join(ROOT, "examples", "monday-alarm-meltdown", "assets");
  const obbyDir = path.join(ROOT, "examples", "obby-sky-run", "assets");
  const duoDir = path.join(ROOT, "examples", "duo-bestie-contrast", "assets");
  const cafeDir = path.join(ROOT, "examples", "cozy-cafe-tycoon", "assets");
  const runwayDir = path.join(ROOT, "examples", "runway-outfit-drop", "assets");
  const pizzaDir = path.join(ROOT, "examples", "burnt-pizza-slapstick", "assets");
  const tornadoDir = path.join(ROOT, "examples", "disaster-tower-tornado", "assets");
  const chaseDir = path.join(ROOT, "examples", "brookhaven-police-chase", "assets");
  const doorsDir = path.join(ROOT, "examples", "doors-flashlight-hallway", "assets");
  const swordDir = path.join(ROOT, "examples", "crossroads-sword-duel", "assets");
  const examDir = path.join(ROOT, "examples", "classroom-exam-panic", "assets");
  const redlightDir = path.join(ROOT, "examples", "red-light-freeze", "assets");
  for (const d of [showcaseDir, alarmDir, obbyDir, duoDir, cafeDir, runwayDir, pizzaDir, tornadoDir, chaseDir, doorsDir, swordDir, examDir, redlightDir]) {
    fs.mkdirSync(d, { recursive: true });
  }

  return {
    rootDir: ROOT,
    rawDir,
    turnaround: {
      outZh: path.join(showcaseDir, "momo_turnaround_sheet.zh.png"),
      outEn: path.join(showcaseDir, "momo_turnaround_sheet.en.png"),
      outDefault: [
        path.join(showcaseDir, "momo_turnaround_sheet.png"),
        path.join(alarmDir, "momo_turnaround_sheet.png")
      ],
      views: [
        { file: "turn_front.png", labelZh: "正面 0°", labelEn: "Front 0°" },
        { file: "turn_3q.png", labelZh: "斜侧 45°", labelEn: "3/4 View 45°" },
        { file: "turn_side.png", labelZh: "侧面 90°", labelEn: "Profile 90°" }
      ]
    },
    drift: {
      outZh: path.join(showcaseDir, "drift_rescue_comparison.zh.png"),
      outEn: path.join(showcaseDir, "drift_rescue_comparison.en.png"),
      outDefault: path.join(showcaseDir, "drift_rescue_comparison.png"),
      panels: [
        { file: "drift_1_fingers.png", labelZh: "× 真人手指 / 鼻子", labelEn: "× Human Fingers / Nose", r: 225, g: 29, b: 72 },
        { file: "drift_2_lego.png", labelZh: "× 乐高圆粒 / C型爪", labelEn: "× Lego Studs / C-Claw", r: 217, g: 119, b: 6 },
        { file: "drift_3_voxel.png", labelZh: "× MC 直角像素块", labelEn: "× Voxel Cube Head", r: 124, g: 58, b: 237 },
        { file: "drift_4_locked.png", labelZh: "✓ 标准 R6 方块比例", labelEn: "✓ Blocky R6 Rig", r: 5, g: 150, b: 105 }
      ]
    },
    classicAssetSheet: {
      avatarsOutZh: path.join(showcaseDir, "classic_avatars_lineup.zh.png"),
      avatarsOutEn: path.join(showcaseDir, "classic_avatars_lineup.en.png"),
      avatarsOutDefault: path.join(showcaseDir, "classic_avatars_lineup.png"),
      facesOutZh: path.join(showcaseDir, "classic_faces_atlas.zh.png"),
      facesOutEn: path.join(showcaseDir, "classic_faces_atlas.en.png"),
      facesOutDefault: path.join(showcaseDir, "classic_faces_atlas.png"),
      avatars: [
        { file: "avatar_noob.png", labelZh: "Classic Noob · 经典新手", labelEn: "Classic Noob" },
        { file: "avatar_guest.png", labelZh: "Classic Guest · 三角标夹克", labelEn: "Classic Guest" },
        { file: "avatar_bacon.png", labelZh: "Bacon Hair · 培根头", labelEn: "Bacon Hair" },
        { file: "avatar_builderman.png", labelZh: "Builder Hat · 安全帽", labelEn: "Builder Hard Hat" },
        { file: "avatar_obby.png", labelZh: "Speedrunner · 加速弹簧", labelEn: "Obby + Speed Coil" },
        { file: "avatar_theo.png", labelZh: "Story Hero · 连帽卫衣", labelEn: "Storytime Hoodie" }
      ],
      faces: [
        { file: "face_smile.png", labelZh: "Default Smile · 默认笑脸", labelEn: "Default Smile :)" },
        { file: "face_deadpan.png", labelZh: "Stare · 面无表情", labelEn: "Stare (deadpan)" },
        { file: "face_smirk.png", labelZh: "Check It · 挑眉坏笑", labelEn: "Check It Smirk" },
        { file: "face_grin.png", labelZh: "Winning Grin · 露齿笑", labelEn: "Winning Grin :D" },
        { file: "face_shocked.png", labelZh: "Shocked · 震惊大眼", labelEn: "Shocked O_O" },
        { file: "face_tears.png", labelZh: "Crying · 瀑布流泪", labelEn: "Waterfall Tears" },
        { file: "face_angry.png", labelZh: "Meanie · 愤怒皱眉", labelEn: "Meanie (angry)" },
        { file: "face_dizzy.png", labelZh: "Dizzy · 眩晕", labelEn: "Dizzy" },
        { file: "face_chill.png", labelZh: "Chill · 半眯眼", labelEn: "Chill" },
        { file: "face_man.png", labelZh: "Man Face · 男人脸", labelEn: "Man Face" }
      ]
    },
    cases: [
      {
        prefix: "alarm",
        sheetZh: path.join(alarmDir, "storyboard_contact_sheet.zh.png"),
        sheetEn: path.join(alarmDir, "storyboard_contact_sheet.en.png"),
        sheetDefault: path.join(alarmDir, "storyboard_contact_sheet.png"),
        gifPath: path.join(alarmDir, "monday_alarm_meltdown.gif"),
        mp4Path: path.join(alarmDir, "monday_alarm_meltdown.mp4"),
        shots: [
          {
            labelZh: "01 · 闹钟惊醒 (0–3.5s)",
            labelEn: "01 · 7:59 AM Hook (0–3.5s)",
            chatZh: "7:59?!",
            chatEn: "7:59?!",
            bubbleX: 186,
            bubbleY: 36,
            savePath: path.join(alarmDir, "shot_01_hook.png")
          },
          {
            labelZh: "02 · 拍停闹钟 (3.5–7.5s)",
            labelEn: "02 · Snooze Slam (3.5–7.5s)",
            chatZh: "再睡5分钟",
            chatEn: "5 more mins",
            bubbleX: 182,
            bubbleY: 38,
            savePath: path.join(alarmDir, "shot_02_slam.png")
          },
          {
            labelZh: "03 · 消息刷屏 (7.5–11.5s)",
            labelEn: "03 · 99+ Pings (7.5–11.5s)",
            chatZh: "99+ 未读?!",
            chatEn: "99+ pings?!",
            bubbleX: 165,
            bubbleY: 36,
            savePath: path.join(alarmDir, "shot_03_tears.png")
          },
          {
            labelZh: "04 · 扑倒键盘 (11.5–15s)",
            labelEn: "04 · Faceplant Loop (11.5–15s)",
            chatZh: "oof.",
            chatEn: "oof.",
            bubbleX: 156,
            bubbleY: 88,
            savePath: path.join(alarmDir, "shot_04_faceplant.png")
          }
        ]
      },
      {
        prefix: "obby",
        sheetZh: path.join(obbyDir, "obby_storyboard_sheet.zh.png"),
        sheetEn: path.join(obbyDir, "obby_storyboard_sheet.en.png"),
        sheetDefault: path.join(obbyDir, "obby_storyboard_sheet.png"),
        gifPath: path.join(obbyDir, "obby_sky_run.gif"),
        mp4Path: path.join(obbyDir, "obby_sky_run.mp4"),
        shots: [
          { labelZh: "01 · 加速弹簧起跳", labelEn: "01 · Speed Coil Jump", chatZh: "加速起飞!", chatEn: "Speed Coil!", bubbleX: 155, bubbleY: 36 },
          { labelZh: "02 · 连续浮台跳跃", labelEn: "02 · Rhythm Hops", chatZh: "稳住!", chatEn: "ez jumps", bubbleX: 160, bubbleY: 38 },
          { labelZh: "03 · 激光砖前急停", labelEn: "03 · Killbrick Stop", chatZh: "红砖别踩!", chatEn: "KILLBRICK!", bubbleX: 162, bubbleY: 38 },
          { labelZh: "04 · 旗帜点循环", labelEn: "04 · Checkpoint Loop", chatZh: "通关 GG!", chatEn: "GG!", bubbleX: 162, bubbleY: 36 }
        ]
      },
      {
        prefix: "duo",
        sheetZh: path.join(duoDir, "duo_storyboard_sheet.zh.png"),
        sheetEn: path.join(duoDir, "duo_storyboard_sheet.en.png"),
        sheetDefault: path.join(duoDir, "duo_storyboard_sheet.png"),
        gifPath: path.join(duoDir, "duo_bestie_contrast.gif"),
        mp4Path: path.join(duoDir, "duo_bestie_contrast.mp4"),
        shots: [
          { labelZh: "01 · 潮人闺蜜 vs 新手", labelEn: "01 · Y2K vs. Classic Noob", chatZh: "看镜头!", chatEn: "pose!", bubbleX: 98, bubbleY: 38 },
          { labelZh: "02 · 书包转身撞人", labelEn: "02 · Backpack Bump", chatZh: "哎呀!", chatEn: "oops!", bubbleX: 108, bubbleY: 38 },
          { labelZh: "03 · R6 刚体直挺侧倒", labelEn: "03 · Rigid Plank Tilt", chatZh: "oof", chatEn: "oof", bubbleX: 215, bubbleY: 56 },
          { labelZh: "04 · 同步死鱼眼盯镜", labelEn: "04 · Deadpan Stare", chatZh: "...", chatEn: "bruh...", bubbleX: 160, bubbleY: 40 }
        ]
      },
      {
        prefix: "cafe",
        sheetZh: path.join(cafeDir, "cafe_storyboard_sheet.zh.png"),
        sheetEn: path.join(cafeDir, "cafe_storyboard_sheet.en.png"),
        sheetDefault: path.join(cafeDir, "cafe_storyboard_sheet.png"),
        gifPath: path.join(cafeDir, "cozy_cafe_tycoon.gif"),
        mp4Path: path.join(cafeDir, "cozy_cafe_tycoon.mp4"),
        shots: [
          { labelZh: "01 · 甜点吧台登场", labelEn: "01 · Counter Pop-Up", chatZh: "欢迎光临!", chatEn: "Fresh croissants!", bubbleX: 160, bubbleY: 36 },
          { labelZh: "02 · 羊角包摆盘", labelEn: "02 · Croissant Snap", chatZh: "刚出炉!", chatEn: "Hot & crispy", bubbleX: 160, bubbleY: 38 },
          { labelZh: "03 · 递出热拿铁", labelEn: "03 · Latte Slide", chatZh: "您的拿铁!", chatEn: "One latte!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "04 · 金币弹出循环", labelEn: "04 · +999 Coins Loop", chatZh: "+999 金币!", chatEn: "+999 Coins!", bubbleX: 160, bubbleY: 36 }
        ]
      },
      {
        prefix: "runway",
        sheetZh: path.join(runwayDir, "runway_storyboard_sheet.zh.png"),
        sheetEn: path.join(runwayDir, "runway_storyboard_sheet.en.png"),
        sheetDefault: path.join(runwayDir, "runway_storyboard_sheet.png"),
        gifPath: path.join(runwayDir, "runway_outfit_drop.gif"),
        mp4Path: path.join(runwayDir, "runway_outfit_drop.mp4"),
        shots: [
          { labelZh: "01 · 灰模初始状态", labelEn: "01 · Plain Base Avatar", chatZh: "还没穿搭...", chatEn: "0 stars...", bubbleX: 160, bubbleY: 48 },
          { labelZh: "02 · 蓄力旋转起跳", labelEn: "02 · Beat-Drop Spin", chatZh: "3, 2, 1!", chatEn: "Wait for it!", bubbleX: 160, bubbleY: 44 },
          { labelZh: "03 · 重音落地换装", labelEn: "03 · Y2K Crown Reveal", chatZh: "五星换装!", chatEn: "5 Stars!!", bubbleX: 160, bubbleY: 48 },
          { labelZh: "04 · T台定格亮相", labelEn: "04 · Runway Pose", chatZh: "全场最佳!", chatEn: "Top Model!", bubbleX: 160, bubbleY: 48 }
        ]
      },
      {
        prefix: "pizza",
        sheetZh: path.join(pizzaDir, "pizza_storyboard_sheet.zh.png"),
        sheetEn: path.join(pizzaDir, "pizza_storyboard_sheet.en.png"),
        sheetDefault: path.join(pizzaDir, "pizza_storyboard_sheet.png"),
        gifPath: path.join(pizzaDir, "burnt_pizza_slapstick.gif"),
        mp4Path: path.join(pizzaDir, "burnt_pizza_slapstick.mp4"),
        shots: [
          { labelZh: "01 · 端出焦黑披萨", labelEn: "01 · Burnt Black Pizza", chatZh: "我烤好了!", chatEn: "Dinner is ready!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "02 · 顶光呆滞微笑", labelEn: "02 · Deadpan Spotlight", chatZh: ":)", chatEn: ":)", bubbleX: 160, bubbleY: 38 },
          { labelZh: "03 · 方柱手臂脱落", labelEn: "03 · Arm Detaches", chatZh: "胳膊掉了?", chatEn: "my arm...", bubbleX: 160, bubbleY: 38 },
          { labelZh: "04 · 90°刚体拍地", labelEn: "04 · 90° Statue Flop", chatZh: "oof.", chatEn: "oof.", bubbleX: 160, bubbleY: 76 }
        ]
      },
      {
        prefix: "tornado",
        sheetZh: path.join(tornadoDir, "tornado_storyboard_sheet.zh.png"),
        sheetEn: path.join(tornadoDir, "tornado_storyboard_sheet.en.png"),
        sheetDefault: path.join(tornadoDir, "tornado_storyboard_sheet.png"),
        gifPath: path.join(tornadoDir, "disaster_tower_tornado.gif"),
        mp4Path: path.join(tornadoDir, "disaster_tower_tornado.mp4"),
        shots: [
          { labelZh: "01 · 龙卷风逼近", labelEn: "01 · Tornado Spotted", chatZh: "龙卷风!!", chatEn: "TORNADO!!", bubbleX: 160, bubbleY: 36 },
          { labelZh: "02 · 抓紧护栏", labelEn: "02 · Hold the Rail", chatZh: "塔要塌了!", chatEn: "Hold on!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "03 · 极限跳柱", labelEn: "03 · Last Pillar Jump", chatZh: "救命!!", chatEn: "JUMP!!", bubbleX: 160, bubbleY: 36 },
          { labelZh: "04 · 孤柱存活", labelEn: "04 · Survived!", chatZh: "成功存活!", chatEn: "Survived!", bubbleX: 160, bubbleY: 36 }
        ]
      },
      {
        prefix: "chase",
        sheetZh: path.join(chaseDir, "chase_storyboard_sheet.zh.png"),
        sheetEn: path.join(chaseDir, "chase_storyboard_sheet.en.png"),
        sheetDefault: path.join(chaseDir, "chase_storyboard_sheet.png"),
        gifPath: path.join(chaseDir, "brookhaven_police_chase.gif"),
        mp4Path: path.join(chaseDir, "brookhaven_police_chase.mp4"),
        shots: [
          { labelZh: "01 · 抱钱袋狂奔", labelEn: "01 · Bank Heist Dash", chatZh: "溜了溜了!", chatEn: "Catch me!", bubbleX: 205, bubbleY: 38 },
          { labelZh: "02 · 警车警灯追击", labelEn: "02 · Siren Pursuit", chatZh: "站住!!", chatEn: "STOP!!", bubbleX: 105, bubbleY: 38 },
          { labelZh: "03 · 消防栓绊倒", labelEn: "03 · Hydrant Trip", chatZh: "哎哟!", chatEn: "WHOA!", bubbleX: 195, bubbleY: 38 },
          { labelZh: "04 · 铁窗拿下", labelEn: "04 · Busted!", chatZh: "已老实...", chatEn: "busted...", bubbleX: 190, bubbleY: 64 }
        ]
      },
      {
        prefix: "doors",
        sheetZh: path.join(doorsDir, "doors_storyboard_sheet.zh.png"),
        sheetEn: path.join(doorsDir, "doors_storyboard_sheet.en.png"),
        sheetDefault: path.join(doorsDir, "doors_storyboard_sheet.png"),
        gifPath: path.join(doorsDir, "doors_flashlight_hallway.gif"),
        mp4Path: path.join(doorsDir, "doors_flashlight_hallway.mp4"),
        shots: [
          { labelZh: "01 · 50号门探索", labelEn: "01 · Door 050 Check", chatZh: "第50号门...", chatEn: "Door 50...", bubbleX: 138, bubbleY: 38 },
          { labelZh: "02 · 走廊闪灯", labelEn: "02 · Lights Flicker", chatZh: "灯闪了?!", chatEn: "Flicker?!", bubbleX: 138, bubbleY: 38 },
          { labelZh: "03 · 身后白眼", labelEn: "03 · Eyes Behind", chatZh: "身后有东西!", chatEn: "BEHIND ME!", bubbleX: 138, bubbleY: 38 },
          { labelZh: "04 · 极限躲木柜", labelEn: "04 · Closet Hide", chatZh: "快躲衣柜!", chatEn: "HIDE!!", bubbleX: 195, bubbleY: 38 }
        ]
      },
      {
        prefix: "sword",
        sheetZh: path.join(swordDir, "sword_storyboard_sheet.zh.png"),
        sheetEn: path.join(swordDir, "sword_storyboard_sheet.en.png"),
        sheetDefault: path.join(swordDir, "sword_storyboard_sheet.png"),
        gifPath: path.join(swordDir, "crossroads_sword_duel.gif"),
        mp4Path: path.join(swordDir, "crossroads_sword_duel.mp4"),
        shots: [
          { labelZh: "01 · 石桥拔剑", labelEn: "01 · Bridge Standoff", chatZh: "来1v1!", chatEn: "1v1 Duel!", bubbleX: 105, bubbleY: 38 },
          { labelZh: "02 · 空中拼刀火花", labelEn: "02 · Mid-Air Clash", chatZh: "当!!", chatEn: "CLANG!!", bubbleX: 160, bubbleY: 32 },
          { labelZh: "03 · 悬崖险情", labelEn: "03 · Ledge Knockback", chatZh: "要掉岩浆了!", chatEn: "WHOA!", bubbleX: 215, bubbleY: 38 },
          { labelZh: "04 · 汽水言和", labelEn: "04 · Soda Truce", chatZh: "干杯 GG!", chatEn: "GG Truce!", bubbleX: 160, bubbleY: 38 }
        ]
      },
      {
        prefix: "exam",
        sheetZh: path.join(examDir, "exam_storyboard_sheet.zh.png"),
        sheetEn: path.join(examDir, "exam_storyboard_sheet.en.png"),
        sheetDefault: path.join(examDir, "exam_storyboard_sheet.png"),
        gifPath: path.join(examDir, "classroom_exam_panic.gif"),
        mp4Path: path.join(examDir, "classroom_exam_panic.mp4"),
        shots: [
          { labelZh: "01 · 自信接卷", labelEn: "01 · Confident Start", chatZh: "稳拿满分!", chatEn: "Easy A+!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "02 · 看题傻眼", labelEn: "02 · Question 1 Shock", chatZh: "这考的啥?!", chatEn: "WHAT IS THIS?!", bubbleX: 160, bubbleY: 36 },
          { labelZh: "03 · 握笔狂写", labelEn: "03 · 2x Speed Scribble", chatZh: "先写个解!", chatEn: "2 mins left!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "04 · 交卷宕机", labelEn: "04 · Brain KO", chatZh: "大脑已空...", chatEn: "brain empty", bubbleX: 160, bubbleY: 42 }
        ]
      },
      {
        prefix: "redlight",
        sheetZh: path.join(redlightDir, "redlight_storyboard_sheet.zh.png"),
        sheetEn: path.join(redlightDir, "redlight_storyboard_sheet.en.png"),
        sheetDefault: path.join(redlightDir, "redlight_storyboard_sheet.png"),
        gifPath: path.join(redlightDir, "red_light_freeze.gif"),
        mp4Path: path.join(redlightDir, "red_light_freeze.mp4"),
        shots: [
          { labelZh: "01 · 绿灯冲刺", labelEn: "01 · Green Light Sprint", chatZh: "绿灯快冲!", chatEn: "Green Light!", bubbleX: 160, bubbleY: 38 },
          { labelZh: "02 · 红灯急停", labelEn: "02 · Red Light Freeze", chatZh: "别动!!", chatEn: "RED LIGHT!!", bubbleX: 160, bubbleY: 34 },
          { labelZh: "03 · 单腿摇晃", labelEn: "03 · One-Leg Wobble", chatZh: "你别晃啊!", chatEn: "don't move...", bubbleX: 195, bubbleY: 36 },
          { labelZh: "04 · 飞扑过线", labelEn: "04 · Finish Dive", chatZh: "压线过关!", chatEn: "SAFE!!", bubbleX: 160, bubbleY: 42 }
        ]
      }
    ]
  };
}

// ---------- Declarative Custom Episode 3D Video Engine (--spec <episode.json> --out-dir <dir>) ----------
function vecFromArr(arr, fallback = v3(0, 0, 0)) {
  if (!Array.isArray(arr) || arr.length < 3) return fallback;
  return v3(Number(arr[0]) || 0, Number(arr[1]) || 0, Number(arr[2]) || 0);
}

function lerpVec(a, b, t) {
  return v3(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
}

// ---------- Free looks (look_kit) mapped onto the Roblox rig ----------
const ROBLOX_TOPS = {
  hoodie: { outfitStyle: "hoodie", sleeves: "long", details: ["hood", "kangaroo", "cuffs"] },
  tee: { outfitStyle: "tee", sleeves: "short", details: [] },
  shirt: { outfitStyle: "shirt", sleeves: "long", details: ["buttons", "collar"] },
  jacket: { outfitStyle: "jacket", sleeves: "long", details: ["cuffs"] },
  sweater: { outfitStyle: "sweater", sleeves: "long", details: ["cuffs"] },
  tank: { outfitStyle: "tank", sleeves: "none", details: [] },
  dress: { outfitStyle: "dress", sleeves: "short", details: [] },
  suit: { outfitStyle: "suit", sleeves: "long", details: ["cuffs"] },
  coat: { outfitStyle: "coat", sleeves: "long", details: ["buttons", "belt"] },
  jersey: { outfitStyle: "jersey", sleeves: "short", details: [] },
  tunic: { outfitStyle: "sweater", sleeves: "long", details: ["belt"] },
  lab_coat: { outfitStyle: "lab_coat", sleeves: "long", details: [] },
  scrubs: { outfitStyle: "scrubs", sleeves: "short", details: [] },
  puffer: { outfitStyle: "puffer", sleeves: "long", details: [] },
  tracksuit: { outfitStyle: "tracksuit", sleeves: "long", details: [] },
  robe: { outfitStyle: "wizard_robe", sleeves: "long", details: [] },
  armor: { outfitStyle: "knight", sleeves: "long", details: [] },
  hanfu: { outfitStyle: "hanfu", sleeves: "long", details: [] },
  qipao: { outfitStyle: "qipao", sleeves: "short", details: [] },
  sailor: { outfitStyle: "sailor", sleeves: "short", details: [] },
  gown: { outfitStyle: "gown", sleeves: "short", details: [] },
  kimono_wrap: { outfitStyle: "kungfu", sleeves: "long", details: [] }
};
const ROBLOX_HATS = { cap: "cap", beanie: "beanie", crown: "crown", hardhat: "hardhat_yellow", tophat: "tophat", headphones: "headphones", chef: "toque_white", bow: "bow" };
for (const hat of EXTRA_HAT_SET) if (!ROBLOX_HATS[hat]) ROBLOX_HATS[hat] = hat;
const PATTERN_DETAILS = { stripes: "stripes", plaid: "plaid", star: "star_gold", heart: "heart" };

/** A resolved look (look_kit) as a Roblox palette override on top of the theme's preset. */
const HAIR_SAFE_HATS = new Set(["headphones", "bow", "halo", "hair_clip", "hair_pin", "flower", "cat_ears", "bunny_ears", "bear_ears", "devil_horns", "alien_antennae", "sweatband", "ninja_headband", "headset_mic", "head_mirror", "tiara", "sprout"]);
function lookToRobloxPalette(entry, theme) {
  if (!entry) return null;
  const base = getCastPreset(theme);
  const out = {};
  if (entry.variant) for (const k of ["top", "trim", "accent", "pants", "shoes", "hairColor"]) if (Array.isArray(base[k])) out[k] = colorway(base[k], entry.variant);
  const L = entry.look;
  if (!L) return out;
  const full = entry.mode === "auto";
  const has = (k) => full || (L.given || []).includes(k);
  if (has("top") && L.top) {
    out.top = L.top;
    out.trim = lookShade(L.top, 0.78);
  }
  if (has("accent") && L.accent) out.accent = L.accent;
  if (has("pants") && L.pants) out.pants = L.pants;
  if (has("shoes") && L.shoes) out.shoes = L.shoes;
  if (has("skin") && L.skin) out.skin = L.skin;
  if (has("hair") && L.hair) out.hairColor = L.hair;
  if (has("hairStyle") && L.hairStyle) {
    out.hairStyle = L.hairStyle;
    if (L.hairStyle === "bald") out.hairColor = null;
    else if (!out.hairColor && !base.hairColor) out.hairColor = [66, 40, 26];
  } else if (out.hairColor && (!base.hairStyle || base.hairStyle === "bald")) out.hairStyle = "short";
  let details = null;
  if (has("topStyle") && ROBLOX_TOPS[L.topStyle]) {
    const t = ROBLOX_TOPS[L.topStyle];
    out.outfitStyle = t.outfitStyle;
    out.sleeves = t.sleeves;
    details = t.details.slice();
  }
  if (has("pattern") && L.pattern) {
    details = details || (base.details || []).filter((d) => !Object.values(PATTERN_DETAILS).includes(d));
    if (PATTERN_DETAILS[L.pattern]) details.push(PATTERN_DETAILS[L.pattern]);
  }
  if (has("pantsStyle") && L.pantsStyle === "overalls") details = [...(details || base.details || []).filter((d) => d !== "kangaroo"), "overalls"];
  if (details) out.details = details;
  if (has("pantsStyle") && (L.pantsStyle === "shorts" || L.pantsStyle === "skirt")) out.legStyle = L.pantsStyle;
  if (has("topStyle") && L.topStyle === "dress") {
    out.legStyle = "skirt";
    out.pants = out.top || base.top;
  }
  if (has("hat")) {
    out.hat = L.hat ? ROBLOX_HATS[L.hat] || null : null;
    out.hatColor = L.hatColor || null;
  }
  if (has("features")) out.features = (L.features || []).slice();
  // Hats sit on the crown: volume on top of the head (curls, spikes, a bun) goes under them.
  const hat = out.hat !== undefined ? out.hat : base.hat;
  const style = out.hairStyle || base.hairStyle;
  if (hat && !HAIR_SAFE_HATS.has(hat) && ["curly", "spiky", "bun", "messy", "side_part"].includes(style)) out.hairStyle = "short";
  return out;
}

/** The 3D theme the renderer dresses a cast member in (archetype, theme3d and auto looks resolved). */
export function castThemeOf(c = {}) {
  const vis = c.visualDNA && typeof c.visualDNA === "object" ? c.visualDNA : {};
  const explicit = splitVariant(vis.theme3d || c.theme3d || c.theme || "").theme;
  const arch = vis.archetype || c.archetype;
  if (isAutoTheme(explicit) || (!explicit && isAutoTheme(arch))) return "theo";
  return mapArchetypeTo3DTheme(arch, explicit);
}

/**
 * Looks of an episode's cast, exactly as the renderer dresses them: one entry per cast member
 * ({ mode, look, variant } or null for a plain preset). Auto looks stay clear of the presets.
 */
export function resolveEpisodeLooks(specData = {}) {
  const castList = Array.isArray(specData.cast) ? specData.cast : [];
  return resolveCastLooks(castList, { platform: "roblox", seed: episodeLookSeed(specData), topOf: (i) => getCastPreset(castThemeOf(castList[i])).top });
}

/** One line per dressed cast member, for shot lists and prompts. */
export function describeEpisodeLooks(specData = {}, lang = "zh") {
  const castList = Array.isArray(specData.cast) ? specData.cast : [];
  return resolveEpisodeLooks(specData)
    .map((e, i) => {
      if (!e) return null;
      const c = castList[i] || {};
      const who = c.name || c.id || `#${i + 1}`;
      if (e.look) return `${who}: ${describeLook(e.look, lang)}`;
      return lang === "zh" ? `${who}: 配色变体 ${e.variant}` : `${who}: colourway ${e.variant}`;
    })
    .filter(Boolean);
}

function mapArchetypeTo3DTheme(arch = "", explicitTheme = "") {
  if (explicitTheme) return explicitTheme;
  const map = {
    "chibi-plush": "commuter",
    "classic-noob": "noob",
    "bacon-hair": "bacon",
    "classic-guest": "guest",
    builderman: "builderman",
    "ugc-streetwear": "y2k",
    "corporate-worker": "theo",
    "cozy-chef": "chef",
    "obby-runner": "obby",
    "zombie-r6": "zombie"
  };
  return map[arch] || arch || "theo";
}

function addDeclarativeBackdrop(hit, p, backdrop = "studio", phase = 0.5) {
  if (backdrop === "bedroom") {
    addBedroomBackdrop(hit, p);
  } else if (backdrop === "subway_car") {
    // Lipschitz-exact bound covering seats out to z = -0.50 (prevents front-edge seat striping!)
    if (p.z - (-0.42) <= hit.d) {
      hit.add(sdRoundBox(sub3(p, v3(0, 0.42, -1.18)), v3(2.8, 1.48, 0.07), 0.01), [219, 228, 238], 0.44, 19);
      hit.add(sdRoundBox(sub3(p, v3(0, 0.52, -1.08)), v3(2.7, 0.04, 0.03), 0.01), [249, 115, 22], 0.25, 20);
      for (const wx of [-1.05, 0.0, 1.05]) {
        const pw = sub3(p, v3(wx, 0.88, -1.08));
        if (len3(pw) - 0.65 <= hit.d) {
          hit.add(sdRoundBox(pw, v3(0.42, 0.26, 0.035), 0.03), [71, 85, 105], 0.22, 19);
          hit.add(sdRoundBox(sub3(pw, v3(0, 0, 0.014)), v3(0.36, 0.20, 0.025), 0.02), [56, 189, 248], 0.06, 19);
        }
      }
      // Teal & slate subway seats along back wall
      hit.add(sdRoundBox(sub3(p, v3(0.62, -0.46, -0.78)), v3(0.48, 0.08, 0.26), 0.025), [13, 148, 136], 0.26, 20);
      hit.add(sdRoundBox(sub3(p, v3(0.62, -0.20, -0.98)), v3(0.48, 0.24, 0.07), 0.025), [13, 148, 136], 0.26, 20);
      hit.add(sdRoundBox(sub3(p, v3(-0.92, -0.46, -0.78)), v3(0.48, 0.08, 0.26), 0.025), [100, 116, 139], 0.34, 20);
    }
    // Overhead grab rail & 3 amber commuter straps (docked cleanly to raised 1x2x1 block hand height!)
    if (Math.max(0.98 - p.y, Math.abs(p.z - 0.04) - 0.18) <= hit.d) {
      hit.add(sdRoundBox(sub3(p, v3(0, 1.30, 0.04)), v3(2.2, 0.03, 0.03), 0.012), [203, 213, 225], 0.16, 20);
      for (const sx of [-0.72, 0.0, 0.72]) {
        const swing = sx === 0 ? Math.sin(phase * Math.PI * 2) * 0.08 : 0;
        const ps = rotZ(sub3(p, v3(sx, 1.12, 0.04)), swing);
        hit.add(sdRoundBox(sub3(ps, v3(0, 0.08, 0)), v3(0.022, 0.10, 0.022), 0.008), [148, 163, 184], 0.25, 20);
        hit.add(sdRoundBox(sub3(ps, v3(0, -0.06, 0)), v3(0.088, 0.055, 0.025), 0.018), [245, 158, 11], 0.20, 20);
      }
    }
  } else if (backdrop === "adoption_plaza" || backdrop === "plaza") {
    if (p.z - (-0.65) <= hit.d) {
      hit.add(sdRoundBox(sub3(p, v3(0, 0.38, -1.18)), v3(2.8, 1.5, 0.06), 0.01), [250, 245, 255], 0.45, 38);
      const pa = sub3(p, v3(0, 0.28, -1.04));
      const dArch = Math.max(
        sdRoundedCylinder(rotX(pa, Math.PI / 2), 1.08, 0.03, 0.05),
        -sdRoundedCylinder(rotX(pa, Math.PI / 2), 0.92, 0.02, 0.09),
        -(pa.y + 0.85)
      );
      hit.add(dArch, [56, 189, 248], 0.05, 51);
    }
    if (backdrop === "adoption_plaza") {
      // Pastel pedestal in center-front for egg/pet showcase
      hit.add(sdRoundedCylinder(sub3(p, v3(0.22, -0.68, 0.28)), 0.34, 0.025, 0.16), [233, 213, 255], 0.24, 50);
      hit.add(sdRoundedCylinder(sub3(p, v3(0.22, -0.50, 0.28)), 0.28, 0.02, 0.03), [255, 255, 255], 0.18, 50);
    }
  } else if (backdrop === "convenience_store") {
    if (p.z - (-0.55) <= hit.d) {
      hit.add(sdRoundBox(sub3(p, v3(0, 0.38, -1.08)), v3(2.8, 1.5, 0.06), 0.01), [241, 245, 249], 0.44, 44);
      // Neon 24H header stripe (green / orange / blue)
      hit.add(sdRoundBox(sub3(p, v3(0, 1.12, -0.98)), v3(2.4, 0.06, 0.04), 0.01), [16, 185, 129], 0.05, 44);
      hit.add(sdRoundBox(sub3(p, v3(0, 1.00, -0.98)), v3(2.4, 0.05, 0.04), 0.01), [249, 115, 22], 0.05, 44);
      // Stocked snack shelf on right
      const psh = sub3(p, v3(0.82, 0.22, -0.88));
      if (len3(psh) - 0.85 <= hit.d) {
        hit.add(sdRoundBox(psh, v3(0.46, 0.56, 0.12), 0.015), [203, 213, 225], 0.32, 45);
        for (const [bx, by, col] of [[-0.22, 0.28, [239, 68, 68]], [0.0, 0.28, [59, 130, 246]], [0.22, 0.28, [250, 204, 21]], [-0.18, -0.05, [16, 185, 129]], [0.14, -0.05, [244, 114, 182]]]) {
          hit.add(sdRoundBox(sub3(psh, v3(bx, by, 0.06)), v3(0.08, 0.11, 0.06), 0.012), col, 0.24, 45);
        }
      }
    }
    // Convenience store counter
    hit.add(sdRoundBox(sub3(p, v3(0, -0.58, 0.44)), v3(1.34, 0.26, 0.40), 0.02), [226, 232, 240], 0.32, 40);
    hit.add(sdRoundBox(sub3(p, v3(0, -0.32, 0.44)), v3(1.38, 0.035, 0.44), 0.015), [248, 250, 252], 0.20, 40);
  } else if (backdrop === "supermarket_aisle") {
    // Left and right supermarket shelves stocked with colorful blocky packages
    for (const side of [-1, 1]) {
      const ps = sub3(p, v3(side * 1.46, 0.12, -0.35));
      if (len3(ps) - 1.55 <= hit.d) {
        hit.add(sdRoundBox(ps, v3(0.20, 0.96, 1.02), 0.02), [226, 232, 240], 0.34, 45);
        for (const sy of [-0.36, 0.08, 0.52]) {
          const col = sy > 0.3 ? [239, 68, 68] : sy > -0.1 ? [14, 165, 233] : [250, 204, 21];
          hit.add(sdRoundBox(sub3(ps, v3(-side * 0.13, sy, 0.12)), v3(0.10, 0.12, 0.78), 0.02), col, 0.22, 45);
        }
      }
    }
  } else if (backdrop === "neon_tower") {
    // Open-front horseshoe neon tower shaft rings (clipped at p.z <= -0.18 so rings NEVER cut across the actor's face!)
    for (let i = -2; i <= 2; i++) {
      const ry = i * 0.66 - ((phase * 0.66) % 0.66);
      const pr = sub3(p, v3(0, ry, -0.42));
      if (Math.abs(pr.y) - 0.12 <= hit.d && p.z - (-0.18) <= hit.d) {
        const dShell = Math.max(sdRoundedCylinder(pr, 1.38, 0.02, 0.042), -sdRoundedCylinder(pr, 1.22, 0.01, 0.08));
        const dOpenFront = Math.max(dShell, p.z - (-0.18));
        hit.add(dOpenFront, i & 1 ? [168, 85, 247] : [56, 189, 248], 0.04, 51);
      }
    }
  }
}

function addDeclarativeProp(hit, p, prop, phase = 0.5) {
  if (prop.visible === false) return;
  if (Array.isArray(prop.visiblePhase) && prop.visiblePhase.length >= 2) {
    if (phase < Number(prop.visiblePhase[0]) || phase > Number(prop.visiblePhase[1])) return;
  }
  const s0 = prop.scale !== undefined ? Number(prop.scale) : 1.0;
  const s1 = prop.scaleTo !== undefined ? Number(prop.scaleTo) : s0;
  const scale = mix(s0, s1, smoothstep(0, 1, phase));
  if (scale <= 0.02) return;

  const p0 = vecFromArr(prop.pos, v3(0, -0.3, 0.4));
  const p1 = prop.moveTo ? vecFromArr(prop.moveTo, p0) : p0;
  const center = lerpVec(p0, p1, smoothstep(0, 1, phase));
  const q = mul3(rotY(sub3(p, center), Number(prop.yaw) || 0), 1 / scale);
  const sMul = scale;
  const t = prop.type || "box";

  if (t === "mystery_egg") {
    if ((len3(q) - 0.48) * sMul > hit.d) return;
    if (prop.state === "hatched") {
      hit.add(sdRoundedCylinder(sub3(q, v3(-0.14, -0.06, 0)), 0.16, 0.03, 0.08) * sMul, [248, 250, 252], 0.18, 52);
      hit.add(sdRoundedCylinder(sub3(q, v3(0.14, -0.06, 0)), 0.16, 0.03, 0.08) * sMul, [248, 250, 252], 0.18, 52);
    } else {
      const wobble = prop.state === "cracking" ? Math.sin(phase * Math.PI * 8) * 0.12 : 0;
      const qe = rotZ(q, wobble);
      const dEgg = (len3(v3(qe.x / 0.20, qe.y / 0.26, qe.z / 0.20)) - 1.0) * 0.20 * sMul;
      const crack = Math.abs(qe.y - Math.sin(qe.x * 18) * 0.03) < 0.022;
      hit.add(dEgg, crack ? [56, 189, 248] : [248, 250, 252], crack ? 0.03 : 0.16, 52);
    }
  } else if (t === "neon_dragon") {
    const orbitX = prop.orbit ? Math.cos(phase * Math.PI * 2) * 0.34 : 0;
    const orbitY = Math.sin(phase * Math.PI * 4) * 0.05;
    const qd = sub3(q, v3(orbitX, orbitY, 0));
    if ((len3(qd) - 0.52) * sMul > hit.d) return;
    // Blocky SmoothPlastic head & body + 2D dot eyes + cyan neon horns & flapping flat geometric wing plates
    hit.add(sdRoundBox(qd, v3(0.12, 0.10, 0.14), 0.03) * sMul, [248, 250, 252], 0.18, 53);
    const ph = sub3(qd, v3(0, 0.12, 0.10));
    const dHead = sdRoundBox(ph, v3(0.11, 0.095, 0.11), 0.028) * sMul;
    if (dHead < hit.d) {
      const isEye = ph.z > 0.08 && Math.abs(Math.abs(ph.x) - 0.045) < 0.02 && Math.abs(ph.y - 0.01) < 0.025;
      hit.add(dHead, isEye ? [15, 23, 42] : [255, 255, 255], 0.18, 53);
    }
    hit.add(sdRoundBox(sub3(ph, v3(-0.06, 0.11, -0.02)), v3(0.022, 0.045, 0.022), 0.006) * sMul, [56, 189, 248], 0.03, 53);
    hit.add(sdRoundBox(sub3(ph, v3(0.06, 0.11, -0.02)), v3(0.022, 0.045, 0.022), 0.006) * sMul, [56, 189, 248], 0.03, 53);
    const flap = Math.sin(phase * Math.PI * 6) * 0.38;
    const pwL = rotZ(sub3(qd, v3(-0.18, 0.06, -0.02)), -flap);
    const pwR = rotZ(sub3(qd, v3(0.18, 0.06, -0.02)), flap);
    hit.add(Math.min(sdRoundBox(pwL, v3(0.14, 0.018, 0.09), 0.008), sdRoundBox(pwR, v3(0.14, 0.018, 0.09), 0.008)) * sMul, [56, 189, 248], 0.04, 53);
  } else if (t === "trade_popup") {
    const count = clamp(Number(prop.count) || 1, 1, 4);
    // Framed left/right margin offsets so popup cards surround the character without covering their face!
    const offsets = [v3(-0.54, 0.32, 0.04), v3(0.54, 0.26, 0.04), v3(-0.48, -0.22, 0.06), v3(0.48, -0.26, 0.06)];
    for (let i = 0; i < count; i++) {
      const qp = sub3(q, count === 1 ? v3(0, 0, 0) : offsets[i]);
      if ((len3(qp) - 0.42) * sMul <= hit.d) {
        hit.add(sdRoundBox(qp, v3(0.25, 0.15, 0.018), 0.018) * sMul, [30, 41, 59], 0.20, 54);
        hit.add(sdRoundBox(sub3(qp, v3(-0.095, -0.055, 0.018)), v3(0.08, 0.04, 0.012), 0.01) * sMul, [34, 197, 94], 0.04, 54);
        hit.add(sdRoundBox(sub3(qp, v3(0.095, -0.055, 0.018)), v3(0.08, 0.04, 0.012), 0.01) * sMul, [244, 63, 94], 0.04, 54);
      }
    }
  } else if (t === "shopping_cart") {
    if ((len3(q) - 0.92) * sMul > hit.d) return;
    // Open wire/slatted metallic basket so seated passengers and pusher hands read clearly!
    let dCart = sdRoundBox(sub3(q, v3(0, -0.18, 0)), v3(0.36, 0.028, 0.44), 0.012); // bottom tray
    for (const sx of [-0.34, 0.34]) {
      for (const sz of [-0.42, 0.42]) {
        dCart = Math.min(dCart, sdRoundBox(sub3(q, v3(sx, 0.04, sz)), v3(0.026, 0.22, 0.026), 0.008)); // 4 corner posts
      }
      for (const ry of [-0.04, 0.10, 0.24]) {
        dCart = Math.min(dCart, sdRoundBox(sub3(q, v3(sx, ry, 0)), v3(0.022, 0.020, 0.42), 0.008)); // side rails
      }
    }
    for (const sz of [-0.42, 0.42]) {
      for (const ry of [0.06, 0.24]) {
        dCart = Math.min(dCart, sdRoundBox(sub3(q, v3(0, ry, sz)), v3(0.34, 0.022, 0.022), 0.008)); // front/back rails
      }
    }
    // Rear handle risers + bright red push-bar
    for (const sx of [-0.30, 0.30]) {
      dCart = Math.min(dCart, sdRoundBox(rotX(sub3(q, v3(sx, 0.32, -0.46)), -0.35), v3(0.022, 0.12, 0.022), 0.008));
    }
    hit.add(dCart * sMul, [203, 213, 225], 0.14, 85);
    hit.add(sdRoundBox(sub3(q, v3(0, 0.40, -0.50)), v3(0.34, 0.034, 0.034), 0.014) * sMul, [239, 68, 68], 0.18, 85);
    for (const sx of [-0.28, 0.28]) {
      for (const sz of [-0.32, 0.32]) {
        hit.add(sdRoundedCylinder(rotZ(sub3(q, v3(sx, -0.28, sz)), Math.PI / 2), 0.075, 0.015, 0.028) * sMul, [30, 41, 59], 0.4, 85);
      }
    }
  } else if (t === "ramen_cup") {
    if ((len3(q) - 0.45) * sMul > hit.d) return;
    const tipped = prop.spilled ? rotZ(q, 1.15) : q;
    const dCup = sdRoundedCylinder(tipped, 0.13, 0.02, 0.16) * sMul;
    hit.add(dCup, Math.abs(tipped.y) < 0.055 ? [239, 68, 68] : [255, 255, 255], 0.22, 86);
    hit.add(sdRoundedCylinder(sub3(tipped, v3(0, 0.15, 0)), 0.115, 0.008, 0.018) * sMul, [250, 204, 21], 0.3, 86);
    if (prop.spilled) {
      for (const nx of [-0.18, -0.06, 0.06]) {
        hit.add(sdRoundBox(sub3(q, v3(0.24 + nx * 0.4, -0.11, nx)), v3(0.14, 0.022, 0.025), 0.01) * sMul, [253, 224, 71], 0.28, 86);
      }
    }
    if (prop.tagged) {
      hit.add(sdRoundBox(sub3(q, v3(0.08, 0.04, 0.14)), v3(0.11, 0.065, 0.015), 0.008) * sMul, [250, 204, 21], 0.16, 86);
    }
  } else if (t === "laser_bar") {
    const ql = prop.spin ? rotY(q, phase * Math.PI * 2) : q;
    hit.add(sdRoundBox(ql, v3(0.92, 0.045, 0.065), 0.015) * sMul, [255, 38, 56], 0.03, 32);
    hit.add(sdRoundedCylinder(ql, 0.10, 0.02, 0.09) * sMul, [30, 41, 59], 0.25, 32);
  } else if (t === "glass_pad") {
    if (prop.broken && phase > 0.45) return;
    const flash = prop.flicker && Math.sin(phase * Math.PI * 8) > 0;
    const frame = Math.max(sdRoundBox(q, v3(0.54, 0.062, 0.54), 0.022), -sdRoundBox(q, v3(0.42, 0.09, 0.42), 0.01));
    hit.add(frame * sMul, flash ? [244, 63, 94] : [56, 189, 248], 0.06, 31);
    hit.add(sdRoundBox(q, v3(0.43, 0.032, 0.43), 0.01) * sMul, flash ? [251, 113, 133] : [186, 230, 253], 0.08, 31);
  } else if (t === "checkout_gate") {
    if ((len3(q) - 1.1) * sMul > hit.d) return;
    hit.add(sdRoundBox(sub3(q, v3(-0.62, 0, 0)), v3(0.14, 0.36, 0.32), 0.02) * sMul, [51, 65, 85], 0.3, 87);
    const swing = prop.crashed ? phase * 1.35 : 0;
    hit.add(sdRoundBox(rotY(sub3(q, v3(0, 0.12, 0)), swing), v3(0.55, 0.04, 0.04), 0.012) * sMul, [239, 68, 68], 0.18, 87);
  } else if (t === "alarm_clock") {
    addTwinBellAlarmClock(hit, p, center, prop.squash || 1.0, prop.tilt || 0);
  } else if (t === "laptop") {
    addOpenLaptop(hit, p, center);
  } else {
    // Generic platform / box / cylinder fallback so declarative "platform" or "box" props always render!
    const sz = vecFromArr(prop.size, t === "platform" ? v3(0.56, 0.07, 0.56) : v3(0.24, 0.24, 0.24));
    if ((len3(q) - (len3(sz) + 0.15)) * sMul > hit.d) return;
    const col = Array.isArray(prop.color) ? prop.color : t === "platform" ? [56, 189, 248] : [226, 232, 240];
    hit.add(sdRoundBox(q, sz, 0.024) * sMul, col, prop.roughness ?? 0.22, 94);
  }
}

const CYCLE_HZ = { walk: 0.95, run: 1.5, sprint: 1.9, push_cart: 0.9, zombie_walk: 0.6 };

/**
 * Resolve one actor's pose at a moment of the shot.
 * phase = normalized shot time (eased one-shot actions), tSec = seconds since the shot
 * started (cyclic motion, breathing, blinks). When tSec is omitted the legacy phase-only
 * behaviour is kept for backward compatibility.
 */
function resolveActorMotion(actor = {}, phase = 0.5, tSec = null, shotCtx = null) {
  const timeBased = tSec !== null && tSec !== undefined && Number.isFinite(Number(tSec));
  const t = timeBased ? Number(tSec) * clamp(Number(actor.slowmo ?? 1) || 1, 0.1, 2) : 0;
  const seed = hash01(actor.castId || actor.id || "actor");
  const moveWin = Array.isArray(actor.moveWindow) ? actor.moveWindow : [0, 1];
  const moveU = clamp((phase - Number(moveWin[0] || 0)) / Math.max(0.05, Number(moveWin[1] ?? 1) - Number(moveWin[0] || 0)), 0, 1);
  const pStart = actorStartMark(actor);
  const pEnd = vecFromArr(actor.toPos || actor.pos, pStart);
  const travel = len3(sub3(pEnd, pStart));
  const pos = lerpVec(pStart, pEnd, smoothstep(0, 1, moveU));
  const yaw = mix(Number(actor.fromYaw ?? actor.yaw ?? 0), Number(actor.toYaw ?? actor.yaw ?? 0), smoothstep(0, 1, phase));
  let roll = mix(Number(actor.fromRoll ?? actor.roll ?? 0), Number(actor.toRoll ?? actor.roll ?? 0), smoothstep(0, 1, phase));
  let waistPitch = Number(actor.waistPitch) || 0;
  let headYaw = Number(actor.headYaw) || 0;
  let headPitch = Number(actor.headPitch) || 0;
  let armLPitch = -0.12;
  let armRPitch = -0.15;
  let legLPitch = 0;
  let legRPitch = 0;

  let pose = actor.pose || "idle";
  // An idle actor that is told to travel walks there instead of gliding.
  const moving = travel > 0.15 && moveU > 0 && moveU < 1;
  if (pose === "idle" && moving) pose = travel / Math.max(0.3, (Number(moveWin[1] ?? 1) - Number(moveWin[0] || 0))) > 1.6 ? "run" : "walk";
  const cycHz = CYCLE_HZ[pose] || 1.0;
  const cyc = timeBased ? Math.sin(2 * Math.PI * cycHz * t + seed * 6.28) : Math.sin(phase * Math.PI * 4);
  if (pose === "walk" || pose === "run" || pose === "sprint") {
    const amp = pose === "walk" ? 0.45 : 0.75;
    armLPitch = cyc * amp;
    armRPitch = -cyc * amp;
    legLPitch = -cyc * amp;
    legRPitch = cyc * amp;
    if (timeBased) pos.y += Math.abs(Math.sin(2 * Math.PI * cycHz * t + seed * 6.28)) * (pose === "walk" ? 0.02 : 0.045);
  } else if (pose === "jump" || pose === "hop") {
    pos.y += Math.sin(phase * Math.PI) * 0.42;
    armLPitch = -0.85;
    armRPitch = 0.65;
    legLPitch = 0.45;
    legRPitch = -0.45;
  } else if (pose === "cheer") {
    armLPitch = 2.65;
    armRPitch = 2.65;
    pos.y += Math.abs(timeBased ? Math.sin(2 * Math.PI * 1.1 * t) : Math.sin(phase * Math.PI * 2)) * 0.12;
  } else if (pose === "wave" || pose === "swat") {
    armRPitch = 1.95 + (timeBased ? Math.sin(2 * Math.PI * 1.7 * t) : Math.sin(phase * Math.PI * 6)) * 0.38;
  } else if (pose === "slam") {
    const t = smoothstep(0.1, 0.7, phase);
    armRPitch = mix(2.1, 0.85, t);
    waistPitch = t * 0.22;
  } else if (pose === "pour") {
    armRPitch = 1.15 + Math.sin(phase * Math.PI) * 0.18;
    armLPitch = 0.55;
  } else if (pose === "recoil") {
    const t = smoothstep(0.05, 0.6, phase);
    waistPitch = -0.28 * t;
    armLPitch = 1.45 * t;
    armRPitch = 1.35 * t;
  } else if (pose === "sit") {
    pos.y -= 0.18;
    legLPitch = 1.48;
    legRPitch = 1.48;
    armLPitch = 0.25;
    armRPitch = 0.25;
  } else if (pose === "ride_cart") {
    pos.y += 0.12;
    legLPitch = 1.45;
    legRPitch = 1.45;
    armLPitch = 2.35;
    armRPitch = 1.15;
  } else if (pose === "push_cart") {
    armLPitch = 1.25;
    armRPitch = 1.25;
    legLPitch = -cyc * 0.62;
    legRPitch = cyc * 0.62;
  } else if (pose === "zombie_walk") {
    armLPitch = 1.48;
    armRPitch = 1.48;
    legLPitch = -cyc * 0.35;
    legRPitch = cyc * 0.35;
  } else if (pose === "hang_strap") {
    const sw = (timeBased ? Math.sin(2 * Math.PI * 0.45 * t + seed * 6.28) : Math.sin(phase * Math.PI * 2)) * 0.14;
    pos.y += 0.30;
    roll += sw;
    armRPitch = 3.12;
    armLPitch = -0.08;
  } else if (pose === "fall_rigid") {
    const t = smoothstep(0, 1, phase);
    pos.y = mix(pos.y + 0.32, pos.y - 0.38, t);
    waistPitch = -0.32 * t;
    roll += 0.42 * t;
    armLPitch = 2.15;
    armRPitch = 2.15;
  } else if (pose === "faceplant") {
    const t = smoothstep(0.05, 0.65, phase);
    return {
      pos,
      yaw,
      roll,
      bodyPitch: mix(0.28, 1.48, t),
      waistPitch: 0,
      headYaw,
      headPitch,
      armLPitch: 0.45,
      armRPitch: 0.45,
      legLPitch: 0,
      legRPitch: 0
    };
  } else if (pose === "plank_fall") {
    roll = smoothstep(0.05, 0.7, phase) * 1.48;
  } else if (pose === "one_leg_freeze") {
    pos.y += 0.12;
    armLPitch = -0.65;
    armRPitch = 0.65;
    legLPitch = 0.65;
    legRPitch = -0.35;
  } else if (pose === "head_turn") {
    headYaw = mix(0, Number(actor.targetHeadYaw ?? 0.68), smoothstep(0.1, 0.75, phase));
  } else if (pose === "sword_slash") {
    armRPitch = 1.28 + Math.sin(phase * Math.PI * 2) * 0.32;
  }

  // Secondary "alive" motion so no frame is ever a frozen still: breathing, weight shift,
  // micro head movement and blinks. Skipped for poses that are mid-fall.
  let blink = 0;
  if (timeBased && actor.life !== false) {
    const calmPose = !["faceplant", "plank_fall", "fall_rigid", "one_leg_freeze"].includes(pose);
    if (calmPose) {
      const breathe = Math.sin(2 * Math.PI * 0.32 * t + seed * 6.28);
      pos.y += breathe * 0.007;
      armLPitch += breathe * 0.025;
      armRPitch -= breathe * 0.02;
      if (pose === "idle" && actor.headYaw === undefined) {
        headYaw += Math.sin(2 * Math.PI * 0.21 * t + seed * 3.1) * 0.045;
        headPitch += Math.sin(2 * Math.PI * 0.17 * t + seed * 5.3) * 0.02;
      }
    }
    const blinkPeriod = 2.6 + seed * 1.9;
    if (((t + seed * 7) % blinkPeriod) < 0.11) blink = 1;
  }

  const exprAt = clamp(Number(actor.expressionAt ?? 0.5), 0, 1);
  const expressionOverride = actor.expressionTo && phase >= exprAt ? actor.expressionTo : null;

  const mot = {
    pos,
    yaw,
    roll,
    bodyPitch: Number(actor.bodyPitch) || 0,
    waistPitch,
    headYaw,
    headPitch,
    headRoll: Number(actor.headRoll) || 0,
    armLPitch,
    armRPitch,
    armLRoll: Number(actor.armLRoll) || 0,
    armRRoll: Number(actor.armRRoll) || 0,
    legLPitch,
    legRPitch,
    blink,
    mouth: 0,
    expressionOverride
  };
  // Acting layer: talking gestures + lip flap, listening, reaction takes, gesture poses.
  if (timeBased) {
    // The camera frames the actor's mark, not the bounce of the performance on top of it.
    mot.framePos = v3(pos.x, pos.y, pos.z);
    mot.__moving = moving;
    perform(mot, actor, { t, tRaw: Number(tSec), phase, seed, dur: shotCtx?.dur, speech: shotCtx?.speech });
    delete mot.__moving;
  }
  // R15 hinges (an R6 rig ignores them): elbows and knees bend on walk cycles, knees fold when seated.
  const legSwing = pose === "walk" || pose === "run" || pose === "sprint" || pose === "zombie_walk";
  const hinge = (v, auto) => (v !== undefined && v !== null ? Number(v) || 0 : auto);
  mot.elbowLPitch = hinge(actor.elbowLPitch, legSwing ? 0.35 : 0);
  mot.elbowRPitch = hinge(actor.elbowRPitch, legSwing ? 0.35 : 0);
  mot.kneeLPitch = hinge(actor.kneeLPitch, pose === "sit" ? -1.25 : legSwing ? Math.max(0, -mot.legLPitch * 0.75) : 0);
  mot.kneeRPitch = hinge(actor.kneeRPitch, pose === "sit" ? -1.25 : legSwing ? Math.max(0, -mot.legRPitch * 0.75) : 0);
  return mot;
}

/**
 * How performers move between poses.
 * smooth: the eased curves of the acting layer as they are (the default);
 * bounce: pose to pose, a fast travel that lands on a spring (overshoot, one swing back, hold).
 */
export const MOTION_STYLES = ["smooth", "bounce"];
export const DEFAULT_MOTION = "smooth";
export function resolveMotionStyle(spec = {}, cliMotion = null) {
  const raw = String(cliMotion || (spec && spec.motion) || "").toLowerCase();
  return MOTION_STYLES.includes(raw) ? raw : DEFAULT_MOTION;
}

// Falls and frozen poses stop dead: no spring on a body hitting the floor.
const BOUNCE_SKIP_POSES = new Set(["faceplant", "plank_fall", "fall_rigid", "one_leg_freeze", "hang_strap", "ride_cart"]);
// A gait is a cycle, not a pose change: arms and legs keep their swing, the head and torso bounce.
const BOUNCE_GAIT_POSES = new Set(["walk", "run", "sprint", "push_cart", "zombie_walk"]);
const BOUNCE_GAIT_CHANNELS = Object.fromEntries(["roll", "waistPitch", "headYaw", "headPitch", "headRoll"].map((k) => [k, BOUNCE_CHANNELS[k]]));
const BOUNCE_TRACKS = new WeakMap();

/** Flat numbers of a motion record, the way the bounce track reads them. Height is left alone: a hop is a ballistic arc, not a pose. */
function motionChannels(mot) {
  const rec = {};
  for (const k of Object.keys(BOUNCE_CHANNELS)) rec[k] = Number(mot[k]) || 0;
  return rec;
}

function actorBounces(actor = {}) {
  if (actor.motion === "smooth" || actor.bounce === false || actor.acting === false) return false;
  return !BOUNCE_SKIP_POSES.has(String(actor.pose || "idle"));
}

/**
 * The bounce track of one actor in one shot: sampled once over the whole shot and kept, so a
 * frame costs a lookup. A pure function of the shot, so shards and resumed renders agree.
 */
function bounceTrackFor(actor, actorIdx, shotCtx) {
  const dur = Number(shotCtx.dur) || 3;
  const owner = shotCtx.shot && typeof shotCtx.shot === "object" ? shotCtx.shot : actor;
  let perShot = BOUNCE_TRACKS.get(owner);
  if (!perShot || perShot.dur !== dur) {
    // Kept per shot object and duration; the motion style is not part of the key because only
    // the bounce style builds tracks.
    perShot = { dur, tracks: new Map() };
    BOUNCE_TRACKS.set(owner, perShot);
  }
  const key = `${actorIdx}:${actor.castId || actor.id || ""}:${actor.pose || "idle"}`;
  let track = perShot.tracks.get(key);
  if (!track) {
    const pStart = actorStartMark(actor);
    const pEnd = vecFromArr(actor.toPos || actor.pos, pStart);
    const gait = BOUNCE_GAIT_POSES.has(String(actor.pose || "idle")) || len3(sub3(pEnd, pStart)) > 0.15;
    const amount = clamp(Number(actor.bounce ?? shotCtx.bounce ?? 1), 0, 1);
    track = buildBounceTrack((t) => motionChannels(resolveActorMotion(actor, clamp(t / dur, 0, 1), t, shotCtx)), dur, {
      channels: gait ? BOUNCE_GAIT_CHANNELS : BOUNCE_CHANNELS,
      amount: Number.isFinite(amount) ? amount : 1
    });
    perShot.tracks.set(key, track);
  }
  return track;
}

/**
 * The rig a performer is drawn with. One rule, shared by the frame builder, the public pose
 * sampler and everything that measures bodies: the actor's own rig, else its cast entry's
 * (visualDNA.rig, then rig), else the episode's, else R6. An actor whose castId is not in the
 * cast is drawn as the first cast entry, so it takes that entry's rig.
 */
export function resolveActorRig(specData = {}, actor = {}) {
  if (actor && actor.rig) return String(actor.rig).toLowerCase();
  const cast = Array.isArray(specData.cast) ? specData.cast : [];
  const entry = cast.find((c, idx) => c && (c.id || `cast_${idx}`) === (actor && actor.castId)) || cast[0] || {};
  const vis = entry.visualDNA && typeof entry.visualDNA === "object" ? entry.visualDNA : {};
  return String(vis.rig || entry.rig || specData.rig || "r6").toLowerCase();
}

/**
 * Everything about a shot that poses its bodies, built the same way wherever a shot is posed:
 * duration, speech, motion style and each actor's rig.
 */
function shotPoseContext(specData, shot, actors, dur, motion) {
  return { dur, speech: speakingWindows(shot, dur), motion, shot, rigs: actors.map((ac) => resolveActorRig(specData, ac || {})) };
}

/**
 * resolveActorMotion in the episode's motion style, with the shot's own body attitude
 * (performance.bodyAttitude: the lead performer leans forward or recoils). Everything that
 * poses the body is settled here, before the crowd is spaced, so spacing measures the body
 * the renderer will draw; only arms and the face are added later, by acting.
 */
function resolveActorMotionStyled(actor = {}, phase = 0.5, tSec = null, shotCtx = null, actorIdx = 0) {
  const mot = resolveActorMotion(actor, phase, tSec, shotCtx);
  const timed = tSec !== null && tSec !== undefined && Number.isFinite(Number(tSec));
  if (shotCtx && shotCtx.motion === "bounce" && timed && actorBounces(actor)) {
    const rec = bounceTrackFor(actor, actorIdx, shotCtx).at(Number(tSec));
    for (const [k, v] of Object.entries(rec)) mot[k] = v;
  }
  mot.waistPitch += shotBodyAttitude(shotCtx && shotCtx.shot, actor, actorIdx);
  // The rig the body is drawn with, so everything that measures the posed body (personal
  // space, gestures) measures the same parts the renderer draws.
  mot.rig = String((shotCtx && Array.isArray(shotCtx.rigs) && shotCtx.rigs[actorIdx]) || actor.rig || "r6").toLowerCase();
  return mot;
}

/** The lean the shot's performance gives its lead performer (actor 0), in radians. */
function shotBodyAttitude(shot, actor = {}, actorIdx = 0) {
  const perf = actorIdx === 0 && shot && shot.performance && typeof shot.performance === "object" ? shot.performance : null;
  if (!perf || !perf.bodyAttitude || actor.pose === "faceplant" || actor.pose === "hang_strap") return 0;
  return parseBodyAttitudeRad(perf.bodyAttitude);
}

// ---------- Personal space ----------
// Blocky bodies are solid, but people on a set still stand close: shoulder to shoulder, one
// a little behind the next. So bodies keep apart by their own size (torso, head, legs and
// hanging arms, 4 studs across and 1 deep at rest), not by how far a gesture swings. The size
// is measured on the body as posed over the whole shot (a lean, a bow, a seated knee, a
// stride), so a neighbour does not shuffle with every step, and bodies on different levels
// (a stage, a balcony) never part at all. When a crowd is tighter than that, people stagger
// in depth: whoever stood further back or further out steps back a body's depth, so the group
// reads as one person in front of another; once the way is clear they drift back to their
// marks. Then each arm that would swing into a neighbour keeps its gesture smaller (a wave
// stays high, a point stays closer to the body) instead of pushing anyone away. Spacing and
// gestures measure the same posed body the renderer draws. One stud is 0.34 stage units.
const STUD = 0.34;
const SPACE_GAP = 0.03;
const SPACE_SKIP_POSES = new Set(["faceplant", "plank_fall", "fall_rigid", "ride_cart"]);
// Someone who stepped aside drifts back to their mark with this time constant (seconds)
// whenever nothing holds them off it.
const SPACE_RETURN_TAU = 0.4;

function spaceSkips(actor = {}) {
  const pose = String(actor.pose || "idle");
  return actor.overlap === true || actor.personalSpace === false || SPACE_SKIP_POSES.has(pose);
}

/** Where a performer is written to start the shot: fromPos, else pos (as resolveActorMotion moves them). */
function actorStartMark(actor = {}) {
  return vecFromArr(actor.fromPos || actor.pos, v3(0, 0, 0));
}

// ---- The posed body as solid parts ----
// Every solid the renderer draws (torso, head, legs and arms; on an R15 rig the two torso
// halves, thighs, shins, upper arms and forearms too) is a box hung on a chain of joints,
// posed exactly as evalAvatarFast poses it. A joint is [axis, pivot, angle]: a turn about the
// x, y or z axis through the pivot [x, y, z], in the body's own frame (x to its right, y up
// from pos.y, z to its front). A part lists its own joints from the part outward (a head
// tilts about a point just above the neck, turns, then nods about its centre; the upper body
// bends at the waist), and every part ends in the same body chain: the lean about x at
// y = -0.78, then yaw, then the roll about z at y = -0.82. With one chain for every part, a
// part is measured wherever the renderer draws it: a tilted head, a bent knee, a folded elbow.
const R6_ROLL_Y = -0.82;
const R6_BODY_Y = -0.78;
const R6_WAIST_Y = -0.16;
const R15_KNEE_Y = -0.5;
const R6_SHOULDER_X = 0.51;
const R6_SHOULDER_Y = 0.38;
// An R15 elbow sits at the middle of the arm, 0.2 below the shoulder pivot.
const R15_ELBOW_DROP = 0.2;
// A head tilts about a point 0.18 below its centre, just above the neck.
const HEAD_TILT_DROP = 0.18;
// How far any part of an arm can be from its shoulder pivot, in any pose either rig draws:
// the elbow's drop plus the forearm's far corner from the elbow (an R6 arm reaches less).
const ARM_REACH = R15_ELBOW_DROP + 0.172 + Math.hypot(0.165, 0.166, 0.165);

/** Point p turned by one joint [axis, pivot, angle]. */
function turnJoint(p, joint) {
  const [axis, at, a] = joint;
  if (!a) return p;
  const q = v3(p.x - at[0], p.y - at[1], p.z - at[2]);
  const r = axis === "x" ? rotX(q, a) : axis === "y" ? rotY(q, a) : rotZ(q, a);
  return v3(r.x + at[0], r.y + at[1], r.z + at[2]);
}

/** The joints every part ends in: the body's lean, yaw and roll. */
function bodyChain(m) {
  return [
    ["x", [0, R6_BODY_Y, 0], Number(m.bodyPitch) || 0],
    ["y", [0, 0, 0], Number(m.yaw) || 0],
    ["z", [0, R6_ROLL_Y, 0], Number(m.roll) || 0]
  ];
}

/**
 * Where a part hung on joints sits in world space for motion m, as a frame: origin o and unit
 * axes x, y, z, so point u of the part's rest frame lands at o + u.x x + u.y y + u.z z.
 */
function partFrame(m, joints) {
  const chain = [...joints, ...bodyChain(m)];
  const place = (u) => {
    let q = u;
    for (const j of chain) q = turnJoint(q, j);
    return q;
  };
  const o0 = place(v3(0, 0, 0));
  const o = v3(m.pos.x + o0.x, m.pos.y + o0.y, m.pos.z + o0.z);
  return { o, x: sub3(place(v3(1, 0, 0)), o0), y: sub3(place(v3(0, 1, 0)), o0), z: sub3(place(v3(0, 0, 1)), o0) };
}

/** A point u of a part's rest frame in world space, for a frame from partFrame. */
function framePoint(F, u0, u1, u2) {
  return v3(F.o.x + F.x.x * u0 + F.y.x * u1 + F.z.x * u2, F.o.y + F.x.y * u0 + F.y.y * u1 + F.z.y * u2, F.o.z + F.x.z * u0 + F.y.z * u1 + F.z.z * u2);
}

/** Whether a posed body is drawn as R15 (split torso, hinged elbows and knees). */
function isR15(m) {
  return String((m && m.rig) || "r6").toLowerCase() === "r15";
}

/** The joints of the upper body (torso, head and arms): the waist. */
function upperJoints(m) {
  return [["x", [0, R6_WAIST_Y, 0], Number(m.waistPitch) || 0]];
}

/** The joints of the head: its tilt, turn and nod, then the waist. */
function headJoints(m) {
  return [
    ["z", [0, AVATAR_HEAD_Y - HEAD_TILT_DROP, 0], Number(m.headRoll) || 0],
    ["y", [0, 0, 0], Number(m.headYaw) || 0],
    ["x", [0, AVATAR_HEAD_Y, 0], Number(m.headPitch) || 0],
    ...upperJoints(m)
  ];
}

/**
 * The solid parts of a posed body other than its arms, exactly as evalAvatarFast draws them for
 * the body's rig, as { joints, c, h } (centre and half size in the part's rest frame).
 * The torso is 2 x 2 x 1 studs (an R15 one splits into UpperTorso and LowerTorso), the head
 * 1.25 studs with a little hair, posed by its own tilt, turn and nod; each leg 1 x 2 x 1 from
 * its hip; an R15 leg is a thigh and a shin hinged at the knee.
 */
function bodySolids(m) {
  const up = upperJoints(m);
  const parts = isR15(m)
    ? [
        { joints: up, c: [0, 0.275, 0], h: [0.34, 0.242, 0.17] },
        { joints: up, c: [0, -0.065, 0], h: [0.336, 0.092, 0.168] }
      ]
    : [{ joints: up, c: [0, 0.18, 0], h: [0.34, 0.34, 0.17] }];
  parts.push({ joints: headJoints(m), c: [0, AVATAR_HEAD_Y, 0], h: [0.24, 0.24, 0.24], head: true });
  for (const side of [-1, 1]) {
    const hip = ["x", [0, R6_WAIST_Y, 0], -(Number(side < 0 ? m.legLPitch : m.legRPitch) || 0)];
    if (!isR15(m)) {
      parts.push({ joints: [hip], c: [side * 0.172, -0.5, 0], h: [0.167, 0.34, 0.167] });
      continue;
    }
    const knee = ["x", [0, R15_KNEE_Y, 0], -(Number(side < 0 ? m.kneeLPitch : m.kneeRPitch) || 0)];
    parts.push({ joints: [hip], c: [side * 0.172, -0.328, 0], h: [0.166, 0.166, 0.166] });
    parts.push({ joints: [knee, hip], c: [side * 0.172, -0.672, 0], h: [0.165, 0.166, 0.165] });
  }
  return parts;
}

/** Where an arm's shoulder pivot is in the body's own frame. */
function shoulderPivot(side) {
  return [side * R6_SHOULDER_X, R6_SHOULDER_Y, 0];
}

/**
 * The solids of one arm as evalAvatarFast draws it: pitched at the shoulder, then rolled out to
 * the side, and on an R15 rig split at the elbow with the forearm bent by the elbow's pitch.
 * pitch / roll / elbow 0 is the arm hanging at rest.
 */
function armSolids(m, side, pitch = 0, roll = 0, elbow = 0) {
  const S = shoulderPivot(side);
  const arm = [["z", S, side < 0 ? -roll : roll], ["x", S, -pitch], ...upperJoints(m)];
  if (!isR15(m)) return [{ joints: arm, c: [S[0], S[1] - 0.2, 0], h: [0.166, 0.34, 0.166] }];
  const E = [S[0], S[1] - R15_ELBOW_DROP, 0];
  return [
    { joints: arm, c: [S[0], S[1] - 0.028, 0], h: [0.165, 0.166, 0.165] },
    { joints: [["x", E, -elbow], ...arm], c: [E[0], E[1] - 0.172, 0], h: [0.163, 0.166, 0.163] }
  ];
}

// Turns sampled across each axis of a look's range (odd, so the posed angle is one of them).
const HEAD_SWEEP_STEPS = 5;

/**
 * Every head pose a look may still turn to (gazeHeadTurn), as the poses to sample and how far
 * beyond them a corner can reach. A corner swept by a turn runs on a circle, so its highest
 * (or furthest) point can fall between two sampled angles, not only at the ends. Across a
 * grid cell, any coordinate of a corner stays within (rho dYaw^2 + rho dPitch^2) / 8 of what
 * the samples bound, where rho bounds how far the corner is from each turning axis (the
 * second derivative of a point turned about an axis is its distance from that axis; the
 * joints after it only move it rigidly). So the samples, grown by that much, hold the whole
 * sweep: the bound is proven, not a guess, and tight (under 2 mm for the full range).
 * bulge(r) is that growth for a box whose corners lie r from its centre; with no range to
 * sweep, the pose itself and no growth.
 */
function headSweep(m, turn) {
  const ty = Math.abs((turn && turn.yaw) || 0);
  const tp = Math.abs((turn && turn.pitch) || 0);
  if (!ty && !tp) return { poses: [m], bulge: () => 0 };
  const steps = (t) => (t ? Array.from({ length: HEAD_SWEEP_STEPS }, (_, k) => -t + (2 * t * k) / (HEAD_SWEEP_STEPS - 1)) : [0]);
  const poses = [];
  for (const dy of steps(ty)) for (const dp of steps(tp)) {
    poses.push({ ...m, headYaw: (Number(m.headYaw) || 0) + dy, headPitch: (Number(m.headPitch) || 0) + dp });
  }
  const dYaw = (2 * ty) / (HEAD_SWEEP_STEPS - 1);
  const dPitch = (2 * tp) / (HEAD_SWEEP_STEPS - 1);
  // Both turning axes pass through the head's centre as built; a tilt (about a pivot
  // HEAD_TILT_DROP below) moves the centre off them by at most the tilt's chord.
  const off = 2 * HEAD_TILT_DROP * Math.abs(Math.sin((Number(m.headRoll) || 0) / 2));
  return { poses, bulge: (r) => ((r + off) * (dYaw * dYaw + dPitch * dPitch)) / 8 };
}

/**
 * The room one pose takes, part by part: for every solid the renderer draws (torso, head,
 * hanging arms, legs; on R15 thighs, shins and forearms too) a floor box [x0, x1, z0, z1] in
 * the body's own yaw frame relative to pos and its own height range [y0, y1], measured on the
 * part's posed corners. Each part keeps its own width and height, so a head is as wide as a
 * head (tilted, if it tilts) and never borrows the width of the arms beside it.
 */
function spacePoseExtent(m, turn = null) {
  const at0 = { ...m, pos: v3(0, 0, 0) };
  const yaw = Number(m.yaw) || 0;
  const sweep = headSweep(at0, turn);
  return [...bodySolids(at0), ...armSolids(at0, -1), ...armSolids(at0, 1)].map(({ joints, c, h, head }) => {
    const frames = head ? sweep.poses.map((hm) => partFrame(hm, headJoints(hm))) : [partFrame(at0, joints)];
    // Beyond the sampled turns a corner can bulge out by at most this much (headSweep).
    const e = head ? sweep.bulge(Math.hypot(h[0], h[1], h[2])) : 0;
    const g = { box: [Infinity, -Infinity, Infinity, -Infinity], y: [Infinity, -Infinity] };
    for (const F of frames) for (let n = 0; n < 8; n += 1) {
      const w = framePoint(F, c[0] + (n & 1 ? h[0] : -h[0]), c[1] + (n & 2 ? h[1] : -h[1]), c[2] + (n & 4 ? h[2] : -h[2]));
      const q = rotY(w, -yaw);
      g.box[0] = Math.min(g.box[0], q.x - e);
      g.box[1] = Math.max(g.box[1], q.x + e);
      g.box[2] = Math.min(g.box[2], q.z - e);
      g.box[3] = Math.max(g.box[3], q.z + e);
      g.y[0] = Math.min(g.y[0], w.y - e);
      g.y[1] = Math.max(g.y[1], w.y + e);
    }
    return g;
  });
}

/** Two extents of the same body merged part by part. */
function spaceMergeExtent(a, b) {
  if (a.length !== b.length) return [...a, ...b];
  return a.map((p, i) => {
    const q = b[i];
    return {
      box: [Math.min(p.box[0], q.box[0]), Math.max(p.box[1], q.box[1]), Math.min(p.box[2], q.box[2]), Math.max(p.box[3], q.box[3])],
      y: [Math.min(p.y[0], q.y[0]), Math.max(p.y[1], q.y[1])]
    };
  });
}

/**
 * What personal space has worked out for one shot, kept with the context the shot is posed in
 * (the frame builder keeps one per shot, so it lasts across frames and belongs to that
 * builder's cast and rigs): each body's room over the shot and where everyone stood at each
 * step. A context without one gets its own.
 */
function spaceCache(shotCtx) {
  if (!shotCtx.space) shotCtx.space = { extents: new Map(), timeline: [] };
  return shotCtx.space;
}

/**
 * The room a body takes over a whole shot (every lean, bow, stride and dance move it makes),
 * so its footprint holds still while it moves inside it. The shot is sampled on the same
 * 1/30 s steps the crowd settles on (SPACE_STEP), fine enough to catch every beat of a dance
 * rather than landing on the same phase of a cycle every time. The pose of the moment (mot)
 * is always added on top, without changing the shot's envelope, so whatever happens between
 * samples is still covered. Without the shot, the pose of the moment.
 */
function spaceExtent(actor, idx, shotCtx, mot, shot = shotCtx && shotCtx.shot) {
  // Actor 0 is the shot's lead, as in the frame builder (applyActingAndInteractionToMotion).
  const turn = gazeHeadTurn(actor, idx === 0, shot || {});
  const now = spacePoseExtent(mot, turn);
  if (!shotCtx || !shotCtx.shot) return now;
  const perShot = spaceCache(shotCtx).extents;
  const key = `${idx}:${actor && (actor.castId || actor.id)}:${mot.rig || "r6"}`;
  let env = perShot.get(key);
  if (!env) {
    const dur = Number(shotCtx.dur) || 3;
    const steps = Math.max(12, Math.ceil(dur / SPACE_STEP));
    for (let i = 0; i <= steps; i += 1) {
      const t = (dur * i) / steps;
      const e = spacePoseExtent(resolveActorMotionStyled(actor, t / dur, t, shotCtx, idx), turn);
      env = env ? spaceMergeExtent(env, e) : e;
    }
    perShot.set(key, env);
  }
  return spaceMergeExtent(env, now);
}

/** An oriented floor box from local x / z bounds around pos, facing yaw. */
function spaceBox(pos, yaw, x0, x1, z0, z1) {
  const ux = [Math.cos(yaw), -Math.sin(yaw)];
  const uz = [Math.sin(yaw), Math.cos(yaw)];
  const lx = (x0 + x1) / 2;
  const lz = (z0 + z1) / 2;
  return { x: pos.x + ux[0] * lx + uz[0] * lz, z: pos.z + ux[1] * lx + uz[1] * lz, ux, uz, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
}

/** Where a set of floor boxes can reach: x, z and height bounds, the gap included. */
function spaceBound(boxes) {
  const b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const bx of boxes) {
    const rx = SPACE_GAP / 2 + bx.hx * Math.abs(bx.ux[0]) + bx.hz * Math.abs(bx.uz[0]);
    const rz = SPACE_GAP / 2 + bx.hx * Math.abs(bx.ux[1]) + bx.hz * Math.abs(bx.uz[1]);
    b[0] = Math.min(b[0], bx.x - rx);
    b[1] = Math.max(b[1], bx.x + rx);
    b[2] = Math.min(b[2], bx.z - rz);
    b[3] = Math.max(b[3], bx.z + rz);
    b[4] = Math.min(b[4], bx.y0);
    b[5] = Math.max(b[5], bx.y1);
  }
  return b;
}

/** The space a body takes where it stands: one floor box with its own height range per part. */
function spaceFootprint(pos, yaw, ext) {
  const boxes = ext.map((g) => ({ ...spaceBox(pos, yaw, ...g.box), y0: pos.y + g.y[0], y1: pos.y + g.y[1] }));
  return { boxes, bound: spaceBound(boxes) };
}

/** How far two boxes overlap and the axis to part them along (separating axis test). */
function spaceBoxOverlap(a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let best = null;
  for (const ax of [a.ux, a.uz, b.ux, b.uz]) {
    const ra = SPACE_GAP / 2 + a.hx * Math.abs(ax[0] * a.ux[0] + ax[1] * a.ux[1]) + a.hz * Math.abs(ax[0] * a.uz[0] + ax[1] * a.uz[1]);
    const rb = SPACE_GAP / 2 + b.hx * Math.abs(ax[0] * b.ux[0] + ax[1] * b.ux[1]) + b.hz * Math.abs(ax[0] * b.uz[0] + ax[1] * b.uz[1]);
    const c = dx * ax[0] + dz * ax[1];
    const depth = ra + rb - Math.abs(c);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) {
      const sgn = Math.abs(c) > 1e-6 ? Math.sign(c) : 1;
      best = { depth, nx: ax[0] * sgn, nz: ax[1] * sgn };
    }
  }
  return best;
}

/**
 * The deepest overlap between two bodies, or null when they are apart. Only parts at the same
 * height can meet: one person's legs never collide with another's head just because their
 * floor boxes cross (a step up, a stage, a balcony).
 */
function spaceOverlap(A, B) {
  const a0 = A.bound;
  const b0 = B.bound;
  if (a0[1] <= b0[0] || b0[1] <= a0[0] || a0[3] <= b0[2] || b0[3] <= a0[2] || a0[5] <= b0[4] || b0[5] <= a0[4]) return null;
  let best = null;
  for (const a of A.boxes) for (const b of B.boxes) {
    if (a.y1 <= b.y0 || b.y1 <= a.y0) continue;
    const o = spaceBoxOverlap(a, b);
    if (o && (!best || o.depth > best.depth)) best = o;
  }
  return best;
}
function spaceBodies(actors, mots, shotCtx, shot = shotCtx && shotCtx.shot) {
  const bodies = [];
  actors.forEach((ac, i) => {
    const m = mots[i];
    if (!m || !ac || spaceSkips(ac) || !m.pos || !Number.isFinite(m.pos.x) || !Number.isFinite(m.pos.z)) return;
    const fixed = ac.anchor === true || ac.pose === "sit" || ac.pose === "hang_strap";
    const s = actorStartMark(ac);
    bodies.push({ i, ac, ext: spaceExtent(ac, i, shotCtx, m, shot), fixed, mark: [s.x, s.y, s.z], dx: 0, dz: 0 });
  });
  return bodies;
}

/** Relax overlapping bodies apart, starting from each body's current dx / dz. */
function spaceRelax(bodies, mots) {
  const bodyOf = (b) => {
    const m = mots[b.i];
    return spaceFootprint(v3(m.pos.x + b.dx, m.pos.y, m.pos.z + b.dz), Number(m.yaw) || 0, b.ext);
  };
  // +1 when b goes behind a (further from the camera, -z), from the marks as written: fixed
  // for the whole shot, so nobody swaps rows mid-shot.
  const behind = (a, b) => {
    const dz = b.mark[2] - a.mark[2];
    if (Math.abs(dz) > 0.05) return dz < 0 ? 1 : -1;
    const ex = Math.abs(b.mark[0]) - Math.abs(a.mark[0]);
    if (Math.abs(ex) > 0.05) return ex > 0 ? 1 : -1;
    return 1;
  };
  const shifted = (B, dx, dz) => ({
    boxes: B.boxes.map((bx) => ({ ...bx, x: bx.x + dx, z: bx.z + dz })),
    bound: [B.bound[0] + dx, B.bound[1] + dx, B.bound[2] + dz, B.bound[3] + dz, B.bound[4], B.bound[5]]
  });
  const clearAlong = (A, B, dx, dz) => {
    let lo = 0;
    let hi = 0.25;
    while (hi < 4 && spaceOverlap(A, shifted(B, dx * hi, dz * hi))) hi *= 2;
    for (let k = 0; k < 14; k += 1) {
      const mid = (lo + hi) / 2;
      if (spaceOverlap(A, shifted(B, dx * mid, dz * mid))) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  // All pairs push at once and each takes half its share per pass (a damped, order-free
  // relaxation), so the result changes smoothly with the input instead of depending on
  // which pair happened to be resolved first.
  for (let pass = 0; pass < 80; pass += 1) {
    let moved = false;
    const shapes = bodies.map(bodyOf);
    const push = bodies.map(() => [0, 0]);
    for (let a = 0; a < bodies.length; a += 1) {
      for (let b = a + 1; b < bodies.length; b += 1) {
        if (!spaceOverlap(shapes[a], shapes[b])) continue;
        const wa = bodies[a].fixed ? 0 : 1;
        const wb = bodies[b].fixed ? 0 : 1;
        if (wa + wb === 0) continue;
        const ma = mots[bodies[a].i].pos;
        const mb = mots[bodies[b].i].pos;
        // Step back (row behind) or aside, mostly whichever clears with the smaller move.
        const back = behind(bodies[a], bodies[b]);
        const depthNeed = clearAlong(shapes[a], shapes[b], 0, -back);
        let sx = mb.x + bodies[b].dx - (ma.x + bodies[a].dx);
        if (Math.abs(sx) < 1e-6) sx = 1e-6 * back;
        const sideNeed = clearAlong(shapes[a], shapes[b], Math.sign(sx), 0);
        // Two people passing in line have no side to step to: the sideways part fades out
        // smoothly as they line up, so the push never flips from one side to the other.
        const side = sx / Math.hypot(sx, 0.3);
        // Blend the two by how much cheaper each is, so the choice never flips between frames.
        const wd = sideNeed ** 4 / (sideNeed ** 4 + depthNeed ** 4 || 1);
        let nx = (1 - wd) * side;
        let nz = -back * wd;
        if (Math.hypot(nx, nz) < 0.2) nz -= back * 0.2;
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl;
        nz /= nl;
        const need = clearAlong(shapes[a], shapes[b], nx, nz);
        const ka = (need * wa) / (wa + wb);
        const kb = (need * wb) / (wa + wb);
        push[a][0] -= nx * ka;
        push[a][1] -= nz * ka;
        push[b][0] += nx * kb;
        push[b][1] += nz * kb;
        moved = true;
      }
    }
    bodies.forEach((body, k) => {
      body.dx += 0.5 * push[k][0];
      body.dz += 0.5 * push[k][1];
    });
    if (!moved) break;
  }
}

/**
 * Where everyone has stepped to at time t of a shot. The crowd is settled step by step from
 * the start of the shot (every 1/30 s), each step starting from where people stood a moment
 * before, the way a real group shuffles: so positions move smoothly frame to frame, and
 * every render worker arrives at the same answer. Each step also lets everyone drift back
 * toward their own mark (SPACE_RETURN_TAU), so a step aside to let someone pass is undone
 * once they have passed. Returns [dx, dz] per actor index.
 */
const SPACE_STEP = 1 / 30;
const SPACE_RETURN = Math.exp(-SPACE_STEP / SPACE_RETURN_TAU);
function spaceOffsetsAt(actors, shotCtx, t) {
  const line = spaceCache(shotCtx).timeline;
  const dur = Number(shotCtx.dur) || 3;
  const last = Math.ceil(clamp(t, 0, dur) / SPACE_STEP);
  for (let k = line.length; k <= last; k += 1) {
    const tk = Math.min(k * SPACE_STEP, dur);
    const mk = actors.map((ac, i) => resolveActorMotionStyled(ac, tk / dur, tk, shotCtx, i));
    const bodies = spaceBodies(actors, mk, shotCtx);
    const prev = line[k - 1];
    if (prev) for (const b of bodies) {
      const [px, pz] = prev[b.i] || [0, 0];
      b.dx = px * SPACE_RETURN;
      b.dz = pz * SPACE_RETURN;
    }
    if (bodies.length >= 2) spaceRelax(bodies, mk);
    const offs = actors.map(() => [0, 0]);
    for (const b of bodies) offs[b.i] = [b.dx, b.dz];
    line[k] = offs;
  }
  const f = clamp(t, 0, dur) / SPACE_STEP;
  const k0 = Math.min(Math.floor(f), last);
  const k1 = Math.min(k0 + 1, last);
  const w = f - k0;
  return actors.map((_, i) => [mix(line[k0][i][0], line[k1][i][0], w), mix(line[k0][i][1], line[k1][i][1], w)]);
}

/**
 * Let crowded performers stand close without passing through each other. mots[i] is
 * actors[i]'s resolved motion at time t of the shot and is shifted in place (pos and
 * framePos together). A pair whose bodies overlap mostly steps apart in depth when that is
 * the shorter way (the one written further back, or further from the middle, goes behind),
 * otherwise sideways. Who goes behind is fixed for the whole shot from the written starting
 * marks, so nobody swaps rows mid-shot. Seated, strap-hanging and "anchor": true performers
 * stay put. Returns the largest shift, in stage units.
 */
export function resolvePersonalSpace(actors = [], mots = [], shot = {}, shotCtx = null, t = null) {
  if (!shot || shot.personalSpace === false) return 0;
  const bodies = spaceBodies(actors, mots, shotCtx, shot);
  if (bodies.length < 2) return 0;
  if (shotCtx && shotCtx.shot && Number.isFinite(t)) {
    const offs = spaceOffsetsAt(actors, shotCtx, t);
    for (const b of bodies) [b.dx, b.dz] = offs[b.i];
  }
  spaceRelax(bodies, mots);
  let most = 0;
  for (const b of bodies) {
    if (b.dx === 0 && b.dz === 0) continue;
    const m = mots[b.i];
    m.pos = v3(m.pos.x + b.dx, m.pos.y, m.pos.z + b.dz);
    if (m.framePos) m.framePos = v3(m.framePos.x + b.dx, m.framePos.y, m.framePos.z + b.dz);
    most = Math.max(most, Math.hypot(b.dx, b.dz));
  }
  return most;
}

// ---- Posed parts as boxes in world space ----
// Gestures are measured on the same boxes the renderer draws (the arm's own 1 x 2 x 1 stud
// box, its corners included), with one exact measure for every pair of boxes: how far apart
// they are, or how deep they meet.

function dot3v(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** A solid posed by motion m as a world box: centre c, unit axes u, half sizes h, bounding radius r. */
function solidBox(m, { joints, c, h }) {
  const F = partFrame(m, joints);
  return { c: framePoint(F, c[0], c[1], c[2]), u: [F.x, F.y, F.z], h, r: Math.hypot(h[0], h[1], h[2]) };
}

// Box pairs measured by boxClearance (a work count, for tests of how the arm pass scales).
let boxTests = 0;

/**
 * How far two boxes keep apart, signed, exactly: the separating axis test on the 15 axes of two
 * boxes (each box's three face normals and every pair of edges). Above 0, the widest gap found
 * along any axis (they are at least that far apart). 0 or below, they meet, and minus the value
 * is how deep: the shortest move that parts them. That depth is exact for any two boxes and
 * grows smoothly as one pushes further into the other, however they line up (corner first,
 * edge across edge, face on face), so two contacts always compare by how deep they really are.
 */
function boxClearance(a, b) {
  boxTests += 1;
  const d = sub3(b.c, a.c);
  const gap = len3(d) - a.r - b.r;
  if (gap > 0) return gap;
  let best = -Infinity;
  const along = (L) => {
    const l = len3(L);
    if (l < 1e-6) return;
    const ra = a.h[0] * Math.abs(dot3v(a.u[0], L)) + a.h[1] * Math.abs(dot3v(a.u[1], L)) + a.h[2] * Math.abs(dot3v(a.u[2], L));
    const rb = b.h[0] * Math.abs(dot3v(b.u[0], L)) + b.h[1] * Math.abs(dot3v(b.u[1], L)) + b.h[2] * Math.abs(dot3v(b.u[2], L));
    best = Math.max(best, (Math.abs(dot3v(d, L)) - ra - rb) / l);
  };
  for (const u of a.u) along(u);
  for (const u of b.u) along(u);
  for (const ua of a.u) for (const ub of b.u) along(cross3(ua, ub));
  return best;
}

/**
 * The contact two sets of boxes make in some pose, box against box: for each pair, how deep
 * they meet there (0 when they are apart). The floor each pair may come down to, and no lower.
 */
function contactFloors(A, B) {
  return A.map((a) => B.map((b) => Math.min(0, boxClearance(a, b))));
}

/** Whether boxes A meet boxes B no deeper, pair by pair, than floors (from contactFloors) allow. */
function withinFloors(A, B, floors) {
  for (let i = 0; i < A.length; i += 1) for (let j = 0; j < B.length; j += 1) {
    if (boxClearance(A[i], B[j]) < floors[i][j] - 1e-9) return false;
  }
  return true;
}

/** A posed body's solid parts other than its arms (bodySolids) as world boxes. */
function bodyBoxes(m) {
  return bodySolids(m).map((s) => solidBox(m, s));
}

/** The boxes of one arm as evalAvatarFast draws it (armSolids). */
function armBoxes(m, side, pitch, roll, elbow = 0) {
  return armSolids(m, side, pitch, roll, elbow).map((s) => solidBox(m, s));
}

// Candidates looked up in the floor grid (a work count, like boxTests).
let gridLooks = 0;

/**
 * A grid over the floor (x, z) in cells of a given size, for finding what is near a point
 * without looking at everything: add(item, x, z, r) files an item covering a disc of radius r,
 * near(x, z, r) returns each item whose disc may come within r of the point, once.
 */
function floorGrid(cell) {
  const cells = new Map();
  const span = (v, r) => [Math.floor((v - r) / cell), Math.floor((v + r) / cell)];
  return {
    add(item, x, z, r) {
      const [i0, i1] = span(x, r);
      const [j0, j1] = span(z, r);
      for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) {
        const key = `${i},${j}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(item);
      }
    },
    near(x, z, r) {
      const seen = new Set();
      const [i0, i1] = span(x, r);
      const [j0, j1] = span(z, r);
      for (let i = i0; i <= i1; i += 1) for (let j = j0; j <= j1; j += 1) {
        for (const item of cells.get(`${i},${j}`) || []) {
          if (seen.has(item)) continue;
          seen.add(item);
          gridLooks += 1;
        }
      }
      return [...seen];
    }
  };
}

/** The largest k in [0, 1] at which ok(k) holds (callers make sure ok(0) does). */
function largestOk(ok) {
  if (ok(1)) return 1;
  let lo = 0;
  let hi = 1;
  for (let n = 0; n < 10; n += 1) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * Keep gestures out of the neighbours: an arm whose swing would cross another performer's
 * torso, head or legs, or another performer's arm, makes the same move smaller. Checked in
 * 3D on the posed boxes as drawn for each rig (leans, bows, tilted heads and bent knees
 * included), after acting, on each frame's final arm angles, so a gesture is only as small as
 * it has to be.
 *
 * The contact allowed is the contact nobody can avoid: the arm hanging at rest, the pose the
 * body's own footprint already makes room for. Whatever that resting arm already touches (two
 * people shoulder to shoulder) is the floor for that part alone: a gesture may come as close
 * to each part of each person (their torso, their head, each leg, each arm) as the resting arm
 * is, and no closer. Never the gesture itself: a raised arm is not allowed into a head just
 * because it starts there, nor because the resting arm touches the torso below it.
 *
 * Each arm gives way along one path that ends at a pose within every floor: a raised arm folds
 * toward straight up, so a wave stays a wave, when straight up is clear of every body and of
 * every arm it could meet; otherwise, and for every other gesture, it folds toward hanging (an
 * R15 elbow straightens with it). The paths are settled first, then arms that meet give way
 * together until no pair of arms meets: a pair is checked again whenever either arm moves, so
 * the angles written always hold for every pair. Only parts within reach are ever compared,
 * so a crowd costs in proportion to how many people stand within arm's reach of each other.
 * Who is within reach is found on a floor grid, so finding them costs the same.
 * mots[i] belongs to actors[i], changed in place. Returns { boxTests, gridLooks }: the box
 * pairs measured and the candidates looked up.
 */
export function yieldArms(actors = [], mots = [], shot = {}) {
  const tests0 = boxTests;
  const looks0 = gridLooks;
  const done = () => ({ boxTests: boxTests - tests0, gridLooks: gridLooks - looks0 });
  if (!shot || shot.personalSpace === false) return done();
  const people = [];
  actors.forEach((ac, i) => {
    const m = mots[i];
    if (m && !spaceSkips(ac) && m.pos && Number.isFinite(m.pos.x)) people.push({ i, ac, m, body: bodyBoxes(m) });
  });
  if (people.length < 2) return done();
  // Every body part filed on the floor by where it can be met: its box's bounding disc.
  const parts = floorGrid(2 * ARM_REACH);
  for (const p of people) for (const b of p.body) parts.add({ p, b }, b.c.x, b.c.z, b.r);
  const arms = [];
  for (const p of people) {
    for (const side of [-1, 1]) {
      const pk = side > 0 ? "armRPitch" : "armLPitch";
      const rk = side > 0 ? "armRRoll" : "armLRoll";
      const ek = side > 0 ? "elbowRPitch" : "elbowLPitch";
      const pitch = Number(p.m[pk]) || 0;
      const roll = Number(p.m[rk]) || 0;
      const elbow = Number(p.m[ek]) || 0;
      const S = shoulderPivot(side);
      const shoulder = framePoint(partFrame(p.m, upperJoints(p.m)), S[0], S[1], S[2]);
      const hang = armBoxes(p.m, side, 0, 0, 0);
      // Only bodies with a part inside the arm's reach can ever be touched, in any pose.
      const reached = new Set();
      for (const { p: q, b } of parts.near(shoulder.x, shoulder.z, ARM_REACH)) {
        if (q !== p && len3(sub3(b.c, shoulder)) < ARM_REACH + b.r) reached.add(q);
      }
      const near = [...reached].map((q) => ({ body: q.body, floors: contactFloors(hang, q.body) }));
      const arm = { p, side, pk, rk, ek, pitch, roll, elbow, shoulder, hang, k: 1, origin: 0 };
      arm.at = (k) => armBoxes(p.m, side, arm.origin + k * (pitch - arm.origin), k * roll, k * elbow);
      arm.clearOfBodies = (boxes) => near.every((q) => withinFloors(boxes, q.body, q.floors));
      // Fold along the path ending at origin (k = 0), as far out as every body allows.
      arm.foldFrom = (origin) => {
        arm.origin = origin;
        arm.k = largestOk((k) => arm.clearOfBodies(arm.at(k)));
      };
      const up = Math.sign(pitch) * Math.PI;
      arm.foldFrom(Math.abs(pitch) > Math.PI / 2 && arm.clearOfBodies(armBoxes(p.m, side, up, 0, 0)) ? up : 0);
      arms.push(arm);
    }
  }
  // Arm against arm, for arms of different people within reach of each other. The floor is
  // the two arms hanging at rest, box against box.
  const shoulders = floorGrid(2 * ARM_REACH);
  arms.forEach((A, a) => shoulders.add(a, A.shoulder.x, A.shoulder.z, 0));
  const pairs = [];
  arms.forEach((A, a) => {
    // In index order, so the pairs settle in the same order whatever the grid holds.
    for (const b of shoulders.near(A.shoulder.x, A.shoulder.z, 2 * ARM_REACH).sort((x, y) => x - y)) {
      const B = arms[b];
      if (b <= a || A.p === B.p || len3(sub3(A.shoulder, B.shoulder)) >= 2 * ARM_REACH) continue;
      pairs.push({ A, B, floors: contactFloors(A.hang, B.hang) });
    }
  });
  if (!pairs.length) return writeArms(arms, done);
  // The paths first: two arms folded toward straight up can still cross there, and then both
  // fold toward hanging instead (which every pair allows). Each arm changes path at most once.
  for (let changed = true; changed; ) {
    changed = false;
    for (const { A, B, floors } of pairs) {
      if ((!A.origin && !B.origin) || withinFloors(A.at(0), B.at(0), floors)) continue;
      for (const X of [A, B]) if (X.origin) X.foldFrom(0);
      changed = true;
    }
  }
  // Then the arms that meet give way together, each staying clear of everyone's bodies, until
  // no pair meets. A pair already apart costs one look. At k = 0 every arm is at the end of its
  // path, where every pair and every body is within its floor, so folding all the way always
  // settles a pair; should the passes not settle every pair, the arms still meeting fold all
  // the way and the passes run again (each round folds at least one more arm, so it ends).
  const meeting = (P) => !withinFloors(P.A.at(P.A.k), P.B.at(P.B.k), P.floors);
  for (let round = 0; round <= arms.length; round += 1) {
    for (let pass = 0; pass < 8; pass += 1) {
      let moved = false;
      for (const P of pairs) {
        if (!meeting(P)) continue;
        const { A, B, floors } = P;
        const ka = A.k;
        const kb = B.k;
        const s = largestOk((s) => {
          const ba = A.at(ka * s);
          const bb = B.at(kb * s);
          return withinFloors(ba, bb, floors) && A.clearOfBodies(ba) && B.clearOfBodies(bb);
        });
        A.k = ka * s;
        B.k = kb * s;
        moved = true;
      }
      if (!moved) return writeArms(arms, done);
    }
    const still = pairs.filter(meeting);
    if (!still.length) break;
    for (const { A, B } of still) A.k = B.k = 0;
  }
  return writeArms(arms, done);
}

/**
 * The collision model, for tools and tests: a pose's solid parts as the world boxes the
 * renderer draws (bodyBoxes: torso, head and legs; armBoxes: one arm at given angles) and the
 * signed measure between two boxes (boxClearance: above 0 apart, below 0 how deep they meet),
 * and the room a pose keeps on the floor, part by part (poseExtent, with a look's head turn).
 */
export const collisionModel = Object.freeze({ bodyBoxes, armBoxes, boxClearance, poseExtent: spacePoseExtent });

/** Write each arm's settled angles back into its motion. */
function writeArms(arms, done) {
  for (const arm of arms) {
    if (arm.k === 1) continue;
    arm.p.m[arm.pk] = arm.origin + arm.k * (arm.pitch - arm.origin);
    arm.p.m[arm.rk] = arm.k * arm.roll;
    if (arm.elbow) arm.p.m[arm.ek] = arm.k * arm.elbow;
  }
  return done();
}

/**
 * One actor's pose at tSec seconds into a shot, in the episode's motion style (or in
 * opts.motion). For tools and tests: the renderer draws exactly this record.
 */
export function sampleActorMotion(specData = {}, shotIdx = 0, actorIdx = 0, tSec = 0, opts = {}) {
  const shot = (Array.isArray(specData.shots) ? specData.shots : [])[shotIdx] || {};
  const actor = (Array.isArray(shot.actors) ? shot.actors : [])[actorIdx];
  if (!actor) return null;
  const dur = Number(computeEpisodeTimingPlan(specData).shotDurations[shotIdx]) || 3;
  const shotCtx = shotPoseContext(specData, shot, shot.actors, dur, resolveMotionStyle(specData, opts.motion));
  return resolveActorMotionStyled(actor, clamp(Number(tSec) / dur, 0, 1), Number(tSec), shotCtx, actorIdx);
}

/**
 * How much moves in the first moments of an episode, read from the poses the renderer will
 * draw (not from the words of the spec). Returns
 * { seconds, travel (body heights the farthest-moving performer covers), limb (largest joint
 *   swing, radians), mover (cast id), cameraMove (name or null), cuts, shots }.
 */
export function measureOpeningMotion(specData = {}, opts = {}) {
  const seconds = Math.max(0.2, Number(opts.seconds) || 1);
  const shots = Array.isArray(specData.shots) ? specData.shots : [];
  const out = { seconds, travel: 0, limb: 0, mover: null, cameraMove: null, cuts: 0, shots: 0 };
  if (!shots.length) return out;
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const motion = resolveMotionStyle(specData);
  const height = AVATAR_HEAD_Y * 2;
  const limbKeys = ["bodyPitch", "waistPitch", "roll", "headYaw", "headPitch", "armLPitch", "armRPitch", "armLRoll", "armRRoll", "legLPitch", "legRPitch"];
  const best = new Map();
  let start = 0;
  for (let s = 0; s < shots.length && start < seconds; s += 1) {
    const shot = shots[s] || {};
    const dur = Number(shotDurations[s]) || 3;
    const span = Math.min(dur, seconds - start);
    out.shots += 1;
    if (s > 0) out.cuts += 1;
    const camSpec = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
    const shakeAt = Number(camSpec.shakeAt ?? 0) * dur;
    const camMove = camSpec.move && camSpec.move !== "static" ? String(camSpec.move) : Number(camSpec.shake) > 0 && shakeAt < span ? "shake" : null;
    if (camMove && !out.cameraMove) out.cameraMove = camMove;
    const shotCtx = shotPoseContext(specData, shot, Array.isArray(shot.actors) ? shot.actors : [], dur, motion);
    const steps = Math.max(2, Math.round(span * 24));
    (Array.isArray(shot.actors) ? shot.actors : []).forEach((ac, idx) => {
      if (!ac || typeof ac !== "object") return;
      const id = String(ac.castId || ac.id || `actor_${idx}`);
      const acc = best.get(id) || { travel: 0, limb: 0 };
      let prev = null;
      const lo = {};
      const hi = {};
      for (let i = 0; i <= steps; i += 1) {
        const t = (span * i) / steps;
        const m = resolveActorMotionStyled(ac, clamp(t / dur, 0, 1), t, shotCtx, idx);
        if (prev) acc.travel += len3(sub3(m.pos, prev)) / height;
        prev = v3(m.pos.x, m.pos.y, m.pos.z);
        for (const k of limbKeys) {
          const v = Number(m[k]) || 0;
          lo[k] = Math.min(lo[k] ?? v, v);
          hi[k] = Math.max(hi[k] ?? v, v);
        }
      }
      for (const k of limbKeys) acc.limb = Math.max(acc.limb, hi[k] - lo[k]);
      best.set(id, acc);
    });
    start += dur;
  }
  for (const [id, acc] of best) {
    if (acc.travel + acc.limb > out.travel + out.limb) out.mover = id;
    out.travel = Math.max(out.travel, acc.travel);
    out.limb = Math.max(out.limb, acc.limb);
  }
  out.travel = Math.round(out.travel * 100) / 100;
  out.limb = Math.round(out.limb * 100) / 100;
  return out;
}

function resolveDeclarativeCamera(shot = {}, backdrop = "studio", phase = 0.5) {
  const camSpec = shot.camera && typeof shot.camera === "object" ? shot.camera : { preset: shot.cameraPreset || "medium" };
  const preset = camSpec.preset || "medium";
  let ro = v3(0, 0.36, 3.18);
  let ta = v3(0, 0.10, 0);
  let fov = Number(camSpec.fov) || 1.9;
  const rawPhase = phase;
  // Legacy presets used linear lerps that start and stop abruptly; ease them like a real dolly.
  phase = ease(camSpec.ease || "inOut", phase);

  if (preset === "close_up") {
    ro = v3(0, 0.46, 2.32);
    ta = v3(0, 0.28, 0.08);
  } else if (preset === "push_in") {
    ro = lerpVec(v3(0, 0.42, 3.25), v3(0, 0.38, 2.52), phase);
    ta = v3(0, 0.16, 0.05);
  } else if (preset === "pull_out") {
    ro = lerpVec(v3(0, 0.38, 2.55), v3(0, 0.44, 3.48), phase);
    ta = v3(0, 0.12, 0);
  } else if (preset === "hero_low") {
    ro = v3(0.28, 0.08, 2.78);
    ta = v3(0, 0.24, 0);
  } else if (preset === "side_track") {
    ro = lerpVec(v3(-0.55, 0.38, 3.35), v3(0.55, 0.38, 3.35), phase);
    ta = v3(mix(-0.2, 0.2, phase), 0.10, 0);
  } else if (preset === "high_iso") {
    ro = v3(0.88, 1.05, 2.95);
    ta = v3(0, 0.04, 0.12);
  } else if (preset === "wide_two_shot" || preset === "wide_aisle") {
    ro = v3(0, 0.42, 3.68);
    ta = v3(0, 0.08, 0);
  } else if (preset === "fall_follow") {
    ro = v3(0.35, 0.65 - phase * 0.45, 3.35);
    ta = v3(0, -0.15 * phase, 0);
  }

  if (camSpec.ro || camSpec.fromRo) {
    const r0 = vecFromArr(camSpec.fromRo || camSpec.ro, ro);
    const r1 = vecFromArr(camSpec.toRo || camSpec.ro, r0);
    ro = lerpVec(r0, r1, phase);
  }
  if (camSpec.ta || camSpec.fromTa) {
    const t0 = vecFromArr(camSpec.fromTa || camSpec.ta, ta);
    const t1 = vecFromArr(camSpec.toTa || camSpec.ta, t0);
    ta = lerpVec(t0, t1, phase);
  }
  if (camSpec.shake) {
    const sh = Number(camSpec.shake) * Math.sin(phase * Math.PI * 10);
    ro = add3(ro, v3(sh, Math.abs(sh) * 0.5, 0));
  }

  const stageTheme = {
    subway_car: { bgTop: [71, 85, 105], bgBot: [148, 163, 184], floorY: -0.86, floorStyle: "studio_grid", floorColor1: [71, 85, 105], floorColor2: [64, 78, 98] },
    adoption_plaza: { bgTop: [192, 132, 252], bgBot: [250, 232, 255], floorY: -0.86, floorStyle: "plaza_pavers", floorColor1: [243, 232, 255], floorColor2: [233, 213, 255] },
    plaza: { bgTop: [147, 197, 253], bgBot: [241, 245, 249], floorY: -0.86, floorStyle: "plaza_pavers", floorColor1: [241, 245, 249], floorColor2: [226, 232, 240] },
    convenience_store: { bgTop: [30, 41, 59], bgBot: [71, 85, 105], floorY: -0.86, floorStyle: "checker_tile", floorColor1: [241, 245, 249], floorColor2: [203, 213, 225] },
    supermarket_aisle: { bgTop: [186, 230, 253], bgBot: [248, 250, 252], floorY: -0.86, floorStyle: "checker_tile", floorColor1: [248, 250, 252], floorColor2: [226, 232, 240] },
    neon_tower: { bgTop: [15, 23, 42], bgBot: [49, 46, 129], floorY: camSpec.floorY === undefined ? null : camSpec.floorY, floorStyle: "studio_grid", floorColor1: [51, 65, 85], floorColor2: [30, 41, 59] },
    bedroom: { bgTop: [147, 197, 253], bgBot: [241, 245, 249], floorY: -0.86, floorStyle: "wood_planks", floorColor1: [198, 146, 96], floorColor2: [182, 130, 82] },
    obby_sky: { bgTop: [38, 166, 242], bgBot: [219, 240, 255], floorY: null, floorStyle: "studio_grid", floorColor1: [241, 245, 249], floorColor2: [226, 232, 240] },
    street: { bgTop: [147, 197, 253], bgBot: [226, 232, 240], floorY: -0.86, floorStyle: "asphalt_street", floorColor1: [64, 76, 94], floorColor2: [51, 65, 85] },
    hotel_corridor: { bgTop: [24, 24, 38], bgBot: [58, 40, 32], floorY: -0.86, floorStyle: "hotel_carpet", floorColor1: [120, 53, 15], floorColor2: [96, 42, 12] },
    lava_bridge: { bgTop: [249, 115, 22], bgBot: [254, 215, 170], floorY: -1.04, floorStyle: "molten_lava", floorColor1: [239, 68, 68], floorColor2: [249, 115, 22] },
    sand_court: { bgTop: [52, 211, 153], bgBot: [254, 243, 199], floorY: -0.86, floorStyle: "sand_court", floorColor1: [234, 198, 138], floorColor2: [218, 180, 118] }
  }[backdrop] || {
    bgTop: camSpec.bgTop || [147, 197, 253],
    bgBot: camSpec.bgBot || [241, 245, 249],
    floorY: camSpec.floorY === undefined ? -0.86 : camSpec.floorY,
    floorStyle: camSpec.floorStyle || "studio_grid",
    floorColor1: camSpec.floorColor1 || [182, 194, 210],
    floorColor2: camSpec.floorColor2 || [168, 182, 198]
  };

  return {
    ro,
    ta,
    fov,
    roll: Number(camSpec.rollDeg || 0) * (Math.PI / 180),
    phase: rawPhase,
    bgTop: camSpec.bgTop || stageTheme.bgTop,
    bgBot: camSpec.bgBot || stageTheme.bgBot,
    floorY: camSpec.floorY !== undefined ? camSpec.floorY : stageTheme.floorY,
    floorStyle: camSpec.floorStyle || stageTheme.floorStyle,
    floorColor1: camSpec.floorColor1 || stageTheme.floorColor1,
    floorColor2: camSpec.floorColor2 || stageTheme.floorColor2
  };
}

export function computeEpisodeTimingPlan(specData = {}) {
  const shots = Array.isArray(specData.shots) && specData.shots.length > 0 ? specData.shots : [{}];
  // One timing rule for the renderer and the clip assembler: edit_pipeline planShotDurations.
  const shotDurations = planShotDurations(specData);
  const totalDurationSec = shotDurations.reduce((a, b) => a + b, 0);

  let shotFrameCounts;
  if (specData.framesPerShot) {
    const baseFrames = clamp(Number(specData.framesPerShot), 4, 24);
    const avgSec = totalDurationSec / shots.length;
    shotFrameCounts = shotDurations.map((d) => Math.max(4, Math.round((d / avgSec) * baseFrames)));
  } else {
    const sampleFps = clamp(Number(specData.sampleFps) || (totalDurationSec > 20 ? 2.4 : 3.2), 2, 12);
    shotFrameCounts = shotDurations.map((d) => Math.max(4, Math.round(d * sampleFps)));
  }
  const totalFrames = shotFrameCounts.reduce((a, b) => a + b, 0);
  const inFps = Number((totalFrames / totalDurationSec).toFixed(4));
  return { shotDurations, totalDurationSec, shotFrameCounts, totalFrames, inFps };
}

function projectHeadToCardBubble(worldPos, cam) {
  const headAbove = v3(worldPos.x, worldPos.y + 1.10, worldPos.z);
  const fw = norm3(sub3(cam.ta, cam.ro));
  const rt = norm3(cross3(fw, v3(0, 1, 0)));
  const up = cross3(rt, fw);
  const rel = sub3(headAbove, cam.ro);
  const vz = Math.max(0.35, dot3(rel, fw));
  const fov = cam.fov || 1.9;
  const nx = (dot3(rel, rt) / vz) * fov;
  const ny = (dot3(rel, up) / vz) * fov;
  const aspect = 312 / 554;
  const bx = clamp(Math.round(6 + 312 * 0.5 * (1 + nx / aspect)), 78, 246);
  const by = clamp(Math.round(6 + 554 * 0.5 * (1 - ny) - 22), 20, 124);
  return { bubbleX: bx, bubbleY: by };
}

const BACKDROP_LANDMARKS = {
  subway_car: {
    empty_seat: [0.62, -0.32, -0.78],
    left_seat: [-0.92, -0.32, -0.78],
    center_strap: [0.0, 1.06, 0.04],
    left_strap: [-0.72, 1.06, 0.04],
    right_strap: [0.72, 1.06, 0.04]
  },
  adoption_plaza: {
    pedestal: [0.22, -0.45, 0.28],
    archway: [0.0, 0.35, -1.04]
  },
  convenience_store: {
    counter_top: [0.0, -0.28, 0.44],
    snack_shelf: [0.82, 0.22, -0.88]
  },
  supermarket_aisle: {
    left_shelf: [-1.35, 0.12, -0.35],
    right_shelf: [1.35, 0.12, -0.35]
  }
};

function parseBodyAttitudeRad(att = "") {
  const s = String(att || "").toLowerCase();
  if (!s) return 0;
  const degMatch = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:deg|degrees?)/);
  const deg = degMatch ? Number(degMatch[1]) : 8;
  const rad = (deg * Math.PI) / 180;
  if (s.includes("lean-forward") || s.includes("forward-lean")) return rad;
  if (s.includes("recoil") || s.includes("lean-back")) return -rad;
  return 0;
}

function resolveStageTargetMap(shot = {}, specData = {}, actorMotById = new Map(), backdrop = "studio", cam = {}, phase = 0.5) {
  const map = new Map();
  map.set("camera", cam.ro || v3(0, 0.36, 3.18));
  map.set("viewer", cam.ro || v3(0, 0.36, 3.18));

  const bMarks = BACKDROP_LANDMARKS[backdrop] || {};
  for (const [k, arr] of Object.entries(bMarks)) {
    map.set(k, vecFromArr(arr));
  }
  if (Array.isArray(specData.stageTargets)) {
    for (const st of specData.stageTargets) {
      if (st && st.id && Array.isArray(st.pos)) {
        map.set(st.id, vecFromArr(st.pos));
      }
    }
  }
  if (Array.isArray(shot.props)) {
    for (const pr of shot.props) {
      if (!pr) continue;
      const p0 = vecFromArr(pr.pos, v3(0, -0.3, 0.4));
      const p1 = pr.moveTo ? vecFromArr(pr.moveTo, p0) : p0;
      const center = lerpVec(p0, p1, smoothstep(0, 1, phase));
      if (pr.id) map.set(pr.id, center);
      if (pr.type && !map.has(pr.type)) map.set(pr.type, center);
    }
  }
  for (const [aid, mot] of actorMotById.entries()) {
    map.set(aid, v3(mot.pos.x, mot.pos.y + 0.65, mot.pos.z));
  }
  return map;
}

/** A shot's performance notes, which only its lead actor plays. */
function leadPerformance(isLeadActor, shot) {
  return isLeadActor && shot && shot.performance && typeof shot.performance === "object" ? shot.performance : null;
}

/**
 * Who an actor looks at, by cast id, when the look is aimed at someone (not a fixed eye
 * direction): their own gaze, or the lead's gazeTarget from the shot's performance. null
 * when they look at no one.
 */
function gazeTargetId(ac = {}, isLeadActor = false, shot = {}) {
  const gazeObj = ac.gaze && typeof ac.gaze === "object" ? ac.gaze : null;
  if (gazeObj && (gazeObj.horizontal !== undefined || gazeObj.vertical !== undefined)) return null;
  const id = gazeObj?.targetId || (typeof ac.gaze === "string" ? ac.gaze : "") || (leadPerformance(isLeadActor, shot)?.gazeTarget || "");
  return id && id !== ac.castId ? id : null;
}

// The most a look at someone turns the head on top of the pose: a small turn and nod toward
// them, so the 2D face stays readable to the camera.
const GAZE_HEAD_TURN = { yaw: 0.28, pitch: 0.18 };

/**
 * How far a look at someone may turn this actor's head ({ yaw, pitch }, either way): none for
 * an angle the spec sets itself, or a pose that owns the head. Personal space makes room for
 * this whole range, since it settles where people stand before anyone looks.
 */
function gazeHeadTurn(ac = {}, isLeadActor = false, shot = {}) {
  if (!gazeTargetId(ac, isLeadActor, shot)) return { yaw: 0, pitch: 0 };
  return {
    yaw: ac.pose !== "head_turn" && ac.headYaw === undefined ? GAZE_HEAD_TURN.yaw : 0,
    pitch: ac.headPitch === undefined && ac.pose !== "faceplant" ? GAZE_HEAD_TURN.pitch : 0
  };
}

function applyActingAndInteractionToMotion(ac = {}, isLeadActor = false, baseMot = {}, shot = {}, targetMap = new Map(), phase = 0.5) {
  const mot = { ...baseMot, gazeX: 0, gazeY: 0, brows: ac.brows || "" };
  const perf = leadPerformance(isLeadActor, shot);

  if (!mot.brows && perf?.eyebrows) {
    mot.brows = perf.eyebrows;
  }
  // 1. Pupil Gaze + Subtle Head Micro-Turn (cheated to camera so 2D face stays readable!)
  const gazeObj = ac.gaze && typeof ac.gaze === "object" ? ac.gaze : null;
  const targetId = gazeTargetId(ac, isLeadActor, shot);
  if (gazeObj && (gazeObj.horizontal !== undefined || gazeObj.vertical !== undefined)) {
    mot.gazeX = clamp(Number(gazeObj.horizontal) || 0, -1, 1);
    mot.gazeY = clamp(Number(gazeObj.vertical) || 0, -1, 1);
  } else if (targetId && targetMap.has(targetId)) {
    const tgt = targetMap.get(targetId);
    const headWorld = v3(mot.pos.x, mot.pos.y + AVATAR_HEAD_Y, mot.pos.z);
    const relLocal = rotY(sub3(tgt, headWorld), -mot.yaw);
    const forwardRef = Math.max(0.65, Math.abs(relLocal.z));
    mot.gazeX = clamp(relLocal.x / hyp2(relLocal.x, forwardRef), -0.95, 0.95);
    mot.gazeY = clamp(relLocal.y / 1.15, -0.85, 0.85);
    const turn = gazeHeadTurn(ac, isLeadActor, shot);
    if (turn.yaw) mot.headYaw += clamp(mot.gazeX * 0.24, -turn.yaw, turn.yaw);
    if (turn.pitch) mot.headPitch += clamp(-mot.gazeY * 0.14, -turn.pitch, turn.pitch);
  }

  // 2. Executable Hand-Prop Interaction Semantics (hold | present | tap | slam | point | drop | receive)
  const inter = ac.interaction || (shot.interaction && (!shot.interaction.actorId || shot.interaction.actorId === ac.castId) ? shot.interaction : null);
  if (inter && ac.pose !== "hang_strap" && ac.pose !== "faceplant") {
    const hand = String(inter.hand || "right").toLowerCase();
    const intent = String(inter.intent || "hold").toLowerCase();
    let targetPitch = null;
    if (intent === "point") targetPitch = 1.42 + 0.07 * Math.sin(phase * Math.PI * 7) * smoothstep(0.15, 0.3, phase);
    else if (intent === "present") {
      // Lift the item into view with a little overshoot, then show it off.
      const up = smoothstep(0.03, 0.3, phase);
      targetPitch = mix(0.2, 1.22, up) + 0.16 * Math.sin(Math.PI * clamp((phase - 0.16) / 0.3, 0, 1)) + 0.05 * Math.sin(phase * Math.PI * 5) * up;
    } else if (intent === "hold" || intent === "receive") targetPitch = 1.06 + 0.04 * Math.sin(phase * Math.PI * 3);
    else if (intent === "tap") targetPitch = mix(1.34, 0.96, smoothstep(0.15, 0.75, phase));
    else if (intent === "slam") targetPitch = mix(2.05, 0.82, smoothstep(0.10, 0.70, phase));
    else if (intent === "drop") targetPitch = mix(1.18, 0.62, smoothstep(0.20, 0.80, phase));

    if (targetPitch !== null) {
      // The working arm comes in front of the body (no side raise while it holds something).
      if (hand === "left" || hand === "both") {
        mot.armLPitch = targetPitch;
        mot.armLRoll = (mot.armLRoll || 0) * 0.15;
      }
      if (hand === "right" || hand === "both") {
        mot.armRPitch = targetPitch;
        mot.armRRoll = (mot.armRRoll || 0) * 0.15;
      }
    }
  }

  return mot;
}

function resolveSignatureActingPose(castEntry = {}, idx = 0) {
  const perf = castEntry.performanceDNA || {};
  const sigGaze = String(perf.signatureGaze || "").toLowerCase();
  const sigGest = String(perf.signatureGesture || "").toLowerCase();
  const temp = String(perf.defaultTemperament || "").toLowerCase();

  const gazeDir = idx % 2 === 0 ? 0.78 : -0.65;
  const gazeX = sigGaze.includes("blank") || sigGaze.includes("calm") ? gazeDir * 0.35 : gazeDir;
  const brows =
    temp.includes("unbothered") || temp.includes("deadpan")
      ? "flat"
      : idx % 2 === 0
      ? "left-up-right-down"
      : "right-up-left-down";
  const expression =
    castEntry.defaultFace === "deadpan" || temp.includes("deadpan")
      ? "deadpan"
      : temp.includes("eager") || temp.includes("anxious") || temp.includes("panic")
      ? "shocked"
      : temp.includes("overconfident")
      ? "smirk"
      : castEntry.defaultFace || "grin";

  let armLPitch = -0.15;
  let armRPitch = 1.15;
  let waistPitch = 0.10;
  let legLPitch = 0;
  let legRPitch = 0;
  let posY = 0;

  if (sigGest.includes("sit")) {
    posY = -0.16;
    legLPitch = 1.48;
    legRPitch = 1.48;
    armLPitch = 0.22;
    armRPitch = 0.22;
    waistPitch = 0;
  } else if (sigGest.includes("both")) {
    armLPitch = 1.18;
    armRPitch = 1.18;
  } else if (sigGest.includes("lean-forward")) {
    waistPitch = 0.15;
    armRPitch = 1.32;
    legLPitch = 0.25;
    legRPitch = -0.25;
  }

  return {
    pos: v3(0, posY, 0),
    yaw: idx % 2 === 0 ? 0.24 : -0.22,
    headYaw: clamp(gazeX * 0.22, -0.24, 0.24),
    waistPitch,
    armLPitch,
    armRPitch,
    legLPitch,
    legRPitch,
    expression,
    gazeX,
    gazeY: -0.12,
    brows
  };
}

const BUILTIN_HAND_PROPS = new Set(["mug", "cola", "boba", "flashlight", "sword", "pencil", "kettle", "ramen_cup", "mystery_egg", "soda_pack", "price_tag"]);

/** A held item that is a free-form asset (library name or inline parts) rather than a built-in prop. */
function heldIsAsset(v, lib) {
  if (!v) return false;
  if (typeof v === "object") return true;
  return typeof v === "string" && !BUILTIN_HAND_PROPS.has(v) && Boolean(lib && lib[v]);
}

/** Compile accessories / held assets into per-body-part instance lists for the avatar rig. */
function buildActorAttachments(items, lib) {
  const att = { head: [], torso: [], hand_l: [], hand_r: [], reach: 0 };
  let n = 0;
  for (const [def, point] of items) {
    const c = compileAttachment(def, lib, point);
    if (!c) continue;
    att[c.point].push(c.inst);
    att.reach = Math.max(att.reach, c.reach);
    n++;
  }
  return n ? att : null;
}

/** spec.dressing entries that apply to this shot (by backdrop, scene number or shot list). */
function dressingFor(specData, shot, sIdx, backdrop) {
  const list = Array.isArray(specData.dressing) ? specData.dressing : [];
  return list.filter((d) => {
    if (!d || typeof d !== "object") return false;
    if (d.backdrop && d.backdrop !== backdrop) return false;
    if (d.scene !== undefined && Number(d.scene) !== Number(shot.scene)) return false;
    if (Array.isArray(d.shots) && !d.shots.some((x) => x === sIdx + 1 || x === shot.id)) return false;
    return true;
  });
}

export function buildDeclarativeEpisodeBuilder(specData = {}) {
  const assetLib = specData.assets && typeof specData.assets === "object" ? specData.assets : {};
  const castList = Array.isArray(specData.cast) && specData.cast.length > 0
    ? specData.cast
    : [{ id: "hero", name: "Hero", archetype: "chibi-plush", theme3d: "theo" }];
  // Free looks: "auto" themes get a generated outfit, look text dresses a preset, "noob~2" recolours it.
  const castLooks = resolveEpisodeLooks({ ...specData, cast: castList });
  const castEntries = castList.map((c, idx) => {
    const id = c.id || `cast_${idx}`;
    const vis = c.visualDNA && typeof c.visualDNA === "object" ? c.visualDNA : {};
    const perf = c.performanceDNA && typeof c.performanceDNA === "object" ? c.performanceDNA : {};
    const noAcc = Boolean(vis.noAccessories ?? c.noAccessories);
    const theme = castThemeOf(c);
    // Free colours / outfit: customPalette plus friendly colors ({ shirt: "#f472b6", pants: "navy",
    // hair: "brown" | "messy", hat: "crown" | <asset name> }) - any colour, not just presets.
    const rawPal = { ...(vis.customPalette || c.customPalette || {}), ...(vis.colors || {}), ...(c.colors || c.palette || {}) };
    const lookPal = lookToRobloxPalette(castLooks[idx], theme);
    const explicitPal = Object.keys(rawPal).length ? normalizePalette(rawPal) : null;
    const pal = lookPal || explicitPal ? { ...(lookPal || {}), ...(explicitPal || {}) } : null;
    const accessories = [...(Array.isArray(vis.accessories) ? vis.accessories : []), ...(Array.isArray(c.accessories) ? c.accessories : [])];
    if (pal && typeof pal.hat === "string" && assetLib[pal.hat]) {
      accessories.push({ asset: pal.hat, attach: "hat" });
      pal.hat = null;
    }
    if (pal && pal.hairColor && !pal.hairStyle) {
      const base = getCastPreset(theme);
      if (!base.hairStyle || base.hairStyle === "bald") pal.hairStyle = "messy";
    }
    return {
      id,
      name: c.name || id,
      rig: resolveActorRig({ ...specData, cast: [c] }, { castId: id }),
      theme,
      customPalette: pal,
      accessories,
      holds: c.holds || c.hold || vis.holds || null,
      noAccessories: noAcc,
      defaultFace: vis.face || c.face || "smile",
      defaultBackProp: noAcc ? null : vis.backProp || c.backProp || null,
      performanceDNA: perf
    };
  });
  const castMap = new Map(castEntries.map((e) => [e.id, e]));
  const primaryCast = castEntries[0];
  // The rig a performer is drawn with (the one rule the pose sampler shares).
  const actorRig = (ac) => resolveActorRig({ ...specData, cast: castList }, ac);
  // What personal space has worked out per shot (each body's room over the shot, where
  // everyone stood at each step), kept with this builder: another builder of the same shots
  // with another cast or rig works its own out.
  const spaceCaches = new Map();

  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const motionStyle = resolveMotionStyle(specData);

  /**
   * phase = normalized shot time [0, 1] (eased one-shot actions and camera moves);
   * tSec  = seconds since the shot started (walk cycles, breathing, blinks). Defaults to
   *         phase * shot duration so stills and legacy callers stay consistent.
   */
  const buildShotScene = (shotIdx, phase = 0.5, tSec = null) => {
    const sIdx = clamp(shotIdx, 0, specData.shots.length - 1);
    const shot = specData.shots[sIdx] || {};
    const backdrop = shot.backdrop || specData.backdrop || "studio";
    const customSet = resolveCustomBackdrop(backdrop, specData);
    const baseBackdrop = customSet ? String(customSet.base || "none") : backdrop;
    const tLocal = tSec === null || tSec === undefined ? phase * (shotDurations[sIdx] || 3) : Number(tSec);
    let cam = resolveDeclarativeCamera(shot, baseBackdrop, phase);
    if (customSet) {
      const env = customBackdropEnv(customSet);
      const camSpecRaw = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
      cam = { ...cam };
      for (const [k, v] of Object.entries(env)) if (camSpecRaw[k] === undefined) cam[k] = v;
    }
    // World traffic and walkers run on episode time, so they carry on across cuts.
    const episodeStart = shotEpisodeStart(specData, sIdx, shotDurations);
    if (episodeStart !== null) cam.tSec = episodeStart + tLocal;

    // Free-form set pieces: the custom set's wall/parts, spec.dressing and asset props.
    const floorY = cam.floorY === null || cam.floorY === undefined ? FLOOR_Y : cam.floorY;
    const placementDefs = [
      ...(customSet ? customBackdropPlacements(customSet) : []),
      ...dressingFor(specData, shot, sIdx, backdrop),
      ...(Array.isArray(shot.props) ? shot.props.filter((pr) => isAssetPlacement(pr, assetLib)) : [])
    ];
    const instances = [];
    const extraTargets = new Map();
    placementDefs.forEach((pl, i) => {
      const inst = placeInstance(pl, assetLib, { phase, tSec: tLocal, floorY, id: 130 + (i % 90) });
      if (!inst) return;
      instances.push(inst);
      // Placed pieces are camera / gaze targets by id, or by asset name when they have no id.
      const key = pl.id || (typeof pl.asset === "string" ? pl.asset : null);
      if (key && key !== "__wall" && (pl.id || !extraTargets.has(key))) {
        const c = instanceFocus(inst);
        extraTargets.set(key, v3(c[0], c[1], c[2]));
      }
    });
    if (customSet && customSet.landmarks && typeof customSet.landmarks === "object") {
      for (const [k, arr] of Object.entries(customSet.landmarks)) {
        if (Array.isArray(arr)) extraTargets.set(k, v3(Number(arr[0]) || 0, (Number(arr[1]) || 0) + floorY, Number(arr[2]) || 0));
      }
    }
    const withExtraTargets = (targets) => {
      for (const [k, v] of extraTargets) targets.set(k, v);
      return targets;
    };

    // Normalize actors[] (or shorthand pose3d from custom_story_spec.json)
    let actors = Array.isArray(shot.actors) ? shot.actors : null;
    if (!actors) {
      const cArr = Array.from(castMap.entries());
      if (cArr.length >= 2) {
        actors = [
          {
            castId: cArr[0][0],
            pos: [-0.52, 0, 0.08],
            yaw: 0.25,
            pose: shot.pose3d?.primary || "idle",
            expression: shot.expressionPrimary || cArr[0][1].defaultFace
          },
          {
            castId: cArr[1][0],
            pos: [0.58, 0, -0.05],
            yaw: -0.22,
            pose: shot.pose3d?.secondary || "idle",
            expression: shot.expressionSecondary || cArr[1][1].defaultFace
          }
        ];
      } else {
        actors = [
          {
            castId: cArr[0][0],
            pos: [0, 0, 0.05],
            yaw: 0.12,
            pose: shot.pose3d?.primary || "idle",
            expression: shot.expressionPrimary || cArr[0][1].defaultFace
          }
        ];
      }
    }

    const props = Array.isArray(shot.props) ? shot.props.filter((pr) => pr && !isAssetPlacement(pr, assetLib)) : [];
    const blocks = Array.isArray(shot.blocks) ? shot.blocks : [];

    // Precompute actor base motions & 3D stage targets so every actor's pupil gaze & interaction resolve deterministically
    const shotCtx = shotPoseContext({ ...specData, cast: castList }, shot, actors, shotDurations[sIdx] || 3, motionStyle);
    if (!spaceCaches.has(sIdx)) spaceCaches.set(sIdx, { extents: new Map(), timeline: [] });
    shotCtx.space = spaceCaches.get(sIdx);
    const baseMotList = actors.map((ac, idx) => resolveActorMotionStyled(ac, phase, tLocal, shotCtx, idx));
    // Bodies never pass through each other: part any overlapping performers before the camera
    // is solved, so framing, gaze and focus all follow where people really stand.
    if (specData.personalSpace !== false) resolvePersonalSpace(actors, baseMotList, shot, shotCtx, tLocal);
    const actorMotById = new Map();
    actors.forEach((ac, idx) => {
      if (ac.castId) actorMotById.set(ac.castId, baseMotList[idx]);
    });

    // Film-grammar cameras (size / subject / angle / move / lens) are solved against the
    // actors' positions at this exact moment, so framing follows the blocking.
    let aimPoint = cam.ta;
    const hiddenActors = new Set();
    if (isCinematicCamera(shot.camera)) {
      const staticTargets = withExtraTargets(resolveStageTargetMap(shot, specData, new Map(), baseBackdrop, cam, phase));
      const rawSubj = shot.camera.subject;
      const subjIds = new Set((Array.isArray(rawSubj) ? rawSubj : [rawSubj]).filter((x) => typeof x === "string"));
      // Insert unit: a prop insert is shot the way sets do it, without performers standing
      // between the lens and the prop ("keepActors": true keeps everyone in frame).
      const insertUnit = shot.camera.size === "insert" && !shot.camera.keepActors && subjIds.size > 0 && ![...subjIds].some((id) => actorMotById.has(String(id).split(":")[0]));
      const occluders =
        subjIds.size > 0 && !insertUnit
          ? actors.filter((ac) => ac.castId && !subjIds.has(ac.castId) && actorMotById.has(ac.castId)).map((ac) => actorMotById.get(ac.castId).pos)
          : [];
      const solved = solveCinematicCamera(
        shot.camera,
        {
          floorY: cam.floorY,
          occluders,
          defaultSubjects: actors.map((ac) => ac.castId).filter(Boolean),
          resolveSubject: (id) => {
            // "mo:hand_r" / "mo:hand_l": the object held out in that hand (prop beats frame it).
            const hm = typeof id === "string" ? id.match(/^(.+):(hand_[lr])$/) : null;
            if (hm && actorMotById.has(hm[1])) {
              const m = actorMotById.get(hm[1]);
              const lx = hm[2] === "hand_r" ? 0.42 : -0.42;
              const lz = 0.5;
              const yaw = Number(m.yaw) || 0;
              return { kind: "point", pos: v3(m.pos.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), m.pos.y + 0.2, m.pos.z - lx * Math.sin(yaw) + lz * Math.cos(yaw)) };
            }
            if (actorMotById.has(id)) {
              const m = actorMotById.get(id);
              return { kind: "actor", pos: m.framePos || m.pos, yaw: m.yaw };
            }
            if (staticTargets.has(id)) return { kind: "point", pos: staticTargets.get(id) };
            return null;
          }
        },
        phase
      );
      cam = { ...cam, ro: solved.ro, ta: solved.ta, fov: solved.fov, roll: solved.roll };
      aimPoint = solved.aim;
      if (insertUnit) {
        const ax = solved.aim.x - solved.ro.x;
        const az = solved.aim.z - solved.ro.z;
        const len2 = ax * ax + az * az || 1;
        for (const [aid, mot] of actorMotById.entries()) {
          const t = clamp(((mot.pos.x - solved.ro.x) * ax + (mot.pos.z - solved.ro.z) * az) / len2, 0, 1);
          const dx = solved.ro.x + ax * t - mot.pos.x;
          const dz = solved.ro.z + az * t - mot.pos.z;
          if (t < 0.97 && Math.hypot(dx, dz) < 0.95) hiddenActors.add(aid);
        }
      }
    }
    const targetMap = withExtraTargets(resolveStageTargetMap(shot, specData, actorMotById, baseBackdrop, cam, phase));
    for (const [aid, mot] of actorMotById.entries()) targetMap.set(aid, v3(mot.pos.x, mot.pos.y + 0.65, mot.pos.z));

    // Focus for depth of field: the aim point and every subject of the shot stay sharp, and so
    // does any other character standing behind them (only the set falls off; a blurred person in
    // the background reads as a mistake). A character in front of the subjects, such as the
    // shoulder of an over-the-shoulder shot, may go soft. A shot can name its own focus instead
    // ("focus": a target id or [x, y, z]) and rack to a second one ("focusTo") over
    // "focusWindow" [from, to] of the shot (default 0.35 - 0.65).
    const camObj = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
    const focusOf = (ref) => {
      if (Array.isArray(ref) && ref.length >= 3) return v3(Number(ref[0]) || 0, Number(ref[1]) || 0, Number(ref[2]) || 0);
      if (typeof ref !== "string") return null;
      return targetMap.get(ref) || targetMap.get(ref.split(":")[0]) || null;
    };
    let focusPoints = [aimPoint];
    if (camObj.focus !== undefined || camObj.focusTo !== undefined) {
      const fromPt = focusOf(camObj.focus) || aimPoint;
      const toPt = focusOf(camObj.focusTo);
      const win = Array.isArray(camObj.focusWindow) ? camObj.focusWindow : [0.35, 0.65];
      const w0 = clamp(Number(win[0]) || 0, 0, 1);
      const w1 = Math.max(w0 + 1e-3, clamp(Number(win[1]) || 1, 0, 1));
      focusPoints = [toPt ? lerpVec(fromPt, toPt, smoothstep(w0, w1, phase)) : fromPt];
    } else {
      const rawSubj = camObj.subject;
      const subjects = new Set();
      for (const s of Array.isArray(rawSubj) ? rawSubj : [rawSubj]) if (typeof s === "string") subjects.add(s.split(":")[0]);
      if (subjects.size === 0) for (const ac of actors) if (ac.castId) subjects.add(ac.castId);
      for (const id of subjects) if (targetMap.has(id) && !hiddenActors.has(id)) focusPoints.push(targetMap.get(id));
      const axis = norm3(sub3(cam.ta, cam.ro));
      const depthOf = (p) => dot3(sub3(p, cam.ro), axis);
      const nearest = Math.min(...focusPoints.map(depthOf));
      for (const [aid] of actorMotById.entries()) {
        if (subjects.has(aid) || hiddenActors.has(aid) || !targetMap.has(aid)) continue;
        if (depthOf(targetMap.get(aid)) > nearest) focusPoints.push(targetMap.get(aid));
      }
    }
    const resolvedActors = actors
      .map((ac, idx) => ({
        ac,
        mot: applyActingAndInteractionToMotion(ac, idx === 0, baseMotList[idx], shot, targetMap, phase)
      }))
      .filter(({ ac }) => !hiddenActors.has(ac.castId));
    // Gestures give way to neighbours (arms that would swing into someone make a smaller move).
    if (specData.personalSpace !== false) yieldArms(resolvedActors.map((r) => r.ac), resolvedActors.map((r) => r.mot), shot);

    const leadMot = resolvedActors.length > 0 ? resolvedActors[0].mot : { pos: v3(0, 0, 0) };
    const autoBubble = projectHeadToCardBubble(leadMot.pos, cam);

    // Build each actor's avatar config once per frame (not once per SDF sample).
    const actorCfgs = resolvedActors.map(({ ac, mot }) => {
      const castDef = castMap.get(ac.castId) || primaryCast;
      const theme = ac.theme ? mapArchetypeTo3DTheme(ac.theme, ac.theme) : castDef.theme;
      const customPalette = ac.customPalette || castDef.customPalette;
      const noAccessories = ac.noAccessories !== undefined ? Boolean(ac.noAccessories) : castDef.noAccessories;
      // Held items and accessories: built-in prop names or any free-form asset / inline parts.
      const holds = castDef.holds;
      const holdsSplit = holds && typeof holds === "object" && !Array.isArray(holds) && !holds.parts && !holds.asset && !holds.shape;
      let handPropL = ac.handPropL !== undefined ? ac.handPropL : holdsSplit ? holds.left ?? null : null;
      let handPropR = ac.handPropR !== undefined ? ac.handPropR : holdsSplit ? holds.right ?? null : holds || null;
      const items = [];
      if (!noAccessories) for (const acc of castDef.accessories || []) items.push([acc, "torso"]);
      for (const acc of Array.isArray(ac.accessories) ? ac.accessories : []) items.push([acc, "torso"]);
      if (heldIsAsset(handPropL, assetLib)) {
        items.push([handPropL, "hand_l"]);
        handPropL = null;
      }
      if (heldIsAsset(handPropR, assetLib)) {
        items.push([handPropR, "hand_r"]);
        handPropR = null;
      }
      return {
        ...mot,
        rig: mot.rig || actorRig(ac),
        theme,
        customPalette,
        noAccessories,
        __pal: resolveAvatarPalette(theme, customPalette, noAccessories),
        __attach: buildActorAttachments(items, assetLib),
        expression: mot.expressionOverride || ac.expression || shot.expressionPrimary || castDef.defaultFace || "smile",
        handPropL: handPropL || null,
        handPropR: handPropR || null,
        backProp: ac.backProp !== undefined ? ac.backProp : castDef.defaultBackProp
      };
    });
    for (const cfg of actorCfgs) cfg.__rig = buildAvatarRig(cfg);

    return {
      cam,
      aimPoint,
      focusPoints,
      autoBubble,
      actorWorld: resolvedActors.map(({ ac, mot }) => ({ castId: ac.castId, pos: mot.pos, yaw: mot.yaw, headYaw: Number(mot.headYaw) || 0, headPitch: Number(mot.headPitch) || 0 })),
      // The same scene as data (avatar rigs, placed free-form instances, built-in backdrop /
      // props / blocks) for other back ends such as the experimental GPU renderer.
      scene: { actorCfgs, instances, backdrop: baseBackdrop, props, blocks },
      sceneFn: (p) => {
        const hit = new SceneHit();
        for (const cfg of actorCfgs) {
          hit.merge(evalAvatarSDF(p, cfg));
        }
        // A custom set draws its base backdrop ("base=subway_car") under its own pieces.
        addDeclarativeBackdrop(hit, p, baseBackdrop, phase);
        for (const pr of props) {
          addDeclarativeProp(hit, p, pr, phase);
        }
        for (const inst of instances) evalInstance(hit, p.x, p.y, p.z, inst);
        for (const blk of blocks) {
          const b0 = vecFromArr(blk.pos, v3(0, 0, 0));
          const b1 = blk.moveTo ? vecFromArr(blk.moveTo, b0) : b0;
          const bc = lerpVec(b0, b1, phase);
          let qb = sub3(p, bc);
          if (Array.isArray(blk.rot)) {
            if (blk.rot[1]) qb = rotY(qb, blk.rot[1]);
            if (blk.rot[0]) qb = rotX(qb, blk.rot[0]);
            if (blk.rot[2]) qb = rotZ(qb, blk.rot[2]);
          }
          const sz = vecFromArr(blk.size, v3(0.2, 0.2, 0.2));
          if (len3(qb) - (len3(sz) + 0.15) > hit.d) continue;
          const col = Array.isArray(blk.color) ? blk.color : [226, 232, 240];
          const rough = blk.roughness ?? 0.28;
          if (blk.shape === "sphere") {
            hit.add(sdSphere(qb, sz.x), col, rough, 95);
          } else if (blk.shape === "cylinder") {
            hit.add(sdRoundedCylinder(qb, sz.x, blk.bevel ?? 0.015, sz.y), col, rough, 95);
          } else {
            hit.add(sdRoundBox(qb, sz, blk.bevel ?? 0.02), col, rough, 95);
          }
        }
        return hit;
      }
    };
  };

  /** A rigged avatar config for a cast member (sheets / portraits), with accessories and held items. */
  const castAvatarConfig = (ce, extra = {}) => {
    const items = [];
    if (!ce.noAccessories) for (const acc of ce.accessories || []) items.push([acc, "torso"]);
    const holds = ce.holds;
    const holdsSplit = holds && typeof holds === "object" && !Array.isArray(holds) && !holds.parts && !holds.asset && !holds.shape;
    let handPropL = holdsSplit ? holds.left ?? null : null;
    let handPropR = holdsSplit ? holds.right ?? null : holds || null;
    if (heldIsAsset(handPropL, assetLib)) {
      items.push([handPropL, "hand_l"]);
      handPropL = null;
    }
    if (heldIsAsset(handPropR, assetLib)) {
      items.push([handPropR, "hand_r"]);
      handPropR = null;
    }
    const cfg = { rig: ce.rig || "r6", theme: ce.theme, customPalette: ce.customPalette, noAccessories: ce.noAccessories, backProp: ce.defaultBackProp, handPropL, handPropR, ...extra };
    cfg.__pal = resolveAvatarPalette(cfg.theme, cfg.customPalette, cfg.noAccessories);
    cfg.__attach = buildActorAttachments(items, assetLib);
    cfg.__rig = buildAvatarRig(cfg);
    return cfg;
  };

  return { primaryCast, castEntries, buildShotScene, castAvatarConfig };
}

export function buildEpisodeWavBuffer(shots = [], shotDurationsOrScalar = 2.0) {
  const sampleRate = 22050;
  const durations = Array.isArray(shotDurationsOrScalar)
    ? shotDurationsOrScalar
    : shots.map(() => Number(shotDurationsOrScalar) || 2.0);
  const totalSec = Math.max(2, durations.reduce((a, b) => a + b, 0));
  const numSamples = Math.floor(sampleRate * totalSec);
  const pcm = new Int16Array(numSamples);

  let cursorSec = 0;
  for (let s = 0; s < shots.length; s++) {
    const durSec = durations[s] || 2.0;
    const cue = (shots[s].sfxCue || (s === shots.length - 1 ? "win" : s === 0 ? "chime" : "boing")).toLowerCase();
    const startSample = Math.floor(cursorSec * sampleRate);
    const shotSamples = Math.floor(durSec * sampleRate);
    cursorSec += durSec;

    for (let i = 0; i < shotSamples && startSample + i < numSamples; i++) {
      const t = i / sampleRate;
      let val = 0;
      // Subtle upbeat background synth pulse
      const beatT = t % 0.5;
      val += Math.sin(2 * Math.PI * 165 * t) * Math.exp(-beatT * 9) * 0.12;

      if (cue === "boing" && t < 0.45) {
        const f = 260 + 420 * (t / 0.45);
        val += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 6) * 0.45;
      } else if (cue === "chime" && t < 0.5) {
        const f = t < 0.16 ? 587.33 : 880.0;
        val += Math.sin(2 * Math.PI * f * t) * Math.exp(-((t % 0.16) * 8)) * 0.42;
      } else if (cue === "clack" && t < 0.18) {
        val += (Math.sin(2 * Math.PI * 920 * t) + Math.sin(2 * Math.PI * 410 * t)) * Math.exp(-t * 24) * 0.45;
      } else if (cue === "siren" && t < 1.4) {
        const f = Math.floor(t * 4) % 2 === 0 ? 660 : 520;
        val += Math.sin(2 * Math.PI * f * t) * 0.28;
      } else if (cue === "buzz" && t < 0.55) {
        val += (Math.sin(2 * Math.PI * 140 * t) > 0 ? 0.35 : -0.35) * Math.exp(-t * 4);
      } else if (cue === "drop" && t < 0.75) {
        const f = Math.max(110, 680 - 680 * (t / 0.75));
        val += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 3) * 0.42;
      } else if (cue === "win" && t < 0.85) {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const nIdx = Math.min(3, Math.floor(t / 0.16));
        val += Math.sin(2 * Math.PI * notes[nIdx] * t) * Math.exp(-((t % 0.16) * 5)) * 0.44;
      } else if (t < 0.35) {
        val += Math.sin(2 * Math.PI * 640 * t) * Math.exp(-t * 10) * 0.38;
      }
      pcm[startSample + i] = clamp(Math.round(val * 28000), -32767, 32767);
    }
  }

  const header = Buffer.alloc(44);
  const byteLen = pcm.length * 2;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + byteLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(byteLen, 40);
  return Buffer.concat([header, Buffer.from(pcm.buffer)]);
}

function readSpecFile(specPath) {
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8").replace(/^﻿/, ""));
  // --motion overrides spec.motion for this run (the render shards read it the same way).
  const at = process.argv.indexOf("--motion");
  if (at !== -1 && process.argv[at + 1] && spec && typeof spec === "object") spec.motion = String(process.argv[at + 1]).toLowerCase();
  return spec;
}

function profileOverridesFromArgv(argv) {
  const get = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && argv[idx + 1] ? argv[idx + 1] : undefined;
  };
  return { quality: get("--quality"), fps: get("--fps"), renderFps: get("--render-fps"), resolution: get("--resolution") };
}

/**
 * When shot sIdx starts on the episode clock, for shots whose picture depends on it (a set
 * with a world: its cars and walkers run on episode time, so they carry on across cuts), or
 * null for shots that only depend on their own time. The frame builder and the kept-plate
 * signatures both read it from here, so a plate is re-rendered exactly when its clock moves.
 */
export function shotEpisodeStart(specData = {}, sIdx = 0, shotDurations = []) {
  const shots = Array.isArray(specData.shots) ? specData.shots : [];
  const shot = shots[sIdx] || {};
  const customSet = resolveCustomBackdrop(shot.backdrop || specData.backdrop || "studio", specData);
  if (!customSet) return null;
  const camSpecRaw = shot.camera && typeof shot.camera === "object" ? shot.camera : {};
  // The set's environment fills only the camera keys the shot leaves unset (as buildShotScene merges).
  const world = camSpecRaw.world === undefined ? customBackdropEnv(customSet).world : null;
  if (!world) return null;
  let start = 0;
  for (let i = 0; i < sIdx; i++) start += Number(shotDurations[i]) || 0;
  return start;
}

/** Plate file name for shot s, plate k. */
function plateName(prefix, s, k) {
  return `${prefix}_s${String(s).padStart(3, "0")}_p${String(k).padStart(4, "0")}.png`;
}

/**
 * The version of the plate renderer, for kept plates (--keep-tmp): a hash of the source of
 * this module and every local module it imports (directly or not). Any change to the code
 * that draws a frame re-renders kept plates on the next run; nothing has to be bumped by hand.
 */
export function plateRendererVersion() {
  if (plateRendererVersion.cached) return plateRendererVersion.cached;
  const hash = crypto.createHash("sha1");
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = fs.readFileSync(file, "utf8");
    hash.update(`${path.basename(file)}\0${src}\0`);
    for (const m of src.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+["'](\.{1,2}\/[^"']+)["']/gm)) visit(path.resolve(path.dirname(file), m[1]));
  };
  visit(fileURLToPath(import.meta.url));
  plateRendererVersion.cached = `src-${hash.digest("hex").slice(0, 16)}`;
  return plateRendererVersion.cached;
}

// Spec keys only the edit stage reads (finish, captions, sound, publishing). They stay out of
// the plate signatures, so re-grading, re-captioning or re-scoring reuses kept plates.
const EDIT_STAGE_SPEC_KEYS = ["style", "look", "audio", "captions", "captionSpeakers", "hookText", "platform", "platforms", "safeZone", "publish", "logline"];
const EDIT_STAGE_SHOT_KEYS = ["grade", "sfx", "sfxCue", "music", "titleCard", "bloom", "stickers"];
const EDIT_STAGE_CAMERA_KEYS = ["dof", "aperture", "focus", "focusTo", "focusWindow"];

/** A shot as the plate renderer sees it (JSON), without its edit-stage keys and caption marks. */
function plateShotKey(shot = {}) {
  const rest = { ...shot };
  for (const key of EDIT_STAGE_SHOT_KEYS) delete rest[key];
  if (rest.camera && typeof rest.camera === "object") {
    rest.camera = { ...rest.camera };
    for (const key of EDIT_STAGE_CAMERA_KEYS) delete rest.camera[key];
  }
  if (Array.isArray(rest.dialogue)) {
    rest.dialogue = rest.dialogue.map((d) => {
      if (!d || typeof d !== "object") return d;
      const line = { ...d };
      for (const key of ["zh", "en", "text"]) if (typeof line[key] === "string") line[key] = stripEmphasis(line[key]);
      return line;
    });
  }
  return JSON.stringify(rest);
}

/**
 * Resumable renders reuse plates that already exist. A per-shot signature (renderer version,
 * profile, global spec, the shot and its predecessor, exact plate times) makes sure a kept
 * plate is only reused when it would render identically; stale shots are cleared.
 */
function syncPlateManifest(tmpRoot, prefix, specData, timeline, profile, extraDirs = []) {
  const manifestPath = path.join(tmpRoot, "plates_manifest.json");
  let prev = {};
  try {
    prev = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    prev = {};
  }
  const { shots: _ignored, ...globalSpec } = specData;
  for (const key of EDIT_STAGE_SPEC_KEYS) delete globalSpec[key];
  const globalKey = JSON.stringify({ v: plateRendererVersion(), W: profile.renderW, H: profile.renderH, steps: profile.maxSteps, aa: profile.aa, adaptive: profile.adaptive, spec: globalSpec });
  const globalSig = crypto.createHash("sha1").update(globalKey).digest("hex");
  const next = { version: plateRendererVersion(), global: globalSig, shots: {} };
  const existing = fs.existsSync(tmpRoot) ? fs.readdirSync(tmpRoot) : [];
  let cleared = 0;
  const drop = (dir, f) => {
    const fp = path.join(dir, f);
    if (fs.existsSync(fp)) {
      fs.rmSync(fp, { force: true });
      cleared++;
    }
  };
  // Turnaround / cast cells depend on the cast and look only: redo them when those change.
  if (prev.global !== globalSig) {
    for (const f of existing) if (/^(turn_(front|3q|side)|cast_acting_\d+)\.png$/.test(f)) drop(tmpRoot, f);
    for (const dir of extraDirs) if (dir && fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith("_avatar.png")) drop(dir, f);
  }
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  for (const e of timeline.shots) {
    const clock = shotEpisodeStart(specData, e.index, shotDurations);
    const sig = crypto
      .createHash("sha1")
      .update(globalKey)
      .update(plateShotKey(specData.shots[e.index] || {}))
      .update(plateShotKey(specData.shots[e.index - 1] || {}))
      .update(e.plateTimes.map((t) => t.toFixed(5)).join(","))
      .update(clock === null ? "" : `@${clock.toFixed(5)}`)
      .digest("hex");
    next.shots[e.index] = sig;
    if (!prev.shots || prev.shots[e.index] !== sig) {
      // The storyboard keyframe of a changed shot is stale too (not only its plates).
      if (existing.includes(`${prefix}_shot_${e.index}.png`)) drop(tmpRoot, `${prefix}_shot_${e.index}.png`);
      const stem = `${prefix}_s${String(e.index).padStart(3, "0")}_p`;
      for (const f of existing) {
        if (f.startsWith(stem) && f.endsWith(".png")) {
          fs.rmSync(path.join(tmpRoot, f), { force: true });
          cleared++;
        }
      }
    }
  }
  fs.writeFileSync(manifestPath, JSON.stringify(next, null, 2), "utf8");
  return cleared;
}

function renderCustomSpecShard(specPath, rawDir, force, shardIdx, shardCount, outDir = "", overrides = {}, shotsOnly = false) {
  const specData = readSpecFile(specPath);
  const { primaryCast, castEntries, buildShotScene, castAvatarConfig } = buildDeclarativeEpisodeBuilder(specData);
  const { shotDurations } = computeEpisodeTimingPlan(specData);
  const profile = resolveQualityProfile(specData, overrides);
  const timeline = buildEditTimeline(specData, shotDurations, profile);
  const prefix = (specData.slug || path.basename(specPath, path.extname(specPath)) || "episode").replace(/[^a-z0-9_-]/gi, "_");

  fs.mkdirSync(rawDir, { recursive: true });
  const avatarsDir = outDir ? path.join(outDir, "avatars") : path.join(rawDir, "avatars");
  fs.mkdirSync(avatarsDir, { recursive: true });

  let taskCounter = 0;
  let rendered = 0;
  const writePngTo = (targetDir, name, w, h, computeFn) => {
    const myTask = taskCounter++;
    if (myTask % shardCount !== shardIdx) return;
    const outPath = path.join(targetDir, name);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 1000) return;
    fs.writeFileSync(outPath, encodePNG(w, h, computeFn()));
    rendered++;
  };
  const writePng = (name, w, h, computeFn) => writePngTo(rawDir, name, w, h, computeFn);

  const studioCam = {
    ro: v3(0, 0.22, 2.75),
    ta: v3(0, 0.04, 0),
    fov: 1.95,
    bgTop: [219, 234, 254],
    bgBot: [241, 245, 249],
    floorY: -0.86,
    floorStyle: "studio_grid",
    floorColor1: [182, 194, 210],
    floorColor2: [168, 182, 198]
  };

  const portraitCam = {
    ro: v3(0.08, 0.72, 1.48),
    ta: v3(0, 0.66, 0),
    fov: 2.08,
    bgTop: [224, 242, 254],
    bgBot: [248, 250, 252],
    floorY: null
  };

  // 1. Geometry Sheet views (Front 0°, 3/4 45°, Profile 90°)
  for (const [fname, yaw] of [
    ["turn_front.png", 0.0],
    ["turn_3q.png", 0.68],
    ["turn_side.png", 1.52]
  ]) {
    writePng(fname, 420, 520, () => {
      const cfg = castAvatarConfig(primaryCast, { yaw, expression: primaryCast.defaultFace || "smile" });
      return render3DViewport(420, 520, (p) => evalAvatarSDF(p, cfg), { ...studioCam, adaptive: true, aa: true });
    });
  }

  // 2. Cast Acting Sheet cells + 256x256 Avatar Crops (Identity + Signature Acting Moment)
  castEntries.forEach((ce, idx) => {
    const actPose = resolveSignatureActingPose(ce, idx);
    writePng(`cast_acting_${idx}.png`, 380, 460, () => {
      const cfg = castAvatarConfig(ce, actPose);
      return render3DViewport(380, 460, (p) => evalAvatarSDF(p, cfg), { ...studioCam, adaptive: true, aa: true });
    });
    const safeId = String(ce.id || `cast_${idx}`).replace(/[^a-z0-9_-]/gi, "_");
    writePngTo(avatarsDir, `${safeId}_avatar.png`, 256, 256, () => {
      const cfg = castAvatarConfig(ce, { ...actPose, pos: v3(0, 0, 0), waistPitch: 0.05 });
      return render3DViewport(256, 256, (p) => evalAvatarSDF(p, cfg), portraitCam);
    });
  });

  // 3. Storyboard keyframes (one still per shot at the beat's key moment).
  const shotCount = specData.shots.length;
  for (let s = 0; s < shotCount; s++) {
    writePng(`${prefix}_shot_${s}.png`, 360, 640, () => {
      const { cam, sceneFn } = buildShotScene(s, 0.55);
      return render3DViewport(360, 640, sceneFn, { ...cam, adaptive: true, aa: true });
    });
  }

  // 4. Animation plates on the edit timeline grid (handles included for transitions).
  //    --shots-only stops at the keyframes above: no plates, no edit.
  if (shotsOnly) return;
  const total = timeline.shots.reduce((acc, e) => acc + e.plateCount, 0);
  const t0 = Date.now();
  for (const e of timeline.shots) {
    for (let k = 0; k < e.plateCount; k++) {
      const t = e.plateTimes[k];
      writePng(plateName(prefix, e.index, k), profile.renderW, profile.renderH, () => {
        const { cam, sceneFn } = buildShotScene(e.index, clamp(t / e.dur, 0, 1), t);
        return render3DViewport(profile.renderW, profile.renderH, sceneFn, {
          ...cam,
          maxSteps: profile.maxSteps,
          adaptive: profile.adaptive,
          aa: profile.aa,
          depthAlpha: true
        });
      });
      if (rendered > 0 && rendered % 24 === 0 && taskCounter % shardCount === shardIdx) {
        const mine = Math.ceil(total / shardCount);
        const el = (Date.now() - t0) / 1000;
        console.log(`[shard ${shardIdx + 1}/${shardCount}] ${rendered}/${mine} images · ${(el / rendered).toFixed(1)}s each`);
      }
    }
  }
}

/**
 * Where each character's head lands in a W x H frame of a solved shot (a buildShotScene result):
 * [{ castId, x0, y0, x1, y1, share, visible }], share being the head height as a share of the
 * frame height. Estimated from the camera and the standing head position; it does not test
 * whether something stands in front of the head.
 */
export function actorHeadBoxes(sc, W, H) {
  const fov = (sc.cam && sc.cam.fov) || 1.9;
  return (sc.actorWorld || []).map((a) => {
    const c = projectPoint(v3(a.pos.x, a.pos.y + AVATAR_HEAD_Y, a.pos.z), sc.cam, W, H);
    // 1 = the face looks straight into the lens, 0 = profile, -1 = the back of the head.
    const faceYaw = (Number(a.yaw) || 0) + (Number(a.headYaw) || 0);
    const toCam = Math.hypot(sc.cam.ro.x - a.pos.x, sc.cam.ro.z - a.pos.z) || 1;
    const facing = (Math.sin(faceYaw) * (sc.cam.ro.x - a.pos.x) + Math.cos(faceYaw) * (sc.cam.ro.z - a.pos.z)) / toCam;
    if (!(c.depth > 0.05)) return { castId: a.castId, x0: 0, y0: 0, x1: 0, y1: 0, share: 0, visible: false, facing };
    const k = ((fov / c.depth) * H) / 2;
    const hw = HEAD_RA * k;
    const hh = HEAD_H * k;
    return { castId: a.castId, x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh, share: (2 * hh) / H, visible: c.x >= 0 && c.x <= W && c.y >= 0 && c.y <= H, facing };
  });
}

/** Write the review-friendly edit decision list next to the deliverables. */
function writeEditDecisionList(outDir, specData, timeline, profile) {
  const shots = specData.shots || [];
  const edl = {
    title: specData.titleZh || specData.titleEn || specData.slug || "episode",
    durationSec: Number(timeline.totalSec.toFixed(3)),
    fps: profile.fps,
    render: { quality: profile.name, plates: `${profile.renderW}x${profile.renderH}@${profile.renderFps}fps`, delivery: `${profile.outW}x${profile.outH}@${profile.fps}fps` },
    shots: timeline.shots.map((e) => {
      const sh = shots[e.index] || {};
      return {
        shot: e.index + 1,
        start: Number(e.start.toFixed(3)),
        end: Number(e.end.toFixed(3)),
        duration: Number(e.dur.toFixed(3)),
        transitionIn: e.transIn,
        role: sh.role || sh.beat || "",
        camera: isCinematicCamera(sh.camera) ? describeCamera(sh.camera, "en") : sh.cameraEn || (sh.camera && sh.camera.preset) || "",
        cameraZh: isCinematicCamera(sh.camera) ? describeCamera(sh.camera, "zh") : sh.cameraZh || "",
        grade: sh.grade || (specData.look && specData.look.grade) || "",
        dialogue: (sh.dialogue || []).map((d) => ({ speaker: d.speaker, zh: d.zh === undefined ? undefined : stripEmphasis(d.zh), en: d.en === undefined ? undefined : stripEmphasis(d.en) })),
        plates: e.plateCount
      };
    })
  };
  fs.writeFileSync(path.join(outDir, "edit_decision_list.json"), JSON.stringify(edl, null, 2), "utf8");
  return edl;
}

export function detectBlenderExecutable() {
  if (process.env.BLENDER_BIN && fs.existsSync(process.env.BLENDER_BIN)) {
    return process.env.BLENDER_BIN;
  }
  if (process.platform === "win32") {
    const baseDir = "C:\\Program Files\\Blender Foundation";
    if (fs.existsSync(baseDir)) {
      const dirs = fs
        .readdirSync(baseDir)
        .filter((d) => /^Blender/i.test(d))
        .sort()
        .reverse();
      for (const d of dirs) {
        const exe = path.join(baseDir, d, "blender.exe");
        if (fs.existsSync(exe)) return exe;
      }
    }
  } else if (process.platform === "darwin") {
    const macExe = "/Applications/Blender.app/Contents/MacOS/Blender";
    if (fs.existsSync(macExe)) return macExe;
  }
  try {
    execFileSync(process.platform === "win32" ? "where" : "which", ["blender"], { stdio: "ignore" });
    return "blender";
  } catch {
    return null;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith("render_preview.mjs");
if (isMain) {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log(`Usage:
  node scripts/render_preview.mjs --spec <episode.json> --out-dir <dir> [options]
  node scripts/render_preview.mjs [--raw-dir <dir>] [--backend sdf|blender|auto] [--style clear|fuzzy|cinematic] [--force] [--only <prefixes>] [--shots-only]

Render self-contained 3D Roblox-style turnaround sheets, 9:16 storyboard sheets and a
finished, edited H.264 MP4 (smooth camera moves, transitions, captions, score, SFX).

Episode options:
  --quality <p>      draft | standard | high | ultra   (default: spec.quality or standard)
                     every profile animates characters on every delivered frame
                     draft    270x480 plates  -> 720x1280
                     standard 360x640 plates  -> 1080x1920
                     high     540x960 plates  -> 1080x1920 (+ edge anti-aliasing)
                     ultra    720x1280 plates -> 1080x1920 (+ edge anti-aliasing)
  --fps <n>          delivery frame rate (default 24; 30 for platforms that prefer it)
  --render-fps <n>   faster blocking preview: animate characters at n fps (e.g. 12 = on twos);
                     the camera still moves on every frame
  --resolution <r>   720p | 1080p | 1440p delivery override
  --style <s>        cinematic | clear | fuzzy   (default: spec.style or cinematic)
                     cinematic  depth of field on closer shots, bloom on highlights, film curve
                                with split toning (tune any part in spec.look; grain is opt-in)
                     clear      sharp, promotional finish
                     fuzzy      slight in-game softness, not a defocus
                     Same shots, props and camera in every style; the finish is applied in the
                     edit, so kept plates are reused.
  --motion <m>       smooth | bounce   (default: spec.motion or smooth)
                     smooth  eased motion
                     bounce  pose to pose: a fast travel that lands on a spring, then a hold
  --platform <p>     caption-safe area: universal (default) | douyin | tiktok | reels | shorts |
                     xiaohongshu | kuaishou | wechat | bilibili, or several separated by commas
  --encoder <name>   video encoder (default: libx264, or the best one this ffmpeg has when it
                     was built without it: libopenh264, a hardware H.264 encoder, mpeg4)
  --no-publish-kit   skip the publish folder (cover.jpg, publish.md with titles / hashtags /
                     posting checklist, the delivery check of the finished MP4)
  --lang <zh|en>     language of publish.md (default: the language of the captions)
  --workers <n>      parallel render processes (default: CPU cores - 1, max 8)
  --music <file>     mix an external music bed (looped, ducked by loudness normalization)
  --shots-only       render one keyframe still per shot (shot_XX.png) and the character
                     sheets, then stop: no plates, no MP4. Quick check of one shot's staging
  --no-gif           skip the preview GIF
  --keep-tmp         keep plates for inspection / resumable re-renders
  --force            re-render plates that already exist

Backends (--backend):
  sdf      zero-dependency built-in Node.js SDF renderer (default; the director / edit pipeline)
  blender  true 3D polygon-mesh renderer via local Blender 4.2+/5.x (scripts/render_blender.py):
           the built-in showcase, and episode keyframe stills with --shots-only. Episode videos
           (camera moves, acting, every-frame animation) are edited from SDF plates.
  auto     Blender if installed, otherwise sdf`);
    process.exit(0);
  }

  const getArg = (flag) => {
    const idx = process.argv.indexOf(flag);
    return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : null;
  };

  const specArg = getArg("--spec");
  const outDirArg = getArg("--out-dir");
  const force = process.argv.includes("--force");
  const shardArg = getArg("--shard");
  const overrides = profileOverridesFromArgv(process.argv);
  setRenderStyle(getArg("--style") || "clear");
  const requestedBackend = String(getArg("--backend") || "sdf").toLowerCase();
  const blenderExe = requestedBackend === "blender" || requestedBackend === "auto" ? detectBlenderExecutable() : null;
  const activeBackend = requestedBackend === "blender" ? "blender" : requestedBackend === "auto" && blenderExe ? "blender" : "sdf";
  if (activeBackend === "blender" && !blenderExe) {
    console.error("ERROR: --backend blender requested, but Blender executable was not found. Install Blender or set BLENDER_BIN.");
    process.exit(1);
  }

  // Mode 1: Direct Custom Episode 3D Video Render (--spec <episode.json> --out-dir <dir>)
  if (specArg) {
    const absSpec = path.resolve(specArg);
    if (!fs.existsSync(absSpec)) {
      console.error(`ERROR: Spec file not found: ${absSpec}`);
      process.exit(1);
    }
    const specData = readSpecFile(absSpec);
    if (!Array.isArray(specData.shots) || specData.shots.length === 0) {
      console.error(`ERROR: Spec file must contain a non-empty shots[] array`);
      process.exit(1);
    }

    const outDir = outDirArg ? path.resolve(outDirArg) : path.join(path.dirname(absSpec), "assets");
    const tmpRoot = getArg("--raw-dir") ? path.resolve(getArg("--raw-dir")) : path.join(outDir, ".render_tmp");
    const shotsOnly = process.argv.includes("--shots-only");

    if (shardArg) {
      const [sIdx, sTotal] = shardArg.split("/").map(Number);
      renderCustomSpecShard(absSpec, tmpRoot, force, sIdx, sTotal, outDir, overrides, shotsOnly);
      process.exit(0);
    }

    fs.mkdirSync(outDir, { recursive: true });
    fs.mkdirSync(tmpRoot, { recursive: true });
    if (activeBackend === "blender") {
      if (shotsOnly) {
        const blenderScript = path.join(ROOT, "scripts", "render_blender.py");
        const bArgs = ["-b", "--factory-startup", "--python", blenderScript, "--", "--mode", "spec", "--spec", absSpec, "--raw-dir", tmpRoot, "--out-dir", outDir, "--style", getRenderStyle(), "--shots-only"];
        console.log(`Rendering true 3D polygon-mesh Roblox keyframes via Blender: ${blenderExe}`);
        execFileSync(blenderExe, bArgs, { stdio: "inherit" });
        console.log(`Blender keyframe stills written to ${tmpRoot}`);
        process.exit(0);
      }
      console.warn("WARN: the Blender backend renders keyframe stills (--shots-only); editing the episode video from SDF plates.");
    }
    const slug = (specData.slug || path.basename(absSpec, path.extname(absSpec))).replace(/[^a-z0-9_-]/gi, "_");
    const { shotDurations } = computeEpisodeTimingPlan(specData);
    const profile = resolveQualityProfile(specData, overrides);
    const timeline = buildEditTimeline(specData, shotDurations, profile);
    const plateTotal = timeline.shots.reduce((acc, e) => acc + e.plateCount, 0);
    const workers = clamp(Number(getArg("--workers")) || Math.min(8, Math.max(1, os.cpus().length - 1)), 1, 16);
    const stale = syncPlateManifest(tmpRoot, slug, specData, timeline, profile, [path.join(outDir, "avatars")]);
    if (stale > 0) console.log(`Cleared ${stale} stale plates / keyframes (spec, profile or renderer changed)`);
    console.log(
      shotsOnly
        ? `Rendering "${slug}": ${timeline.shots.length} keyframe stills (--shots-only: no plates, no edit), ${workers} workers`
        : `Rendering "${slug}": ${timeline.shots.length} shots, ${timeline.totalSec.toFixed(1)}s, ${plateTotal} plates ` +
            `(${profile.renderW}x${profile.renderH} @ ${profile.renderFps}fps) -> ${profile.outW}x${profile.outH} @ ${profile.fps}fps, ${workers} workers [${profile.name}]`
    );
    const renderStart = Date.now();
    const passthrough = [];
    for (const flag of ["--quality", "--fps", "--render-fps", "--resolution", "--motion"]) {
      if (getArg(flag)) passthrough.push(flag, getArg(flag));
    }
    await Promise.all(
      Array.from({ length: workers }, (_, i) => {
        return new Promise((resolve, reject) => {
          const args = [process.argv[1], "--spec", absSpec, "--out-dir", outDir, "--raw-dir", tmpRoot, "--shard", `${i}/${workers}`, ...passthrough];
          if (force) args.push("--force");
          if (shotsOnly) args.push("--shots-only");
          const child = spawn(process.execPath, args, { stdio: "inherit" });
          child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Custom shard ${i} exited ${code}`))));
        });
      })
    );
    console.log(`${shotsOnly ? "Keyframes" : "Plates"} rendered in ${((Date.now() - renderStart) / 60000).toFixed(1)} min`);

    const { castEntries, buildShotScene } = buildDeclarativeEpisodeBuilder(specData);

    // Boards (turnaround, cast acting sheet, storyboard contact sheet) via System.Drawing on Windows.
    const customManifest = {
      rootDir: outDir,
      rawDir: tmpRoot,
      turnaround: {
        outZh: path.join(outDir, "turnaround_sheet.zh.png"),
        outEn: path.join(outDir, "turnaround_sheet.en.png"),
        outDefault: [path.join(outDir, "turnaround_sheet.png")],
        views: [
          { file: "turn_front.png", labelZh: "正面 0°", labelEn: "Front 0°" },
          { file: "turn_3q.png", labelZh: "斜侧 45°", labelEn: "3/4 View 45°" },
          { file: "turn_side.png", labelZh: "侧面 90°", labelEn: "Profile 90°" }
        ]
      },
      castActingSheet: {
        outZh: path.join(outDir, "cast_acting_sheet.zh.png"),
        outEn: path.join(outDir, "cast_acting_sheet.en.png"),
        outDefault: path.join(outDir, "cast_acting_sheet.png"),
        panels: castEntries.map((ce, idx) => {
          const momEn = ce.performanceDNA?.actingMomentEn || ce.performanceDNA?.defaultTemperament || "Signature acting moment";
          const momZh = ce.performanceDNA?.actingMomentZh || ce.performanceDNA?.defaultTemperament || "标志性瞬间表演";
          const trunc = (t, n) => (String(t).length > n ? `${String(t).slice(0, n - 1)}…` : String(t));
          return {
            file: `cast_acting_${idx}.png`,
            titleEn: `${ce.name} (${ce.rig})`,
            titleZh: `${ce.name} (${ce.rig})`,
            momentEn: trunc(momEn, 78),
            momentZh: trunc(momZh, 38)
          };
        })
      },
      drift: { panels: [{ file: "__skip__" }] },
      cases: [
        {
          prefix: slug,
          framePadWidth: 4,
          totalFrames: 0,
          sheetZh: path.join(outDir, "storyboard_sheet.zh.png"),
          sheetEn: path.join(outDir, "storyboard_sheet.en.png"),
          sheetDefault: path.join(outDir, "storyboard_sheet.png"),
          shots: specData.shots.map((sh, idx) => {
            const num = String(idx + 1).padStart(2, "0");
            const { autoBubble } = buildShotScene(idx, 0.55);
            const firstLine = Array.isArray(sh.dialogue) && sh.dialogue[0] ? stripEmphasis(sh.dialogue[0].en || "") : "";
            return {
              frameCount: 0,
              labelZh: sh.labelZh || `${num} · ${sh.role || `镜头 ${num}`}`,
              labelEn: sh.labelEn || `${num} · ${(sh.role || `Shot ${num}`).split("/")[0].trim()}`,
              chatZh: sh.chatEn || "",
              chatEn: sh.chatEn || (firstLine.split(/\s+/).length <= 4 ? firstLine : ""),
              bubbleX: sh.bubbleX ?? autoBubble.bubbleX,
              bubbleY: sh.bubbleY ?? autoBubble.bubbleY,
              savePath: path.join(outDir, `shot_${num}.png`)
            };
          })
        }
      ]
    };
    const manifestPath = path.join(tmpRoot, "boards_manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(customManifest, null, 2), "utf8");
    const ps1Path = path.join(ROOT, "scripts", "compose_boards.ps1");
    if (process.platform === "win32" && fs.existsSync(ps1Path) && !process.argv.includes("--no-boards")) {
      try {
        execFileSync("powershell", ["-ExecutionPolicy", "Bypass", "-File", ps1Path, "-ManifestPath", manifestPath], { stdio: "inherit" });
      } catch (err) {
        console.warn(`WARN: board composition failed (${err.message}); continuing with the video edit.`);
      }
    } else {
      // Cross-platform fallback: keep the raw keyframes as shot_XX.png deliverables.
      specData.shots.forEach((_, idx) => {
        const src = path.join(tmpRoot, `${slug}_shot_${idx}.png`);
        if (fs.existsSync(src)) fs.copyFileSync(src, path.join(outDir, `shot_${String(idx + 1).padStart(2, "0")}.png`));
      });
    }

    if (shotsOnly) {
      console.log(`Keyframe stills written to ${outDir} (shot_01.png ... shot_${String(specData.shots.length).padStart(2, "0")}.png)`);
      process.exit(0);
    }

    writeEditDecisionList(outDir, specData, timeline, profile);

    if (!hasFfmpeg()) {
      console.warn("WARN: ffmpeg not found on PATH: plates and boards are rendered, but the MP4 edit was skipped.");
      process.exit(0);
    }

    // Edit: soundtrack + subtitles + composited frames -> MP4.
    const cameraAt = (s, phase, t) => {
      const sc = buildShotScene(s, phase, t);
      return { cam: sc.cam, aimPoint: sc.aimPoint, focusPoints: sc.focusPoints };
    };
    const platformArg = getArg("--platform");
    const headAnchor = (s, castId, phase) => {
      const sc = buildShotScene(s, phase);
      const who = sc.actorWorld.find((a) => a.castId === castId) || sc.actorWorld[0];
      if (!who) return null;
      return projectPoint(v3(who.pos.x, who.pos.y + 1.08, who.pos.z), sc.cam, profile.outW, profile.outH);
    };
    const nameOf = new Map((specData.cast || []).map((c) => [c.id, c.displayName || c.name || c.id]));
    const assName = `${slug}.ass`;
    fs.writeFileSync(
      path.join(tmpRoot, assName),
      buildAssSubtitles(specData, timeline, { outW: profile.outW, outH: profile.outH, headAnchor, platform: platformArg, speakerLabel: specData.captionSpeakers ? (id) => nameOf.get(id) || id : null }),
      "utf8"
    );
    fs.copyFileSync(path.join(tmpRoot, assName), path.join(outDir, `${slug}.subtitles.ass`));
    const wavName = `${slug}_audio.wav`;
    // A music file (--music or audio.music) is mixed inside the soundtrack, so it ducks under
    // speech like the score does.
    const musicArg = getArg("--music") || (specData.audio && specData.audio.music ? path.resolve(path.dirname(absSpec), specData.audio.music) : null);
    const audioReport = {};
    const soundSpec = musicArg ? { ...specData, audio: { ...(specData.audio || {}), music: musicArg } } : specData;
    fs.writeFileSync(path.join(tmpRoot, wavName), buildSoundtrack(soundSpec, timeline, { baseDir: path.dirname(absSpec), report: audioReport }));
    if (audioReport.mood) {
      const moods = audioReport.segments && audioReport.segments.length > 1 ? audioReport.segments.map((g) => g.mood).join(" > ") : audioReport.mood;
      const lu = audioReport.voiceOverBedLu !== null && audioReport.voiceOverBedLu !== undefined ? `, voice ${audioReport.voiceOverBedLu} LU over the bed` : "";
      console.log(`Soundtrack: ${musicArg ? `music file ${path.basename(musicArg)}` : `score ${moods}${audioReport.moodSource === "auto" ? " (picked from the story)" : ""}`}${lu}`);
    }

    const style = resolveEpisodeStyle(specData, getArg("--style"));
    const finish = prepareFinish(resolveFinish(specData, style), tmpRoot, slug);
    const frameSource = createFrameSource({
      timeline,
      spec: specData,
      W: profile.renderW,
      H: profile.renderH,
      platePath: (s, k) => path.join(tmpRoot, plateName(slug, s, k)),
      cameraAt,
      style,
      finish,
      depthPlates: true
    });
    const mp4Path = path.join(outDir, `${slug}.mp4`);
    const finishNote = [finish.film ? `film ${finish.film}` : "", finish.dof > 0 ? `f/${finish.aperture}` : "", finish.bloom > 0 ? "bloom" : "", finish.grain > 0 ? "grain" : ""].filter(Boolean).join(", ");
    console.log(`Editing ${Math.round(timeline.totalSec * profile.fps)} frames -> ${mp4Path} [style ${style}${finishNote ? `: ${finishNote}` : ""}]`);
    await encodeEpisode({
      frameSource,
      timeline,
      W: profile.renderW,
      H: profile.renderH,
      profile,
      workDir: tmpRoot,
      assName,
      wavName,
      mp4Path,
      style,
      finish,
      encoder: getArg("--encoder"),
      loudness: specData.audio && specData.audio.loudness,
      onProgress: (f, n, ms) => {
        if (f > 0) console.log(`  edit ${f}/${n} frames (${((ms / f) * (n - f) / 1000).toFixed(0)}s left)`);
      }
    });
    if (!process.argv.includes("--no-gif")) {
      try {
        makePreviewGif(mp4Path, path.join(outDir, `${slug}.gif`), { maxSec: timeline.totalSec > 20 ? 12 : 20 });
      } catch (err) {
        console.warn(`WARN: preview GIF failed: ${err.message}`);
      }
    }
    // Publish kit: a cover rendered at full size (not pulled from the compressed video), the
    // check of the finished file and the posting copy. Advisory: it never fails the render.
    if (!process.argv.includes("--no-publish-kit")) {
      try {
        const kit = await import("./publish_kit.mjs");
        const coverW = 1080;
        const coverH = 1920;
        const { dir, report } = kit.writePublishKit({
          videoPath: mp4Path,
          spec: specData,
          timeline,
          outDir,
          workDir: tmpRoot,
          platform: platformArg,
          lang: getArg("--lang"),
          headBoxes: (s, phase, t, W, H) => actorHeadBoxes(buildShotScene(s, phase, t), W, H),
          renderCover: (s, phase) => {
            const sc = buildShotScene(s, phase, phase * timeline.shots[s].dur);
            const rgba = render3DViewport(coverW, coverH, sc.sceneFn, { ...sc.cam, maxSteps: Math.max(40, profile.maxSteps), adaptive: true, aa: true, depthAlpha: true });
            finishStill(rgba, coverW, coverH, { spec: specData, shot: specData.shots[s] || {}, view: { cam: sc.cam, aimPoint: sc.aimPoint, focusPoints: sc.focusPoints }, finish });
            return { rgba, width: coverW, height: coverH, heads: actorHeadBoxes(sc, coverW, coverH) };
          }
        });
        console.log(kit.summarizePublishKit(report));
        console.log(`Publish kit: ${dir}`);
      } catch (err) {
        console.warn(`WARN: publish kit skipped (${err.message}); the video itself is complete.`);
      }
    }
    if (!process.argv.includes("--keep-tmp")) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    console.log(`Rendered custom episode video: ${mp4Path} (${timeline.totalSec.toFixed(1)}s, total ${((Date.now() - renderStart) / 60000).toFixed(1)} min)`);
    process.exit(0);
  }

  // Mode 2: Built-in Repository Showcase & Examples Render
  const rawDir = getArg("--raw-dir") ? path.resolve(getArg("--raw-dir")) : path.join(ROOT, "tmp", "raw_3d");
  const onlyPrefixes = getArg("--only") ? getArg("--only").split(",") : null;
  const shotsOnly = process.argv.includes("--shots-only");

  if (shardArg) {
    const [sIdx, sTotal] = shardArg.split("/").map(Number);
    renderRawPanelSet(rawDir, force, sIdx, sTotal, onlyPrefixes, shotsOnly);
    process.exit(0);
  }

  fs.mkdirSync(rawDir, { recursive: true });
  const workers = clamp(Number(getArg("--workers")) || 6, 1, 6);
  if (activeBackend === "blender") {
    const blenderScript = path.join(ROOT, "scripts", "render_blender.py");
    console.log(`Rendering true 3D polygon-mesh Roblox showcase via Blender: ${blenderExe}`);
    execFileSync(blenderExe, ["-b", "--factory-startup", "--python", blenderScript, "--", "--mode", "showcase", "--raw-dir", rawDir, "--style", getRenderStyle()], { stdio: "inherit" });
  } else await Promise.all(
    Array.from({ length: workers }, (_, i) => {
      return new Promise((resolve, reject) => {
        const args = [process.argv[1], "--raw-dir", rawDir, "--shard", `${i}/${workers}`, "--style", ACTIVE_RENDER_STYLE];
        if (force) args.push("--force");
        if (shotsOnly) args.push("--shots-only");
        if (onlyPrefixes) args.push("--only", onlyPrefixes.join(","));
        const child = spawn(process.execPath, args, { stdio: "inherit" });
        child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Shard ${i} exited ${code}`))));
      });
    })
  );
  console.log(`Rendered raw 3D panel set into ${rawDir} using ${workers} parallel workers`);

  if (process.platform === "win32") {
    const manifestPath = path.join(ROOT, "tmp", "boards_manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(buildBoardsManifest(rawDir), null, 2), "utf8");
    const ps1Path = path.join(ROOT, "scripts", "compose_boards.ps1");
    if (fs.existsSync(ps1Path)) {
      execFileSync("powershell", ["-ExecutionPolicy", "Bypass", "-File", ps1Path, "-ManifestPath", manifestPath], {
        stdio: "inherit"
      });
    }
  }
}
