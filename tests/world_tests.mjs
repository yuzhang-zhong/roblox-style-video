// The world around the stage (world_kit): streets, suburbs, corridors and rooms behind the
// actors, their sky and ground, traffic on episode time, and the director's world= on SET lines.
import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_KINDS, compileWorld, resolveWorldOptions, shellExit, traceWorld, worldEnvDefaults, worldFloorGloss, worldFloorShade, worldGround, worldSeed, worldSky } from "../scripts/world_kit.mjs";
import { customBackdropEnv, floorStyleName, resolveCustomBackdrop } from "../scripts/scene_kit.mjs";
import { buildDeclarativeEpisodeBuilder, plateRendererVersion, render3DViewport, shotEpisodeStart } from "../scripts/render_preview.mjs";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { directStory, parseScreenplay } from "../scripts/director.mjs";

const RO = { x: 0, y: 0.36, z: 3.18 };
const dir = (x, y, z) => {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
};
const HAZE = [224, 242, 254];

test("world names, short forms and options", () => {
  assert.deepEqual(WORLD_KINDS, ["street", "suburb", "hallway", "room"]);
  const night = resolveWorldOptions("street:night:seed=4");
  assert.equal(night.kind, "street");
  assert.equal(night.time, "night");
  assert.equal(night.seed, 4);
  assert.equal(night.outdoor, true);
  const room = resolveWorldOptions("classroom");
  assert.equal(room.kind, "room");
  assert.equal(room.variant, "classroom");
  assert.equal(resolveWorldOptions("room:office").variant, "office");
  assert.equal(resolveWorldOptions("town").kind, "street");
  assert.equal(resolveWorldOptions({ kind: "suburb", time: "dusk", cars: 0 }).time, "golden");
  assert.equal(resolveWorldOptions({ kind: "suburb", cars: 0 }).cars, 0);
  assert.equal(resolveWorldOptions("hallway").walkers, 0, "no traffic indoors");
  for (const bad of ["none", "", null, undefined, false, "moon_base"]) assert.equal(resolveWorldOptions(bad), null, String(bad));
  assert.equal(floorStyleName("sidewalk"), "sidewalk");
  assert.equal(floorStyleName("pavement"), "sidewalk");
  assert.equal(floorStyleName("人行道"), "sidewalk");
});

test("a street has buildings behind the road, lamps, trees, and traffic that moves", () => {
  const W0 = compileWorld("street", { tSec: 0 });
  const W2 = compileWorld("street", { tSec: 2 });
  const count = (W, mat) => W.objects.filter((o) => o.mat === mat).length;
  assert.ok(count(W0, "building") >= 6, "a row of buildings");
  assert.ok(count(W0, "leaf") >= 8 && count(W0, "iron") >= 8, "trees and lamp posts");
  for (const o of W0.objects.filter((x) => x.mat === "building")) assert.ok(o.b[5] <= -9, "buildings stand behind the far sidewalk");
  const cars0 = W0.objects.filter((o) => o.mat === "carbody").map((o) => o.b[0]);
  const cars2 = W2.objects.filter((o) => o.mat === "carbody").map((o) => o.b[0]);
  assert.equal(cars0.length, 2);
  assert.ok(cars0.some((x, i) => Math.abs(x - cars2[i]) > 1), "cars drive");
  // Nothing of the world stands on the stage (z > -1.2 between the frame edges).
  for (const o of W0.objects) {
    const b = W0.bounds[W0.objects.indexOf(o)];
    if (b[5] > -1.2) assert.ok(Math.abs(b[0]) > 2.5 || Math.abs(b[3]) > 2.5 || b[2] < -1.2, `${o.mat} on the stage`);
  }
});

