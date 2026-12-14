/**
 * Experimental GPU back end, part 1: flatten one moment of a shot into primitives.
 *
 * buildShotScene() (render_preview.mjs) describes a frame as avatar rigs, placed free-form
 * instances and a camera. Every avatar joint and every free-form part is an affine map of the
 * sample point, so each primitive gets an exact world -> local transform (derived numerically
 * from the same joint code the CPU renderer runs), a shape, a colour / pattern and a material.
 * Primitives are grouped under bounding spheres. gpu_preview.mjs ray-marches the packed list in
 * a WebGL2 fragment shader with the lighting of render3DViewport.
 *
 * evalFlatDistance() is the CPU reference of the shader's distance function; tests compare it
 * with the original sceneFn so the flattening stays exact.
 *
 * Supported: R6 avatars (palettes and classic shirt / pants textures, chunky bacon / messy /
 * pigtail hair, caps / hard hat / toque, backpacks / jetpack, classic face decals with gaze, brows,
 * blinks and talking mouths), any free-form asset (set pieces, props, worn and held items), custom
 * sets (sky, floor style and colours, walls) and the plain studio. Not yet: built-in backdrops
 * such as subway_car, built-in hand props (mug, sword ...), crown, speed coil, legacy props and
 * blocks; they are reported in `unsupported`.
 *
 * Textured avatar prims carry their palette: torso (12) color = top, color2 = trim, extra =
 * [detail flags, outfit id, skin rgb24, accent rgb24]; arm (13) color = top, color2 = skin, extra =
 * [sleeves id, outfit id, trim rgb24, accent rgb24]; leg (14) color = pants, color2 = shoes, extra =
 * [has shoes, outfit id]. Their distance is a plain rounded box.
 */

import { AVATAR_HEAD_Y, hairChunks, hairTones } from "./render_preview.mjs";

export const PRIM_STRIDE = 32; // 8 x vec4 per primitive
export const GROUP_STRIDE = 8; // 2 x vec4 per group

export const PRIM_TYPES = { box: 0, sphere: 1, ellipsoid: 2, cylinder: 3, capsule: 4, cone: 5, torus: 6, wedge: 7, head: 10, torso: 12, arm: 13, leg: 14, dome: 15 };
export const EXPRESSION_IDS = { smile: 0, grin: 1, shocked: 2, tears: 3, deadpan: 4, sleepy: 5, dizzy: 6, smirk: 7, slam: 8, angry: 9, chill: 10, man_face: 11 };
export const BROW_IDS = { "": 0, none: 0, "left-up-right-down": 1, asymmetrical: 1, "right-up-left-down": 2, furrowed: 3, worried: 4, raised: 5, flat: 6 };
export const FLOOR_STYLE_IDS = { studio_grid: 0, wood_planks: 1, checker_tile: 2, plaza_pavers: 3, asphalt_street: 4, hotel_carpet: 5, grass_lawn: 6, sand_court: 7, runway_gloss: 8, molten_lava: 9 };
export const OUTFIT_IDS = { hoodie: 0, classic_noob: 1, plain: 2, bacon_moto: 3, guest_jacket: 4, zip_hoodie: 5, jersey: 6, police: 7, chef: 8, zombie: 9 };
const SLEEVE_IDS = { long: 0, short: 1, none: 2 };
const PATTERN_IDS = { stripes: 1, checker: 2, dots: 3 };
const PLAIN_BACKDROPS = new Set(["", "none", "studio"]);
const rgb24 = (c) => (c ? (Math.round(c[0]) << 16) + (Math.round(c[1]) << 8) + Math.round(c[2]) : 0);

const COL = {
  badgeWhite: [248, 250, 252],
  bagCyan: [14, 165, 233],
  bagPurple: [168, 85, 247],
  pocketCyan: [56, 189, 248],
  pocketPurple: [192, 132, 252],
  zip: [250, 204, 21],
  jet: [241, 245, 249],
  flame: [251, 146, 60],
  tie: [244, 114, 182]
};

