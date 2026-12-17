// Personal space: performers stand close without passing through each other. Overlap is measured on the
// real bodies the renderer draws (their signed distance fields), not on the footprints the
// solver uses, so the test checks what a viewer would see.
import test from "node:test";
import assert from "node:assert/strict";
import { buildDeclarativeEpisodeBuilder, evalAvatarSDF, resolvePersonalSpace, yieldArms } from "../scripts/render_preview.mjs";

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
  // The group stays as tight as written: people stagger in depth rather than spread out.
  const xs = after.world.map((w) => w.pos.x);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 1.2 + 0.5, `the group keeps its width (${(Math.max(...xs) - Math.min(...xs)).toFixed(2)})`);
});

test("a crowd settles smoothly over a shot: nobody jumps between frames", () => {
  const spec = groupShot();
  spec.shots[0].actors[1].toPos = [0.4, 0, 0.1];
  spec.shots[0].durationSec = 1.2;
  const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
  let prev = null;
  let worst = 0;
  for (let k = 0; k <= 36; k += 1) {
    const ph = k / 36;
    const P = buildShotScene(0, ph, ph * 1.2).actorWorld.map((w) => [w.pos.x, w.pos.z]);
    if (prev) P.forEach((p, i) => (worst = Math.max(worst, Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))));
    prev = P;
  }
  assert.ok(worst < 0.12, `largest step between frames ${worst.toFixed(3)}`);
});

test("an arm that would swing into a neighbour makes a smaller gesture instead of moving anyone", () => {
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0, armRRoll: 1.4, armRPitch: 0, armLPitch: 0, armLRoll: 0 },
    { pos: { x: 1.42, y: 0, z: 0 }, yaw: 0, armLPitch: 0, armRPitch: 0, armLRoll: 0, armRRoll: 0 },
    { pos: { x: -1.42, y: 0, z: 0 }, yaw: 0, armLPitch: 0, armRPitch: Math.PI, armLRoll: 0, armRRoll: 0 }
  ];
  yieldArms([{ castId: "a" }, { castId: "b" }, { castId: "c" }], mots, {});
  assert.ok(mots[0].armRRoll < 0.3, `the arm raised sideways comes in (${mots[0].armRRoll.toFixed(2)})`);
  assert.equal(mots[1].pos.x, 1.42, "the neighbour stays where they stand");
  assert.equal(mots[2].armRPitch, Math.PI, "an arm straight up is left alone");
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

test("a lean decided by the acting counts: a performer bowing toward a neighbour does not bow into them", () => {
  const lean = (personalSpace) => ({
    slug: "space_lean",
    cast: CAST,
    shots: [
      {
        id: "s1",
        durationSec: 1,
        camera: { size: "ws" },
        personalSpace,
        performance: { bodyAttitude: "lean-forward 35deg" },
        actors: [
          { castId: "a", pos: [0, 0, 0] },
          { castId: "b", pos: [0, 0, 0.55] }
        ]
      }
    ]
  });
  assert.ok(overlapCells(lean(false)).n > 500, "upright marks this close only meet once the lean is drawn");
  assert.ok(overlapCells(lean(undefined)).n < 40, "with the lean measured, they stand apart");
});

test("people on different levels are never pushed apart", () => {
  for (const y of [2.2, -2.2]) {
    const mots = [
      { pos: { x: 0, y, z: 0 }, yaw: 0 },
      { pos: { x: 0.2, y: 0, z: 0 }, yaw: 0 }
    ];
    assert.equal(resolvePersonalSpace([{ castId: "a" }, { castId: "b" }], mots, {}), 0, `one ${y} above the other`);
  }
  const level = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
    { pos: { x: 0.2, y: 0, z: 0 }, yaw: 0 }
  ];
  assert.ok(resolvePersonalSpace([{ castId: "a" }, { castId: "b" }], level, {}) > 0.2, "on the same floor they still part");
});

test("someone who steps aside for a passer goes back to their mark, and the passer keeps walking", () => {
  const spec = {
    slug: "space_pass",
    cast: CAST,
    shots: [
      {
        id: "s1",
        durationSec: 4,
        camera: { size: "ws" },
        actors: [
          { castId: "a", pos: [0, 0, 0] },
          { castId: "b", fromPos: [-2.5, 0, 0.05], pos: [5, 0, 0.05] }
        ]
      }
    ]
  };
  const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
  const mid = buildShotScene(0, 0.45, 1.8).actorWorld;
  assert.ok(Math.hypot(mid[0].pos.x, mid[0].pos.z) > 0.3, "the stander makes room while the passer goes by");
  const end = buildShotScene(0, 1, 4).actorWorld;
  assert.ok(Math.hypot(end[0].pos.x, end[0].pos.z) < 0.1, `back on the mark (${end[0].pos.x.toFixed(2)}, ${end[0].pos.z.toFixed(2)})`);
  assert.ok(end[1].pos.x > 4.5, `the passer reaches the far side (${end[1].pos.x.toFixed(2)})`);
});

test("shoulder to shoulder, a gesture that moves away from the neighbour is kept whole", () => {
  const pair = (pitch, roll) => {
    const mots = [
      { pos: { x: 0, y: 0, z: 0 }, yaw: 0, armRPitch: pitch, armRRoll: roll, armLPitch: 0, armLRoll: 0 },
      { pos: { x: 1.39, y: 0, z: 0 }, yaw: 0, armLPitch: 0, armRPitch: 0, armLRoll: 0, armRRoll: 0 }
    ];
    yieldArms([{ castId: "a" }, { castId: "b" }], mots, {});
    return mots[0];
  };
  assert.equal(pair(2.4, 0).armRPitch, 2.4, "a hand raised in front stays raised");
  assert.equal(pair(-1.2, 0).armRPitch, -1.2, "a point forward stays a point");
  assert.ok(pair(0, 1.4).armRRoll < 0.3, "an arm swung out sideways into the neighbour still comes in");
});