test("rays meet the world: facades ahead, the road below, clouds above, a ceiling indoors", () => {
  const W = compileWorld("street", { tSec: 0 });
  const ahead = traceWorld(W, RO, dir(0, 0.35, -1), HAZE);
  assert.ok(ahead && ahead.t > 9 && ahead.id >= 200, "a facade straight ahead");
  const road = worldGround(W, { x: 0, y: -0.86, z: -4 });
  assert.ok(road && road[0] < 140, "asphalt between the curbs");
  assert.equal(worldGround(W, { x: 0, y: -0.86, z: 0 }), null, "the stage keeps its own floor");
  const base = [125, 198, 252];
  let clouded = 0;
  for (let i = 0; i < 40; i++) {
    const c = worldSky(W, dir(Math.sin(i) * 0.8, 0.3 + (i % 5) * 0.1, -1), base);
    if (c[0] > base[0] + 20) clouded++;
  }
  assert.ok(clouded > 2 && clouded < 38, `some sky is cloud (${clouded}/40)`);
  const hall = compileWorld("hallway");
  const up = traceWorld(hall, RO, dir(0, 1, -0.2), HAZE);
  assert.ok(up && up.t < 4, "a ceiling over the corridor");
  const far = traceWorld(hall, RO, dir(0, 0.05, -1), HAZE);
  assert.ok(far && far.t > 12, "the corridor runs back into depth");
});

test("custom sets carry the world into the camera; their own sky and floor win", () => {
  const env = customBackdropEnv({ world: "street:golden" });
  assert.equal(env.world.kind, "street");
  assert.equal(env.floorStyle, "sidewalk");
  assert.deepEqual(env.bgTop, worldEnvDefaults(env.world).bgTop);
  const own = customBackdropEnv({ world: "street", sky: ["#000000", "#111111"], floor: "grass" });
  assert.deepEqual(own.bgTop, [0, 0, 0]);
  assert.equal(own.floorStyle, "grass_lawn");
  assert.ok(resolveCustomBackdrop("town", { backdrops: { town: { world: "street" } } }), "world alone makes a set");
  assert.deepEqual(customBackdropEnv({ world: "nope" }), {});
});

test("the renderer draws the world where the sky was, and the same frame twice", () => {
  const spec = {
    slug: "world_t",
    backdrops: { plaza: { sky: ["#7dd3fc", "#f0f9ff"], floor: "pavers" }, town: { world: "street", sky: ["#7dd3fc", "#f0f9ff"], floor: "pavers" } },
    cast: [{ id: "a", name: "A", theme3d: "noob" }],
    shots: [
      { id: "s1", backdrop: "plaza", durationSec: 1, camera: { size: "ws" }, actors: [{ castId: "a", pos: [0, 0, 0] }] },
      { id: "s2", backdrop: "town", durationSec: 1, camera: { size: "ws" }, actors: [{ castId: "a", pos: [0, 0, 0] }] }
    ]
  };
  const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
  const W = 54;
  const H = 96;
  const frame = (s) => {
    const sc = buildShotScene(s, 0.5, null);
    return { cam: sc.cam, px: render3DViewport(W, H, sc.sceneFn, sc.cam) };
  };
  const plain = frame(0);
  const town = frame(1);
  assert.equal(plain.cam.world, undefined);
  assert.equal(town.cam.world.kind, "street");
  assert.ok(town.cam.tSec > 1, "world time runs on episode time");
  // Top corners: sky gradient in the plain set, buildings or clouds in the town.
  let diff = 0;
  for (let y = 0; y < 30; y++) for (let x = 0; x < 8; x++) {
    const i = (y * W + x) * 4;
    diff += Math.abs(plain.px[i] - town.px[i]) + Math.abs(plain.px[i + 1] - town.px[i + 1]) + Math.abs(plain.px[i + 2] - town.px[i + 2]);
  }
  assert.ok(diff / (30 * 8) > 20, `the world fills the background (mean diff ${diff / 240})`);
  const again = frame(1);
  assert.deepEqual(Array.from(again.px), Array.from(town.px), "deterministic");
});