// ---------------------------------------------------------------------------------------
// Affine frames (local = A p + b), derived from the joint code itself
// ---------------------------------------------------------------------------------------

/** Rows [a00 a01 a02 b0, a10 a11 a12 b1, a20 a21 a22 b2] of the affine map f. */
export function affineOf(f) {
  const b = f([0, 0, 0]);
  const ex = f([1, 0, 0]);
  const ey = f([0, 1, 0]);
  const ez = f([0, 0, 1]);
  const m = [];
  for (let r = 0; r < 3; r++) m.push(ex[r] - b[r], ey[r] - b[r], ez[r] - b[r], b[r]);
  return m;
}

/** World point whose local coordinates are q under the affine rows m. */
function invertPoint(m, q) {
  const a = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
  const v = [q[0] - m[3], q[1] - m[7], q[2] - m[11]];
  const det = a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6]);
  if (Math.abs(det) < 1e-12) return v;
  const inv = [
    (a[4] * a[8] - a[5] * a[7]) / det, (a[2] * a[7] - a[1] * a[8]) / det, (a[1] * a[5] - a[2] * a[4]) / det,
    (a[5] * a[6] - a[3] * a[8]) / det, (a[0] * a[8] - a[2] * a[6]) / det, (a[2] * a[3] - a[0] * a[5]) / det,
    (a[3] * a[7] - a[4] * a[6]) / det, (a[1] * a[6] - a[0] * a[7]) / det, (a[0] * a[4] - a[1] * a[3]) / det
  ];
  return [inv[0] * v[0] + inv[1] * v[1] + inv[2] * v[2], inv[3] * v[0] + inv[4] * v[1] + inv[5] * v[2], inv[6] * v[0] + inv[7] * v[1] + inv[8] * v[2]];
}

const offset = (frame, dx, dy, dz) => (p) => {
  const q = frame(p);
  return [q[0] + dx, q[1] + dy, q[2] + dz];
};
const rotXf = (frame, ang) => {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return (p) => {
    const q = frame(p);
    return [q[0], c * q[1] - s * q[2], s * q[1] + c * q[2]];
  };
};
/** World -> local of one hair chunk (same rotation order as evalHairSDF). */
const chunkFrame = (frame, c) => (p) => {
  const q = frame(p);
  let x = q[0] - c.px, y = q[1] - c.py, z = q[2] - c.pz;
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
  return [x, y, z];
};

/** World -> local of a placed / attached instance (mirrors scene_kit evalInstance). */
function instanceFrame(frame, inst) {
  const a = inst.asset;
  return (p) => {
    const q = frame(p);
    let lx = q[0] - inst.tx, ly = q[1] - inst.ty, lz = q[2] - inst.tz;
    if (inst.inv) {
      const m = inst.inv;
      const nx = m[0] * lx + m[1] * ly + m[2] * lz;
      const ny = m[3] * lx + m[4] * ly + m[5] * lz;
      const nz = m[6] * lx + m[7] * ly + m[8] * lz;
      lx = nx; ly = ny; lz = nz;
    }
    const s = inst.scale;
    if (s !== 1) {
      lx /= s; ly /= s; lz /= s;
    }
    if (inst.recenter) {
      lx += a.cx; ly += a.cy; lz += a.cz;
    }
    return [lx, ly, lz];
  };
}

/** World -> local of one compiled part inside an asset frame (mirrors scene_kit evalAsset). */
function partFrame(frame, p) {
  return (q0) => {
    const q = frame(q0);
    let lx = q[0] - p.tx, ly = q[1] - p.ty, lz = q[2] - p.tz;
    if (p.inv) {
      const m = p.inv;
      const nx = m[0] * lx + m[1] * ly + m[2] * lz;
      const ny = m[3] * lx + m[4] * ly + m[5] * lz;
      const nz = m[6] * lx + m[7] * ly + m[8] * lz;
      lx = nx; ly = ny; lz = nz;
    }
    if (p.scale !== 1) {
      lx /= p.scale; ly /= p.scale; lz /= p.scale;
    }
    return [lx, ly, lz];
  };
}

