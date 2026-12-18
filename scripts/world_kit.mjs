#!/usr/bin/env node
/**
 * world_kit.mjs
 * The world around the stage (zero dependencies). A custom set can add `"world": "street"` (or
 * `SET cafe: world=street` in a script) and the renderer surrounds the actors with a whole place
 * instead of a sky gradient: a road with curbs and lane lines, a row of brick and shop buildings
 * with windows, awnings and signs, lamp posts and street trees in depth, cars driving past,
 * townspeople walking on the far sidewalk, clouds and air that softens the distance. Interiors
 * (`hallway`, `room`) close the stage in with walls, a ceiling and its light panels.
 *
 * Why it is a separate layer: the ray-marched stage is small (a ~4.4 unit sphere around the
 * actors), which is right for characters and props but leaves everything behind them empty.
 * The world is made of analytic shapes (boxes, vertical cylinders, spheres, gable prisms and an
 * interior shell) that a ray hits in one step each, so a street with 60 pieces costs about as
 * much as one extra prop. The stage ray-march stops at the world's hit distance, so actors and
 * props still sit in front of (and behind) world pieces correctly.
 *
 * Kinds: street (shops and brick blocks), suburb (houses, lawns, fences), hallway (school or
 * office corridor), room (classroom | home | office). Options (object form):
 *   { "kind": "street", "time": "day" | "golden" | "night", "seed": 3, "cars": 2, "walkers": 6,
 *     "lamps": true, "trees": true, "near": true, "clouds": true, "haze": 0.03,
 *     "buildings": "mixed" | "brick" | "shops" | "stucco", "variant": "classroom" }
 * String form: "street", "street:night", "room:classroom", "suburb:golden:seed=4".
 *
 * World conventions are the renderer's: x = screen left/right, y = up, z = toward the camera;
 * the floor is at floorY (-0.86) and a character is ~1.85 tall. The stage (where actors stand)
 * is z > -1.6 outdoors; world pieces stay behind the near curb or at the frame edges.
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);

export const WORLD_KINDS = ["street", "suburb", "hallway", "room"];
const KIND_ALIASES = {
  town: "street", city: "street", downtown: "street", main_street: "street", shops: "street", road: "street",
  houses: "suburb", neighborhood: "suburb", neighbourhood: "suburb", residential: "suburb",
  corridor: "hallway", school_hallway: "hallway", hall: "hallway", lockers: "hallway",
  classroom: "room", office: "room", home: "room", living_room: "room", interior: "room"
};
const ROOM_VARIANTS = ["classroom", "home", "office"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

function hexToRgb(h) {
  const s = String(h).replace("#", "");
  const n = parseInt(s.length === 3 ? s.split("").map((c) => c + c).join("") : s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const C = (h) => hexToRgb(h);
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const lerpC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------------------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------------------

export function worldKindName(name) {
  const low = String(name || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!low || low === "none" || low === "false") return null;
  if (WORLD_KINDS.includes(low)) return low;
  return KIND_ALIASES[low] || null;
}

/**
 * A world's seed as the layout and every palette pick use it: an unsigned 32-bit integer.
 * Any finite number is accepted ("seed=-1", "seed=1.5") and folded into that range once,
 * here, so every `seed % n` index and the layout RNG downstream can rely on it.
 */
export function worldSeed(v) {
  const n = Number(v);
  if (v === undefined || v === null || v === "" || !Number.isFinite(n)) return 7;
  return Math.floor(n) >>> 0;
}

/** "street:night:seed=3" or { kind: ... } -> normalized options (or null). */
export function resolveWorldOptions(raw) {
  if (raw === undefined || raw === null || raw === false) return null;
  let o = {};
  if (typeof raw === "string") {
    const toks = raw.split(/[:\s]+/).filter(Boolean);
    o.kind = toks.shift();
    for (const t of toks) {
      const m = t.match(/^(\w+)=(.+)$/);
      if (m) o[m[1]] = /^-?[\d.]+$/.test(m[2]) ? Number(m[2]) : m[2] === "true" ? true : m[2] === "false" ? false : m[2];
      else if (["day", "golden", "night", "dusk"].includes(t)) o.time = t;
      else if (ROOM_VARIANTS.includes(t)) o.variant = t;
      else if (["mixed", "brick", "shops", "stucco"].includes(t)) o.buildings = t;
    }
  } else if (typeof raw === "object") o = { ...raw };
  else return null;
  const asKind = String(o.kind || o.type || "").toLowerCase();
  const kind = worldKindName(asKind);
  if (!kind) return null;
  const variant = ROOM_VARIANTS.includes(o.variant) ? o.variant : ROOM_VARIANTS.includes(asKind) ? asKind : asKind === "living_room" ? "home" : "classroom";
  const time = o.time === "dusk" ? "golden" : ["day", "golden", "night"].includes(o.time) ? o.time : "day";
  const outdoor = kind === "street" || kind === "suburb";
  const bool = (v, d) => (v === undefined ? d : v !== false && v !== "false" && v !== 0);
  return {
    kind,
    variant,
    time,
    outdoor,
    seed: worldSeed(o.seed),
    cars: outdoor ? clamp(Math.round(Number(o.cars ?? 2)), 0, 6) : 0,
    walkers: outdoor ? clamp(Math.round(Number(o.walkers ?? 6)), 0, 14) : 0,
    lamps: bool(o.lamps, true),
    trees: bool(o.trees, true),
    near: bool(o.near, true),
    clouds: outdoor && bool(o.clouds, true),
    haze: Number.isFinite(Number(o.haze)) ? Number(o.haze) : outdoor ? 0.03 : 0.012,
    buildings: ["mixed", "brick", "shops", "stucco"].includes(o.buildings) ? o.buildings : "mixed",
    width: Number(o.width) || (kind === "hallway" ? 2.5 : 3.4),
    depth: Number(o.depth) || (kind === "hallway" ? 18 : 3.3),
    wallColor: o.wallColor ? C(o.wallColor) : null
  };
}

/** Sky and floor the world brings when the set does not choose its own. */
export function worldEnvDefaults(opts) {
  if (!opts) return {};
  const sky = {
    day: [[96, 165, 250], [219, 234, 254]],
    golden: [[251, 146, 60], [254, 215, 170]],
    night: [[15, 23, 42], [49, 46, 129]]
  }[opts.time];
  const env = { bgTop: sky[0], bgBot: sky[1] };
  if (opts.kind === "street") Object.assign(env, { floorStyle: "sidewalk", floorColor1: [208, 211, 216], floorColor2: [196, 200, 206] });
  if (opts.kind === "suburb") Object.assign(env, { floorStyle: "sidewalk", floorColor1: [214, 214, 208], floorColor2: [202, 202, 196] });
  if (opts.kind === "hallway") Object.assign(env, { floorStyle: "checker_tile", floorColor1: [236, 240, 245], floorColor2: [147, 197, 253], bgTop: [226, 232, 240], bgBot: [241, 245, 249] });
  if (opts.kind === "room") {
    const floors = {
      classroom: { floorStyle: "checker_tile", floorColor1: [241, 236, 226], floorColor2: [214, 205, 190] },
      home: { floorStyle: "wood_planks", floorColor1: [190, 136, 88], floorColor2: [174, 122, 76] },
      office: { floorStyle: "plain_carpet", floorColor1: [100, 116, 139], floorColor2: [94, 109, 131] }
    };
    Object.assign(env, floors[opts.variant] || floors.classroom, { bgTop: [226, 232, 240], bgBot: [241, 245, 249] });
  }
  return env;
}

