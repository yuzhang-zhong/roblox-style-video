// Personal space: performers stand close without passing through each other. Overlap is measured on the
// real bodies the renderer draws (their signed distance fields), not on the footprints the
// solver uses, so the test checks what a viewer would see.
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAvatarRig,
  buildDeclarativeEpisodeBuilder,
  collisionModel,
  evalAvatarSDF,
  resolvePersonalSpace,
  sampleActorMotion,
  yieldArms
} from "../scripts/render_preview.mjs";

const CAST = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, name: id.toUpperCase(), theme3d: ["noob", "commuter", "builder", "office", "student"][i] }));

/** Grid cells (2.5 cm) that lie inside two bodies at once, summed over every pair. */
function overlapCells(spec, shotIdx = 0, phase = 0.5, st = 0.04) {
  const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
  const sc = buildShotScene(shotIdx, phase, phase * (spec.shots[shotIdx].durationSec || 1));
  const cfgs = sc.scene.actorCfgs;
  const W = sc.actorWorld;
  let n = 0;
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

/** A pose as the renderer draws it: with its rig built, so every joint angle counts. */
const rigged = (m, rig = "r6") => {
  const cfg = { ...m, rig, theme: "noob" };
  cfg.__rig = buildAvatarRig(cfg);
  return cfg;
};

/** Cells (2 cm) inside both rigged bodies, in the box around two people standing near the origin. */
function riggedOverlap(m0, m1, rig = "r6", st = 0.02) {
  const a = rigged(m0, rig);
  const b = rigged(m1, rig);
  let n = 0;
  for (let x = -0.9; x <= 2.3; x += st)
    for (let z = -0.8; z <= 1.0; z += st)
      for (let y = -0.95; y <= 1.3; y += st) {
        const p = { x, y, z };
        if (evalAvatarSDF(p, b).d < 0 && evalAvatarSDF(p, a).d < 0) n++;
      }
  return n;
}

const pairShot = (slug, actors, { rig = "r6", dur = 1, ...shotExtra } = {}) => ({
  slug,
  cast: CAST.map((c) => ({ ...c, rig })),
  shots: [{ id: "s1", durationSec: dur, camera: { size: "ws" }, ...shotExtra, actors }]
});

test("an R15 knee bent toward a neighbour counts: the shin never ends up inside them", () => {
  const spec = (personalSpace) =>
    pairShot("space_knee", [
      { castId: "a", pos: [0, 0, 0], kneeLPitch: 1.1 },
      { castId: "b", pos: [0, 0, 0.48] }
    ], { rig: "r15", personalSpace });
  assert.ok(overlapCells(spec(false), 0, 0.5, 0.02).n > 0, "the bent shin reaches the neighbour on these marks");
  assert.equal(overlapCells(spec(undefined), 0, 0.5, 0.02).n, 0, "the solver measures the shin where the renderer draws it");
});

test("a dance never clips a neighbour between the moments the solver looked at", () => {
  // A six-second dance rolls the body once a second: sampled every half second, every look
  // lands on the roll at zero, so the bodies used to meet mid-roll.
  const spec = pairShot("space_dance", [
    { castId: "a", pos: [0, 0, 0], pose: "dance" },
    { castId: "b", pos: [0.72, 0, 0], pose: "dance" }
  ], { dur: 6 });
  for (const phase of [0.25, 0.3333, 0.375, 0.5, 0.625]) {
    assert.equal(overlapCells(spec, 0, phase, 0.02).n, 0, `no overlap at phase ${phase}`);
  }
});

test("parts at different heights never collide: legs on a step beside a head are not pushed apart", () => {
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
    { pos: { x: 1.1, y: 1.3, z: 0 }, yaw: 0 }
  ];
  assert.equal(resolvePersonalSpace([{ castId: "a" }, { castId: "b" }], mots, {}), 0, "no solid part of one meets the other");
  assert.deepEqual(mots.map((m) => [m.pos.x, m.pos.y, m.pos.z]), [[0, 0, 0], [1.1, 1.3, 0]]);
});