// ---------------------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------------------

class FlatBuilder {
  constructor() {
    this.prims = [];
    this.groups = [];
    this.unsupported = new Set();
    this.cur = null;
  }
  begin(center, radius) {
    this.cur = { center, radius, start: this.prims.length };
  }
  end() {
    const g = this.cur;
    this.cur = null;
    g.count = this.prims.length - g.start;
    if (g.count > 0) this.groups.push(g);
  }
  prim(frame, type, params, color, roughness, id, opts = {}) {
    this.prims.push({
      m: affineOf(frame),
      type,
      s: opts.s ?? 1,
      params: [params[0] ?? 0, params[1] ?? 0, params[2] ?? 0, params[3] ?? 0],
      color: color || [200, 200, 200],
      color2: opts.color2 || color || [200, 200, 200],
      pattern: opts.pattern || 0,
      patternScale: opts.patternScale || 0.08,
      extra: [0, 1, 2, 3].map((i) => (opts.extra && opts.extra[i]) || 0),
      roughness,
      id
    });
  }
  /** One compiled scene_kit asset seen through `frame`, distances scaled by s. */
  asset(frame, asset, id, s) {
    for (const p of asset.parts) {
      const pf = partFrame(frame, p);
      const ps = s * p.scale;
      if (p.group) {
        this.asset(pf, p.group, id, ps);
        continue;
      }
      const type = PRIM_TYPES[p.shape] ?? PRIM_TYPES.box;
      let params;
      let extra;
      switch (p.shape) {
        case "sphere":
          params = [p.r];
          break;
        case "ellipsoid":
          params = [p.hx, p.hy, p.hz, p.minH];
          break;
        case "cylinder":
          params = [p.r, p.bevel, p.hh];
          break;
        case "capsule":
          params = [p.r, p.seg];
          break;
        case "cone":
          params = [p.hh, p.r, p.rTop];
          break;
        case "torus":
          params = [p.r, p.t];
          break;
        case "wedge":
          params = [p.hx, p.hy, p.hz, p.bevel];
          extra = [p.wn];
          break;
        default:
          params = [p.hx, p.hy, p.hz, p.bevel];
      }
      this.prim(pf, type, params, p.color, p.roughness, id, {
        s: ps,
        color2: p.color2,
        pattern: p.pattern ? PATTERN_IDS[p.pattern] || 0 : 0,
        patternScale: p.patternScale,
        extra
      });
    }
  }
  instance(frame, inst) {
    this.asset(instanceFrame(frame, inst), inst.asset, inst.id, inst.scale);
  }
}

// ---------------------------------------------------------------------------------------
// Avatars (mirrors evalAvatarFast in render_preview.mjs)
// ---------------------------------------------------------------------------------------

