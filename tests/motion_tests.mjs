// Bounce motion and the opening-motion note (1.11.0).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { BOUNCE_CHANNELS, BOUNCE_DEFAULTS, SPRING_CLASSES, TRACK_HZ, bounceCurve, buildBounceTrack, findPoses, overshootShare, poseTarget, springFollow } from "../scripts/spring_motion.mjs";
import { DEFAULT_MOTION, MOTION_STYLES, measureOpeningMotion, resolveMotionStyle, sampleActorMotion } from "../scripts/render_preview.mjs";
import { ARC_LIMITS, analyzeStoryArc } from "../scripts/story_arc.mjs";
import { directStory, parseScreenplay, readStoryArc } from "../scripts/director.mjs";
import { inspectStoryArc } from "../scripts/drift_check.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), "utf8").replace(/^﻿/, ""));

const curve = (seconds, fn) => Float64Array.from({ length: Math.round(seconds * TRACK_HZ) + 1 }, (_, i) => fn(i / TRACK_HZ));
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const check = (arc, name) => arc.checks.find((c) => c.name.startsWith(name));

test("poses: the turning points of a curve, ignoring swings under the prominence", () => {
  const wave = curve(1, (t) => Math.sin(Math.PI * 2 * t));
  const poses = findPoses(wave, 0.2);
  assert.deepEqual(poses.map((p) => Math.round(p.v) + 0), [0, 1, -1, 0], "start, crest, trough, end");
  assert.ok(Math.abs(poses[1].i / TRACK_HZ - 0.25) < 0.02 && Math.abs(poses[2].i / TRACK_HZ - 0.75) < 0.02, "at the crest and the trough");

  const flat = findPoses(curve(1, () => 0.4), 0.1);
  assert.equal(flat.length, 2);
  assert.ok(flat[1].tail, "a curve that never moves is one held pose");

  const ripple = findPoses(curve(2, (t) => 0.03 * Math.sin(Math.PI * 8 * t)), 0.1);
  assert.equal(ripple.filter((p) => !p.tail).length, 1, "breathing is not a pose change");

  const rise = findPoses(curve(2, (t) => smooth(0.5, 1.2, t)), 0.1);
  assert.deepEqual(rise.map((p) => Math.round(p.v)), [0, 1, 1], "a move that arrives and stays: its pose, then a hold");
  assert.deepEqual(findPoses([], 0.1), []);
  assert.equal(findPoses([3], 0.1).length, 1);
});

test("pose target: holds, then a short travel centred where the original move is half way", () => {
  const raw = curve(2, (t) => smooth(0.5, 1.3, t));
  const target = poseTarget(raw, findPoses(raw, 0.1), { hold: 0 });
  const at = (t) => target[Math.round(t * TRACK_HZ)];
  assert.equal(at(0.7), 0, "still holding the first pose while the original is already easing");
  assert.equal(at(1.1), 1, "already on the next pose while the original is still easing");
  assert.ok(Math.abs(at(0.9) - 0.5) < 0.15, "half way at the same moment as the original");
  const travel = target.filter((v) => v > 0.001 && v < 0.999).length / TRACK_HZ;
  assert.ok(travel >= BOUNCE_DEFAULTS.minTravel - 0.02 && travel <= BOUNCE_DEFAULTS.maxTravel, `travel ${travel}s is short`);

  const kept = poseTarget(raw, findPoses(raw, 0.1), { hold: 0.2 });
  assert.ok(kept[Math.round(0.7 * TRACK_HZ)] > 0 && kept[Math.round(0.7 * TRACK_HZ)] < 0.1, "a share of the original stays under the hold");
});

test("spring: a fast move flies past its pose, swings back once and is still", () => {
  const step = curve(1.2, (t) => (t < 0.2 ? 0 : 1));
  const out = springFollow(step, "std");
  const peak = Math.max(...out);
  assert.ok(peak > 1.1 && peak < 1.35, `overshoot ${peak}`);
  const peakAt = out.indexOf(peak) / TRACK_HZ - 0.2;
  assert.ok(peakAt > 0.04 && peakAt < 0.14, `peak ${peakAt}s after the move`);
  assert.ok(out.slice(Math.round(0.6 * TRACK_HZ)).every((v) => Math.abs(v - 1) < 0.01), "still 0.4 s later");
  assert.equal(out[0], 0, "starts at rest on the first sample");
  assert.ok(Math.max(...springFollow(step, "light")) < peak, "the light class overshoots less");
  assert.ok(Math.max(...springFollow(step, { hz: 6, zeta: 1 })) < 1.01, "critical damping does not overshoot");
  for (const [name, s] of Object.entries(SPRING_CLASSES)) assert.ok(s.hz > 0 && s.zeta > 0, name);
});