test("touching one neighbour at the shoulder never lets an arm into someone else", () => {
  const person = (x, z, extra = {}) => ({ pos: { x, y: 0, z }, yaw: 0, armLPitch: 0, armRPitch: 0, armLRoll: 0, armRRoll: 0, ...extra });
  const reach = (withShoulderNeighbour) => {
    const mots = [person(0, 0, { armRPitch: 1.4 }), person(0.51, 0.55)];
    if (withShoulderNeighbour) mots.push(person(0.6, 0));
    yieldArms(mots.map((_, i) => ({ castId: `p${i}`, anchor: true })), mots, {});
    return mots[0].armRPitch;
  };
  const alone = reach(false);
  assert.ok(alone < 1, `the arm raised forward yields to the person in front (${alone.toFixed(2)})`);
  // Pressed against the shoulder, the third person's torso already holds the hanging arm; that
  // contact allows the gesture nothing more, here or into their head just above it.
  const pressed = reach(true);
  assert.ok(pressed <= alone, `the gesture is never larger for a third person at the shoulder (${pressed.toFixed(2)})`);
});

test("an R15 forearm bent into a neighbour folds back like the rest of the gesture", () => {
  const spec = (personalSpace) =>
    pairShot("space_elbow", [
      { castId: "a", pos: [0, 0, 0], elbowRPitch: 1.5, armRPitch: 0, anchor: true },
      { castId: "b", pos: [0.51, 0, 0.45], anchor: true }
    ], { rig: "r15", personalSpace });
  assert.ok(overlapCells(spec(false), 0, 0.5, 0.02).n > 0, "the bent forearm reaches the neighbour");
  assert.equal(overlapCells(spec(undefined), 0, 0.5, 0.02).n, 0, "with the elbow measured, it stays out");
});

test("a hand's corner does not poke into the back of the person in front", () => {
  // The arm is a square box: its corners stand further from its middle than its faces do.
  const mots = [
    { pos: { x: 0, y: 0, z: 0.33 }, yaw: 0, armLPitch: 0, armRPitch: 0, armLRoll: 0, armRRoll: 0 },
    { pos: { x: 0.72, y: 0, z: -0.33 }, yaw: 0, armLPitch: 1.27, armLRoll: 0.45, armRPitch: 0, armRRoll: 0 }
  ];
  yieldArms([{ castId: "a" }, { castId: "b" }], mots, {});
  // The rigged body is what the renderer draws; the legacy SDF path ignores arm roll.
  const cfg = (m) => rigged(m);
  let inside = 0;
  for (let x = -0.4; x <= 0.4; x += 0.02)
    for (let z = 0; z <= 0.4; z += 0.02)
      for (let y = -0.2; y <= 0.6; y += 0.02) {
        const p = { x, y, z };
        if (evalAvatarSDF(p, cfg(mots[0])).d < 0 && evalAvatarSDF(p, cfg(mots[1])).d < 0) inside += 1;
      }
  assert.equal(inside, 0, `the reaching hand stops at the back (${inside} cells inside, arm pitch ${mots[1].armLPitch.toFixed(2)})`);
});

test("the solver sees the rig a performer is drawn with, from the cast or from the episode", () => {
  const shots = [{ id: "s", durationSec: 2, actors: [{ castId: "a", pos: [0, 0, 0] }] }];
  const fromCast = { cast: [{ id: "a", name: "A", theme3d: "noob", visualDNA: { rig: "r15" } }], shots };
  const fromEpisode = { rig: "r15", cast: [{ id: "a", name: "A", theme3d: "noob" }], shots };
  assert.equal(sampleActorMotion(fromCast, 0, 0, 1).rig, "r15", "a cast member's visualDNA rig");
  assert.equal(sampleActorMotion(fromEpisode, 0, 0, 1).rig, "r15", "the episode's rig");
});