function avatarFrames(rig) {
  const R = (p) => {
    let x = p[0] - rig.px, y = p[1] - rig.py, z = p[2] - rig.pz;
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
    return [x, y, z];
  };
  const U = (p) => {
    const [x, y, z] = R(p);
    const wy0 = y + 0.16;
    return [x, rig.wc * wy0 - rig.ws * z + -0.16, rig.ws * wy0 + rig.wc * z];
  };
  const T = offset(U, 0, -0.18, 0);
  const H = (p) => {
    const [ux, uy, uz] = U(p);
    const h0y = uy - AVATAR_HEAD_Y;
    const h1y = rig.hpc * h0y - rig.hps * uz;
    const h1z = rig.hps * h0y + rig.hpc * uz;
    const hx = rig.hyc * ux + rig.hys * h1z;
    const hz = -rig.hys * ux + rig.hyc * h1z;
    if (!rig.headRoll) return [hx, h1y, hz];
    const hy0 = h1y + 0.18;
    return [rig.hrc * hx + rig.hrs * hy0, -rig.hrs * hx + rig.hrc * hy0 - 0.18, hz];
  };
  const A = (si) => (p) => {
    const [ux, uy, uz] = U(p);
    const side = si === 0 ? -1 : 1;
    const c = rig.armC[si];
    const s = rig.armS[si];
    const sy0 = uy - 0.38;
    const ax = ux - side * 0.51;
    const ay = c * sy0 - s * uz;
    const az = s * sy0 + c * uz;
    if (!rig.armRoll) return [ax, ay, az];
    const rc = rig.armRc[si];
    const rs = rig.armRs[si];
    return [rc * ax + rs * ay, -rs * ax + rc * ay, az];
  };
  const L = (si) => (p) => {
    const [x, y, z] = R(p);
    const side = si === 0 ? -1 : 1;
    const c = rig.legC[si];
    const s = rig.legS[si];
    const hy0 = y + 0.16;
    return [x - side * 0.172, c * hy0 - s * z, s * hy0 + c * z];
  };
  return { R, U, T, H, A, L };
}

// Hats mirror addAvatarHat (render_preview.mjs): domes are the Roblox head shape cut flat.
const HAT = { red: [220, 38, 38], yellow: [246, 198, 36], yellowRim: [226, 168, 22], gold: [250, 204, 21], white: [254, 254, 254], navy: [28, 54, 126], navyBrim: [15, 23, 42] };
function addHat(b, H, hat) {
  if (hat === "cap_red" || hat === "cap_navy") {
    const navy = hat === "cap_navy";
    b.prim(offset(H, 0, -0.150, 0.005), PRIM_TYPES.dome, navy ? [0.238, 0.078, 0.104, 0.008] : [0.236, 0.082, 0.105, 0.008], navy ? HAT.navy : HAT.red, navy ? 0.30 : 0.28, 5, { extra: [1, 0.122 - 0.150] });
    b.prim(rotXf(offset(H, 0, -0.128, -0.215), navy ? 0.12 : 0.10), PRIM_TYPES.box, [0.186, 0.014, 0.125, 0.008], navy ? HAT.navyBrim : HAT.red, navy ? 0.20 : 0.28, 5);
    if (navy) b.prim(offset(H, 0, -0.184, -0.236), PRIM_TYPES.box, [0.026, 0.028, 0.010, 0.006], HAT.gold, 0.14, 5);
    else b.prim(offset(H, 0, -0.260, 0.005), PRIM_TYPES.sphere, [0.018], HAT.red, 0.28, 5);
  } else if (hat === "hardhat_yellow") {
    b.prim(offset(H, 0, -0.156, 0), PRIM_TYPES.dome, [0.234, 0.084, 0.106, 0.008], HAT.yellow, 0.2, 5, { extra: [1, 0.120 - 0.156] });
    b.prim(offset(H, 0, -0.262, 0), PRIM_TYPES.box, [0.030, 0.022, 0.195, 0.008], HAT.yellowRim, 0.18, 5);
    b.prim(offset(H, 0, -0.128, -0.024), PRIM_TYPES.cylinder, [0.254, 0.012, 0.016], HAT.yellowRim, 0.18, 5);
  } else if (hat === "toque_white") {
    b.prim(offset(H, 0, -0.185, 0), PRIM_TYPES.cylinder, [0.228, 0.014, 0.056], HAT.white, 0.26, 5);
    b.prim(offset(H, 0, -0.295, 0), PRIM_TYPES.dome, [0.260, 0.085, 0.105, 0.016], HAT.white, 0.26, 5);
  } else {
    b.unsupported.add(`hat "${hat}"`);
  }
}