test("bounce curve: quick gestures snap and overshoot, slow moves stay slow, stillness is untouched", () => {
  const arms = BOUNCE_CHANNELS.armRPitch;
  const gesture = curve(2, (t) => 1.6 * smooth(0.5, 0.85, t) * (1 - smooth(1.2, 1.6, t)));
  const snapped = bounceCurve(gesture, arms);
  assert.ok(overshootShare(gesture, snapped) > 0.04, `a quick gesture overshoots (${overshootShare(gesture, snapped)})`);
  const speed = (arr) => Math.max(...Array.from(arr.slice(1), (v, i) => Math.abs(v - arr[i]))) * TRACK_HZ;
  assert.ok(speed(snapped) > speed(gesture) * 1.8, "and travels much faster than the eased original");
  const holdSpan = (arr) => arr.filter((v) => v > 1.6 * 0.93).length / TRACK_HZ;
  assert.ok(holdSpan(snapped) > holdSpan(gesture), "then holds the pose longer");
  assert.ok(Math.abs(snapped[snapped.length - 1] - gesture[gesture.length - 1]) < 0.02, "and ends where the original ends");

  const sway = curve(4, (t) => 0.5 * smooth(0.5, 3.5, t));
  assert.ok(overshootShare(sway, bounceCurve(sway, arms)) < 0.03, "a slow move does not ring");
  assert.ok(speed(bounceCurve(sway, arms)) < speed(gesture), "and does not become a snap");

  const still = curve(2, (t) => 0.3 + 0.02 * Math.sin(Math.PI * 2 * t));
  assert.deepEqual(Array.from(bounceCurve(still, arms)), Array.from(still), "a channel that only breathes is returned as it was");
});

test("bounce track: sampled once, read with each part's lag, the same every time", () => {
  const sample = (t) => ({ armRPitch: 1.5 * smooth(0.4, 0.7, t), headYaw: 0.4 * smooth(0.4, 0.7, t), roll: 0.01 });
  const a = buildBounceTrack(sample, 2);
  const b = buildBounceTrack(sample, 2);
  for (const t of [0, 0.31, 0.55, 0.8, 1.99, 2, 5, -1]) assert.deepEqual(a.at(t), b.at(t));
  assert.equal(a.channels.length, Object.keys(BOUNCE_CHANNELS).length);
  assert.equal(a.at(0).armRPitch, 0);
  assert.ok(Math.abs(a.at(2).armRPitch - 1.5) < 0.01);
  assert.equal(a.at(1).roll, 0.01, "a constant channel stays constant");
  const reach = (k, share) => {
    for (let t = 0; t <= 2; t += 1 / 240) if (a.at(t)[k] >= share) return t;
    return Infinity;
  };
  assert.ok(reach("armRPitch", 0.75) > reach("headYaw", 0.2), "the right arm trails the head");
  const half = buildBounceTrack(sample, 2, { amount: 0 });
  assert.ok(Math.abs(half.at(0.55).armRPitch - 1.5 * smooth(0.4, 0.7, 0.55 - BOUNCE_CHANNELS.armRPitch.lag)) < 0.02, "amount 0 is the original curve");
  assert.equal(Object.keys(BOUNCE_CHANNELS).includes("y"), false, "height is left alone: a hop is an arc, not a pose");
});

const cast = [{ id: "a", name: "Ann" }, { id: "b", name: "Bo" }];
const mk = (shots, extra = {}) => ({ slug: "t", cast, backdrop: "studio", shots: shots.map((s, i) => ({ id: `shot_${String(i + 1).padStart(2, "0")}`, beat: "line", durationSec: 3, ...s })), ...extra });
const talkShot = (extra = {}) => ({
  actors: [{ castId: "a", pos: [-0.5, 0, 0], yaw: 0.3, pose: "idle", expression: "grin" }, { castId: "b", pos: [0.5, 0, 0], yaw: -0.3, pose: "idle", expression: "smile" }],
  dialogue: [{ speaker: "a", textEn: "You will not believe what just happened to me today!", emotion: "excited" }],
  ...extra
});