test("a head beside someone's raised shoulder line is not a reason to push them apart", () => {
  // Someone standing on a ledge: their legs are beside the other person's head, nothing touches.
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
    { pos: { x: 0.9, y: 1.4, z: 0 }, yaw: 0 }
  ];
  assert.equal(resolvePersonalSpace([{ castId: "a" }, { castId: "b" }], mots, {}), 0);
  assert.equal(mots[0].pos.x, 0);
  assert.equal(mots[1].pos.x, 0.9);
});

test("two builders with different rigs never share what the solver worked out", () => {
  const shot = { id: "s", durationSec: 1, camera: { size: "ws" }, actors: [
    { castId: "a", pos: [0, 0, 0], kneeLPitch: 1.1 },
    { castId: "b", pos: [0, 0, 0.48] }
  ] };
  const marks = (rig, s) => {
    const { buildShotScene } = buildDeclarativeEpisodeBuilder({ slug: "space_cache", cast: CAST.map((c) => ({ ...c, rig })), shots: [s] });
    return buildShotScene(0, 0.5, 0.5).actorWorld.map((w) => [+w.pos.x.toFixed(4), +w.pos.z.toFixed(4)]);
  };
  const fresh = marks("r6", structuredClone(shot));
  marks("r15", shot);
  assert.deepEqual(marks("r6", shot), fresh, "the R6 cast keeps its own result after an R15 build of the same shot");
});

test("two arms swung out toward each other at the same height both come in", () => {
  // Side by side, each swings the near arm out level: the two hands would meet in the middle.
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0, armRRoll: Math.PI / 2 },
    { pos: { x: 1.42, y: 0, z: 0 }, yaw: 0, armLRoll: Math.PI / 2 }
  ];
  assert.ok(riggedOverlap(mots[0], mots[1]) > 0, "the two hands meet at full swing");
  yieldArms([{ castId: "a", anchor: true }, { castId: "b", anchor: true }], mots, {});
  assert.equal(riggedOverlap(mots[0], mots[1]), 0, `rolls ${mots[0].armRRoll.toFixed(2)} and ${mots[1].armLRoll.toFixed(2)}`);
});

test("an arm raised over a neighbour's head comes down rather than through it", () => {
  // The two bodies already touch at rest; the raised arm must add nothing to that.
  const a = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const b = { pos: { x: 0.51, y: 0.1, z: 0.35 }, yaw: 0 };
  const atRest = riggedOverlap({ ...a, armRPitch: 0 }, b);
  const mots = [{ ...a, armRPitch: Math.PI }, { ...b }];
  assert.ok(riggedOverlap(mots[0], mots[1]) > atRest, "straight up, the arm goes through the head");
  yieldArms([{ castId: "a", anchor: true }, { castId: "b", anchor: true }], mots, {});
  assert.ok(riggedOverlap(mots[0], mots[1]) <= atRest, `arm pitch ${mots[0].armRPitch.toFixed(2)}`);
});

// ---- The collision model itself: the renderer's own parts, measured exactly ----

const { bodyBoxes, armBoxes, boxClearance } = collisionModel;

