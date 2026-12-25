import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildAvatarSpec, buildCastSpec, formatAvatarSpecMarkdown, normalizeLang } from "../scripts/avatar_spec.mjs";
import { compileStoryboard, formatStoryboardMarkdown } from "../scripts/shot_compiler.mjs";
import { inspectPrompt, inspectPackageFile, formatDriftCheckMarkdown } from "../scripts/drift_check.mjs";
import { ENGINES, engineTag, legacyKeywords, lookupEngine, onePassPrompt, resolveEngine, unmarkedLegacyMentions } from "../scripts/engines.mjs";
import { cjkProse } from "../scripts/readme_language.mjs";
import { computeEpisodeTimingPlan, buildEpisodeWavBuffer, detectBlenderExecutable } from "../scripts/render_preview.mjs";
import { compileStudioLuau } from "../scripts/export_roblox_studio.mjs";
import { auditLocalDiscovery } from "../scripts/discovery_audit.mjs";
import { normalizeRelativePath } from "../scripts/sync_skill_bundle.mjs";
import { parseScreenplay, directStory } from "../scripts/director.mjs";
import { solveCinematicCamera, projectPoint, SHOT_SIZES } from "../scripts/cinema_rig.mjs";
import { wrapText, buildEditTimeline, buildAssSubtitles, resolveQualityProfile, readingSeconds, normalizeRenderStyle, applyRenderStyle, createFrameSource, deliveryFilterGraph } from "../scripts/edit_pipeline.mjs";
import { planEngineClips } from "../scripts/shot_compiler.mjs";
import { planAssembly, buildAssemblyCommand } from "../scripts/assemble_clips.mjs";
import { inspectCinematicGrammar } from "../scripts/drift_check.mjs";
import {
  parseColor,
  compileAsset,
  evalAsset,
  placeInstance,
  compileAttachment,
  normalizePalette,
  describeAsset,
  describeOutfit,
  describeSet,
  colorName,
  floorStyleName
} from "../scripts/scene_kit.mjs";
import { parsePartSpec, parseSetSpec, parsePlacement } from "../scripts/director.mjs";
import { buildDeclarativeEpisodeBuilder, render3DViewport, buildAvatarRig, evalAvatarSDF, AVATAR_HEAD_Y } from "../scripts/render_preview.mjs";
import { GESTURES, speakingWindows } from "../scripts/acting.mjs";
import { flattenShotScene, evalFlatDistance } from "../scripts/gpu_scene.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("avatar_spec locks canonical 2x2x1/1x2x1 stud geometry, solid block hands, and 2D decal face", () => {
  const spec = buildAvatarSpec({
    archetype: "chibi-plush",
    rig: "chibi-blocky",
    material: "glossy-vinyl",
    name: "Momo"
  });
  assert.equal(spec.name, "Momo");
  assert.equal(spec.rig, "chibi-blocky");
  assert.equal(spec.material, "glossy-vinyl");
  assert.match(spec.turnaroundPromptEn, /2x2x1 rectangular torso/);
  assert.match(spec.turnaroundPromptEn, /solid beveled rectangular block hands/);
  assert.match(spec.turnaroundPromptEn, /flat 2D screen-printed Roblox decal face/);
  assert.match(spec.negativePromptEn, /Lego C-shaped claw hands/);
  assert.match(spec.negativePromptEn, /Minecraft sharp voxel/);
});

test("shot_compiler generates 4 shots for 15s and 8 shots for 30s with engine tags", () => {
  const klingPlan = compileStoryboard({
    template: "daily-meltdown",
    duration: 15,
    engine: "kling",
    rig: "chibi-blocky"
  });
  assert.equal(klingPlan.shotCount, 4);
  assert.equal(klingPlan.shots[0].timeWindow, "0.0s–3.8s");
  assert.match(klingPlan.shots[0].i2vPromptZh, /可灵I2V/);

  const hailuoPlan = compileStoryboard({
    template: "obby-storytime",
    duration: 30,
    engine: "hailuo",
    rig: "r6"
  });
  assert.equal(hailuoPlan.shotCount, 8);
  assert.equal(new Set(hailuoPlan.shots.map((s) => s.actionEn)).size, 8);
  assert.equal(hailuoPlan.shots[0].exactTimeWindow, "0.00s–3.75s");
  assert.match(hailuoPlan.shots[0].i2vPromptEn, /^\[Push in, Tilt up\]/);

  const customPlan = compileStoryboard({
    spec: path.join(ROOT, "templates", "custom_story_spec.json"),
    engine: "local3d"
  });
  assert.equal(customPlan.shotCount, 4);
  assert.equal(customPlan.cast.length, 2);
  assert.match(customPlan.shots[3].actionEn, /plastic keychain/);
});

test("drift_check catches Chinese finger/overload bugs, R15 contradictions, trademarks, and organic pets without false positives", () => {
  // 1. Chinese five-finger + overload must FAIL (fixes JS ASCII \b bug)
  const zhBad = inspectPrompt({
    prompt: "早高峰地铁里，用五根手指紧紧抓住水壶的通勤小人跑向座位，然后跳起，接着坐下，再挥手。",
    engine: "kling",
    mode: "i2v"
  });
  assert.equal(zhBad.overallStatus, "FAIL");
  assert.equal(zhBad.checks[0].status, "FAIL");
  assert.equal(zhBad.checks[3].status, "FAIL");

  // 2. Contradictory R15 soft-body noodle arm must FAIL
  const r15Bad = inspectPrompt({
    prompt:
      "Roblox R15 avatar with 1:1 barrel head, flat 2D decal face, fingerless solid 1x2x1 block hands, smooth studless SmoothPlastic floor softly bends and twists its noodle-like arm.",
    engine: "hailuo",
    mode: "i2v"
  });
  assert.equal(r15Bad.overallStatus, "FAIL");

  // 3. Official trademark leak or organic scaly dragon must FAIL
  const tmPetBad = inspectPrompt({
    prompt:
      "SmoothPlastic R6 avatar with 1:1 cylindrical head, flat 2D decal face, rigid Motor6D hinges, fingerless solid 1x2x1 block hands stands beside a realistic scaly dragon with sharp claws under an official Roblox tilted-square R logo.",
    engine: "seedance",
    mode: "i2v"
  });
  assert.equal(tmPetBad.overallStatus, "FAIL");
  assert.equal(tmPetBad.checks.find((c) => c.gate.startsWith("Trademark")).status, "FAIL");
  assert.equal(tmPetBad.checks.find((c) => c.gate.startsWith("Pet & Prop")).status, "FAIL");

  // 4. "medium close-up", "pull-back", "cat-ear headphones", "open jacket", "open gasp mouth", "sweat drop", "right next to", and "zero fingers" must NOT false-positive
  const cleanCloseUp = inspectPrompt({
    prompt:
      "Medium-close pull-back right next to the counter: an authentic Roblox R15 figure in an open jacket and cat-ear headphones with a smooth studless cylindrical head, flat 2D screen-printed face decal with open gasp mouth and sweat drop, 2x2x1 SmoothPlastic torso, and solid 1x2x1 block hands (zero fingers, clawless) pivots its rigid mechanical elbow hinge to wave.",
    engine: "local3d",
    mode: "local3d"
  });
  assert.equal(cleanCloseUp.overallStatus, "PASS");

  // 5. Companion pet + multi-character cast spec + theme3d->archetype sync
  const petAvatar = buildAvatarSpec({ archetype: "chibi-plush", companion: "neon-dragon", noAccessories: true });
  assert.equal(petAvatar.companion.id, "neon-dragon");
  assert.match(petAvatar.locks.accessoriesEn, /^none/);
  const castSheet = buildCastSpec("classic-noob:Noob:r6,zombie-r6:Zombie:r6");
  assert.equal(castSheet.castCount, 2);

  const zombieSpecPlan = compileStoryboard({
    specObject: {
      titleEn: "Zombie Cart Test",
      durationSeconds: 15,
      constraints: { noCheckpoints: true },
      cast: [
        { id: "builder", theme3d: "builderman", name: "Builder" },
        { id: "zed", theme3d: "zombie", name: "Zed" }
      ],
      shots: [{ durationSec: 3.5, actionEn: "pushes the cart forward", faceEn: "open gasp mouth decal", cameraEn: "Medium-close tracking" }]
    },
    engine: "local3d"
  });
  assert.equal(zombieSpecPlan.cast[0].archetype, "builderman");
  assert.equal(zombieSpecPlan.cast[1].archetype, "zombie-r6");

  // 6. Batch package audit on custom_story_spec.json + exact per-shot video/WAV timing plan
  const packAudit = inspectPackageFile(path.join(ROOT, "templates", "custom_story_spec.json"), { engine: "local3d" });
  assert.equal(packAudit.uniqueActionCount, 4);
  assert.equal(packAudit.overallStatus, "PASS");

  const timing15 = computeEpisodeTimingPlan({
    durationSeconds: 15,
    shots: [{ durationSec: 3.5 }, { durationSec: 4.0 }, { durationSec: 4.0 }, { durationSec: 3.5 }]
  });
  assert.equal(timing15.totalDurationSec, 15);
  assert.ok(Math.abs(timing15.totalFrames / timing15.inFps - 15) < 0.02);
  const wav15 = buildEpisodeWavBuffer([{}, {}, {}, {}], timing15.shotDurations);
  assert.equal(wav15.length, 44 + Math.floor(22050 * 15) * 2);

  const timing30 = computeEpisodeTimingPlan({
    durationSeconds: 30,
    shots: Array.from({ length: 8 }, () => ({ durationSec: 3.75 }))
  });
  assert.equal(timing30.totalDurationSec, 30);
  assert.ok(Math.abs(timing30.totalFrames / timing30.inFps - 30) < 0.05);
});