/** One phrase for prompts: what the world looks like behind the actors. */
export function describeWorld(opts, lang = "en") {
  if (!opts) return "";
  const zh = lang === "zh";
  const time = zh ? { day: "白天", golden: "黄昏暖光", night: "夜晚，橱窗和路灯亮着" }[opts.time] : { day: "daylight", golden: "golden-hour light", night: "night, lit shop windows and street lamps" }[opts.time];
  const what = {
    street: zh
      ? "背后是一条 Roblox 小镇街道：双车道马路和黄色中线、对面一排砖楼和商铺（窗户、条纹雨棚、招牌）、路灯和行道树、行人和过往车辆、天上有云"
      : "behind them a Roblox town street: a two-lane road with a yellow centre line, a row of brick and shop buildings across it (windows, striped awnings, signs), street lamps and trees, townspeople walking and cars passing, clouds overhead",
    suburb: zh
      ? "背后是 Roblox 郊区街道：马路对面一排带尖屋顶和车库的小房子、草坪和白色栅栏、行道树、路人和车辆、天上有云"
      : "behind them a Roblox suburban street: a row of gabled houses with garages across the road, lawns and white picket fences, trees, people walking and cars passing, clouds overhead",
    hallway: zh
      ? "在 Roblox 学校走廊里：两侧一排排储物柜和教室门、海报、天花板灯带延伸到远处的双开门"
      : "in a Roblox school hallway: rows of lockers and classroom doors on both walls, posters, ceiling light panels running back to double doors at the far end",
    room: zh
      ? { classroom: "在 Roblox 教室里：黑板、书架、窗外有树、天花板灯", home: "在 Roblox 客厅里：书架、窗帘和窗户、台灯和绿植、木地板", office: "在 Roblox 办公室里：一排窗户、文件柜、绿植、天花板灯" }[opts.variant]
      : { classroom: "in a Roblox classroom: a chalkboard, bookshelves, windows onto trees, ceiling lights", home: "in a Roblox living room: a bookshelf, curtained windows, a lamp and a plant, wooden floor", office: "in a Roblox office: a row of windows, filing cabinets, a plant, ceiling lights" }[opts.variant]
  }[opts.kind];
  return opts.outdoor ? `${what}${zh ? "，" : ", "}${time}` : what;
}

// ---------------------------------------------------------------------------------------
// Analytic intersections (ray origin o, direction d; all return the entry distance)
// ---------------------------------------------------------------------------------------

function rayBox(ox, oy, oz, dx, dy, dz, b, out) {
  // b = [x0, y0, z0, x1, y1, z1]
  const ix = 1 / (dx || 1e-9);
  const iy = 1 / (dy || 1e-9);
  const iz = 1 / (dz || 1e-9);
  let t1 = (b[0] - ox) * ix;
  let t2 = (b[3] - ox) * ix;
  let tn = Math.min(t1, t2);
  let tf = Math.max(t1, t2);
  let ax = 0;
  t1 = (b[1] - oy) * iy;
  t2 = (b[4] - oy) * iy;
  let n = Math.min(t1, t2);
  if (n > tn) {
    tn = n;
    ax = 1;
  }
  tf = Math.min(tf, Math.max(t1, t2));
  t1 = (b[2] - oz) * iz;
  t2 = (b[5] - oz) * iz;
  n = Math.min(t1, t2);
  if (n > tn) {
    tn = n;
    ax = 2;
  }
  tf = Math.min(tf, Math.max(t1, t2));
  if (tf < Math.max(tn, 0) || tn <= 0.01) return -1;
  if (out) {
    out[0] = ax === 0 ? -Math.sign(dx) : 0;
    out[1] = ax === 1 ? -Math.sign(dy) : 0;
    out[2] = ax === 2 ? -Math.sign(dz) : 0;
  }
  return tn;
}

function rayVCyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, out) {
  const px = ox - cx;
  const pz = oz - cz;
  const a = dx * dx + dz * dz;
  // caps first (looking down at a post top)
  let best = -1;
  if (a > 1e-9) {
    const b = px * dx + pz * dz;
    const c = px * px + pz * pz - r * r;
    const disc = b * b - a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t > 0.01) {
        const y = oy + dy * t;
        if (y >= y0 && y <= y1) {
          best = t;
          if (out) {
            out[0] = (px + dx * t) / r;
            out[1] = 0;
            out[2] = (pz + dz * t) / r;
          }
        }
      }
    }
  }
  if (Math.abs(dy) > 1e-9) {
    const tc = (y1 - oy) / dy;
    if (tc > 0.01 && (best < 0 || tc < best)) {
      const x = px + dx * tc;
      const z = pz + dz * tc;
      if (x * x + z * z <= r * r) {
        best = tc;
        if (out) {
          out[0] = 0;
          out[1] = 1;
          out[2] = 0;
        }
      }
    }
  }
  return best;
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, out) {
  const px = ox - cx;
  const py = oy - cy;
  const pz = oz - cz;
  const b = px * dx + py * dy + pz * dz;
  const c = px * px + py * py + pz * pz - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  if (t <= 0.01) return -1;
  if (out) {
    out[0] = (px + dx * t) / r;
    out[1] = (py + dy * t) / r;
    out[2] = (pz + dz * t) / r;
  }
  return t;
}

/** Gable roof: a prism along x, ridge at height h above y0, eaves at z0..z1. */
function rayGable(ox, oy, oz, dx, dy, dz, g, out) {
  // planes n.p <= d
  const zc = (g.z0 + g.z1) / 2;
  const half = (g.z1 - g.z0) / 2;
  const s = g.h / half; // slope
  const nl = 1 / Math.sqrt(1 + s * s);
  const planes = [
    [-1, 0, 0, -g.x0],
    [1, 0, 0, g.x1],
    [0, -1, 0, -g.y0],
    [0, nl, s * nl, (g.y0 + g.h + s * zc) * nl],
    [0, nl, -s * nl, (g.y0 + g.h - s * zc) * nl]
  ];
  let tn = -1e9;
  let tf = 1e9;
  let ni = -1;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const den = p[0] * dx + p[1] * dy + p[2] * dz;
    const dist = p[3] - (p[0] * ox + p[1] * oy + p[2] * oz);
    if (Math.abs(den) < 1e-9) {
      if (dist < 0) return -1;
      continue;
    }
    const t = dist / den;
    if (den < 0) {
      if (t > tn) {
        tn = t;
        ni = i;
      }
    } else if (t < tf) tf = t;
  }
  if (tn > tf || tn <= 0.01 || ni < 0) return -1;
  if (out) {
    out[0] = planes[ni][0];
    out[1] = planes[ni][1];
    out[2] = planes[ni][2];
  }
  return tn;
}

// ---------------------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------------------

function brick(u, v, base, mortar, seed = 0) {
  const rh = 0.16;
  const row = Math.floor(v / rh);
  const fv = v / rh - row;
  const off = row & 1 ? 0.2 : 0;
  const col = Math.floor((u + off) / 0.4);
  const fu = (u + off) / 0.4 - col;
  if (fv < 0.12 || fu < 0.05) return mortar;
  const k = 0.88 + 0.2 * hash2(col + seed * 13, row);
  return shade(base, k);
}

function windowGlass(u, v, w, h, night, lit) {
  if (night) return lit ? [255, 214, 150] : [30, 41, 72];
  const g = lerpC([186, 222, 250], [96, 140, 190], clamp(v / h, 0, 1));
  const sheen = fract((u * 0.8 + v * 0.6) / (w + h) * 1.6) < 0.18 ? 26 : 0;
  return [g[0] + sheen, g[1] + sheen, g[2] + sheen];
}

const BUILDING_STYLES = {
  brick: [
    { wall: C("#b4473a"), mortar: C("#d8cbbf"), trim: C("#f1ece4"), brick: true },
    { wall: C("#9f3b30"), mortar: C("#cfc2b6"), trim: C("#e7e0d4"), brick: true },
    { wall: C("#c8835a"), mortar: C("#e8d9c6"), trim: C("#fbf7ef"), brick: true }
  ],
  stucco: [
    { wall: C("#f3e6c8"), trim: C("#5b8bb0"), brick: false },
    { wall: C("#e3eef6"), trim: C("#475569"), brick: false },
    { wall: C("#f6d6c8"), trim: C("#7c4a3a"), brick: false },
    { wall: C("#d9ead3"), trim: C("#3f6b4a"), brick: false }
  ]
};
const SHOP_COLORS = ["#ef4444", "#2563eb", "#16a34a", "#f59e0b", "#9333ea", "#0891b2", "#db2777"].map(C);
const CAR_COLORS = ["#ef4444", "#2563eb", "#f8fafc", "#facc15", "#111827", "#10b981", "#f97316"].map(C);
const PERSON_TOPS = ["#ef4444", "#3b82f6", "#22c55e", "#f59e0b", "#a855f7", "#0f172a", "#ec4899", "#14b8a6", "#f8fafc"].map(C);
const PERSON_PANTS = ["#1e3a8a", "#111827", "#374151", "#78350f", "#334155"].map(C);
const HAIRS = ["#1f2937", "#78350f", "#facc15", "#111827", "#9a3412", "#e5e7eb"].map(C);
const SKINS = ["#f5cd9f", "#e0ac69", "#8d5524", "#c68642", "#ffdbac", "#fcd34d"].map(C);