/** A small deterministic random sequence, so every run checks the same poses. */
function lcg(seed) {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

const insideBox = (b, p, tol) =>
  b.u.every((u, i) => Math.abs((p.x - b.c.x) * u.x + (p.y - b.c.y) * u.y + (p.z - b.c.z) * u.z) <= b.h[i] + tol);

/** Every box of a pose: torso, head and legs, then both arms at their own angles. */
const poseBoxes = (m) => [
  ...bodyBoxes(m),
  ...armBoxes(m, -1, m.armLPitch, m.armLRoll, m.elbowLPitch),
  ...armBoxes(m, 1, m.armRPitch, m.armRRoll, m.elbowRPitch)
];

test("every part the renderer draws lies inside the collision boxes, however the head tilts, turns or nods", () => {
  const rnd = lcg(3);
  for (let t = 0; t < 16; t += 1) {
    const rig = t % 2 ? "r15" : "r6";
    const r = (span, from = -0.5) => (rnd() + from) * span;
    const m = {
      rig, pos: { x: 0, y: 0, z: 0 }, yaw: r(3), roll: r(0.6), bodyPitch: r(0.8), waistPitch: r(0.8),
      headRoll: r(1.2), headPitch: r(0.8), headYaw: r(1.6), legLPitch: r(1.2), legRPitch: r(1.2),
      kneeLPitch: r(1.4, 0), kneeRPitch: r(1.4, 0), armLPitch: r(4, -0.3), armRPitch: r(4, -0.3),
      armLRoll: r(1.5, 0), armRRoll: r(1.5, 0), elbowLPitch: r(1.5, 0), elbowRPitch: r(1.5, 0)
    };
    const cfg = { ...m, theme: "noob", noAccessories: true };
    cfg.__rig = buildAvatarRig(cfg);
    const boxes = poseBoxes(m);
    let missed = 0;
    for (let x = -1.3; x <= 1.3; x += 0.04)
      for (let y = -1.2; y <= 1.6; y += 0.04)
        for (let z = -1.3; z <= 1.3; z += 0.04) {
          const p = { x, y, z };
          if (evalAvatarSDF(p, cfg).d < 0 && !boxes.some((b) => insideBox(b, p, 0.005))) missed += 1;
        }
    assert.equal(missed, 0, `pose ${t} (${rig}, head roll ${m.headRoll.toFixed(2)}): ${missed} drawn cells outside every box`);
  }
});

test("a tilted head counts: a neighbour's leg is never left inside it", () => {
  // The head tilts about a point above the neck, so its centre moves sideways with it.
  const mots = [
    { pos: { x: 0, y: 0, z: 0 }, yaw: 0, headRoll: -0.5 },
    { pos: { x: 0.64, y: 1.4, z: 0 }, yaw: 0 }
  ];
  assert.ok(riggedOverlap(mots[0], mots[1]) > 0, "on these marks the raised leg is inside the tilted head");
  resolvePersonalSpace([{ castId: "a" }, { castId: "b" }], mots, {});
  assert.equal(riggedOverlap(mots[0], mots[1]), 0, `apart after spacing (${mots[1].pos.x.toFixed(2)})`);
});

test("two boxes crossing edge across edge meet as deep as they really do", () => {
  // Two cubes turned 45 degrees about different axes so only their edges cross, the crossing
  // between any points sampled along them: no corner or sampled point of either is inside the
  // other, yet the deeper crossing must still measure deeper.
  const s = Math.SQRT1_2;
  const box = (c, u) => ({ c, u, h: [0.5, 0.5, 0.5], r: Math.hypot(0.5, 0.5, 0.5) });
  const A = box({ x: 0, y: 0, z: 0.125 }, [{ x: s, y: s, z: 0 }, { x: -s, y: s, z: 0 }, { x: 0, y: 0, z: 1 }]);
  const at = (depth) => boxClearance(A, box({ x: 2 * s - depth, y: 0.125, z: 0 }, [{ x: s, y: 0, z: -s }, { x: 0, y: 1, z: 0 }, { x: s, y: 0, z: s }]));
  assert.ok(at(-0.03) > 0, "apart before the edges reach each other");
  assert.ok(Math.abs(at(0.03) + 0.03) < 1e-9, `a shallow crossing is 0.03 deep (${at(0.03)})`);
  assert.ok(Math.abs(at(0.09) + 0.09) < 1e-9, `a deeper crossing is 0.09 deep (${at(0.09)})`);
});

test("resting against a neighbour's torso never lets an arm into their head", () => {
  // The hanging arm already touches the torso beside it; raised straight up it would pass
  // through the head above. Every part keeps its own floor, so the head allows nothing.
  const a = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, armRPitch: Math.PI };
  const b = { pos: { x: 0.85, y: 0.1, z: 0 }, yaw: 0 };
  /** Cells inside both bodies above the hanging arm's top (y 0.52), where only the head and the raised arm can meet. */
  const high = (m0, m1) => {
    const p0 = rigged(m0);
    const p1 = rigged(m1);
    let n = 0;
    for (let x = 0.3; x <= 1.3; x += 0.02)
      for (let z = -0.4; z <= 0.4; z += 0.02)
        for (let y = 0.62; y <= 1.3; y += 0.02) {
          const p = { x, y, z };
          if (evalAvatarSDF(p, p0).d < 0 && evalAvatarSDF(p, p1).d < 0) n += 1;
        }
    return n;
  };
  assert.ok(high(a, b) > 0, "straight up, the arm goes through the head");
  const mots = [{ ...a }, { ...b }];
  yieldArms([{ castId: "a", anchor: true }, { castId: "b", anchor: true }], mots, {});
  assert.equal(high(mots[0], mots[1]), 0, `arm pitch ${mots[0].armRPitch.toFixed(2)}`);
});