test("motion style: smooth by default, bounce on request, per actor and per pose", () => {
  assert.equal(DEFAULT_MOTION, "smooth");
  assert.deepEqual(MOTION_STYLES, ["smooth", "bounce"]);
  assert.equal(resolveMotionStyle({}), "smooth");
  assert.equal(resolveMotionStyle({ motion: "Bounce" }), "bounce");
  assert.equal(resolveMotionStyle({ motion: "bounce" }, "smooth"), "smooth", "the command line wins");
  assert.equal(resolveMotionStyle({ motion: "wobbly" }), "smooth", "an unknown style falls back");

  const spec = mk([talkShot()]);
  const times = Array.from({ length: 72 }, (_, i) => (i + 0.5) / 24);
  const arm = (s, idx, opts) => times.map((t) => sampleActorMotion(s, 0, idx, t, opts).armRPitch);
  const bounce = arm(spec, 0, { motion: "bounce" });
  const plain = arm(spec, 0);
  assert.deepEqual(arm(spec, 0, { motion: "smooth" }), plain, "without a motion style the eased motion is drawn");
  assert.notDeepEqual(bounce, plain, "the speaker's gestures are restyled");
  const jump = (arr) => Math.max(...arr.slice(1).map((v, i) => Math.abs(v - arr[i])));
  assert.ok(jump(bounce) > jump(plain) * 1.3, "with faster travel between poses");
  assert.deepEqual(arm({ ...spec, motion: "bounce" }, 0), bounce, "spec.motion: bounce turns it on, with the same frames every time");

  const optOut = mk([talkShot()], { motion: "bounce" });
  optOut.shots[0].actors[0].motion = "smooth";
  assert.deepEqual(arm(optOut, 0), plain, "one actor can keep the eased motion");

  const mouth = (opts) => times.map((t) => sampleActorMotion(spec, 0, 0, t, opts).mouth);
  assert.deepEqual(mouth({ motion: "bounce" }), mouth({ motion: "smooth" }), "lip flap keeps its timing");
  const pos = (opts) => times.map((t) => sampleActorMotion(spec, 0, 0, t, opts).pos);
  assert.deepEqual(pos({ motion: "bounce" }), pos({ motion: "smooth" }), "marks and hops are not moved");

  const fall = mk([talkShot({ dialogue: [] })]);
  fall.shots[0].actors[0].pose = "faceplant";
  const pitch = (opts) => times.map((t) => sampleActorMotion(fall, 0, 0, t, opts).bodyPitch);
  assert.deepEqual(pitch({ motion: "bounce" }), pitch({ motion: "smooth" }), "a fall stops dead: no spring");

  const walk = mk([talkShot({ dialogue: [] })]);
  Object.assign(walk.shots[0].actors[0], { pose: "walk", fromPos: [-1.5, 0, 0], toPos: [0.5, 0, 0] });
  const legs = (opts) => times.map((t) => sampleActorMotion(walk, 0, 0, t, opts).legLPitch);
  assert.deepEqual(legs({ motion: "bounce" }), legs({ motion: "smooth" }), "a walk cycle keeps its swing");
  const head = (opts) => times.map((t) => sampleActorMotion(walk, 0, 1, t, opts).headYaw);
  assert.equal(head({ motion: "bounce" }).length, times.length);
  assert.equal(sampleActorMotion(spec, 0, 9, 0), null);
});

test("opening motion: measured from the poses of the first second", () => {
  const still = measureOpeningMotion(mk([talkShot({ dialogue: [] })]));
  assert.ok(still.travel < ARC_LIMITS.openingTravel && still.limb < ARC_LIMITS.openingLimb, JSON.stringify(still));
  assert.equal(still.cameraMove, null);
  assert.equal(still.cuts, 0);

  const run = mk([talkShot({ dialogue: [] })]);
  Object.assign(run.shots[0].actors[0], { pose: "run", fromPos: [-2.4, 0, 0], toPos: [1.2, 0, 0] });
  const moving = measureOpeningMotion(run);
  assert.ok(moving.travel >= ARC_LIMITS.openingTravel, `a run covers ground (${moving.travel})`);
  assert.equal(moving.mover, "a");

  const fall = mk([talkShot({ dialogue: [], durationSec: 2 })]);
  fall.shots[0].actors[1].pose = "faceplant";
  const falling = measureOpeningMotion(fall);
  assert.ok(falling.limb >= ARC_LIMITS.openingLimb, `a fall swings the body (${falling.limb})`);
  assert.equal(falling.mover, "b");

  const cam = measureOpeningMotion(mk([talkShot({ dialogue: [], camera: { size: "ms", subject: "a", move: "whip_in" } })]));
  assert.equal(cam.cameraMove, "whip_in");
  const lateShake = measureOpeningMotion(mk([talkShot({ dialogue: [], camera: { size: "ms", subject: "a", move: "static", shake: 0.5, shakeAt: 0.8 } })]));
  assert.equal(lateShake.cameraMove, null, "a shake after the first second is not the opening");

  const quick = measureOpeningMotion(mk([talkShot({ dialogue: [], durationSec: 0.6 }), talkShot({ dialogue: [] })]));
  assert.equal(quick.cuts, 1);
  assert.equal(quick.shots, 2);
  assert.equal(measureOpeningMotion({}).shots, 0);
  assert.equal(measureOpeningMotion(mk([talkShot()]), { seconds: 2 }).seconds, 2);
});