test("drift_check flags human fingers and multi-verb overload as FAIL, and passes locked prompts", () => {
  const badReport = inspectPrompt({
    prompt: "A cute Roblox girl walks into the room then sits down and drinks coffee with five fingers",
    engine: "kling",
    mode: "t2v"
  });
  assert.equal(badReport.overallStatus, "FAIL");
  const handGate = badReport.checks.find((c) => c.gate.startsWith("Hand Geometry"));
  const budgetGate = badReport.checks.find((c) => c.gate.startsWith("Single-Action"));
  assert.equal(handGate.status, "FAIL");
  assert.equal(budgetGate.status, "FAIL");

  const goodReport = inspectPrompt({
    prompt:
      "An authentic Roblox chibi-blocky figure with a smooth studless cylindrical head, flat 2D screen-printed face decal, fingerless and clawless solid 1x2x1 beveled rectangular block hands, and 2x2x1 torso pivots its rigid shoulder hinge to wave.",
    engine: "kling",
    mode: "i2v"
  });
  assert.equal(goodReport.overallStatus, "PASS");
});

test("CLI formatters support 10 languages plus zh-en backward compatibility", () => {
  const spec = buildAvatarSpec({ archetype: "chibi-plush", name: "Momo" });
  const plan = compileStoryboard({ template: "daily-meltdown", duration: 15, engine: "kling" });
  const report = inspectPrompt({ prompt: "Roblox R6 character waves", engine: "kling", mode: "i2v" });

  for (const code of ["en", "zh", "zh-tw", "ja", "ko", "es", "fr", "de", "pt", "ru", "zh-en"]) {
    assert.equal(normalizeLang(code), code);
    assert.match(formatAvatarSpecMarkdown(spec, code), new RegExp(`lang: ${code}`));
    assert.match(formatStoryboardMarkdown(plan, code), new RegExp(`lang: ${code}`));
    assert.match(formatDriftCheckMarkdown(report, code), new RegExp(`lang: ${code}`));
  }
});

test("discovery audit checks the skill path and the install commands in the README", () => {
  const report = auditLocalDiscovery(ROOT);
  assert.equal(report.expectedSkill, "roblox-style-video");
  assert.equal(report.checks.filter((check) => check.id.startsWith("install:")).length, 2);
  assert.equal(report.passed, true, JSON.stringify(report.checks.filter((check) => !check.passed)));
  assert.equal(normalizeRelativePath("agents\\openai.yaml"), "agents/openai.yaml");
});

test("render_preview produces a valid PNG from the documented custom episode spec without ffmpeg", { timeout: 60_000 }, () => {
  const rawDir = fs.mkdtempSync(path.join(os.tmpdir(), "roblox-style-video-render-"));
  try {
    execFileSync(
      process.execPath,
      [
        path.join(ROOT, "scripts", "render_preview.mjs"),
        "--spec",
        path.join(ROOT, "templates", "custom_story_spec.json"),
        "--raw-dir",
        rawDir,
        "--shard",
        "0/1000",
        "--force"
      ],
      { cwd: ROOT, encoding: "utf8", timeout: 55_000 }
    );

    const png = fs.readFileSync(path.join(rawDir, "turn_front.png"));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.ok(png.length > 1_000);
  } finally {
    fs.rmSync(rawDir, { recursive: true, force: true });
  }
});