test("director: world= on a SET line, with warnings for unknown worlds and parts in the road", () => {
  const script = (set) => `TITLE: 街角 / Street Corner
TONE: comedy  TARGET: 12  QUALITY: draft
PROP crate "木箱 / crate": box 0.5x0.5x0.5 wood
SET corner: ${set}
CAST: mo=commuter:Mo:grin
## SCENE corner | 白天 / Day | mo:center
[establish]
mo: 今天街上好热闹！ / The street is busy today! (excited)`;
  const ok = directStory(parseScreenplay(script("world=street:golden floor=pavers") + "\nPLACE crate @1.2,0,-0.6 set=corner"));
  assert.equal(ok.spec.backdrops.corner.world, "street:golden");
  assert.ok(!ok.warnings.some((w) => /world/.test(w)), ok.warnings.join("; "));
  const bad = directStory(parseScreenplay(script("world=moon")));
  assert.ok(bad.warnings.some((w) => /unknown world "moon"/.test(w)), bad.warnings.join("; "));
  const road = directStory(parseScreenplay(script("world=street") + "\nPLACE crate @0,0,-3 set=corner"));
  assert.ok(road.warnings.some((w) => /stand in the road/.test(w)), road.warnings.join("; "));
});

test("any seed builds every world: negative and fractional seeds become one whole seed", () => {
  assert.equal(worldSeed(-1), 4294967295);
  assert.equal(worldSeed(1.5), 1);
  assert.equal(worldSeed(undefined), 7);
  assert.equal(worldSeed("x"), 7);
  assert.equal(resolveWorldOptions("hallway:seed=-1").seed, worldSeed(-1));
  for (const kind of WORLD_KINDS) {
    for (const seed of [-1, 1.5, -3.7]) {
      const W = compileWorld(resolveWorldOptions({ kind, seed }));
      for (let i = 0; i < 20; i++) traceWorld(W, RO, dir(Math.sin(-0.6 + i * 0.06), 0.05, -1), HAZE);
    }
  }
  // 1.5 and 1 are the same world, so a written seed never changes the set by its fraction.
  const a = compileWorld(resolveWorldOptions({ kind: "hallway", seed: 1.5 }));
  const b = compileWorld(resolveWorldOptions({ kind: "hallway", seed: 1 }));
  assert.deepEqual(traceWorld(a, RO, dir(0.3, 0.05, -1), HAZE), traceWorld(b, RO, dir(0.3, 0.05, -1), HAZE));
});

test("a shiny corridor floor reflects its ceiling lights for rays looking down at it", () => {
  const W = compileWorld(resolveWorldOptions("hallway"));
  const s = W.L.shell;
  let lit = 0;
  let panels = 0;
  for (let z = -1; z > -12; z -= 0.05) {
    const fp = { x: 0, y: -0.86, z };
    const rd = dir(0, fp.y - RO.y, fp.z - RO.z); // the camera's own ray, heading down to the floor
    const gloss = worldFloorGloss(W, fp, rd);
    if (gloss > 0) lit++;
    assert.equal(worldFloorGloss(W, fp, { x: rd.x, y: -rd.y, z: rd.z }), 0, "a ray going up never meets the floor");
    // Where the mirrored ray really goes: out through the ceiling into a light panel, or into
    // a wall first. Only what it meets can show in the floor.
    const out = shellExit(s, fp.x, fp.y, fp.z, rd.x, -rd.y, rd.z);
    const P = { x: fp.x + rd.x * out.t, z: fp.z + rd.z * out.t };
    const panel = out.face === 2 && Math.abs(P.x) < 0.32 && ((P.z / 2.4) % 1 + 1) % 1 < 0.42;
    if (panel) {
      panels++;
      assert.ok(gloss > 0, `the ceiling light the mirror sees shows at z ${z.toFixed(2)}`);
    }
    if (out.face !== 2) {
      const seen = traceWorld(W, { x: fp.x, y: fp.y + 1e-4, z: fp.z }, { x: rd.x, y: -rd.y, z: rd.z }, HAZE);
      if (!seen.emissive) assert.equal(gloss, 0, `a wall in the way hides the lights at z ${z.toFixed(2)}`);
    }
  }
  assert.ok(panels > 10 && lit >= panels, `light strips show along the corridor (${lit} lit, ${panels} panels in view)`);
  // Far down the corridor the mirrored ray meets the back wall before it could reach the
  // ceiling: no light shines through that wall onto the floor.
  const far = { x: 0, y: -0.86, z: -5.4 };
  const farRay = dir(0, far.y - RO.y, far.z - RO.z);
  assert.ok(shellExit(s, far.x, far.y, far.z, farRay.x, -farRay.y, farRay.z).face !== 2, "the wall comes first");
  assert.equal(worldFloorGloss(W, far, farRay), 0, "no glow through the wall");
  // The renderer shades its floor through worldFloorShade with the camera ray as it hit.
  const tile = [120, 120, 120];
  let brighter = 0;
  for (let z = -1; z > -12; z -= 0.05) {
    const fp = { x: 0, y: -0.86, z };
    if (worldFloorShade(W, fp, dir(0, fp.y - RO.y, fp.z - RO.z), tile)[0] > tile[0]) brighter++;
  }
  assert.equal(brighter, lit, "every lit sample brightens the floor colour");
});

