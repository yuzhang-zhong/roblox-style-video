// Personal space: performers never pass through each other. Overlap is measured on the
// real bodies the renderer draws (their signed distance fields), not on the footprints the
// solver uses, so the test checks what a viewer would see.
import test from "node:test";
import assert from "node:assert/strict";
import { buildDeclarativeEpisodeBuilder, evalAvatarSDF, resolvePersonalSpace } from "../scripts/render_preview.mjs";

const CAST = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, name: id.toUpperCase(), theme3d: ["noob", "commuter", "builder", "office", "student"][i] }));

/** Grid cells (2.5 cm) that lie inside two bodies at once, summed over every pair. */
function overlapCells(spec, shotIdx = 0, phase = 0.5) {
  const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
  const sc = buildShotScene(shotIdx, phase, phase * (spec.shots[shotIdx].durationSec || 1));
  const cfgs = sc.scene.actorCfgs;
  const W = sc.actorWorld;
  let n = 0;
  const st = 0.04;
  for (let a = 0; a < cfgs.length; a++) for (let b = a + 1; b < cfgs.length; b++) {
    const pa = W[a].pos;
    const pb = W[b].pos;
    if (Math.hypot(pa.x - pb.x, pa.z - pb.z) > 1.6) continue;
    for (let x = Math.min(pa.x, pb.x) - 0.75; x <= Math.max(pa.x, pb.x) + 0.75; x += st)
      for (let z = Math.min(pa.z, pb.z) - 0.75; z <= Math.max(pa.z, pb.z) + 0.75; z += st)
        for (let y = -0.9; y <= 1.0; y += st) {
          const p = { x, y, z };
          if (evalAvatarSDF(p, cfgs[a]).d < 0 && evalAvatarSDF(p, cfgs[b]).d < 0) n++;
        }
  }
  return { n, world: W };
}

const groupShot = (extra = {}, actorExtra = {}) => ({
  slug: "space_t",
  cast: CAST,
  shots: [
    {
      id: "s1",
      durationSec: 1,
      camera: { size: "ws" },
      ...extra,
      actors: [
        { castId: "a", pos: [0, 0, 0.3], pose: "wave", ...actorExtra },
        { castId: "b", pos: [-0.6, 0, 0.1], pose: "wave", ...actorExtra },
        { castId: "c", pos: [0.6, 0, 0.1], pose: "cheer", ...actorExtra },
        { castId: "d", pos: [-0.3, 0, -0.3], pose: "talk", ...actorExtra },
        { castId: "e", pos: [0.3, 0, -0.3], ...actorExtra }
      ]
    }
  ]
});

test("a tight group on 0.6 marks no longer has bodies inside each other", () => {
  const before = overlapCells(groupShot({ personalSpace: false }));
  assert.ok(before.n > 1000, `the marks alone overlap (${before.n} cells)`);
  const after = overlapCells(groupShot());
  assert.ok(after.n < 40, `bodies part (${after.n} cells left)`);
  // Nobody is thrown across the set: the group stays a group.
  for (const w of after.world) assert.ok(Math.hypot(w.pos.x, w.pos.z) < 2.2, `${w.castId} stays near the group`);
});

test("people who already stand apart are not moved", () => {
  const spec = {
    slug: "space_t2",
    cast: CAST,
    shots: [
      {
        id: "s1",
        durationSec: 1,
        camera: { size: "ms" },
        actors: [
          { castId: "a", pos: [-0.9, 0, 0.2], yaw: 0.9, pose: "talk" },
          { castId: "b", pos: [0.9, 0, 0.2], yaw: -0.9 }
        ]
      }
    ]
  };
  const { world } = overlapCells(spec);
  assert.ok(Math.abs(world[0].pos.x + 0.9) < 1e-9 && Math.abs(world[1].pos.x - 0.9) < 1e-9);
});

test("overlap: true, a shot's or an episode's personalSpace: false, and a seated performer stays put", () => {
  assert.ok(overlapCells(groupShot({}, { overlap: true })).n > 1000, "overlap: true leaves a pile-up alone");
  const spec = groupShot();
  spec.personalSpace = false;
  assert.ok(overlapCells(spec).n > 1000, "episode switch");
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
    { pos: { x: 0.3, y: 0, z: 0 }, yaw: 0 }
  ];
  const moved = resolvePersonalSpace([{ castId: "a", pose: "sit" }, { castId: "b" }], mots, {});
  assert.ok(moved > 0.2);
  assert.deepEqual([mots[0].pos.x, mots[0].pos.z], [0, 0], "the seated one keeps the seat");
});