// ---------------------------------------------------------------------------------------
// Layout (built once per world and seed) and per-frame movers
// ---------------------------------------------------------------------------------------

// Storey heights of the street buildings (a character is ~1.9 tall; Roblox towns run a little
// small, so a storey is about 1.4 characters).
const GF = 3.0;
const FL = 2.6;

function buildStreetLayout(opts, floorY) {
  const rnd = mulberry32(opts.seed * 9973 + 17);
  const L = { objects: [], movers: [] };
  const suburb = opts.kind === "suburb";
  const zCurbN = -1.6;
  const zCurbF = -7.0;
  const zWalkF = -9.4;
  L.groundZ = { stage: zCurbN, roadN: zCurbN - 0.08, roadF: zCurbF, walkF: zWalkF };
  L.floorY = floorY;
  const night = opts.time === "night";
  // Curbs and the raised far sidewalk.
  L.objects.push({ kind: "box", b: [-60, floorY, zCurbN - 0.1, 60, floorY + 0.08, zCurbN], mat: "curb" });
  L.objects.push({ kind: "box", b: [-60, floorY, suburb ? -12.5 : zWalkF, 60, floorY + 0.08, zCurbF], mat: suburb ? "lawn_walk" : "walk" });

  // Buildings (street) or houses (suburb) across the back.
  let x = -34 + rnd() * 2;
  let idx = 0;
  while (x < 34) {
    if (suburb) {
      const w = 5.6 + rnd() * 1.4;
      const h = 3.2 + rnd() * 0.6;
      const z1 = -12.6 - rnd() * 0.8;
      const z0 = z1 - 5;
      const st = BUILDING_STYLES.stucco[Math.floor(rnd() * BUILDING_STYLES.stucco.length)];
      const roof = [C("#475569"), C("#7f1d1d"), C("#1e3a5f"), C("#57534e")][Math.floor(rnd() * 4)];
      L.objects.push({ kind: "box", b: [x, floorY, z0, x + w, floorY + h, z1], mat: "house", style: st, x0: x, w, h, garage: rnd() < 0.5, seed: idx, lit: rnd() });
      L.objects.push({ kind: "gable", g: { x0: x - 0.2, x1: x + w + 0.2, y0: floorY + h, h: 1.7 + rnd() * 0.5, z0: z0 - 0.4, z1: z1 + 0.6 }, mat: "roof", color: roof });
      // picket fence in front of the lawn
      L.objects.push({ kind: "box", b: [x + 0.3, floorY + 0.08, -10.05, x + w - 0.3, floorY + 0.95, -10.0], mat: "fence" });
      x += w + 2.4 + rnd() * 1.4;
    } else {
      const pick = opts.buildings === "mixed" ? (rnd() < 0.55 ? "brick" : "stucco") : opts.buildings === "shops" ? "stucco" : opts.buildings;
      const pool = BUILDING_STYLES[pick === "shops" ? "stucco" : pick] || BUILDING_STYLES.brick;
      const st = pool[Math.floor(rnd() * pool.length)];
      const w = 5 + rnd() * 3.4;
      const floors = 2 + Math.floor(rnd() * 3);
      const h = GF + floors * FL;
      const z1 = zWalkF - (rnd() < 0.3 ? 0.25 : 0);
      const shop = opts.buildings === "shops" || rnd() < 0.7;
      const sign = SHOP_COLORS[Math.floor(rnd() * SHOP_COLORS.length)];
      L.objects.push({ kind: "box", b: [x, floorY, z1 - 10, x + w, floorY + h, z1], mat: "building", style: st, x0: x, w, h, shop, sign, seed: idx, door: 0.25 + rnd() * 0.5, lit: rnd() });
      if (shop && rnd() < 0.75) {
        L.objects.push({ kind: "box", b: [x + 0.3, floorY + GF - 0.62, z1, x + w - 0.3, floorY + GF - 0.48, z1 + 1.0], mat: "awning", color: sign, color2: [248, 250, 252] });
      }
      x += w + (rnd() < 0.25 ? 1.2 : 0.04);
    }
    idx++;
  }

  // Street furniture: lamps and trees on the far sidewalk, and a few at the near curb (frame edges).
  const lampZ = zCurbF - 0.4;
  const treeZ = suburb ? -11.2 : zCurbF - 1.2;
  for (let lx = -30 + rnd() * 3; lx < 30; lx += 6.5) {
    if (opts.lamps) L.objects.push(...lampPost(lx, lampZ, floorY, night));
    if (opts.trees) L.objects.push(...tree(lx + 3.25, treeZ, floorY, rnd, suburb ? 1.15 : 1));
  }
  if (opts.near) {
    for (const nx of [-2.9, 3.1]) if (opts.lamps) L.objects.push(...lampPost(nx, zCurbN - 0.3, floorY, night));
    for (const nx of [-6.2, 6.6]) if (opts.trees) L.objects.push(...tree(nx, zCurbN - 0.7, floorY, rnd, 1.0));
    // a bench and a hydrant behind the stage line
    L.objects.push({ kind: "box", b: [-5.0, floorY + 0.45, -1.5, -3.6, floorY + 0.52, -1.2], mat: "wood" });
    L.objects.push({ kind: "box", b: [-5.0, floorY + 0.52, -1.52, -3.6, floorY + 1.0, -1.46], mat: "wood" });
    L.objects.push({ kind: "box", b: [-4.95, floorY, -1.45, -4.87, floorY + 0.45, -1.28], mat: "iron" });
    L.objects.push({ kind: "box", b: [-3.73, floorY, -1.45, -3.65, floorY + 0.45, -1.28], mat: "iron" });
    L.objects.push({ kind: "cyl", cx: 4.1, cz: -1.35, r: 0.13, y0: floorY, y1: floorY + 0.62, mat: "paint", color: C("#dc2626") });
  }

  // Movers: cars in both lanes, people on the far sidewalk.
  for (let i = 0; i < opts.cars; i++) {
    const lane = i % 2 === 0 ? -3.05 : -5.65;
    L.movers.push({ kind: "car", lane, dir: i % 2 === 0 ? 1 : -1, x0: -20 + rnd() * 40, speed: 2.4 + rnd() * 1.6, color: CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)] });
  }
  for (let i = 0; i < opts.walkers; i++) {
    L.movers.push({
      kind: "person",
      z: (suburb ? -7.7 : -7.8) - rnd() * (suburb ? 0.8 : 1.3),
      dir: rnd() < 0.5 ? 1 : -1,
      x0: -16 + rnd() * 32,
      speed: rnd() < 0.25 ? 0 : 0.6 + rnd() * 0.5,
      top: PERSON_TOPS[Math.floor(rnd() * PERSON_TOPS.length)],
      pants: PERSON_PANTS[Math.floor(rnd() * PERSON_PANTS.length)],
      skin: SKINS[Math.floor(rnd() * SKINS.length)],
      hair: HAIRS[Math.floor(rnd() * HAIRS.length)],
      phase: rnd() * 6
    });
  }
  return L;
}

function lampPost(x, z, floorY, night) {
  return [
    { kind: "cyl", cx: x, cz: z, r: 0.07, y0: floorY, y1: floorY + 4.1, mat: "iron" },
    { kind: "cyl", cx: x, cz: z, r: 0.13, y0: floorY, y1: floorY + 0.5, mat: "iron" },
    { kind: "box", b: [x - 0.06, floorY + 4.02, z - 0.06, x + 0.06, floorY + 4.12, z + 0.62], mat: "iron" },
    { kind: "sphere", c: [x, floorY + 3.88, z + 0.58], r: 0.19, mat: night ? "glow" : "lampglass" }
  ];
}