test("after the arms give way, no arm meets any part of anyone deeper than it does hanging at rest", () => {
  // Crowds packed close with every arm gesturing at once: pairs of arms that give way can
  // undo each other, so every pair is checked on the angles finally written.
  const rnd = lcg(11);
  for (let t = 0; t < 40; t += 1) {
    const rig = t % 2 ? "r15" : "r6";
    const n = 3 + (t % 3);
    const mots = Array.from({ length: n }, () => ({
      rig, pos: { x: (rnd() - 0.5) * 2.2, y: 0, z: (rnd() - 0.5) * 1.6 }, yaw: (rnd() - 0.5) * 2,
      armLPitch: (rnd() - 0.3) * 4, armRPitch: (rnd() - 0.3) * 4, armLRoll: rnd() * 1.6, armRRoll: rnd() * 1.6,
      elbowLPitch: rnd() * 1.5, elbowRPitch: rnd() * 1.5, headRoll: rnd() - 0.5
    }));
    yieldArms(mots.map((_, i) => ({ castId: `p${i}`, anchor: true })), mots, {});
    const arm = (m, side) => (side > 0 ? armBoxes(m, 1, m.armRPitch, m.armRRoll, m.elbowRPitch) : armBoxes(m, -1, m.armLPitch, m.armLRoll, m.elbowLPitch));
    const noDeeper = (posed, rest, other) => posed.every((p, i) => other.every((o) => boxClearance(p, o) >= Math.min(0, boxClearance(rest[i], o)) - 1e-9));
    for (let i = 0; i < n; i += 1)
      for (let j = 0; j < n; j += 1) {
        if (i === j) continue;
        for (const side of [-1, 1]) {
          const posed = arm(mots[i], side);
          const rest = armBoxes(mots[i], side, 0, 0, 0);
          // Against each body part, and against each part of the other arms (both at rest for the floor).
          for (const o of bodyBoxes(mots[j])) assert.ok(noDeeper(posed, rest, [o]), `crowd ${t}: arm ${i}/${side} into body ${j}`);
          if (j < i) continue;
          for (const s2 of [-1, 1]) {
            const other = arm(mots[j], s2);
            const otherRest = armBoxes(mots[j], s2, 0, 0, 0);
            const ok = posed.every((p, a) => other.every((o, b) => boxClearance(p, o) >= Math.min(0, boxClearance(rest[a], otherRest[b])) - 1e-9));
            assert.ok(ok, `crowd ${t}: arm ${i}/${side} into arm ${j}/${s2}`);
          }
        }
      }
  }
});