function addAvatar(b, cfg) {
  const rig = cfg.__rig;
  if (!rig) {
    b.unsupported.add("avatar without a precomputed rig");
    return;
  }
  const { R, U, T, H, A, L } = avatarFrames(rig);
  const rootM = affineOf(R);
  const center = rig.wideReach ? invertPoint(rootM, [0, 0, 0]) : invertPoint(rootM, [0, 0.22, 0]);
  b.begin(center, rig.wideReach ? rig.boundR : Math.hypot(rig.bndX || 0.82, 1.22, 1.18));
  const pal = rig.pal;
  const bevel = rig.bevel;
  const outfit = OUTFIT_IDS[pal.outfitStyle || "hoodie"] ?? 0;
  // The expanded face and cast libraries are drawn by the CPU renderer only; report them so callers fall back.
  if (pal.outfitStyle && OUTFIT_IDS[pal.outfitStyle] === undefined) b.unsupported.add(`outfit "${pal.outfitStyle}"`);
  if (pal.back) b.unsupported.add(`back item "${pal.back}"`);
  if (rig.expression && EXPRESSION_IDS[rig.expression] === undefined) b.unsupported.add(`face "${rig.expression}"`);

  // Torso with the classic shirt painted on; the hood is a low collar behind the neck.
  const flags = (rig.triangle ? 1 : 0) | (rig.starGold ? 2 : 0) | (rig.heart ? 4 : 0) | (rig.moon ? 8 : 0) | (rig.hood ? 16 : 0) | (rig.kangaroo ? 32 : 0);
  b.prim(T, PRIM_TYPES.torso, [0.34, 0.34, 0.17, bevel], pal.top, 0.42, 2, { color2: pal.trim || pal.top, extra: [flags, outfit, rgb24(pal.skin), rgb24(pal.accent)] });
  if (rig.hood) b.prim(offset(U, 0, -0.515, 0.125), PRIM_TYPES.box, [0.21, 0.042, 0.075, 0.018], pal.trim, 0.45, 2);
  const att = rig.att;
  if (att) for (const a of att.torso) b.instance(T, a);
  if (rig.backProp === "backpack_purple" || rig.backProp === "backpack_cyan") {
    const cyan = rig.backProp === "backpack_cyan";
    b.prim(offset(U, 0, -0.18, 0.26), PRIM_TYPES.box, [0.23, 0.25, 0.11, 0.035], cyan ? COL.bagCyan : COL.bagPurple, 0.32, 3);
    b.prim(offset(U, 0, -0.11, 0.355), PRIM_TYPES.box, [0.16, 0.11, 0.045, 0.022], cyan ? COL.pocketCyan : COL.pocketPurple, 0.28, 3);
    b.prim(offset(U, 0, -0.44, 0.26), PRIM_TYPES.box, [0.07, 0.03, 0.025, 0.01], COL.zip, 0.2, 3);
  } else if (rig.backProp === "jetpack") {
    for (const sx of [0.12, -0.12]) {
      b.prim(offset(U, sx, -0.2, 0.25), PRIM_TYPES.cylinder, [0.085, 0.02, 0.22], COL.jet, 0.22, 3);
      b.prim(offset(U, sx, 0.02, 0.25), PRIM_TYPES.cylinder, [0.055, 0.01, 0.03], COL.flame, 0.08, 3);
    }
  } else if (rig.backProp) {
    b.unsupported.add(`back prop "${rig.backProp}"`);
  }

  // Hidden neck socket, then the Roblox head mesh with its face decal.
  b.prim(offset(U, 0, -0.522, 0), PRIM_TYPES.cylinder, [0.105, 0.012, 0.026], pal.skin, 0.3, 4);
  const fm = rig.faceMod || {};
  b.prim(H, PRIM_TYPES.head, [0.2125, 0.10625, 0.2125, Number(fm.blink) || 0], pal.skin, 0.28, 4, {
    color2: [Number(fm.mouth) || 0, 0, 0],
    extra: [EXPRESSION_IDS[rig.expression] ?? 0, Math.max(-1, Math.min(1, Number(fm.gazeX) || 0)), Math.max(-1, Math.min(1, Number(fm.gazeY) || 0)), BROW_IDS[String(fm.brows || "").toLowerCase()] ?? 0]
  });
  if (pal.hairColor && pal.hairStyle && pal.hairStyle !== "bald") {
    const chunks = hairChunks(pal.hairStyle);
    if (chunks) {
      const tones = hairTones(pal.hairColor);
      for (const c of chunks) b.prim(chunkFrame(H, c), PRIM_TYPES.box, [c.sx, c.sy, c.sz, c.bev], tones[c.tone + 1], 0.34, 5);
      if (pal.hairStyle === "pigtails") {
        for (const sx of [0.245, -0.245]) {
          const tie = (p) => {
            const q = H(p);
            return [q[1] - 0.115, q[0] + sx, q[2] + 0.02];
          };
          b.prim(tie, PRIM_TYPES.cylinder, [0.046, 0.008, 0.018], COL.tie, 0.22, 5);
        }
      }
    } else {
      b.unsupported.add(`hair style "${pal.hairStyle}"`);
    }
  }
  if (pal.hat) addHat(b, H, pal.hat);
  if (att) for (const a of att.head) b.instance(H, a);

  // Arms and legs: flush 1x2x1 blocks with sleeves / pants / sneakers painted on.
  const sleeves = SLEEVE_IDS[pal.sleeves || "long"] ?? 0;
  for (let si = 0; si < 2; si++) {
    const side = si === 0 ? -1 : 1;
    if (side === 1 && rig.detachRightArm) continue;
    const Af = A(si);
    b.prim(offset(Af, 0, 0.2, 0), PRIM_TYPES.arm, [0.166, 0.34, 0.166, bevel * 0.85], pal.top, 0.42, 6, { color2: pal.skin, extra: [sleeves, outfit, rgb24(pal.trim), rgb24(pal.accent)] });
    if (side === 1 && rig.speedCoil) b.unsupported.add("speed coil");
    const prop = si === 0 ? rig.propL : rig.propR;
    if (prop) b.unsupported.add(`built-in hand prop "${prop}"`);
    if (att) {
      const c = rig.armC[si];
      const s = rig.armS[si];
      for (const a of si === 0 ? att.hand_l : att.hand_r) {
        if (a.upright) {
          // Undo the arm pitch around the grip so a held item stays upright.
          const up = (p) => {
            const [ax, ay, az] = Af(p);
            const dy = ay - a.ty;
            const dz = az - a.tz;
            return [ax, a.ty + c * dy + s * dz, a.tz - s * dy + c * dz];
          };
          b.instance(up, a);
        } else {
          b.instance(Af, a);
        }
      }
    }
  }

  for (let si = 0; si < 2; si++) {
    const Lf = L(si);
    b.prim(offset(Lf, 0, 0.34, 0), PRIM_TYPES.leg, [0.167, 0.34, 0.167, bevel * 0.85], pal.pants, 0.45, 9, { color2: pal.shoes || pal.pants, extra: [pal.shoes ? 1 : 0, outfit] });
  }
  b.end();
}