test("story arc: the opening-motion note is advice, and only when the first second was measured", () => {
  const spec = mk([{ beat: "establish" }, ...Array.from({ length: 6 }, () => talkShot())]);
  assert.equal(check(analyzeStoryArc(spec), "Opening motion"), undefined, "not judged without a measurement");

  const stillArc = analyzeStoryArc(spec, { opening: { seconds: 1, travel: 0.02, limb: 0.1, mover: "a", cameraMove: null, cuts: 0 } });
  const note = check(stillArc, "Opening motion");
  assert.equal(note.status, "INFO");
  assert.match(note.en, /still picture/);
  assert.match(note.zh, /静止/);
  assert.deepEqual(note.shots, ["shot_01"]);
  assert.equal(stillArc.opening.travel, 0.02);

  const slowPush = analyzeStoryArc(spec, { opening: { travel: 0, limb: 0.1, cameraMove: "push_in", cuts: 0 } });
  assert.equal(check(slowPush, "Opening motion").status, "INFO", "a slow push on a still performer is not motion");

  for (const opening of [
    { travel: 0.9, limb: 0.1, mover: "a", cameraMove: null, cuts: 0 },
    { travel: 0, limb: 1.2, mover: "b", cameraMove: null, cuts: 0 },
    { travel: 0, limb: 0, cameraMove: "whip_in", cuts: 0 },
    { travel: 0, limb: 0, cameraMove: null, cuts: 2 }
  ]) {
    const ok = check(analyzeStoryArc(spec, { opening }), "Opening motion");
    assert.equal(ok.status, "PASS", JSON.stringify(opening));
    assert.ok(ok.en.length > 20 && ok.zh.length > 6);
  }
  assert.match(check(analyzeStoryArc(spec, { opening: { travel: 0.9, limb: 0, mover: "a", cuts: 0 } }), "Opening motion").en, /Ann covers 0\.9 body heights/);
  assert.match(check(analyzeStoryArc(spec, { opening: { travel: 0, limb: 0, cuts: 1 } }), "Opening motion").en, /1 cut\./);

  const noBeats = analyzeStoryArc({ shots: [{ durationSec: 3 }] }, { opening: { travel: 0, limb: 0, cuts: 0 } });
  assert.equal(noBeats.applicable, false);
  assert.equal(noBeats.checks.length, 0);
});

test("director and audit: the first second is measured for every directed script", () => {
  const subway = readJson("examples", "director-subway-seat-war", "episode.json");
  const arc = readStoryArc(subway);
  assert.equal(check(arc, "Opening motion").status, "PASS", "the subway film opens on a fall");
  const cake = readStoryArc(readJson("examples", "director-last-cake", "episode.json"));
  assert.equal(check(cake, "Opening motion").status, "INFO", "the cake film opens on a stare");

  const before = JSON.stringify(subway);
  const gate = inspectStoryArc(subway);
  assert.equal(JSON.stringify(subway), before, "measuring does not change the spec");
  assert.ok(gate.checks.some((c) => c.gate.startsWith("Opening motion")));
  assert.equal(typeof gate.metrics.openingLimb, "number");
  assert.equal(typeof gate.metrics.openingTravel, "number");
  assert.ok(gate.checks.every((c) => c.status === "PASS" || c.status === "INFO"), "advice only");

  const script = fs.readFileSync(path.join(ROOT, "examples", "director-subway-seat-war", "script.txt"), "utf8");
  const out = directStory(parseScreenplay(script));
  assert.ok(out.arc.opening && typeof out.arc.opening.limb === "number");
  assert.match(out.notes, /开头动不动|Opening motion/);
  assert.equal(out.spec.motion, undefined, "the director does not write a motion style: bounce is the writer's choice");
});