test("a crowd costs in proportion to the people within arm's reach of each other", () => {
  // Pairs standing shoulder to shoulder, the pairs well apart: four times the crowd should be
  // about four times the work, not sixteen or sixty-four.
  const crowd = (pairs) => {
    const mots = [];
    for (let k = 0; k < pairs; k += 1)
      for (const dx of [0, 0.9])
        mots.push({ pos: { x: (k % 5) * 3 + dx, y: 0, z: Math.floor(k / 5) * 3 }, yaw: 0, armRPitch: 1.3, armLPitch: -0.8, armRRoll: 0.6, armLRoll: 0.3 });
    return yieldArms(mots.map((_, i) => ({ castId: `p${i}` })), mots, {});
  };
  const small = crowd(5);
  const large = crowd(20);
  // Both the boxes measured and the candidates looked at to find who is within reach.
  for (const work of ["boxTests", "gridLooks"]) {
    assert.ok(small[work] > 0, `${work}: the pairs within reach are found`);
    assert.ok(large[work] <= small[work] * 4.5, `${work}: ${small[work]} for 10 people, ${large[work]} for 40`);
  }
});

test("an arm that only grazes a neighbour still gives way, however little", () => {
  // The neighbour stands where the raised arm's far end meets their torso a tenth of a
  // millimetre deep, so the arm need only come down a hair: that hair is still written.
  const { armBoxes, bodyBoxes, boxClearance } = collisionModel;
  const pitch = 1.0;
  const a = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, armRPitch: pitch };
  const deepest = (m, b) => Math.min(...armBoxes(m, 1, m.armRPitch, 0, 0).flatMap((p) => bodyBoxes(b).map((o) => boxClearance(p, o))));
  const at = (z) => ({ pos: { x: 0.51, y: 0, z }, yaw: 0 });
  let lo = 0.3;
  let hi = 2;
  for (let n = 0; n < 60; n += 1) {
    const mid = (lo + hi) / 2;
    if (deepest(a, at(mid)) < -1e-4) lo = mid;
    else hi = mid;
  }
  const b = at(lo);
  assert.ok(Math.abs(deepest(a, b) + 1e-4) < 1e-7, "the raised arm grazes the neighbour");
  assert.ok(deepest({ ...a, armRPitch: 0 }, b) > 0, "hanging, the arm is clear");
  const mots = [{ ...a }, { ...b }];
  yieldArms([{ castId: "a", anchor: true }, { castId: "b", anchor: true }], mots, {});
  assert.ok(mots[0].armRPitch < pitch, `the arm comes down (pitch ${mots[0].armRPitch})`);
  assert.ok(deepest(mots[0], mots[1]) >= -1e-9, `the arm is clear of the neighbour (${deepest(mots[0], mots[1])})`);
});

test("room is kept for a look at someone: the head can turn toward a neighbour standing higher", () => {
  // b stands on a step, so b's legs are at a's head height; a looks up at b. People are placed
  // before anyone looks, so the place a gets must leave room for the whole turn of a's head.
  const { bodyBoxes, boxClearance } = collisionModel;
  const rnd = lcg(5);
  let looked = 0;
  for (let t = 0; t < 24; t += 1) {
    const bx = 0.25 + rnd() * 0.35;
    const by = 1.25 + rnd() * 0.3;
    const bz = (rnd() - 0.5) * 0.6;
    const spec = {
      slug: "gaze_t",
      cast: CAST.slice(0, 2),
      shots: [{ id: "s", durationSec: 1, camera: { size: "ws" }, actors: [
        { castId: "a", pos: [0, 0, 0], yaw: (rnd() - 0.5) * 1.2, gaze: "b" },
        { castId: "b", pos: [bx, by, bz], anchor: true }
      ] }]
    };
    const { buildShotScene } = buildDeclarativeEpisodeBuilder(spec);
    const [ca, cb] = buildShotScene(0, 0.5, 0.5).scene.actorCfgs;
    if (Math.abs(ca.headYaw) > 0.1 || Math.abs(ca.headPitch) > 0.05) looked += 1;
    const head = bodyBoxes(ca).find((_, i, all) => i === (all.length === 4 ? 1 : 2));
    const deepest = Math.min(...bodyBoxes(cb).map((o) => boxClearance(head, o)));
    assert.ok(deepest >= -1e-9, `case ${t}: a's turned head meets b (${deepest.toFixed(4)})`);
  }
  assert.ok(looked > 12, `a really turns to look (${looked} of 24)`);
});

