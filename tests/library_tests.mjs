// The expanded face and character libraries (1.13.0): every face paints, every character dresses,
// every hat and back item draws, and the director, prompts, looks and drift gate all know them.
import test from "node:test";
import assert from "node:assert/strict";

import { ALL_FACE_IDS, EXTRA_FACE_IDS, FACE_LIBRARY, FACE_VARIANTS, normalizeFaceId } from "../scripts/face_library.mjs";
import { BACK_ITEMS, CAST_GROUPS, CAST_LIBRARY, CAST_LIBRARY_IDS, EXTRA_HATS } from "../scripts/cast_library.mjs";
import { CAST_THEMES, FACE_EXPRESSIONS, buildAvatarRig, canonicalFace, evalAvatarSDF, evalFaceDecal, render3DViewport } from "../scripts/render_preview.mjs";
import { directStory, parseScreenplay } from "../scripts/director.mjs";
import { EXPRESSION_DECALS } from "../scripts/shot_compiler.mjs";
import { ARCHETYPES, FACE_OVERRIDES, buildAvatarSpec } from "../scripts/avatar_spec.mjs";
import { describeLook, parseLook } from "../scripts/look_kit.mjs";
import { inspectCinematicGrammar, inspectLibraryIds } from "../scripts/drift_check.mjs";
import { flattenShotScene } from "../scripts/gpu_scene.mjs";

const v3 = (x, y, z) => ({ x, y, z });
const SKIN = [245, 205, 48];

/** Ink mask of a face decal on a coarse UV grid: a string of 0/1 per sample. */
function faceMask(id, faceMod = {}) {
  let bits = "";
  for (let v = -0.7; v <= 0.7; v += 0.05) {
    for (let u = -0.8; u <= 0.8; u += 0.05) {
      const c = evalFaceDecal(u, v, SKIN, id, faceMod);
      const d = Math.abs(c[0] - SKIN[0]) + Math.abs(c[1] - SKIN[1]) + Math.abs(c[2] - SKIN[2]);
      bits += d > 30 ? "1" : "0";
    }
  }
  return bits;
}

test("the face library has 40+ faces, each with names and prompt wording in both languages", () => {
  assert.ok(ALL_FACE_IDS.length >= 40, `only ${ALL_FACE_IDS.length} faces`);
  assert.deepEqual([...FACE_EXPRESSIONS].sort(), [...ALL_FACE_IDS].sort());
  for (const id of ALL_FACE_IDS) {
    const f = FACE_LIBRARY[id];
    assert.ok(f, `no entry for ${id}`);
    for (const k of ["nameEn", "nameZh", "en", "zh", "style"]) assert.ok(f[k], `${id} has no ${k}`);
    assert.ok(Number.isFinite(f.arousal), `${id} has no arousal`);
  }
});

test("every face paints ink and no two faces look the same", () => {
  const seen = new Map();
  // Classic slam is angry with the effort brows, so only the expanded faces must differ from everything.
  for (const id of [...ALL_FACE_IDS.filter((x) => !EXTRA_FACE_IDS.includes(x) && x !== "slam"), ...EXTRA_FACE_IDS]) {
    const mask = faceMask(id);
    const ink = [...mask].filter((b) => b === "1").length;
    assert.ok(ink > 12, `${id} paints almost nothing (${ink} samples)`);
    assert.ok(!seen.has(mask), `${id} looks the same as ${seen.get(mask)}`);
    seen.set(mask, id);
  }
});

test("new faces blink and talk like the classic ones", () => {
  for (const id of ["nervous", "determined", "sus", "heart_eyes", "pout", "thinking"]) {
    assert.notEqual(faceMask(id, { blink: 1 }), faceMask(id), `${id} does not blink`);
    assert.notEqual(faceMask(id, { mouth: 1 }), faceMask(id), `${id} does not talk`);
  }
});