// ---------------------------------------------------------------------------------------
// Whole shot
// ---------------------------------------------------------------------------------------

const vecArr = (v, d) => (v && typeof v === "object" && "x" in v ? [v.x, v.y, v.z] : Array.isArray(v) ? v.slice(0, 3) : d);

/**
 * Flatten buildShotScene(...) output into packed arrays for the GPU.
 * options.maxSteps: ray-march budget (render3DViewport default 34).
 */
export function flattenShotScene(built, options = {}) {
  const b = new FlatBuilder();
  const scene = built.scene || {};
  const cam = built.cam || {};
  if (!PLAIN_BACKDROPS.has(String(scene.backdrop || ""))) b.unsupported.add(`built-in backdrop "${scene.backdrop}"`);
  if (Array.isArray(scene.props) && scene.props.length) b.unsupported.add(`${scene.props.length} legacy prop(s)`);
  if (Array.isArray(scene.blocks) && scene.blocks.length) b.unsupported.add(`${scene.blocks.length} block(s)`);
  for (const cfg of scene.actorCfgs || []) addAvatar(b, cfg);
  for (const inst of scene.instances || []) {
    const a = inst.asset;
    let cx = a.cx * inst.scale, cy = a.cy * inst.scale, cz = a.cz * inst.scale;
    if (inst.inv) {
      const m = inst.inv;
      const wx = m[0] * cx + m[3] * cy + m[6] * cz;
      const wy = m[1] * cx + m[4] * cy + m[7] * cz;
      const wz = m[2] * cx + m[5] * cy + m[8] * cz;
      cx = wx; cy = wy; cz = wz;
    }
    b.begin([inst.tx + cx, inst.ty + cy, inst.tz + cz], a.r * inst.scale);
    b.instance((p) => p, inst);
    b.end();
  }

  const prims = new Float32Array(Math.max(1, b.prims.length) * PRIM_STRIDE);
  b.prims.forEach((p, i) => {
    const o = i * PRIM_STRIDE;
    prims.set(p.m, o);
    prims.set([p.type, p.s, p.roughness, p.id], o + 12);
    prims.set(p.params, o + 16);
    prims.set([p.color[0], p.color[1], p.color[2], p.pattern], o + 20);
    prims.set([p.color2[0], p.color2[1], p.color2[2], p.patternScale], o + 24);
    prims.set(p.extra, o + 28);
  });
  const groups = new Float32Array(Math.max(1, b.groups.length) * GROUP_STRIDE);
  b.groups.forEach((g, i) => {
    groups.set([g.center[0], g.center[1], g.center[2], g.radius, g.start, g.count, 0, 0], i * GROUP_STRIDE);
  });
  const floorY = cam.floorY === undefined ? -0.86 : cam.floorY;
  return {
    prims,
    groups,
    primCount: b.prims.length,
    groupCount: b.groups.length,
    unsupported: [...b.unsupported],
    env: {
      ro: vecArr(cam.ro, [0, 0.32, 3.15]),
      ta: vecArr(cam.ta, [0, 0.08, 0]),
      fov: cam.fov || 1.9,
      roll: Number(cam.roll) || 0,
      bgTop: cam.bgTop || [125, 198, 252],
      bgBot: cam.bgBot || [224, 242, 254],
      hasFloor: floorY !== null,
      floorY: floorY === null ? -0.86 : floorY,
      floorStyle: FLOOR_STYLE_IDS[cam.floorStyle || "studio_grid"] ?? 0,
      floorColor1: cam.floorColor1 || [154, 168, 188],
      floorColor2: cam.floorColor2 || [142, 156, 178],
      phase: cam.phase ?? 0.5,
      maxSteps: options.maxSteps || cam.maxSteps || 34
    }
  };
}