test("the room kept for a look holds the head at every angle of the turn, not only at its ends", () => {
  // A corner turned through a range runs on a circle, so its highest point can fall inside the
  // range. Copilot's case: leaning forward 0.904, a nod of -0.119 lifts the head top above both
  // ends of the nod range. Random poses then check every turn in range, finely and at random.
  const { bodyBoxes, poseExtent } = collisionModel;
  const turn = { yaw: 0.28, pitch: 0.18 };
  const headOf = (m) => bodyBoxes(m)[String(m.rig) === "r15" ? 2 : 1];
  const corners = (b) => {
    const out = [];
    for (let n = 0; n < 8; n += 1) {
      const s = [n & 1 ? 1 : -1, n & 2 ? 1 : -1, n & 4 ? 1 : -1];
      out.push(["x", "y", "z"].reduce((p, k) => ({ ...p, [k]: b.c[k] + s[0] * b.h[0] * b.u[0][k] + s[1] * b.h[1] * b.u[1][k] + s[2] * b.h[2] * b.u[2][k] }), {}));
    }
    return out;
  };
  const inside = (m, dy, dp, range = turn) => {
    const g = poseExtent(m, range)[String(m.rig) === "r15" ? 2 : 1];
    const yaw = Number(m.yaw) || 0;
    const turned = { ...m, pos: { x: 0, y: 0, z: 0 }, headYaw: (m.headYaw || 0) + dy, headPitch: (m.headPitch || 0) + dp };
    return corners(headOf(turned)).every((w) => {
      const qx = w.x * Math.cos(yaw) - w.z * Math.sin(yaw);
      const qz = w.x * Math.sin(yaw) + w.z * Math.cos(yaw);
      return qx >= g.box[0] - 1e-9 && qx <= g.box[1] + 1e-9 && qz >= g.box[2] - 1e-9 && qz <= g.box[3] + 1e-9 && w.y >= g.y[0] - 1e-9 && w.y <= g.y[1] + 1e-9;
    });
  };
  const lean = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, bodyPitch: 0.9043981634 };
  // (A look that may only nod: the actor set their own head turn.)
  assert.ok(inside(lean, 0, -0.119, { yaw: 0, pitch: 0.18 }), "Copilot's case: the head top at a nod of -0.119 is inside the room kept");
  const rnd = lcg(23);
  for (let t = 0; t < 60; t += 1) {
    const m = {
      rig: t % 2 ? "r15" : "r6", pos: { x: 0, y: 0, z: 0 }, yaw: (rnd() - 0.5) * 3,
      bodyPitch: (rnd() - 0.5) * 2, waistPitch: (rnd() - 0.5) * 1.2, roll: (rnd() - 0.5) * 0.8,
      headRoll: (rnd() - 0.5) * 1.2, headYaw: (rnd() - 0.5) * 1.4, headPitch: (rnd() - 0.5) * 0.8
    };
    for (let i = 0; i <= 12; i += 1) for (let j = 0; j <= 12; j += 1) {
      const dy = turn.yaw * (i / 6 - 1);
      const dp = turn.pitch * (j / 6 - 1);
      assert.ok(inside(m, dy, dp), `pose ${t}: head outside its room at turn ${dy.toFixed(3)}, nod ${dp.toFixed(3)}`);
    }
    for (let k = 0; k < 20; k += 1) {
      const dy = turn.yaw * (2 * rnd() - 1);
      const dp = turn.pitch * (2 * rnd() - 1);
      assert.ok(inside(m, dy, dp), `pose ${t}: head outside its room at turn ${dy.toFixed(4)}, nod ${dp.toFixed(4)}`);
    }
  }
});