function tree(x, z, floorY, rnd, s = 1) {
  const g = [C("#3f9b3f"), C("#4caf50"), C("#2f7d32"), C("#5aa64a")][Math.floor(rnd() * 4)];
  const h = (2.4 + rnd() * 0.7) * s;
  return [
    { kind: "cyl", cx: x, cz: z, r: 0.13 * s, y0: floorY, y1: floorY + h, mat: "bark" },
    { kind: "sphere", c: [x, floorY + h + 0.45 * s, z], r: 1.05 * s, mat: "leaf", color: g },
    { kind: "sphere", c: [x + 0.6 * s, floorY + h - 0.1 * s, z + 0.15], r: 0.78 * s, mat: "leaf", color: shade(g, 0.92) },
    { kind: "sphere", c: [x - 0.55 * s, floorY + h, z - 0.1], r: 0.82 * s, mat: "leaf", color: shade(g, 1.06) }
  ];
}

function moverObjects(L, tSec, floorY) {
  const out = [];
  for (const m of L.movers) {
    if (m.kind === "car") {
      let cx = m.x0 + m.dir * m.speed * tSec;
      cx = ((((cx + 26) % 52) + 52) % 52) - 26;
      const z = m.lane;
      const hl = 1.75;
      out.push({ kind: "box", b: [cx - hl, floorY + 0.26, z - 0.8, cx + hl, floorY + 0.98, z + 0.8], mat: "carbody", color: m.color });
      // cabin set back from the bonnet (the front is the travel direction)
      const cab0 = m.dir > 0 ? cx - 1.3 : cx - 0.55;
      out.push({ kind: "box", b: [cab0, floorY + 0.98, z - 0.72, cab0 + 1.85, floorY + 1.6, z + 0.72], mat: "cabin", color: m.color });
      for (const wx of [-1.1, 1.1]) out.push({ kind: "box", b: [cx + wx - 0.34, floorY, z + 0.66, cx + wx + 0.34, floorY + 0.6, z + 0.84], mat: "tire" });
    } else {
      const walking = m.speed > 0;
      let px = m.x0 + m.dir * m.speed * tSec;
      px = ((((px + 18) % 36) + 36) % 36) - 18;
      const swing = walking ? Math.sin((tSec + m.phase) * 6.5) * 0.09 : 0;
      const bob = walking ? Math.abs(Math.sin((tSec + m.phase) * 6.5)) * 0.02 : 0;
      const z = m.z;
      const y = floorY + bob;
      const u = 0.37;
      // Local frame: f = forward (walk direction, or toward the camera when standing), s = side.
      // A box is given as [f0, y0, s0, f1, y1, s1] in that frame.
      const side = walking;
      const put = (f0, y0, s0, f1, y1, s1, mat, color, extra = {}) => {
        const b = side ? [px + f0, y + y0, z + s0, px + f1, y + y1, z + s1] : [px + s0, y + y0, z + f0, px + s1, y + y1, z + f1];
        out.push({ kind: "box", b, mat, color, ...extra });
      };
      put(-u / 2 + swing, 0, -u, u / 2 + swing, 2 * u, 0, "cloth", m.pants);
      put(-u / 2 - swing, 0, 0, u / 2 - swing, 2 * u, u, "cloth", shade(m.pants, 0.9));
      put(-u / 2, 2 * u, -u, u / 2, 4 * u, u, "cloth", m.top);
      put(-u / 2 - swing * 0.8, 2.05 * u, -2 * u, u / 2 - swing * 0.8, 4 * u, -u, "skinbox", m.skin);
      put(-u / 2 + swing * 0.8, 2.05 * u, u, u / 2 + swing * 0.8, 4 * u, 2 * u, "skinbox", m.skin);
      put(-0.6 * u, 4 * u, -0.6 * u, 0.6 * u, 5.2 * u, 0.6 * u, "head", m.skin, { faceAxis: side ? 0 : 2, faceDir: side ? m.dir : 1, hair: m.hair });
    }
  }
  return out;
}

/**
 * Compile a world for one frame: resolved options -> { trace(o, d), ground(fp), sky(d, base) }.
 * The static layout is cached per options object.
 */
const LAYOUT_CACHE = new Map();
export function compileWorld(rawOpts, { floorY = -0.86, tSec = 0 } = {}) {
  const opts = rawOpts && rawOpts.kind ? rawOpts : resolveWorldOptions(rawOpts);
  if (!opts) return null;
  const key = JSON.stringify(opts) + "|" + floorY;
  let L = LAYOUT_CACHE.get(key);
  if (!L) {
    L = opts.outdoor ? buildStreetLayout(opts, floorY) : buildInteriorLayout(opts, floorY);
    if (LAYOUT_CACHE.size > 32) LAYOUT_CACHE.clear();
    LAYOUT_CACHE.set(key, L);
  }
  const objects = opts.outdoor ? L.objects.concat(moverObjects(L, tSec, floorY)) : L.objects;
  const bounds = objects.map(objectBounds);
  return { opts, L, objects, bounds, floorY, night: opts.time === "night", golden: opts.time === "golden" };
}

function objectBounds(o) {
  if (o.kind === "box") return o.b;
  if (o.kind === "cyl") return [o.cx - o.r, o.y0, o.cz - o.r, o.cx + o.r, o.y1, o.cz + o.r];
  if (o.kind === "sphere") return [o.c[0] - o.r, o.c[1] - o.r, o.c[2] - o.r, o.c[0] + o.r, o.c[1] + o.r, o.c[2] + o.r];
  if (o.kind === "gable") return [o.g.x0, o.g.y0, o.g.z0, o.g.x1, o.g.y0 + o.g.h, o.g.z1];
  return [-1e9, -1e9, -1e9, 1e9, 1e9, 1e9];
}