test("the set's walls are hit only inside the set, and only from inside it", () => {
  const s = compileWorld(resolveWorldOptions("hallway")).L.shell;
  assert.ok(s, "the corridor has a shell");
  const inside = shellExit(s, 0, 0.36, 3.18, 0, 0, -1);
  assert.ok(inside && inside.face === 3, "looking down the corridor meets the back wall");
  // From beside the corridor, a ray running parallel to the back wall never reaches it.
  const xOut = s.x1 + 1;
  assert.equal(shellExit(s, xOut, 0.5, 0, 0, 0, -1), null);
  const fromSide = shellExit(s, xOut, 0.5, 0, -1, 0, 0);
  assert.ok(fromSide && fromSide.face === 0, "through the open side, out at the far wall");
  assert.equal(shellExit(s, 0, 0.36, 0, 0, -1, 0), null, "the floor is the floor, not a wall");
});

test("a set's own floor style takes the set's floor colours, never the world's", () => {
  const own = customBackdropEnv({ world: "hallway", floor: "wood" });
  assert.equal(own.floorStyle, "wood_planks");
  assert.equal(own.floorColor1, undefined);
  assert.equal(own.floorColor2, undefined);
  assert.ok(customBackdropEnv({ world: "hallway" }).floorColor1, "with no floor of its own the world's floor comes whole");
});

test("world shots key their cached plate on the episode clock, and plates on the renderer's own source", () => {
  const spec = {
    backdrops: { hall: { world: "hallway" } },
    shots: [{ id: "s1" }, { id: "s2", backdrop: "hall" }, { id: "s3", backdrop: "hall", camera: { world: "street" } }]
  };
  assert.equal(shotEpisodeStart(spec, 0, [2, 3, 1]), null, "a plain set has no clock");
  assert.equal(shotEpisodeStart(spec, 1, [2, 3, 1]), 2);
  assert.equal(shotEpisodeStart(spec, 1, [2.5, 3, 1]), 2.5, "a longer first shot moves the world shot's clock");
  assert.equal(shotEpisodeStart(spec, 2, [2, 3, 1]), null, "a camera with its own world keeps its own time");
  const { buildShotScene } = buildDeclarativeEpisodeBuilder({ ...spec, slug: "clock_t", cast: [{ id: "a", name: "A", theme3d: "noob" }], shots: spec.shots.map((s) => ({ ...s, durationSec: 2, actors: [{ castId: "a", pos: [0, 0, 0] }] })) });
  assert.ok(Math.abs(buildShotScene(1, 0.5, 1).cam.tSec - 3) < 1e-9, "the frame runs on the same clock");

  assert.match(plateRendererVersion(), /^src-[0-9a-f]{16}$/);
  // Any change to the renderer or a module it draws with makes kept plates stale.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "plate-v-"));
  try {
    fs.cpSync(path.join(here, "..", "scripts"), path.join(tmp, "scripts"), { recursive: true });
    fs.appendFileSync(path.join(tmp, "scripts", "world_kit.mjs"), "\n// changed\n");
    // A fresh process imports the copy, so this one keeps its cached version.
    const childVersion = (dir) => {
      const url = pathToFileURL(path.join(dir, "scripts", "render_preview.mjs")).href;
      const code = `const m = await import(${JSON.stringify(url)}); console.log(m.plateRendererVersion());`;
      return execFileSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }).trim();
    };
    assert.notEqual(childVersion(tmp), plateRendererVersion());
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