// ---------------------------------------------------------------------------------------
// CPU reference of the shader's distance function (for parity tests)
// ---------------------------------------------------------------------------------------

const hyp2 = (a, b) => Math.sqrt(a * a + b * b);
const hyp3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
function sdBox(x, y, z, hx, hy, hz, r) {
  const qx = Math.abs(x) - hx + r;
  const qy = Math.abs(y) - hy + r;
  const qz = Math.abs(z) - hz + r;
  return hyp3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
function sdCyl(x, y, z, ra, rb, h) {
  const dx = hyp2(x, z) - ra + rb;
  const dy = Math.abs(y) - h + rb;
  return Math.min(Math.max(dx, dy), 0) + hyp2(Math.max(dx, 0), Math.max(dy, 0)) - rb;
}
function sdCone(x, y, z, h, r1, r2) {
  const qx = hyp2(x, z);
  const qy = y;
  const k2x = r2 - r1, k2y = 2 * h;
  const cax = qx - Math.min(qx, qy < 0 ? r1 : r2);
  const cay = Math.abs(qy) - h;
  const k2d = k2x * k2x + k2y * k2y || 1e-9;
  const t = Math.min(1, Math.max(0, ((r2 - qx) * k2x + (h - qy) * k2y) / k2d));
  const cbx = qx - r2 + k2x * t;
  const cby = qy - h + k2y * t;
  const s = cbx < 0 && cay < 0 ? -1 : 1;
  return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
}
function sdTaperedCapsule(px, py, pz, a, b, r1, r2) {
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const baba = bax * bax + bay * bay + baz * baz || 1e-6;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / baba));
  return hyp3(pax - bax * h, pay - bay * h, paz - baz * h) - (r1 + (r2 - r1) * h);
}
/** Roblox head shape with bulge (sdRobloxHead in render_preview.mjs), x 0.92. */
function sdRobloxHead(x, y, z, ra, rb, h, bulge) {
  const yn = Math.min(1, Math.max(-1, y / h));
  const dx = hyp2(x, z) - (ra + bulge * (1 - yn * yn)) + rb;
  const dy = Math.abs(y) - h + rb;
  return (Math.min(Math.max(dx, dy), 0) + hyp2(Math.max(dx, 0), Math.max(dy, 0)) - rb) * 0.92;
}