function buildInteriorLayout(opts, floorY) {
  const rnd = mulberry32(opts.seed * 7919 + 3);
  const L = { objects: [], posters: [], doors: [], floorY };
  if (opts.kind === "hallway") {
    const W = opts.width;
    L.shell = { x0: -W, x1: W, y0: floorY, y1: floorY + 3.2, z0: -opts.depth, z1: 7 };
    for (let z = -opts.depth + 2; z < 6; z += 3.6 + rnd() * 1.2) L.doors.push({ side: rnd() < 0.5 ? -1 : 1, z, color: [C("#b7793f"), C("#2563eb"), C("#9a3412")][Math.floor(rnd() * 3)] });
    for (let i = 0; i < 18; i++) L.posters.push({ side: i % 2 ? 1 : -1, z: -opts.depth + 1 + rnd() * (opts.depth + 5), y: 2.35 + rnd() * 0.3, w: 0.4 + rnd() * 0.3, h: 0.4 + rnd() * 0.3, color: SHOP_COLORS[Math.floor(rnd() * SHOP_COLORS.length)], color2: [248, 250, 252] });
    L.lockerColor = opts.wallColor || [C("#2563eb"), C("#dc2626"), C("#0d9488")][opts.seed % 3];
    L.wall = [C("#f5efe0"), C("#e8eef5")][opts.seed % 2];
    L.stripe = [C("#f97316"), C("#16a34a"), C("#7c3aed")][opts.seed % 3];
  } else {
    const W = opts.width;
    L.shell = { x0: -W, x1: W, y0: floorY, y1: floorY + 3.3, z0: -opts.depth, z1: 7 };
    const v = opts.variant;
    L.wall = opts.wallColor || (v === "home" ? C("#f1dfc8") : v === "office" ? C("#dbe4ee") : C("#f3ead2"));
    L.trim = v === "home" ? C("#ffffff") : v === "office" ? C("#64748b") : C("#2f855a");
    for (let i = 0; i < 6; i++) L.posters.push({ side: i % 2 ? 1 : -1, z: -opts.depth + 0.6 + rnd() * 2.4, y: 1.7 + rnd() * 0.6, w: 0.45 + rnd() * 0.35, h: 0.4 + rnd() * 0.35, color: SHOP_COLORS[Math.floor(rnd() * SHOP_COLORS.length)], color2: [255, 255, 255] });
    if (v === "classroom") L.doors.push({ side: 1, z: -opts.depth + 0.9, color: C("#b7793f") });
    if (v === "home") L.doors.push({ side: -1, z: -opts.depth + 1.0, color: C("#f8fafc") });
    // furniture silhouettes along the back wall so the room is not bare
    const zb = -opts.depth;
    if (v === "classroom") {
      for (const bx of [-2.6, 2.6]) L.objects.push(...shelf(bx, zb + 0.25, floorY, rnd));
    } else if (v === "home") {
      L.objects.push(...shelf(-2.6, zb + 0.25, floorY, rnd));
      L.objects.push({ kind: "box", b: [1.7, floorY, zb + 0.05, 3.1, floorY + 0.5, zb + 0.55], mat: "wood" });
      L.objects.push({ kind: "cyl", cx: 2.0, cz: zb + 0.3, r: 0.09, y0: floorY + 0.5, y1: floorY + 0.75, mat: "paint", color: C("#94a3b8") });
      L.objects.push({ kind: "sphere", c: [2.0, floorY + 0.92, zb + 0.3], r: 0.18, mat: "glow" });
      L.objects.push({ kind: "cyl", cx: 2.75, cz: zb + 0.3, r: 0.12, y0: floorY + 0.5, y1: floorY + 0.68, mat: "paint", color: C("#b45309") });
      L.objects.push({ kind: "sphere", c: [2.75, floorY + 0.88, zb + 0.3], r: 0.22, mat: "leaf", color: C("#3f9b3f") });
    } else {
      for (const bx of [-2.4, 2.4]) L.objects.push({ kind: "box", b: [bx - 0.45, floorY, zb + 0.05, bx + 0.45, floorY + 1.3, zb + 0.55], mat: "paint", color: C("#94a3b8") });
      L.objects.push({ kind: "cyl", cx: -1.6, cz: zb + 0.4, r: 0.16, y0: floorY, y1: floorY + 0.35, mat: "paint", color: C("#f8fafc") });
      L.objects.push({ kind: "sphere", c: [-1.6, floorY + 0.7, zb + 0.4], r: 0.38, mat: "leaf", color: C("#2f7d32") });
    }
  }
  return L;
}

function shelf(x, z, floorY, rnd) {
  const out = [{ kind: "box", b: [x - 0.5, floorY, z - 0.2, x + 0.5, floorY + 2.0, z + 0.22], mat: "shelf", seed: Math.floor(rnd() * 1000) }];
  return out;
}

// ---------------------------------------------------------------------------------------
// Trace and shade
// ---------------------------------------------------------------------------------------

const NRM = [0, 0, 0];
const KEY = (() => {
  const v = [0.58, 0.82, 0.68];
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
})();

/**
 * Nearest world hit along a ray: { t, color, id, emissive } or null. Colors come out lit and
 * hazed exactly like the stage's floor so the two blend.
 */
export function traceWorld(W, ro, rd, hazeColor) {
  const ox = ro.x;
  const oy = ro.y;
  const oz = ro.z;
  const dx = rd.x;
  const dy = rd.y;
  const dz = rd.z;
  let best = 1e9;
  let bi = -1;
  const bn = [0, 0, 0];
  const objs = W.objects;
  for (let i = 0; i < objs.length; i++) {
    const bb = W.bounds[i];
    const tb = rayBox(ox, oy, oz, dx, dy, dz, bb, null);
    // inside the bounds (rare) still tests the shape
    const inside = ox > bb[0] && ox < bb[3] && oy > bb[1] && oy < bb[4] && oz > bb[2] && oz < bb[5];
    if (!inside && (tb < 0 || tb >= best)) continue;
    const o = objs[i];
    let t = -1;
    if (o.kind === "box") t = rayBox(ox, oy, oz, dx, dy, dz, o.b, NRM);
    else if (o.kind === "cyl") t = rayVCyl(ox, oy, oz, dx, dy, dz, o.cx, o.cz, o.r, o.y0, o.y1, NRM);
    else if (o.kind === "sphere") t = raySphere(ox, oy, oz, dx, dy, dz, o.c[0], o.c[1], o.c[2], o.r, NRM);
    else if (o.kind === "gable") t = rayGable(ox, oy, oz, dx, dy, dz, o.g, NRM);
    if (t > 0 && t < best) {
      best = t;
      bi = i;
      bn[0] = NRM[0];
      bn[1] = NRM[1];
      bn[2] = NRM[2];
    }
  }
  let shellHit = null;
  if (W.L.shell) {
    const h = shellExit(W.L.shell, ox, oy, oz, dx, dy, dz);
    if (h && h.t < best) shellHit = h;
  }
  if (bi < 0 && !shellHit) return null;
  let col;
  let id;
  let t;
  let emissive = false;
  if (shellHit) {
    t = shellHit.t;
    const p = [ox + dx * t, oy + dy * t, oz + dz * t];
    const r = shadeShell(W, p, shellHit.face);
    col = r.color;
    emissive = r.emissive;
    id = 240 + shellHit.face * 2 + (r.part || 0);
  } else {
    t = best;
    const o = objs[bi];
    const p = [ox + dx * t, oy + dy * t, oz + dz * t];
    const r = shadeObject(W, o, p, bn);
    col = r.color;
    emissive = r.emissive;
    id = 200 + (bi % 36);
    if (!emissive) col = light(col, bn, W, r.rough ?? 0.5, rd, r.ao ?? 1);
  }
  if (shellHit && !emissive) {
    const n = shellHit.face === 0 ? [1, 0, 0] : shellHit.face === 1 ? [-1, 0, 0] : shellHit.face === 2 ? [0, -1, 0] : shellHit.face === 3 ? [0, 0, 1] : [0, 0, -1];
    col = lightInterior(col, n, W);
  }
  return { t, color: haze(col, t, W, hazeColor), id, emissive };
}

/**
 * Where a ray leaves an interior shell (the walls and ceiling of a hallway or room), as
 * { t, face } or null. The shell is drawn like a film set: only its inner faces exist, so a
 * camera outside it looks in through the wall nearest to it (cut away) and sees the far
 * walls; a camera inside sees the walls around it. The hit is clipped to the shell box on
 * every axis (a slab test), so it never lands on a wall's plane outside the walls' bounds.
 * Faces: 0 the -x wall, 1 the +x wall, 2 the ceiling, 3 the back wall (-z), 4 the front (+z).
 * Leaving through the floor is no shell hit: the stage floor draws that.
 */
export function shellExit(s, ox, oy, oz, dx, dy, dz) {
  let tNear = -Infinity;
  let tFar = Infinity;
  let face = -1;
  const axes = [
    [ox, dx, s.x0, s.x1, 0, 1],
    [oy, dy, s.y0, s.y1, -1, 2],
    [oz, dz, s.z0, s.z1, 3, 4]
  ];
  for (const [o, d, lo, hi, faceLo, faceHi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return null;
      continue;
    }
    const tLo = (lo - o) / d;
    const tHi = (hi - o) / d;
    const t0 = Math.min(tLo, tHi);
    const t1 = Math.max(tLo, tHi);
    if (t0 > tNear) tNear = t0;
    if (t1 < tFar) {
      tFar = t1;
      face = d > 0 ? faceHi : faceLo;
    }
  }
  if (!(tFar > 0) || tFar < tNear || face < 0) return null;
  return { t: tFar, face };
}

function light(c, n, W, rough, rd, ao) {
  const kd = Math.max(0, n[0] * KEY[0] + n[1] * KEY[1] + n[2] * KEY[2]);
  const amb = 0.42 + 0.14 * (0.5 + 0.5 * n[1]);
  let k = (amb + kd * 0.6 + 0.12) * ao;
  if (W.night) k = (0.34 + 0.1 * (0.5 + 0.5 * n[1]) + kd * 0.12) * ao;
  let out = [c[0] * k, c[1] * k, c[2] * k];
  if (W.golden) out = [out[0] * 1.08 + kd * 18, out[1] * 0.98 + kd * 8, out[2] * 0.86];
  if (W.night) out = [out[0] * 0.8, out[1] * 0.85, out[2] * 1.05];
  if (rough < 0.3) {
    // a little sky in shiny paint
    const f = Math.pow(1 - Math.abs(n[0] * rd.x + n[1] * rd.y + n[2] * rd.z), 3) * 0.3;
    out = lerpC(out, [210, 230, 250], f);
  }
  return out;
}