test("render_preview --spec --shots-only stops after the keyframes on the default renderer", { timeout: 90_000 }, () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "roblox-style-video-shots-only-"));
  const specPath = path.join(ROOT, "templates", "custom_story_spec.json");
  const shotCount = JSON.parse(fs.readFileSync(specPath, "utf8")).shots.length;
  try {
    // Two workers, so the flag has to reach the spawned shard processes.
    execFileSync(
      process.execPath,
      [path.join(ROOT, "scripts", "render_preview.mjs"), "--spec", specPath, "--out-dir", outDir, "--shots-only", "--workers", "2", "--no-gif", "--no-publish-kit", "--no-boards"],
      { cwd: ROOT, encoding: "utf8", timeout: 85_000 }
    );
    for (let i = 1; i <= shotCount; i++) {
      const png = fs.readFileSync(path.join(outDir, `shot_${String(i).padStart(2, "0")}.png`));
      assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    }
    const outFiles = fs.readdirSync(outDir);
    assert.ok(!outFiles.some((f) => f.endsWith(".mp4")), "no MP4 is encoded");
    assert.ok(!outFiles.includes("edit_decision_list.json"), "no edit list is written");
    const rawFiles = fs.readdirSync(path.join(outDir, ".render_tmp"));
    assert.ok(!rawFiles.some((f) => /_s\d{3}_p\d{4}\.png$/.test(f)), "no animation plates are rendered");
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test("v1.7.0 two-layer Character DNA, acting-priority compiler, and Gates 9-10 separate Geometry from Acting", () => {
  const moSpec = buildAvatarSpec({
    archetype: "chibi-plush",
    name: "Mo",
    temperament: "guilty-comic",
    signatureGaze: "side-eye-before-acting"
  });
  assert.equal(moSpec.visualDNA.archetype, "chibi-plush");
  assert.equal(moSpec.performanceDNA.defaultTemperament, "guilty-comic");
  assert.equal(moSpec.performanceDNA.signatureGaze, "side-eye-before-acting");

  const castSheet = buildCastSpec("chibi-plush:Mo:chibi-blocky:sleepy,classic-noob:Noob:r6:deadpan");
  assert.match(castSheet.actingSheetPromptEn, /Cast Acting Reference Sheet/);
  assert.match(castSheet.actingSheetPromptEn, /Instant acting beat:/);

  const actingPlan = compileStoryboard({
    spec: path.join(ROOT, "templates", "custom_story_spec.json"),
    engine: "kling"
  });
  const shot1Prompt = actingPlan.shots[0].i2vPromptEn;
  const idxIntent = shot1Prompt.indexOf("Spotted the last empty teal seat");
  const idxGaze = shot1Prompt.indexOf("Gaze locked on empty seat");
  const idxInter = shot1Prompt.indexOf("The right block hand points at the empty seat");
  const idxAction = shot1Prompt.indexOf("Single action:");
  const idxGeoTail = shot1Prompt.indexOf("Roblox-style blocky figure:");
  assert.ok(idxIntent >= 0 && idxGaze > idxIntent && idxInter > idxGaze && idxAction > idxInter && idxGeoTail > idxAction);

  const staticRole = inspectPrompt({
    prompt:
      "An authentic Roblox R6 SmoothPlastic figure with a smooth studless 1:1 cylindrical head, flat 2D screen-printed face decal, rigid Motor6D hinges, and fingerless clawless solid 1x2x1 rectangular block hands standing still with two potion bottles.",
    engine: "local3d",
    mode: "local3d"
  });
  assert.equal(staticRole.geometryStatus, "PASS");
  assert.equal(staticRole.actingStatus, "WARN");

  const baselineAudit = inspectPackageFile(path.join(ROOT, "examples", "subway-acting-versus-baseline", "baseline_spec.json"), {
    engine: "local3d"
  });
  assert.equal(baselineAudit.geometryStatus, "PASS");
  assert.equal(baselineAudit.actingStatus, "WARN");

  const actingRichAssets = path.join(ROOT, "examples", "subway-acting-versus-baseline", "assets", "acting_rich");
  const actingAudit = inspectPackageFile(path.join(ROOT, "examples", "subway-acting-versus-baseline", "acting_rich_spec.json"), {
    engine: "local3d",
    assetsDir: actingRichAssets
  });
  assert.equal(actingAudit.geometryStatus, "PASS");
  assert.equal(actingAudit.actingStatus, "PASS");
  assert.equal(actingAudit.overallStatus, "PASS");
  assert.ok(actingAudit.avatarCropStats.length >= 2);
  assert.ok(actingAudit.avatarCropStats[0].stdDev > 14);

  const badInter = inspectPrompt({
    prompt: "Roblox R6 SmoothPlastic 1:1 barrel head flat 2D face decal fingerless clawless 1x2x1 block hands rigid Motor6D waves.",
    engine: "local3d",
    mode: "local3d",
    shotSpec: {
      beatIntent: "Wave",
      audienceRead: "Greeting",
      performance: { gazeTarget: "nonexistent_prop", reactionCause: "friend arrived" },
      interaction: { hand: "right", propId: "nonexistent_prop", intent: "juggle", visibility: "camera-facing" }
    },
    knownTargetMap: new Map([["camera", [0, 0, 3]]])
  });
  assert.equal(badInter.geometryStatus, "PASS");
  assert.equal(badInter.actingStatus, "FAIL");
});

test("authentic Roblox face presets, likeness drift gates, and Studio Luau exporter work end-to-end", () => {
  const manSpec = buildAvatarSpec({ archetype: "classic-noob", face: "man_face", name: "Johnny" });
  assert.match(manSpec.locks.headAndFaceEn, /Man Face/);
  assert.match(manSpec.locks.headAndFaceEn, /trapezoid/i);
  assert.match(manSpec.negativePromptEn, /blobby round sausage capsule hair/);
  assert.match(manSpec.negativePromptEn, /anime sparkle dots/);

  const chillSpec = buildAvatarSpec({ archetype: "classic-noob", face: "chill" });
  assert.match(chillSpec.locks.headAndFaceEn, /flat-top drooping/i);
  assert.match(chillSpec.locks.headAndFaceEn, /crescent smile/i);

  const smileSpec = buildAvatarSpec({ archetype: "classic-noob", face: "smile" });
  assert.match(smileSpec.locks.headAndFaceEn, /close-set narrow/i);
  assert.match(smileSpec.locks.headAndFaceEn, /solid black vertical pill eyes/i);

  const blobbyCheck = inspectPrompt({
    prompt: "Roblox R6 character with sausage hair and protruding slab pocket waving",
    engine: "kling",
    mode: "i2v"
  });
  assert.equal(blobbyCheck.overallStatus, "FAIL");
  assert.equal(blobbyCheck.checks.find((c) => c.gate.startsWith("Studless")).status, "FAIL");

  const tinyFaceCheck = inspectPrompt({
    prompt: "Roblox R6 character waves",
    engine: "kling",
    mode: "i2v",
    issue: "tiny-doodle-face"
  });
  assert.equal(tinyFaceCheck.checks.find((c) => c.gate.startsWith("2D Face")).status, "FAIL");

  const specData = JSON.parse(fs.readFileSync(path.join(ROOT, "templates", "custom_story_spec.json"), "utf8"));
  const luau = compileStudioLuau(specData);
  assert.match(luau, /Enum\.MeshType\.Head/);
  assert.match(luau, /Enum\.Material\.SmoothPlastic/);
  assert.match(luau, /BillboardGui/);
  assert.match(luau, /castRigs\["mo"\]/);
  assert.match(luau, /castRigs\["noob"\]/);
  assert.ok(typeof detectBlenderExecutable === "function");
});

test("validate_skill CLI verifies repository files, versions, and manifests", () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, "scripts", "validate_skill.mjs")], {
    cwd: ROOT,
    encoding: "utf8"
  });
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.ok(out.includes(`roblox-style-video v${version} package is valid`), out);
});

// ---------------------------------------------------------------------------------------
// v1.8.0 director engine, camera rig, edit pipeline, clip assembly and gate 11
// ---------------------------------------------------------------------------------------

function directTemplateScript() {
  const text = fs.readFileSync(path.join(ROOT, "templates", "screenplay_template.txt"), "utf8");
  return directStory(parseScreenplay(text));
}

/** Performers never end up clipping into each other (R6 shoulders are ~1.33 wide). */
function assertNoClipping(spec) {
  for (const shot of spec.shots) {
    const onStage = shot.actors.filter((a) => Math.abs((a.toPos || a.pos)[0]) < 2.2);
    for (let i = 0; i < onStage.length; i++) {
      for (let j = i + 1; j < onStage.length; j++) {
        const p = onStage[i].toPos || onStage[i].pos;
        const q = onStage[j].toPos || onStage[j].pos;
        assert.ok(((p[0] - q[0]) / 1.15) ** 2 + ((p[2] - q[2]) / 0.55) ** 2 >= 0.99, `${shot.id}: ${onStage[i].castId} and ${onStage[j].castId} overlap`);
      }
    }
  }
}

test("director turns a screenplay into a covered, paced 60-120s episode", () => {
  const { spec, stats, warnings } = directTemplateScript();
  assert.ok(stats.shots >= 25, `expected rich coverage, got ${stats.shots} shots`);
  assert.ok(Math.abs(stats.totalSec - 80) < 80 * 0.15, `duration ${stats.totalSec}s should fit the 80s target`);
  assert.ok(stats.avgShotSec > 1.4 && stats.avgShotSec < 4, `ASL ${stats.avgShotSec}`);
  assert.ok(spec.shots[0].durationSec <= 2.4, "hook shot must be short");
  assert.ok(Object.keys(stats.sizes).length >= 5, "shot sizes must vary");
  assert.equal(warnings.length, 0, warnings.join("; "));
  // Each scene opens wide (allowing the cold-open teaser before scene 1).
  for (const sc of new Set(spec.shots.map((x) => x.scene))) {
    const first = spec.shots.filter((x) => x.scene === sc && !/Cold open/.test(x.role)).slice(0, 2);
    assert.ok(first.some((x) => ["ws", "ews", "fs"].includes(x.camera.size)), `scene ${sc} needs an establishing wide`);
  }
  // Dialogue never runs shorter than reading time; every shot carries acting grammar.
  for (const shot of spec.shots) {
    for (const d of shot.dialogue || []) assert.ok(shot.durationSec + 0.05 >= readingSeconds(d.zh || d.en) * 0.92, `${shot.id} too short to read`);
    assert.ok(shot.beatIntent && shot.audienceRead && shot.performance && shot.performance.gazeTarget, `${shot.id} acting grammar`);
  }
  const grammar = inspectCinematicGrammar(spec);
  assert.equal(grammar.status, "PASS", JSON.stringify(grammar.checks.filter((c) => c.status !== "PASS")));
  assertNoClipping(spec);
  // Gags keep their witness in the full shot.
  const gag = spec.shots.find((x) => x.beat === "gag");
  assert.ok(Array.isArray(gag.camera.subject) && gag.camera.subject.length === 2, JSON.stringify(gag.camera));
});

test("director parses bilingual lines, listeners, blocking poses and seats", () => {
  const story = parseScreenplay(`TITLE: 测试 / Test
CAST: a=noob:A:smile, b=bacon:B:grin
## SCENE subway_car | 早上 / Morning | a:left b:empty_seat:sit
a (angry->b): 让开！ / Move! 
[reaction b smirk]`);
  assert.equal(story.titleEn, "Test");
  assert.equal(story.scenes[0].blocking.b, "empty_seat:sit");
  const line = story.scenes[0].beats[0];
  assert.deepEqual([line.speaker, line.zh, line.en, line.emotion, line.to], ["a", "让开！", "Move!", "angry", "b"]);
  const { spec } = directStory(story);
  const seated = spec.shots[0].actors.find((x) => x.castId === "b");
  assert.equal(seated.pose, "sit");
  assert.deepEqual(seated.pos, [0.62, -0.06, -0.64]);
});