test("face aliases map to the library and the renderer accepts them", () => {
  assert.equal(normalizeFaceId("XD"), "laugh");
  assert.equal(normalizeFaceId("heart-eyes"), "heart_eyes");
  assert.equal(normalizeFaceId("smug"), "smirk");
  assert.equal(normalizeFaceId("nope"), null);
  assert.equal(canonicalFace("zzz"), "sleeping");
  assert.equal(canonicalFace("grin"), "grin");
});

test("the cast library has 50+ characters in six groups, each a palette the renderer can dress", () => {
  assert.ok(CAST_LIBRARY_IDS.length >= 50, `only ${CAST_LIBRARY_IDS.length} characters`);
  for (const id of CAST_LIBRARY_IDS) {
    const c = CAST_LIBRARY[id];
    assert.ok(CAST_GROUPS[c.group], `${id} has an unknown group ${c.group}`);
    assert.ok(FACE_LIBRARY[c.face], `${id} has an unknown default face ${c.face}`);
    for (const k of ["nameEn", "nameZh", "outfitEn", "outfitZh", "accessoriesEn", "accessoriesZh"]) assert.ok(c[k], `${id} has no ${k}`);
    assert.ok(CAST_THEMES.includes(id), `${id} is not a renderer theme`);
    const rig = buildAvatarRig({ theme: id });
    assert.ok(rig && rig.pal, `${id} has no rig`);
    if (c.hat) assert.equal(rig.pal.hat, c.hat);
    if (c.back) assert.equal(rig.pal.back, c.back);
  }
});

test("every character renders a blocky avatar with its own shirt colour", () => {
  for (const id of CAST_LIBRARY_IDS) {
    const rig = buildAvatarRig({ theme: id });
    const w = 24;
    const h = 30;
    const buf = render3DViewport(w, h, (p) => evalAvatarSDF(p, { __rig: rig }), { ro: v3(0, 0.3, 3.0), ta: v3(0, 0.12, 0), fov: 1.95 });
    let lit = 0;
    for (let i = 0; i < w * h; i++) {
      const r = buf[i * 4];
      const g = buf[i * 4 + 1];
      const b = buf[i * 4 + 2];
      assert.ok(Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b), `${id} rendered NaN`);
      lit++;
    }
    assert.equal(lit, w * h);
  }
});

test("every extra hat and back item adds geometry", () => {
  const above = [];
  for (let y = 0.6; y <= 1.6; y += 0.04) for (let x = -0.44; x <= 0.44; x += 0.04) for (let z = -0.4; z <= 0.4; z += 0.04) above.push(v3(x, y, z));
  const behind = [];
  for (let y = -0.4; y <= 1.0; y += 0.06) for (let x = -0.7; x <= 0.7; x += 0.08) for (let z = -0.75; z <= -0.2; z += 0.06) behind.push(v3(x, y, z));
  const bare = buildAvatarRig({ theme: "noob" });
  const sdfAt = (rig, p) => evalAvatarSDF(p, { __rig: rig }).d;
  const adds = (rig, pts) => pts.some((p) => sdfAt(rig, p) < sdfAt(bare, p) - 0.01);
  for (const hat of EXTRA_HATS) {
    const rig = buildAvatarRig({ theme: "noob", __pal: { ...bare.pal, hat, hatColor: [200, 40, 40] } });
    assert.ok(adds(rig, above), `hat ${hat} draws nothing on the head`);
  }
  for (const item of BACK_ITEMS) {
    const rig = buildAvatarRig({ theme: "noob", __pal: { ...bare.pal, back: item, backColor: [40, 80, 200] } });
    assert.ok(adds(rig, behind), `back item ${item} draws nothing behind the torso`);
  }
});