function lightInterior(c, n, W) {
  const k = n[1] < -0.5 ? 0.95 : 0.82 + 0.1 * Math.abs(n[0]);
  return [c[0] * k, c[1] * k, c[2] * k];
}

function haze(c, t, W, hz) {
  const f = 1 - Math.exp(-W.opts.haze * t);
  return [mix(c[0], hz[0], f), mix(c[1], hz[1], f), mix(c[2], hz[2], f)];
}

function shadeObject(W, o, p, n) {
  const night = W.night;
  const fy = W.floorY;
  switch (o.mat) {
    case "building":
      return shadeBuilding(W, o, p, n);
    case "house":
      return shadeHouse(W, o, p, n);
    case "roof": {
      const k = 0.9 + 0.1 * (Math.floor((p[1] - fy) / 0.12) & 1);
      return { color: shade(o.color, k), rough: 0.6 };
    }
    case "awning": {
      if (n[1] < -0.5) return { color: shade(o.color, 0.7) };
      const s = Math.floor((p[0] - o.b[0]) / 0.22) & 1;
      return { color: s ? o.color : o.color2, rough: 0.7 };
    }
    case "curb":
      return { color: [214, 218, 224], rough: 0.8 };
    case "walk":
    case "lawn_walk": {
      if (n[1] < 0.5) return { color: [200, 204, 210] };
      if (o.mat === "lawn_walk" && p[2] < -7.45) return { color: grass(p[0], p[2]) };
      return { color: sidewalk(p[0], p[2], [206, 210, 216], [194, 198, 205]), rough: 0.85 };
    }
    case "fence": {
      const slat = fract((p[0] - o.b[0]) / 0.16) < 0.7;
      const top = p[1] > o.b[4] - 0.05;
      return slat || top ? { color: [250, 250, 248] } : { color: grass(p[0], p[2]) };
    }
    case "iron":
      return { color: night ? [60, 66, 80] : [52, 58, 70], rough: 0.25 };
    case "lampglass":
      return { color: [250, 245, 220], rough: 0.1 };
    case "glow":
      return { color: [255, 236, 170], emissive: true };
    case "bark":
      return { color: [122, 84, 54], rough: 0.8 };
    case "leaf": {
      const facet = 0.9 + 0.16 * hash2(Math.floor(n[0] * 4), Math.floor(n[1] * 4 + n[2] * 4));
      return { color: shade(o.color, facet), rough: 0.9, ao: 0.85 + 0.15 * Math.max(0, n[1]) };
    }
    case "wood":
      return { color: [150, 98, 58], rough: 0.7 };
    case "paint":
      return { color: o.color, rough: 0.35 };
    case "carbody": {
      // a light grey band along the sill and a bumper stripe
      if (Math.abs(n[1]) < 0.5 && p[1] < fy + 0.42) return { color: [70, 76, 88], rough: 0.4 };
      if (Math.abs(n[0]) > 0.5 && p[1] > fy + 0.6 && p[1] < fy + 0.78) return { color: [255, 244, 214], emissive: W.night };
      return { color: o.color, rough: 0.15 };
    }
    case "cabin": {
      const glassBand = p[1] > fy + 1.08 && p[1] < fy + 1.52;
      return glassBand && Math.abs(n[1]) < 0.5 ? { color: [56, 78, 110], rough: 0.05 } : { color: o.color, rough: 0.15 };
    }
    case "tire":
      return { color: [30, 32, 38], rough: 0.8 };
    case "cloth":
      return { color: o.color, rough: 0.6 };
    case "skinbox":
      return { color: o.color, rough: 0.5 };
    case "head": {
      const top = o.b[4];
      // hair: a cap over the top and the back of the head
      if (p[1] > top - 0.1) return { color: o.hair || [40, 30, 24], rough: 0.6 };
      const ax = o.faceAxis ?? 0;
      const facing = Math.abs(n[ax]) > 0.5 && Math.sign(n[ax]) === o.faceDir;
      if (!facing && Math.abs(n[1]) < 0.5 && p[1] > top - 0.24) {
        const back = Math.abs(n[ax]) > 0.5;
        if (back) return { color: o.hair || [40, 30, 24], rough: 0.6 };
      }
      if (facing) {
        const cAx = ax === 0 ? 2 : 0;
        const uu = p[cAx] - (o.b[cAx] + o.b[cAx + 3]) / 2;
        const v = p[1] - (o.b[1] + o.b[4]) / 2;
        if (Math.abs(v - 0.02) < 0.025 && Math.abs(Math.abs(uu) - 0.07) < 0.022) return { color: [20, 20, 24] };
        if (Math.abs(v + 0.06) < 0.012 && Math.abs(uu) < 0.06) return { color: [60, 30, 30] };
      }
      return { color: o.color, rough: 0.5 };
    }
    case "shelf": {
      if (n[2] > 0.5) {
        const v = p[1] - fy;
        const row = Math.floor(v / 0.42);
        const fv = v / 0.42 - row;
        const ux = p[0] - o.b[0];
        if (ux < 0.05 || ux > 0.95 || fv < 0.1 || v > 1.92) return { color: [120, 78, 44] };
        const book = Math.floor(ux / 0.07);
        const hgt = 0.55 + 0.4 * hash2(book + o.seed, row);
        if (fv > 0.1 + hgt * 0.88) return { color: [70, 46, 28] };
        return { color: SHOP_COLORS[Math.floor(hash2(book * 3 + o.seed, row * 7) * SHOP_COLORS.length)] };
      }
      return { color: [138, 92, 54], rough: 0.7 };
    }
    default:
      return { color: o.color || [200, 200, 200] };
  }
}

function grass(x, z) {
  const n = valueNoise(x * 3.1, z * 3.1) * 0.6 + valueNoise(x * 11, z * 11) * 0.4;
  return lerpC([86, 160, 72], [120, 190, 92], n);
}

export function sidewalk(x, z, c1, c2) {
  const s = 0.9;
  const gx = fract(x / s);
  const gz = fract(z / s);
  const n = valueNoise(x * 6, z * 6) * 10 - 5;
  if (gx < 0.025 || gz < 0.025) return [c2[0] * 0.86, c2[1] * 0.86, c2[2] * 0.86];
  const base = (Math.floor(x / s) + Math.floor(z / s)) & 1 ? c1 : c2;
  return [base[0] + n, base[1] + n, base[2] + n];
}