test("cinema rig frames close-ups by width and swings around blockers", () => {
  const actors = { mo: { kind: "actor", pos: { x: 0, y: 0, z: 0 }, yaw: 0 } };
  const cam = solveCinematicCamera({ size: "cu", subject: "mo" }, { resolveSubject: (id) => actors[id] || null }, 0.5);
  const W = 90;
  const H = 160;
  for (const pt of [{ x: 0, y: 1.0, z: 0 }, { x: 0.22, y: 0.75, z: 0 }, { x: -0.22, y: 0.75, z: 0 }]) {
    const p = projectPoint(pt, cam, W, H);
    assert.ok(p.visible && p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, `head point ${JSON.stringify(pt)} must be in frame`);
  }
  assert.ok(SHOT_SIZES.cu.frameH * (9 / 16) > 0.6, "CU frame must be wider than a blocky head");
  // A body standing between the lens and the subject pushes the camera off-axis.
  const clear = solveCinematicCamera({ size: "mcu", subject: "mo" }, { resolveSubject: (id) => actors[id] || null }, 0.5);
  const blocked = solveCinematicCamera({ size: "mcu", subject: "mo" }, { resolveSubject: (id) => actors[id] || null, occluders: [{ x: 0, y: 0, z: 1.1 }] }, 0.5);
  assert.ok(Math.abs(blocked.ro.x - clear.ro.x) > 0.3 || blocked.ro.y - clear.ro.y > 0.3, "camera should move around the blocker");
});

test("edit pipeline wraps captions at punctuation and stacks bilingual lines", () => {
  assert.deepEqual(wrapText("最后一个座位，谁能抢到？", 11), ["最后一个座位，", "谁能抢到？"]);
  const spec = {
    captions: "zh+en",
    shots: [
      { durationSec: 2, dialogue: [{ speaker: "a", zh: "这个座位是我的！", en: "This seat is mine!" }] },
      { durationSec: 2, transitionIn: "dissolve" }
    ]
  };
  const profile = resolveQualityProfile(spec, { quality: "draft" });
  const tl = buildEditTimeline(spec, [2, 2], profile);
  assert.equal(tl.totalSec, 4);
  assert.ok(tl.shots[1].overlapIn > 0 && tl.shots[0].hOut > 0, "dissolve needs handles");
  assert.equal(profile.renderFps, profile.fps, "every profile animates on every delivered frame by default");
  assert.ok(tl.shots[0].plateCount >= 2 * profile.fps, "one plate per delivered frame (plus handles)");
  assert.ok(tl.shots[0].plateTimes.every((t, k) => Math.abs((t + tl.shots[0].start) * tl.fps - tl.shots[0].plateFrames[k]) < 1e-6), "plates sit exactly on delivered frame times");
  const twos = buildEditTimeline(spec, [2, 2], resolveQualityProfile(spec, { quality: "draft", renderFps: 12 }));
  assert.equal(twos.plateStep, 2, "--render-fps 12 animates on twos");
  const ass = buildAssSubtitles(spec, tl, { outW: profile.outW, outH: profile.outH });
  const zh = ass.split(/\r?\n/).find((l) => l.startsWith("Dialogue:") && l.includes("这个座位"));
  const en = ass.split(/\r?\n/).find((l) => l.startsWith("Dialogue:") && l.includes("This seat"));
  assert.ok(zh && en);
  const marginV = (l) => Number(l.split(",")[7]);
  assert.ok(marginV(zh) > marginV(en), "Chinese line sits above the English line");
  // Long title cards wrap inside the frame; "吗？/ Would" splits into zh + en without a space.
  const cta = parseScreenplay("[cta 你会抢最后一块蛋糕吗？/ Would you grab the last cake?]").scenes[0].beats[0];
  assert.deepEqual([cta.zh, cta.en], ["你会抢最后一块蛋糕吗？", "Would you grab the last cake?"]);
  const cardSpec = { shots: [{ durationSec: 2, titleCard: { zh: cta.zh, en: cta.en } }] };
  const cardAss = buildAssSubtitles(cardSpec, buildEditTimeline(cardSpec, [2], profile), { outW: profile.outW, outH: profile.outH });
  const title = cardAss.split(/\r?\n/).find((l) => l.startsWith("Dialogue:") && l.includes(",Title,"));
  assert.ok(title.includes("\\N"), "long title card wraps onto two lines");
});

test("shot compiler speaks each engine's camera language and plans chained clips", () => {
  const short = planEngineClips(3.2, "kling", "shot_01");
  assert.deepEqual(short.map((c) => [c.file, c.generateSec]), [["shot_01.mp4", 5]]);
  const long = planEngineClips(13, "kling", "shot_07");
  assert.ok(long.length >= 2 && long[1].chainFromPrevious && long[0].file === "shot_07a.mp4");
  const { spec } = directTemplateScript();
  const plan = compileStoryboard({ specObject: spec, engine: "hailuo" });
  const realize = plan.shots.find((x) => /Realization/.test(x.role));
  assert.match(realize.i2vPromptEn, /^\[Push in\]/);
  assert.match(realize.faceEn, /snapping to/);
  assert.ok(plan.shots.every((x) => Array.isArray(x.clipPlan) && x.clipPlan.length >= 1));
  const md = formatStoryboardMarkdown(plan, "zh");
  assert.match(md, /assemble_clips\.mjs/);
});