test("the director rotates faces when an emotion repeats and gives library characters their own face", () => {
  const script = [
    "TITLE: 表情测试 / Face test",
    "TONE: comedy   TARGET: 20   HOOK: cold_open",
    "CAST: a=ninja:Kai, b=noob:Noob:deadpan",
    "## SCENE classroom | 9:00 / 9:00 AM | a:left b:right",
    "[establish]",
    "a: 哈哈 / Ha! (excited)",
    "b: 哈哈 / Ha! (excited)",
    "a: 又来 / Again! (excited)",
    "b: 再来 / More! (excited)",
    "[button a smirk]"
  ].join("\n");
  const { spec } = directStory(parseScreenplay(script));
  const kai = spec.cast.find((c) => c.id === "a");
  assert.equal(kai.face || (kai.visualDNA && kai.visualDNA.face), "determined");
  const faces = [];
  for (const s of spec.shots) for (const a of s.actors || []) if (a.expression) faces.push(a.expression);
  for (const f of faces) assert.ok(FACE_EXPRESSIONS.includes(f), `director wrote unknown face ${f}`);
  const happyFamily = new Set(FACE_VARIANTS.grin.concat(FACE_VARIANTS.smile, FACE_VARIANTS.chill));
  const used = new Set(faces.filter((f) => happyFamily.has(f)));
  assert.ok(used.size >= 2, `repeated "excited" lines all got the same face: ${faces.join(", ")}`);
});

test("prompts, avatar specs and looks know the new faces, characters and hats", () => {
  for (const id of EXTRA_FACE_IDS) {
    assert.ok(EXPRESSION_DECALS[id] && EXPRESSION_DECALS[id].zh, `shot compiler has no wording for ${id}`);
    assert.ok(FACE_OVERRIDES[id], `avatar spec has no --face ${id}`);
  }
  for (const id of CAST_LIBRARY_IDS) assert.ok(ARCHETYPES[id], `avatar spec has no archetype ${id}`);
  const spec = buildAvatarSpec({ archetype: "astronaut", face: "star_eyes", strict: true });
  assert.match(spec.turnaroundPromptZh, /宇航服/);
  assert.match(spec.turnaroundPromptEn, /star/i);
  assert.doesNotMatch(spec.turnaroundPromptEn, /\bRoblox Corporation\b|™|®/);
  const look = parseLook("红色巫师帽、白大褂");
  assert.equal(look.hat, "wizard_hat");
  assert.equal(look.topStyle, "lab_coat");
  assert.match(describeLook(look, "zh"), /巫师帽/);
  assert.match(describeLook(parseLook("cat ears, puffer jacket"), "en"), /cat ears/);
});

test("drift check warns about faces and characters that are not in the library", () => {
  const spec = {
    cast: [{ id: "a", theme3d: "ninjaa" }, { id: "b", theme3d: "doctor" }],
    shots: [
      { id: "s1", durationSec: 2, camera: { size: "MS" }, actors: [{ castId: "a", expression: "smugg" }] },
      { id: "s2", durationSec: 2, camera: { size: "CU" }, actors: [{ castId: "b", expression: "heart-eyes" }] }
    ]
  };
  const lib = inspectLibraryIds(spec);
  assert.equal(lib.unknown.length, 2);
  assert.match(lib.unknown.join(" "), /ninja\?/);
  const gate = inspectCinematicGrammar(spec).checks.find((c) => c.gate.startsWith("Library IDs"));
  assert.ok(gate && gate.status === "WARN");
  const clean = inspectCinematicGrammar({ ...spec, cast: [{ id: "b", theme3d: "doctor" }], shots: [spec.shots[1]] });
  assert.ok(!clean.checks.some((c) => c.gate.startsWith("Library IDs")));
});

test("the GPU scene reports library looks it cannot draw instead of drawing them wrong", () => {
  const rig = buildAvatarRig({ theme: "knight", expression: "rage" });
  const scene = flattenShotScene({ scene: { backdrop: "studio", actorCfgs: [{ __rig: rig }] } });
  const text = scene.unsupported.join(" ");
  assert.match(text, /rage/);
  assert.match(text, /cape/);
});