function shadeBuilding(W, o, p, n) {
  const st = o.style;
  const fy = W.floorY;
  const u = p[0] - o.x0;
  const v = p[1] - fy;
  const night = W.night;
  if (n[1] > 0.5) {
    // roof with a parapet edge
    const edge = Math.min(u, o.w - u) < 0.22 || p[2] > o.b[5] - 0.22;
    return { color: edge ? st.trim : [120, 126, 136], rough: 0.8 };
  }
  const wallAt = (uu, vv) => (st.brick ? brick(uu, vv, st.wall, st.mortar, o.seed) : shade(st.wall, 0.97 + 0.06 * valueNoise(uu * 2, vv * 2)));
  if (Math.abs(n[0]) > 0.5) return { color: shade(wallAt(p[2], v), 0.9), rough: 0.8 };
  // front facade: cornice, corner pilasters
  if (v > o.h - 0.42) return { color: v > o.h - 0.16 ? shade(st.trim, 0.85) : st.trim, rough: 0.6 };
  if (u < 0.16 || u > o.w - 0.16) return { color: shade(st.trim, 0.95), rough: 0.6 };
  if (v < GF) {
    const doorX = o.door * o.w;
    if (o.shop) {
      if (v > GF - 0.5) {
        // sign band with blocky "lettering"
        const cu = u - 0.6;
        const inLetters = cu > 0 && cu < o.w - 1.2 && v > GF - 0.42 && v < GF - 0.16;
        if (inLetters) {
          const gi = Math.floor(cu / 0.18);
          const on = hash2(gi + o.seed * 5, Math.floor((v - GF + 0.42) / 0.07)) > 0.35 && gi % 4 !== 3;
          if (on) return { color: [255, 255, 255], emissive: night };
        }
        return { color: o.sign, rough: 0.4 };
      }
      if (v < 0.22) return { color: shade(st.trim, 0.8) };
      if (Math.abs(u - doorX) < 0.55) {
        if (v > 2.2 || Math.abs(u - doorX) > 0.48) return { color: [70, 78, 92] };
        return { color: windowGlass(u, v, 1, 2, night, true), emissive: night };
      }
      const mull = fract(u / 1.5) < 0.04 || v > GF - 0.62;
      if (mull) return { color: [70, 78, 92] };
      return { color: windowGlass(u, v, o.w, GF, night, hash2(o.seed, Math.floor(u / 1.5)) > 0.2), emissive: night };
    }
    if (Math.abs(u - doorX) < 0.55 && v < 2.25) {
      if (Math.abs(u - doorX) > 0.47 || v > 2.17) return { color: st.trim };
      return { color: [96, 56, 32], rough: 0.5 };
    }
  }
  // window grid (the ground floor of a plain building has windows too)
  const fl = v < GF ? -1 : Math.floor((v - GF) / FL);
  const fv = v < GF ? v : v - GF - fl * FL;
  const bays = Math.max(1, Math.round((o.w - 0.6) / 1.8));
  const bayW = (o.w - 0.4) / bays;
  const bu = (u - 0.2) / bayW;
  const fu = fract(bu) * bayW;
  const ww = 0.95;
  const wx0 = (bayW - ww) / 2;
  const inX = fu > wx0 && fu < wx0 + ww;
  const wy0 = v < GF ? 0.8 : 0.6;
  const wh = 1.4;
  const inY = fv > wy0 && fv < wy0 + wh;
  if (inX && inY) {
    const frame = fu - wx0 < 0.07 || wx0 + ww - fu < 0.07 || fv - wy0 < 0.07 || wy0 + wh - fv < 0.07 || Math.abs(fv - wy0 - wh * 0.55) < 0.035;
    if (frame) return { color: [244, 244, 240], rough: 0.4 };
    const lit = hash2(Math.floor(bu) + o.seed * 31, fl + 3) < 0.55;
    return { color: windowGlass(fu, fv - wy0, ww, wh, night, lit), emissive: night && lit, rough: 0.1 };
  }
  // sill under each window
  if (inX && fv > wy0 - 0.12 && fv <= wy0) return { color: shade(st.trim, 0.92) };
  return { color: wallAt(u, v), rough: 0.8 };
}

function shadeHouse(W, o, p, n) {
  const st = o.style;
  const fy = W.floorY;
  const u = p[0] - o.x0;
  const v = p[1] - fy;
  const night = W.night;
  const siding = (vv) => shade(st.wall, fract(vv / 0.26) < 0.1 ? 0.86 : 1);
  if (Math.abs(n[0]) > 0.5 || n[2] < -0.5) return { color: shade(siding(v), 0.9) };
  if (n[1] > 0.5) return { color: [120, 126, 136] };
  if (u < 0.12 || u > o.w - 0.12) return { color: [250, 250, 248] };
  if (o.garage && u > o.w - 2.9 && u < o.w - 0.45 && v < 2.2) {
    if (v > 2.1 || u < o.w - 2.8 || u > o.w - 0.55) return { color: [250, 250, 248] };
    return { color: shade([238, 238, 236], fract(v / 0.4) < 0.1 ? 0.85 : 1) };
  }
  const doorX = o.garage ? 1.4 : o.w / 2;
  if (Math.abs(u - doorX) < 0.5 && v < 2.2) {
    if (Math.abs(u - doorX) > 0.42 || v > 2.12) return { color: [250, 250, 248] };
    if (Math.abs(u - doorX - 0.25) < 0.05 && Math.abs(v - 1.05) < 0.05) return { color: [214, 178, 64] };
    return { color: shade(st.trim, 0.85) };
  }
  // windows with shutters
  const wins = o.garage ? [] : [1.3, o.w - 1.3];
  if (o.garage && o.w > 6.2) wins.push(2.75);
  for (const wx of wins) {
    const du = u - wx;
    if (Math.abs(du) < 0.8 && v > 0.9 && v < 2.25) {
      if (Math.abs(du) > 0.56) return { color: st.trim };
      if (Math.abs(du) > 0.5 || v < 0.97 || v > 2.18 || Math.abs(du) < 0.03) return { color: [250, 250, 248] };
      const lit = o.lit > 0.35;
      return { color: windowGlass(du, v, 1, 1.3, night, lit), emissive: night && lit };
    }
  }
  return { color: siding(v), rough: 0.7 };
}

function shadeShell(W, p, face) {
  const L = W.L;
  const s = L.shell;
  const fy = W.floorY;
  const v = p[1] - fy;
  const night = W.night;
  if (face === 2) {
    // ceiling: tile grid with light panels down the middle
    const lightRow = L.shell && W.opts.kind === "hallway" ? Math.abs(p[0]) < 0.32 && fract(p[2] / 2.4) < 0.42 : Math.abs(fract(p[0] / 2.2 + 0.25) - 0.5) < 0.16 && fract(p[2] / 1.8) < 0.5;
    if (lightRow) return { color: [255, 255, 250], emissive: true, part: 1 };
    const g = fract(p[0] / 0.6) < 0.03 || fract(p[2] / 0.6) < 0.03;
    return { color: g ? [206, 210, 216] : [240, 242, 245] };
  }
  const side = face === 0 ? -1 : face === 1 ? 1 : 0;
  const along = side !== 0 ? p[2] : p[0];
  // doors
  for (const d of L.doors) {
    if (side !== 0 && d.side === side && Math.abs(p[2] - d.z) < 0.6 && v < 2.35) {
      const du = Math.abs(p[2] - d.z);
      if (du > 0.52 || v > 2.27) return { color: [92, 96, 104] };
      if (Math.abs(p[2] - d.z - 0.18) < 0.1 && v > 1.4 && v < 1.95) return { color: windowGlass(0, v - 1.25, 0.2, 0.5, night, true) };
      if (Math.abs(p[2] - d.z + 0.36) < 0.04 && Math.abs(v - 1.05) < 0.03) return { color: [210, 210, 214] };
      return { color: d.color, part: 1 };
    }
  }
  if (W.opts.kind === "hallway") {
    if (face === 3 || face === 4) {
      // far end: double doors with windows, exit sign
      const ax = Math.abs(p[0]);
      if (ax < 0.95 && v < 2.35) {
        if (ax < 0.03 || ax > 0.89 || v > 2.29) return { color: [90, 96, 108] };
        if (v > 1.3 && v < 2.05 && Math.abs(ax - 0.43) < 0.25) return { color: [214, 236, 252], emissive: true };
        return { color: [37, 99, 235] };
      }
      if (ax < 0.3 && v > 2.55 && v < 2.75) return { color: [239, 68, 68], emissive: true };
      if (v < 1.9) return { color: lockerColor(L, p[0], v) };
      return { color: L.wall };
    }
    if (v < 0.12) return { color: [70, 74, 84] };
    if (v < 1.92) return { color: lockerColor(L, along, v), part: 1 };
    if (v < 2.04) return { color: L.stripe };
    for (const ps of L.posters) {
      if (ps.side === side && Math.abs(p[2] - ps.z) < ps.w / 2 && Math.abs(v - ps.y) < ps.h / 2) {
        const inner = Math.abs(p[2] - ps.z) < ps.w / 2 - 0.04 && Math.abs(v - ps.y) < ps.h / 2 - 0.04;
        return { color: inner ? (Math.abs(v - ps.y) < ps.h * 0.12 ? ps.color2 : ps.color) : [250, 250, 250], part: 1 };
      }
    }
    return { color: L.wall };
  }
  // room
  const variant = W.opts.variant;
  if (v < 0.14) return { color: L.trim };
  if (face === 3) {
    // back wall: board or windows
    const ax = Math.abs(p[0]);
    if (variant === "classroom" && ax < 1.7 && v > 1.05 && v < 2.45) {
      if (ax > 1.63 || v < 1.11 || v > 2.39) return { color: [150, 104, 60] };
      const chalk = hash2(Math.floor(p[0] * 9), Math.floor(v * 14)) > 0.86 && v > 1.75;
      return { color: chalk ? [226, 232, 226] : [38, 84, 64], part: 1 };
    }
    const winXs = variant === "classroom" ? [] : variant === "home" ? [-1.0, 1.0] : [-2.1, -0.7, 0.7, 2.1];
    for (const wx of winXs) {
      if (Math.abs(p[0] - wx) < 0.55 && v > 1.0 && v < 2.6) {
        const du = Math.abs(p[0] - wx);
        if (variant === "home" && du > 0.42) return { color: [196, 72, 88] };
        if (du > 0.5 || v < 1.05 || v > 2.55 || du < 0.02 || Math.abs(v - 1.8) < 0.02) return { color: [250, 250, 250] };
        return { color: outsideView(p[0], v, night), emissive: true };
      }
    }
    if (variant === "home" && Math.abs(p[0]) < 0.4 && v > 1.6 && v < 2.15) {
      const ax2 = Math.abs(p[0]);
      return { color: ax2 > 0.35 || v < 1.65 || v > 2.1 ? [120, 80, 40] : [125, 180, 210] };
    }
  }
  if (side !== 0 && variant === "classroom" && side === -1 && v > 1.05 && v < 2.6) {
    // window wall
    const fz = fract((p[2] + 10) / 1.3);
    if (fz > 0.12 && fz < 0.88) {
      if (fz < 0.15 || fz > 0.85 || v < 1.1 || v > 2.55 || Math.abs(v - 1.82) < 0.02) return { color: [250, 250, 250] };
      return { color: outsideView(p[2], v, night), emissive: true };
    }
  }
  for (const ps of L.posters) {
    if (side !== 0 && ps.side === side && Math.abs(p[2] - ps.z) < ps.w / 2 && Math.abs(v - ps.y) < ps.h / 2) {
      const inner = Math.abs(p[2] - ps.z) < ps.w / 2 - 0.04 && Math.abs(v - ps.y) < ps.h / 2 - 0.04;
      return { color: inner ? (Math.abs(v - ps.y) < ps.h * 0.15 ? ps.color2 : ps.color) : [250, 250, 250], part: 1 };
    }
  }
  if (variant !== "office" && v > 0.95 && v < 1.02) return { color: L.trim };
  return { color: v < 0.98 && variant === "classroom" ? shade(L.wall, 0.9) : L.wall };
}