/** Distance of one packed primitive at local point (x, y, z), before the distance scale. */
function primDistance(f, o, x, y, z) {
  const type = f[o + 12];
  const p0 = f[o + 16], p1 = f[o + 17], p2 = f[o + 18], p3 = f[o + 19];
  switch (type) {
    case 1:
      return hyp3(x, y, z) - p0;
    case 2:
      return (hyp3(x / p0, y / p1, z / p2) - 1) * p3;
    case 3:
    case 10:
      return sdCyl(x, y, z, p0, p1, p2);
    case 4: {
      const ay = Math.abs(y) - p1;
      return hyp3(x, Math.max(ay, 0), z) - p0;
    }
    case 5:
      return sdCone(x, y, z, p0, p1, p2);
    case 6:
      return hyp2(hyp2(x, z) - p0, y) - p1;
    case 7:
      return Math.max(sdBox(x, y, z, p0, p1, p2, p3), (y * p2 + z * p1) * f[o + 28]);
    case 15: {
      const d = sdRobloxHead(x, y, z, p0, p1, p2, p3);
      return f[o + 28] ? Math.max(d, -(y - f[o + 29])) : d;
    }
    default:
      return sdBox(x, y, z, p0, p1, p2, p3);
  }
}

/** { d, prim } nearest primitive at world point p = [x, y, z] (prim -1 = a bounding sphere). */
export function evalFlatDistance(flat, p) {
  let best = 1e9;
  let prim = -1;
  const g = flat.groups;
  const f = flat.prims;
  for (let gi = 0; gi < flat.groupCount; gi++) {
    const go = gi * GROUP_STRIDE;
    const dG = hyp3(p[0] - g[go], p[1] - g[go + 1], p[2] - g[go + 2]) - g[go + 3];
    if (dG > best) continue;
    if (dG > 0.25) {
      best = dG;
      prim = -1;
      continue;
    }
    const start = g[go + 4];
    const end = start + g[go + 5];
    for (let i = start; i < end; i++) {
      const o = i * PRIM_STRIDE;
      const lx = f[o] * p[0] + f[o + 1] * p[1] + f[o + 2] * p[2] + f[o + 3];
      const ly = f[o + 4] * p[0] + f[o + 5] * p[1] + f[o + 6] * p[2] + f[o + 7];
      const lz = f[o + 8] * p[0] + f[o + 9] * p[1] + f[o + 10] * p[2] + f[o + 11];
      const d = primDistance(f, o, lx, ly, lz) * f[o + 13];
      if (d < best) {
        best = d;
        prim = i;
      }
    }
  }
  return { d: best, prim };
}