test("assemble_clips plans sources, transitions and exact timing", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rsv-asm-"));
  fs.writeFileSync(path.join(dir, "shot_01.mp4"), "");
  fs.writeFileSync(path.join(dir, "shot_02a.mp4"), "");
  fs.writeFileSync(path.join(dir, "shot_02b.mp4"), "");
  fs.writeFileSync(path.join(dir, "shot_03.png"), "");
  const spec = { quality: "draft", shots: [{ durationSec: 2 }, { durationSec: 3, transitionIn: "dissolve" }, { durationSec: 2, transitionIn: "smash_cut" }, { durationSec: 1.5, transitionIn: "dip_black" }] };
  const plan = planAssembly(spec, dir, {});
  assert.deepEqual(plan.shots.map((x) => x.media.kind), ["clip", "segments", "still", "slate"]);
  const cmd = buildAssemblyCommand(plan, { outPath: "out.mp4" });
  const graph = cmd.args[cmd.args.indexOf("-filter_complex") + 1];
  assert.match(graph, /xfade=transition=fade/);
  assert.match(graph, /xfade=transition=fadeblack/);
  assert.match(graph, /concat=n=2:v=1:a=0/);
  assert.match(graph, /fade=t=in:st=0:d=0\.\d+:color=white/);
  assert.equal(cmd.totalSec, 8.5);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("gate 11 flags slideshow timing and unreadable dialogue", () => {
  const legacy = inspectCinematicGrammar({ sampleFps: 2.4, shots: [{ durationSec: 3 }, { durationSec: 3 }] });
  assert.equal(legacy.checks.find((c) => /Smooth Motion/.test(c.gate)).status, "WARN");
  const rushed = inspectCinematicGrammar({
    shots: [
      { durationSec: 2, camera: { size: "ws", move: "crane_down" }, titleCard: { zh: "开场" } },
      { durationSec: 0.8, camera: { size: "mcu", subject: "a", move: "push_in" }, dialogue: [{ speaker: "a", zh: "这是一句非常非常长的台词根本来不及读完" }] },
      { durationSec: 2, camera: { size: "mcu", subject: "a", move: "static" } }
    ]
  });
  assert.equal(rushed.status, "FAIL");
  assert.equal(rushed.checks.find((c) => /Dialogue Timing/.test(c.gate)).status, "FAIL");
  assert.equal(rushed.checks.find((c) => /Jump Cuts/.test(c.gate)).status, "WARN");
});

// ---------------------------------------------------------------------------------------
// Free-form props, sets, colours and held items (scene_kit)
// ---------------------------------------------------------------------------------------

const CAFE_SCRIPT = `TITLE: 最后一块蛋糕 / The Last Cake
TONE: comedy  TARGET: 24  QUALITY: draft
PROP counter "木质柜台 / wooden counter": box 1.6x0.9x0.5 wood #b07a4a | box 1.7x0.06x0.6 @0,0.93,0 cream
PROP cake "草莓蛋糕 / strawberry cake": cylinder 0.34x0.2 cream | cylinder 0.36x0.04 pink @0,0.21,0 | sphere 0.07 red glossy @0,0.27,0
PROP stool: cylinder 0.4x0.06 @0,0.46,0 red | cylinder 0.06x0.44 metal silver
SET cafe: base=none sky=#fde68a,#fff7ed floor=wood_planks:#c69260,#b6824f wall=#fef3c7,#fde68a   # a comment
PLACE counter @0,0,-0.7 id=counter set=cafe
PLACE stool @1.2,0,-0.2 id=stool1 seat=true set=cafe
CAST: mo=commuter:Mo:grin:shirt=#14b8a6:pants=navy:hair=brown, noob=noob:Noob:deadpan:wear=stool@back
## SCENE cafe | 下午 / Afternoon | mo:left noob:right
PLACE cake counter
[establish]
mo: 最后一块蛋糕是我的！ / The last cake is mine! (excited)
[action mo run -> counter]
[give mo cake]
[reaction noob shocked]
noob: 那是我先点的…… / I ordered that first... (sad)
[action noob sit -> stool1]
[drop mo]
[button mo grin]`;

class TestHit {
  constructor() {
    this.d = Infinity;
    this.color = null;
  }
  add(d, color) {
    if (d < this.d) {
      this.d = d;
      this.color = color;
    }
  }
}

test("scene_kit parses colours and builds any prop from primitive parts", () => {
  assert.deepEqual(parseColor("#14b8a6"), [20, 184, 166]);
  assert.deepEqual(parseColor("#fff"), [255, 255, 255]);
  assert.deepEqual(parseColor("rgb(1, 2, 3)"), [1, 2, 3]);
  assert.deepEqual(parseColor("teal"), parseColor("#14b8a6"));
  assert.deepEqual(parseColor("红"), parseColor("red"));
  assert.equal(parseColor("not-a-colour", null), null);
  assert.equal(floorStyleName("草地"), "grass_lawn");
  assert.equal(floorStyleName("wood"), "wood_planks");
  assert.equal(floorStyleName("meadow"), null);
  assert.equal(colorName("#15b9a5"), "teal");
  assert.equal(colorName("#15b9a5", "zh"), "青绿");

  const lib = {
    cake: { description: "strawberry cake", parts: [parsePartSpec("cylinder 0.34x0.2 cream"), parsePartSpec("sphere 0.07 red glossy @0,0.27,0")] },
    plate_stack: { parts: [{ asset: "cake", at: [0, 0.1, 0], scale: 0.5 }, { shape: "box", size: [0.5, 0.1, 0.5], color: "white" }] }
  };
  const cake = compileAsset(lib.cake, lib);
  // A part without "at" rests on the ground; the asset reports a tight box and height.
  assert.ok(Math.abs(cake.box[1]) < 1e-9, "cake bottom on the ground");
  assert.ok(Math.abs(cake.height - 0.305) < 1e-6, `cake top ${cake.height}`); // "sphere 0.07" = 0.07 diameter at y 0.27
  assert.ok(Math.abs(cake.box[3] - 0.17) < 1e-6);
  const nested = compileAsset(lib.plate_stack, lib);
  assert.ok(Math.abs(nested.height - (0.1 + 0.305 * 0.5)) < 1e-6, "nested assets scale and stack");

  // Signed distance: outside > 0, inside < 0, colour from the nearest part.
  const above = new TestHit();
  evalAsset(above, 0, 0.5, 0, cake);
  assert.ok(above.d > 0.05 && above.d < 0.25, `distance above the cake ${above.d}`);
  const inside = new TestHit();
  evalAsset(inside, 0, 0.1, 0, cake);
  assert.ok(inside.d < 0, "inside is negative");
  assert.deepEqual(inside.color, parseColor("cream"));

  // Placement: animated move / spin / visibility.
  const pl = { asset: "cake", pos: [0, 0, 0], moveTo: [1, 0, 0], spin: 90, visiblePhase: [0, 0.8] };
  const a = placeInstance(pl, lib, { phase: 0 });
  const b = placeInstance(pl, lib, { phase: 0.75 });
  assert.ok(a && b && b.tx > a.tx + 0.5, "moveTo animates the prop");
  assert.equal(placeInstance(pl, lib, { phase: 0.95 }), null, "visiblePhase hides the prop");

  // Attachments: held items stay upright and are centred on the grip; face items recentre.
  const held = compileAttachment("cake", lib, "hand_r");
  assert.equal(held.point, "hand_r");
  assert.equal(held.inst.upright, true);
  assert.equal(held.inst.recenter, true);
  const glasses = compileAttachment({ shape: "box", size: [0.3, 0.06, 0.04], color: "black", attach: "face" }, lib);
  assert.equal(glasses.point, "head");
  assert.equal(glasses.inst.recenter, true);
});

test("scene_kit palettes and prompt descriptions follow free-form looks", () => {
  const pal = normalizePalette({ shirt: "#14b8a6", pants: "navy", hair: "brown", shoes: "white" });
  assert.deepEqual(pal.top, [20, 184, 166]);
  assert.deepEqual(pal.pants, parseColor("navy"));
  assert.deepEqual(pal.hairColor, parseColor("brown"));
  const lib = { cake: { description: "strawberry cake", descriptionZh: "草莓蛋糕", parts: [{ shape: "cylinder", size: [0.3, 0.2] }] } };
  assert.equal(describeAsset("cake", lib, "en"), "strawberry cake");
  assert.equal(describeAsset("cake", lib, "zh"), "草莓蛋糕");
  assert.match(describeAsset({ parts: [{ shape: "sphere", color: "gold", material: "metal" }] }, lib, "en"), /gold metal sphere/);
  const outfitEn = describeOutfit({ colors: { shirt: "#14b8a6", pants: "navy" }, holds: "cake" }, lib, "en");
  assert.match(outfitEn, /teal shirt/);
  assert.match(outfitEn, /navy pants/);
  assert.match(outfitEn, /holding strawberry cake/);
  assert.match(describeOutfit({ colors: { shirt: "#14b8a6" } }, lib, "zh"), /青绿色上衣/);
  const spec = { assets: lib, backdrops: { cafe: { base: "none", wall: "#fef3c7", floor: { style: "wood_planks", colors: ["#c69260"] }, parts: [{ asset: "cake", pos: [0, 0, 0] }] } } };
  const setEn = describeSet(spec, "cafe", "en");
  assert.match(setEn, /Custom set "cafe"/);
  assert.match(setEn, /wood planks floor/);
  assert.match(setEn, /strawberry cake/);
  assert.equal(describeSet(spec, "subway_car", "en"), "");
});

test("director builds free-form sets, props, outfits and prop hand-offs from a screenplay", () => {
  assert.deepEqual(parsePartSpec("cylinder 0.18x0.24 gold metal @0,0.2,0 rot=0,0,90 stripes color2=white"), {
    shape: "cylinder",
    size: [0.18, 0.24],
    color: "gold",
    material: "metal",
    at: [0, 0.2, 0],
    rotate: [0, 0, 90],
    pattern: "stripes",
    color2: "white"
  });
  assert.deepEqual(parseSetSpec("floor=checker_tile wall=none").floor, { style: "checker_tile" });
  assert.deepEqual(parsePlacement("plant @1.4,0,-0.8 id=p1 seat=0.48 turn=30"), { asset: "plant", pos: [1.4, 0, -0.8], id: "p1", seat: 0.48, turn: 30 });

  const story = parseScreenplay(CAFE_SCRIPT);
  // Hex colours survive comment stripping; real comments are still removed.
  assert.deepEqual(story.sets.cafe.sky, ["#fde68a", "#fff7ed"]);
  assert.deepEqual(story.sets.cafe.wall, { color: "#fef3c7", pattern: "stripes", color2: "#fde68a", patternScale: 0.3 });
  assert.deepEqual(story.cast[0].colors, { shirt: "#14b8a6", pants: "navy", hair: "brown" });
  assert.deepEqual(story.cast[1].accessories, [{ asset: "stool", attach: "back" }]);
  assert.equal(story.assets.cake.descriptionZh, "草莓蛋糕");

  const { spec, warnings } = directStory(story);
  assert.ok(!warnings.some((w) => /unknown backdrop|PROP|PLACE/.test(w)), warnings.join("; "));
  assert.ok(spec.assets.cake && spec.backdrops.cafe, "assets and custom sets travel with the episode");
  // Typos in shape / prop names are reported instead of silently drawing nothing.
  const typo = directStory(parseScreenplay(CAFE_SCRIPT.replace("PROP cake \"", "PROP rock \"石头 / rock\": blob 0.3 stone\nPROP cake \"") + "\nPLACE lamp @1,0,-1")).warnings.join("\n");
  assert.match(typo, /PROP rock: "blob" is neither a shape/);
  assert.match(typo, /PLACE lamp: no PROP named "lamp"/);
  assert.ok(spec.shots.every((x) => x.backdrop === "cafe"));
  // "PLACE cake counter" puts the cake on the counter top.
  const first = spec.shots[0];
  const cakeOnCounter = first.props.find((pr) => pr.asset === "cake");
  assert.ok(Math.abs(cakeOnCounter.pos[1] - 0.96) < 0.01, `cake height ${cakeOnCounter.pos[1]}`);
  // "[give mo cake]": a framed prop shot, the cake leaves the counter and stays in hand.
  const giveIdx = spec.shots.findIndex((x) => x.beat === "give");
  const give = spec.shots[giveIdx];
  assert.deepEqual(give.camera.subject, ["mo", "mo:hand_r"]);
  assert.equal(give.actors.find((a) => a.castId === "mo").handPropR, "cake");
  assert.ok(!(give.props || []).some((pr) => pr.asset === "cake"), "cake no longer on the counter");
  const carry = spec.shots[giveIdx + 1].actors.find((a) => a.castId === "mo");
  assert.equal(carry.handPropR, "cake");
  assert.equal(carry.interaction.intent, "hold");
  // Free-form seats: noob sits on the stool top (seat height 0.49 -> pos y -0.03).
  const sat = spec.shots.find((x) => x.actors.some((a) => a.castId === "noob" && a.pose === "sit")).actors.find((a) => a.castId === "noob");
  assert.ok(Math.abs(sat.pos[1] - -0.03) < 0.01 && Math.abs(sat.pos[0] - 1.2) < 0.01, JSON.stringify(sat.pos));
  // "[drop mo]": the cake lands at mo's feet.
  const last = spec.shots[spec.shots.length - 1];
  assert.equal(last.actors.find((a) => a.castId === "mo").handPropR, null);
  assert.ok(last.props.some((pr) => pr.asset === "cake" && pr.pos[1] === 0));
  assert.ok(spec.shots[0].durationSec <= 3, "hook inside 3 s");
  assertNoClipping(spec);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "roblox-style-video-kit-"));
  try {
    const file = path.join(tmp, "episode.json");
    fs.writeFileSync(file, JSON.stringify(spec));
    const audit = inspectPackageFile(file, { engine: "local3d" });
    assert.notEqual(audit.overallStatus, "FAIL", JSON.stringify(audit.shotReports.filter((r) => r.overallStatus === "FAIL")));
    assert.equal(audit.geometryStatus, "PASS");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("renderer draws custom sets and held free-form props", { timeout: 60_000 }, () => {
  const { spec } = directStory(parseScreenplay(CAFE_SCRIPT));
  const builder = buildDeclarativeEpisodeBuilder(spec);
  const giveIdx = spec.shots.findIndex((x) => x.beat === "give");
  const W = 45;
  const H = 80;
  const draw = (sp, idx) => {
    const { cam, sceneFn } = buildDeclarativeEpisodeBuilder(sp).buildShotScene(idx, 0.5);
    return render3DViewport(W, H, sceneFn, { ...cam, adaptive: true });
  };
  const withCake = draw(spec, giveIdx);
  const empty = JSON.parse(JSON.stringify(spec));
  for (const a of empty.shots[giveIdx].actors) a.handPropR = null;
  const withoutCake = draw(empty, giveIdx);
  let diff = 0;
  for (let i = 0; i < withCake.length; i += 4) if (Math.abs(withCake[i] - withoutCake[i]) + Math.abs(withCake[i + 1] - withoutCake[i + 1]) > 40) diff++;
  assert.ok(diff > 20, `held cake should be visible (${diff} px differ)`);
  // The custom wall colour (cream stripes) fills the top of the establishing shot.
  const { cam, sceneFn } = builder.buildShotScene(0, 0.5);
  const px = render3DViewport(W, H, sceneFn, { ...cam, adaptive: true });
  const top = [px[(2 * W + 4) * 4], px[(2 * W + 4) * 4 + 1], px[(2 * W + 4) * 4 + 2]];
  assert.ok(top[0] > 200 && top[1] > 190 && top[2] > 120 && top[2] < 235, `wall colour ${top}`);
});

test("acting layer: speakers gesture and lip-sync, listeners nod, gestures move the R6 rig", () => {
  const actor = (castId, x, pose, expression, extra = {}) => ({ castId, pos: [x, 0, 0], yaw: x < 0 ? 0.35 : -0.35, pose, expression, ...extra });
  const spec = {
    slug: "acting_probe",
    backdrop: "studio",
    cast: [
      { id: "mo", name: "Mo", theme3d: "commuter", face: "grin" },
      { id: "noob", name: "Noob", theme3d: "noob", face: "deadpan" }
    ],
    shots: [
      { durationSec: 3, camera: { size: "mws", subject: ["mo", "noob"] }, actors: [actor("mo", -0.6, "idle", "grin"), actor("noob", 0.6, "idle", "smile")], dialogue: [{ speaker: "mo", zh: "最后一个空座是我的！", en: "That last seat is mine!", emotion: "excited" }] },
      // Far enough apart that the shrug never reaches the crossed arms: personal space would
      // (rightly) shrink both gestures, and this test is about the acting layer.
      { durationSec: 2, chatEn: "Say what?", speaker: "noob", actors: [actor("mo", -0.9, "arms_crossed", "angry"), actor("noob", 0.9, "shrug", "dizzy")] },
      { durationSec: 2, actors: [actor("mo", -0.6, "idle", "grin", { acting: false }), actor("noob", 0.6, "idle", "smile", { acting: false })], dialogue: [{ speaker: "mo", zh: "嗯。" }] }
    ]
  };
  const b = buildDeclarativeEpisodeBuilder(spec);
  const track = (shot, n = 36) => {
    const dur = spec.shots[shot].durationSec;
    const out = [];
    for (let k = 0; k <= n; k++) out.push(b.buildShotScene(shot, k / n, (k / n) * dur).scene.actorCfgs);
    return out;
  };
  const range = (frames, i, key) => {
    const v = frames.map((f) => Number(f[i][key]) || 0);
    return Math.max(...v) - Math.min(...v);
  };
  // Speaker: arms and head move, the mouth swaps decals (closed / half / open only).
  const line = track(0);
  assert.ok(range(line, 0, "armLPitch") + range(line, 0, "armRPitch") > 0.8, "speaker arms should gesture");
  const mouths = new Set(line.map((f) => f[0].mouth));
  assert.ok(mouths.has(1) || mouths.has(0.5), "speaker mouth should open");
  for (const v of mouths) assert.ok([0, 0.5, 1].includes(v), `mouth decal state ${v}`);
  assert.ok(line.every((f) => f[1].mouth === 0), "listener keeps the mouth closed");
  assert.ok(range(line, 1, "headPitch") > 0.03, "listener nods");
  // Hand-written chat line: the named speaker talks.
  assert.equal(speakingWindows(spec.shots[1], 2)[0].speaker, "noob");
  const gest = track(1)[18];
  assert.ok(gest[0].armLRoll < -0.6 && gest[0].armRRoll < -0.6, "arms_crossed swings both arms in front of the chest");
  assert.ok(gest[1].armLRoll > 0.5 && gest[1].armRRoll > 0.5 && gest[1].mouth >= 0, "shrug raises both arms to the side");
  // acting: false keeps a performer still.
  const still = track(2, 12);
  assert.ok(still.every((f) => f[0].mouth === 0 && f[0].armRRoll === 0));
  // Deterministic for resumed / sharded renders.
  assert.deepEqual(b.buildShotScene(0, 0.4, 1.2).scene.actorCfgs[0].armRPitch, b.buildShotScene(0, 0.4, 1.2).scene.actorCfgs[0].armRPitch);
  assert.ok(GESTURES.dance && GESTURES.facepalm && GESTURES.point);

  // R6 joints: abduction swings the arm out to the side, the open-mouth decal is drawn.
  const rigged = (extra) => {
    const cfg = { theme: "noob", pos: { x: 0, y: 0, z: 0 }, yaw: 0, expression: "smile", ...extra };
    cfg.__rig = buildAvatarRig(cfg);
    return cfg;
  };
  assert.ok(evalAvatarSDF({ x: 0.95, y: 0.12, z: 0 }, rigged({ armRRoll: 1.0 })).d < 0, "raised arm reaches out");
  assert.ok(evalAvatarSDF({ x: 0.95, y: 0.12, z: 0 }, rigged({})).d > 0.05);
  // Classic Roblox face decals on the head mesh: close-set pill eyes, a deep U smile, and decal
  // swaps for talking (open mouth) and blinking (closed lid). Sample on the head surface.
  const faceColor = (u, v, extra) => {
    const cfg = rigged(extra);
    const p = { x: u * 0.2125, y: AVATAR_HEAD_Y + v * 0.2125, z: 0.4 };
    for (let i = 0; i < 60; i++) {
      const d = evalAvatarSDF(p, cfg).d;
      if (d < 0.0004) break;
      p.z -= d;
    }
    return evalAvatarSDF(p, cfg).color;
  };
  const INK = [4, 5, 7];
  const SKIN = [245, 205, 48];
  assert.deepEqual(faceColor(0.175, 0.42, {}), INK, "close-set pill eye");
  assert.deepEqual(faceColor(0.42, 0.42, {}), SKIN, "clean cheek beside the eye");
  assert.deepEqual(faceColor(0, -0.555, {}), INK, "deep U smile");
  assert.deepEqual(faceColor(0, -0.42, {}), SKIN);
  assert.deepEqual(faceColor(0, -0.42, { mouth: 1 }), INK, "talking swaps in an open-mouth decal");
  assert.deepEqual(faceColor(0.175, 0.5, { blink: 1 }), SKIN, "blink swaps the pill eye for a lid");
  assert.deepEqual(faceColor(0.175, 0.408, { blink: 1 }), INK);
  // The head sits on the torso (R6 Neck joint), with no Lego neck peg showing.
  assert.ok(evalAvatarSDF({ x: 0, y: 0.53, z: 0.15 }, rigged({})).d < 0, "head is seated on the torso");
  // Chunky Bacon hair crowns the head.
  assert.ok(evalAvatarSDF({ x: 0, y: AVATAR_HEAD_Y + 0.26, z: 0 }, rigged({ theme: "bacon" })).d < 0, "bacon hair chunks");

  // The experimental GPU flattening follows the new joints exactly.
  const built = b.buildShotScene(1, 0.5, 1);
  const flat = flattenShotScene(built);
  let worst = 0;
  for (let k = 0; k < 400; k++) {
    const p = [-1.2 + (k % 20) * 0.12, -0.8 + Math.floor(k / 20) * 0.1, 0.05];
    const dc = built.sceneFn({ x: p[0], y: p[1], z: p[2] }).d;
    if (dc > 0.15) continue;
    worst = Math.max(worst, Math.abs(dc - evalFlatDistance(flat, p).d));
  }
  assert.ok(worst < 1e-4, `gpu flattening drifts by ${worst}`);
});

test("render styles: clear stays sharp, fuzzy is a slight in-game softness at delivery size", () => {
  assert.equal(normalizeRenderStyle(), "clear");
  assert.equal(normalizeRenderStyle("Fuzzy"), "fuzzy");
  assert.equal(normalizeRenderStyle("模糊版"), "fuzzy");
  assert.equal(normalizeRenderStyle("sharp"), "clear");
  // A hard black/white edge: clear is untouched, a fuzzy still only feathers it by one pixel ([1 2 1] tent).
  const W = 6, H = 4, px = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.fill(x < 3 ? 0 : 255, (y * W + x) * 4, (y * W + x) * 4 + 4);
  assert.equal(applyRenderStyle(px, W, H, "clear"), px);
  const soft = applyRenderStyle(px, W, H, "fuzzy");
  assert.equal(soft[(1 * W + 2) * 4], 64, "dark side of the edge lifts a little");
  assert.equal(soft[(1 * W + 3) * 4], 191, "light side of the edge darkens a little");
  assert.equal(soft[(1 * W + 1) * 4], 0, "one pixel away the edge is untouched");
  assert.equal(soft[(1 * W + 0) * 4], 0, "flat areas stay flat");
  // The frame source picks the style up from the spec and reports it.
  const timeline = buildEditTimeline({ shots: [{ durationSec: 1 }] }, [1], resolveQualityProfile({ quality: "draft" }));
  const src = (style) => createFrameSource({ timeline, spec: { shots: [{}], look: { vignette: 0, style } }, W, H, platePath: () => "", cameraAt: () => ({}) });
  assert.equal(src(undefined).style, "cinematic");
  assert.equal(src("fuzzy").style, "fuzzy");
  // Videos: the finish runs in the encoder at delivery size, before the captions.
  const standard = resolveQualityProfile({ quality: "standard" });
  const clearGraph = deliveryFilterGraph(standard, "clear", "ep.ass");
  const fuzzyGraph = deliveryFilterGraph(standard, "fuzzy", "ep.ass");
  assert.match(clearGraph, /unsharp/);
  assert.doesNotMatch(fuzzyGraph, /unsharp/, "fuzzy never sharpens");
  assert.match(fuzzyGraph, /scale=594:1056:flags=area,scale=1080:1920:flags=bilinear/, "resampled from ~55% like a game rendering below screen size");
  assert.match(fuzzyGraph, /blend=all_mode=screen:all_opacity=0.16/, "faint highlight glow");
  assert.ok(fuzzyGraph.indexOf("ass=ep.ass") > fuzzyGraph.indexOf("blend"), "captions stay sharp");
  assert.match(deliveryFilterGraph(resolveQualityProfile({ quality: "draft" }), "fuzzy"), /scale=396:704:flags=area,scale=720:1280/, "same amount at every quality");
});

test("cinematic grammar warns when durationSeconds no longer matches the shots", () => {
  const shot = (sec, size) => ({ durationSec: sec, camera: { size, subject: "a", move: "push_in" } });
  const spec = { hookText: "hook", durationSeconds: 6, shots: [shot(2, "ws"), shot(2, "cu"), shot(14, "ms")] };
  const timing = (sp) => inspectCinematicGrammar(sp).checks.find((c) => c.gate.startsWith("Timing"));
  assert.equal(timing(spec).status, "WARN");
  assert.equal(timing({ ...spec, durationSeconds: 18 }), undefined);
  assert.equal(timing({ ...spec, durationSeconds: undefined }), undefined);
});

test("R15 cast members keep their jointed rig in director episodes", { timeout: 60_000 }, () => {
  const { spec } = directStory(parseScreenplay(CAFE_SCRIPT));
  const idx = spec.shots.findIndex((x) => (x.actors || []).length >= 1 && /^(fs|ws|mws)$/.test(x.camera?.size || ""));
  assert.ok(idx >= 0, "a wide shot with actors");
  const W = 45;
  const H = 80;
  const draw = (sp) => {
    const { cam, sceneFn } = buildDeclarativeEpisodeBuilder(sp).buildShotScene(idx, 0.5, 1);
    return render3DViewport(W, H, sceneFn, { ...cam, adaptive: true });
  };
  const r15 = JSON.parse(JSON.stringify(spec));
  for (const c of r15.cast) c.rig = "r15";
  const a = draw(spec);
  const b = draw(r15);
  let diff = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) diff++;
  assert.ok(diff > 8, `R15 split torso and limbs should change the silhouette (${diff} px differ)`);
});

test("engines.mjs is the one model list: unknown ids fail, aliases resolve, legacy ids warn", () => {
  assert.throws(() => compileStoryboard({ engine: "veo" }), /Unknown --engine "veo"/);
  assert.equal(compileStoryboard({ engine: "jimeng" }).engine, "seedance");
  assert.equal(resolveEngine("kling").warning, "");
  for (const legacy of ENGINES.filter((e) => e.status === "legacy")) {
    assert.match(resolveEngine(legacy.id).warning, /discontinued/);
    assert.equal(compileStoryboard({ engine: legacy.id }).engine, legacy.id);
    const report = inspectPrompt({ prompt: "Roblox R6 character waves", engine: legacy.id, mode: "i2v" });
    assert.ok(report.checks.some((c) => c.status === "WARN" && /discontinued/.test(c.reasonEn)));
  }
});

test("engine names are canonical everywhere: case, aliases and a pack's own engine", () => {
  assert.equal(resolveEngine("LOCAL3D").id, "local3d");
  assert.equal(resolveEngine(" Jimeng ").id, "seedance");
  assert.equal(lookupEngine("veo").engine, null);
  // "LOCAL3D" plans like local3d (one clip of the exact length), not like a 5s/10s cloud engine.
  assert.deepEqual(planEngineClips(20, "LOCAL3D", "s1").map((c) => c.generateSec), [20]);
  assert.equal(inspectPrompt({ prompt: "Roblox R6 character waves", engine: "Jimeng" }).engine, "seedance");
  assert.equal(engineTag("sora", { upper: true }), "SORA (legacy)");
  assert.equal(engineTag("Kling"), "kling");
  // With no --engine, a Sora pack is checked as Sora and gets the legacy warning.
  const guard = "UI & Engine Guard / 浮空UI防乱码与引擎校验";
  const pack = path.join(ROOT, "examples", "doors-flashlight-hallway", "prompts.json");
  assert.ok(inspectPackageFile(pack, {}).shotReports[0].warnGates.includes(guard));
  assert.ok(!inspectPackageFile(pack, { engine: "kling" }).shotReports[0].warnGates.includes(guard));
});

test("model list check reads every name and ties each legacy marker to one mention", () => {
  assert.deepEqual(unmarkedLegacyMentions("Try Sora today for crisp physics."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("plus a legacy `sora` profile for old packs"), []);
  assert.deepEqual(unmarkedLegacyMentions("Kling 很稳。Sora 已在 2026 年停止服务。"), []);
  // A marker in another sentence does not cover this one.
  assert.deepEqual(unmarkedLegacyMentions("Use Sora for physics. Runway is legacy-free."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("| Sora | best |"), ["Sora"]);
  // "Sorano" is not Sora; names match as whole words.
  assert.deepEqual(unmarkedLegacyMentions("Sorano café vlog"), []);
  // A marker covers its own sentence or cell, not a later mention on the same line.
  assert.deepEqual(unmarkedLegacyMentions("Sora (legacy). Try Sora today."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("Try Sora today. Sora is discontinued."), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("Sora 已停止服务。推荐用 Sora 拍。"), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("| Sora (legacy) | best with Sora |"), ["Sora"]);
  assert.deepEqual(unmarkedLegacyMentions("OpenAI discontinued Sora in 2026; the `sora` profile stays for old packs."), []);
  assert.deepEqual(unmarkedLegacyMentions("`sora (legacy)` (Sora Stop-Motion I2V)"), []);
  assert.deepEqual(legacyKeywords(["kling", "Sora", "roblox"]), ["Sora"]);
});

test("README language check: code, links and tags may hold Chinese, prose may not", () => {
  const F = "`".repeat(3);
  const lines = (...page) => cjkProse(page.join("\n")).map((p) => p.line);
  // Code in any form Markdown allows.
  assert.deepEqual(lines("Say `你好` or ``他说 `你好` 吧`` now"), []);
  assert.deepEqual(lines("Use `动态", "提示词` here"), []);
  assert.deepEqual(lines(`${F}\`md`, F, "中文示例", F, "中文", `${F}\``), []);
  assert.deepEqual(lines(`- ${F}text`, "  中文示例", `  ${F}`), []);
  assert.deepEqual(lines("[简体中文](README.zh-CN.md) · <img src=\"a.png\"", "alt=\"中文\">"), []);
  // Prose is caught on its own line, right after code too.
  assert.deepEqual(lines("Hello", "", "这是正文"), [3]);
  assert.deepEqual(lines(F, "~~~", F, "这是正文"), [4]);
  assert.deepEqual(lines(`${F}js`, "code", F, "``代码`` 这是正文"), [4]);
  // Indented code is code, and a fence indented like code opens nothing.
  assert.deepEqual(lines("    中文示例", "\t中文示例"), []);
  assert.deepEqual(lines("    ~~~", "", "这是正文"), [3]);
  // A fence ends with the list item or quote that holds it, closed or not.
  assert.deepEqual(lines("- ~~~", "  中文示例", "- 这是正文"), [3]);
  assert.deepEqual(lines("- ~~~", "  中文示例", "", "这是正文"), [4]);
  assert.deepEqual(lines("> ~~~", "> 中文示例", "这是正文"), [3]);
  // Rules, headings, quoted blank lines and table cells end a code span; a bare "|" does not.
  for (const end of ["***", "---", "===", "# Title"]) assert.deepEqual(lines("a ` b", end, "这是正文 ` c"), [3], end);
  assert.deepEqual(lines("> a ` b", ">", "> 这是正文 ` c"), [3]);
  assert.deepEqual(lines("| a ` | 这是正文 ` |", "| --- | --- |", "| `代码` | 这是正文 |"), [1, 3]);
  assert.deepEqual(lines("Use `code", "| 提示词` here"), []);
  // An unmatched or escaped backtick opens nothing, and a span never reaches the next list item or paragraph.
  assert.deepEqual(lines("a ` 这是正文"), [1]);
  assert.deepEqual(lines("\\`这是正文\\`"), [1]);
  assert.deepEqual(lines("- a ` b", "- 这是正文 ` c"), [2]);
  assert.deepEqual(lines("a ` b", "", "这是正文 ` c"), [3]);
  assert.deepEqual(lines("if a < b 这是正文 and c > d"), [1]);
});

test("storyboards for a retired engine mark it legacy in every language", () => {
  for (const { id } of ENGINES.filter((e) => e.status === "legacy")) {
    const plan = compileStoryboard({ engine: id, loop: true });
    for (const lang of ["en", "zh", "zh-en", "zh-tw", "ja", "ko", "es", "fr", "de", "pt", "ru"]) {
      const md = formatStoryboardMarkdown(plan, lang);
      assert.ok(md.includes(engineTag(id)));
      assert.deepEqual(md.split("\n").filter((line) => unmarkedLegacyMentions(line).length), [], `${id} ${lang}`);
    }
  }
});

test("a story of up to 30 seconds also compiles to one Seedance 2.6 prompt", () => {
  const plan = compileStoryboard({ engine: "jimeng", duration: 15 });
  assert.equal(plan.onePass.generateSec, 15);
  const [look, ...lines] = plan.onePass.promptEn.split("\n");
  assert.equal(lines.length, plan.shots.length);
  assert.match(lines[0], /^Shot 1 \[0:00–0:03\.8\]: /);
  assert.match(lines.at(-1), /–0:15\]: /);
  assert.match(look, /hard cuts/);
  assert.doesNotMatch(plan.onePass.promptEn, /\p{Script=Han}/u);
  assert.match(plan.onePass.promptZh, /镜头 1 \[0:00/);
  assert.match(formatStoryboardMarkdown(plan, "en"), /## The whole story in one generation \(Seedance 2\.6\)/);
  assert.equal(compileStoryboard({ engine: "seedance", duration: 30 }).onePass.generateSec, 30);
  assert.equal(compileStoryboard({ engine: "kling", duration: 15 }).onePass, undefined);
  // Outside the range there is no such prompt; a short story is rounded up to the shortest clip.
  assert.equal(onePassPrompt("seedance", [{ seconds: 31, en: "a", zh: "b" }], { en: "", zh: "" }), null);
  assert.equal(onePassPrompt("seedance", [{ seconds: 2, en: "a", zh: "b" }], { en: "", zh: "" }).generateSec, 4);
  // Sound notes stay in the prompt of their own language; a line of dialogue is quoted.
  const mixed = onePassPrompt("seedance", [{ seconds: 5, en: "a", zh: "b", sfx: "咔嗒", dialogue: [{ speaker: "Mo", en: "Hi", zh: "嗨" }] }], { en: "", zh: "" });
  assert.match(mixed.promptEn, /Mo says: "Hi"$/);
  assert.match(mixed.promptZh, /Mo说：“嗨”音效：咔嗒。$/);
  // A directed episode says each line once, and a take under 30 seconds is one clip.
  const { spec } = directTemplateScript();
  const shots = spec.shots.slice(0, 6);
  const episode = compileStoryboard({ specObject: { ...spec, shots, durationSeconds: undefined }, engine: "seedance" });
  const spoken = shots.flatMap((x) => (x.dialogue || []).map((d) => d.en)).filter(Boolean);
  assert.ok(spoken.length);
  for (const text of spoken) assert.equal(episode.onePass.promptEn.split(`"${text}"`).length, 2, text);
  assert.equal(planEngineClips(13, "seedance").length, 1);
});