function lockerColor(L, along, v) {
  const fu = fract(along / 0.34);
  if (fu < 0.05) return shade(L.lockerColor, 0.65);
  if (v > 1.6 && v < 1.72 && fu > 0.25 && fu < 0.75 && fract(v / 0.03) < 0.5) return shade(L.lockerColor, 0.7);
  if (Math.abs(v - 1.0) < 0.05 && fu > 0.75 && fu < 0.85) return [220, 224, 230];
  return shade(L.lockerColor, 0.95 + 0.05 * Math.sin(along * 0.3));
}

function outsideView(x, v, night) {
  if (night) return [24, 34, 70];
  const sky = lerpC([160, 205, 245], [214, 234, 252], clamp((2.6 - v) / 1.5, 0, 1));
  const treeLine = 1.35 + 0.18 * Math.sin(x * 4.1) + 0.1 * Math.sin(x * 9.3);
  if (v < treeLine) return [92, 160, 84];
  return sky;
}

/** Ground colour of an outdoor world beyond the stage (null = the stage floor style). */
export function worldGround(W, fp) {
  if (!W || !W.opts.outdoor) return null;
  const g = W.L.groundZ;
  if (fp.z >= g.roadN) return null;
  if (fp.z > g.roadF) {
    // asphalt: lane edges, a double yellow centre line, a crosswalk
    const mid = (g.roadN + g.roadF) / 2;
    const n = valueNoise(fp.x * 9, fp.z * 9) * 8 + valueNoise(fp.x * 37, fp.z * 37) * 5;
    let base = [72 + n, 78 + n, 90 + n];
    if (Math.abs(fp.z - (mid + 0.06)) < 0.025 || Math.abs(fp.z - (mid - 0.06)) < 0.025) base = [250, 204, 21];
    else if (Math.abs(fp.z - (g.roadN - 0.18)) < 0.02 || Math.abs(fp.z - (g.roadF + 0.18)) < 0.02) base = [236, 240, 244];
    else if (Math.abs(fp.x - 7.5) < 1.0 && fract(fp.x / 0.36) < 0.55 && fp.z < g.roadN - 0.3 && fp.z > g.roadF + 0.3) base = [236, 240, 244];
    return base;
  }
  return grass(fp.x, fp.z);
}

/** Sky with soft Roblox clouds (rd.y > 0). */
export function worldSky(W, rd, base) {
  if (!W || !W.opts.clouds || rd.y <= 0.02) return base;
  const k = 1 / rd.y;
  const u = rd.x * k * 0.55 + W.opts.seed * 3.1;
  const v = rd.z * k * 0.55;
  let n = valueNoise(u, v) * 0.55 + valueNoise(u * 2.1, v * 2.1) * 0.3 + valueNoise(u * 4.3, v * 4.3) * 0.15;
  const cover = smooth(0.52, 0.72, n) * clamp((rd.y - 0.02) * 6, 0, 1);
  if (cover <= 0) return base;
  const cloud = W.night ? [70, 80, 120] : W.golden ? [255, 226, 200] : [255, 255, 255];
  const shadeK = 0.9 + 0.1 * smooth(0.55, 0.9, n);
  return lerpC(base, shade(cloud, shadeK), cover * 0.92);
}

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Glossy floor: the view ray that hit the floor at fp, mirrored in the floor, is traced
 * through the set like any other ray, and whatever lit surface it meets first (a ceiling light
 * panel, a door window, an exit sign) shows in the floor as a soft glow of that light's own
 * colour. Walls, lockers and props block it like they block a view, so no light ever shows
 * through a wall. rd is the incident view ray (pointing down at the floor); the mirror is done
 * here, so callers pass the ray exactly as it hit the floor. Returns { k, color } (k = 0: no
 * reflection).
 */
export function worldFloorReflection(W, fp, rd) {
  if (!W || !W.L.shell || rd.y >= 0) return NO_REFLECTION;
  // Mirrored in the floor the ray climbs at -rd.y; x and z carry on unchanged. It starts a
  // hair above the floor so it never meets the floor it leaves.
  const hit = traceWorld(W, { x: fp.x, y: fp.y + 1e-4, z: fp.z }, { x: rd.x, y: -rd.y, z: rd.z }, W.L.wall || [0, 0, 0]);
  if (!hit || !hit.emissive) return NO_REFLECTION;
  return { k: 0.32 * Math.exp(-0.04 * hit.t), color: hit.color };
}
const NO_REFLECTION = Object.freeze({ k: 0, color: null });

/** How strongly the floor at fp reflects a light for the view ray rd (see worldFloorReflection). */
export function worldFloorGloss(W, fp, rd) {
  return worldFloorReflection(W, fp, rd).k;
}

/**
 * The world's own look on a floor colour where a view ray met the floor: indoors a glossy
 * floor picks up the ceiling lights (worldFloorGloss), outdoors at night the ground darkens.
 * rd is the view ray as it hit the floor; col is the floor's tile colour there.
 */
export function worldFloorShade(W, fp, rd, col) {
  if (!W) return col;
  let c = col;
  const glow = worldFloorReflection(W, fp, rd);
  if (glow.k > 0) c = [mix(c[0], glow.color[0], glow.k), mix(c[1], glow.color[1], glow.k), mix(c[2], glow.color[2], glow.k)];
  if (W.night && !W.L.shell) c = [c[0] * 0.55, c[1] * 0.6, c[2] * 0.72];
  return c;
}
