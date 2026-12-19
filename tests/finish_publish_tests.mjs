// Cinematic finish, publish kit, encoder fallback and the gate fixes that came with 1.9.0.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_EPISODE_STYLE,
  autoAperture,
  buildFilmLutCube,
  createBloom,
  createDepthOfField,
  decodeInverseDepth,
  deliveryFilterGraph,
  encodeDepth,
  normalizeRenderStyle,
  resolveEpisodeStyle,
  resolveFinish
} from "../scripts/film_finish.mjs";
import {
  VIDEO_ENCODERS,
  buildCoverAss,
  buildEditTimeline,
  deliveryBitrate,
  finishStill,
  integratedLoudness,
  planShotDurations,
  resolveQualityProfile,
  videoEncoderArgs
} from "../scripts/edit_pipeline.mjs";
import { buildPublishCopy, coverText, hasFastStart, inspectDelivery, planCover, quietCoverTime, resolveKitLang } from "../scripts/publish_kit.mjs";
import { inspectPackageFile, inspectPrompt, inspectPublishReadiness } from "../scripts/drift_check.mjs";
import { directStory, parseScreenplay, parseSetSpec } from "../scripts/director.mjs";
import { compileAsset, customBackdropEnv, floorStyleName, seatSurfaceHeight } from "../scripts/scene_kit.mjs";
import { projectPoint, solveCinematicCamera } from "../scripts/cinema_rig.mjs";
import { actorHeadBoxes, buildDeclarativeEpisodeBuilder } from "../scripts/render_preview.mjs";
import { buildAssemblyCommand, planAssembly } from "../scripts/assemble_clips.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "rsv-finish-"));

const OFFICE_SCRIPT = `TITLE: 加班夜 / Overtime Night
TONE: epic  TARGET: 40  QUALITY: draft
STYLE: cinematic  PLATFORM: douyin, xiaohongshu
HOOKTEXT: 晚上十一点，谁还在加班？ / 11 PM. Who is still at work?
LOGLINE: 两个人加班到深夜 / Two coworkers, one long night
COVER: 今晚*不睡* / No sleep *tonight*
HASHTAGS: roblox, 加班, office
PART: 2

PROP chair "红色办公椅 / red office chair": box 0.5x0.06x0.5 @0,0.45,0 red | box 0.5x0.55x0.06 @0,0.75,-0.22 red | box 0.05x0.42x0.05 @-0.2,0.21,0.2 gray | box 0.05x0.42x0.05 @0.2,0.21,0.2 gray
PROP desk "办公桌 / office desk": box 1.2x0.06x0.6 @0,0.72,0 brown | box 0.06x0.7x0.06 @-0.55,0.35,0.25 gray | box 0.06x0.7x0.06 @0.55,0.35,0.25 gray
PROP laptop "笔记本电脑 / laptop": box 0.3x0.02x0.22 @0,0.01,0 silver | box 0.3x0.2x0.02 @0,0.11,-0.1 silver

SET office: base=none sky=#1e293b,#334155 floor=carpet:#2563eb wall=#e2e8f0
PLACE chair @-0.7,0,-0.3 id=chair1 seat=true set=office
PLACE desk @0.6,0,-0.7 id=desk1 set=office

CAST: mo=commuter:Mo:grin, noob=noob:Noob:deadpan

## SCENE office | 晚上十一点 / 11 PM | mo:left noob:right
PLACE laptop desk1
[establish]
[action mo sit -> chair1]
mo: 嗒，嗒，嗒 / Tap, tap, tap (calm)
[insert laptop]
noob: 你知道现在已经是晚上十一点了吗，老板早就回家睡觉了，只有我们两个还在这里加班 / Do you know it is already eleven at night, the boss went home to sleep long ago, and only the two of us are still here working overtime (angry)
mo: 我当然知道，可是这个报告明天早上九点就要交，我一个字都还没有写完呢 / Of course I know, but this report is due at nine tomorrow morning and I have not finished a single word of it yet (sad)
[insert laptop]
noob: 那我们点外卖吧 / Then let's order takeout (happy)
[cta 你加过最晚的班是几点？/ What is the latest you ever worked?]
`;

test("episodes default to the cinematic finish and take their film look from the tone", () => {
  assert.equal(DEFAULT_EPISODE_STYLE, "cinematic");
  assert.equal(normalizeRenderStyle(undefined), "clear", "stills and explicit calls keep the clean default");
  assert.equal(resolveEpisodeStyle({}), "cinematic");
  assert.equal(resolveEpisodeStyle({ style: "fuzzy" }), "fuzzy");
  assert.equal(resolveEpisodeStyle({ style: "fuzzy" }, "clear"), "clear", "the command line wins");

  const cine = resolveFinish({}, "cinematic");
  assert.equal(cine.film, "cinema");
  assert.ok(cine.bloom > 0 && cine.dof > 0);
  assert.equal(cine.grain, 0, "grain is opt-in");
  assert.equal(resolveFinish({ tone: "cozy" }, "cinematic").film, "golden");
  assert.equal(resolveFinish({ tone: "action" }, "cinematic").film, "blockbuster");
  assert.equal(resolveFinish({ tone: "epic" }, "cinematic").film, "blockbuster");
  assert.equal(resolveFinish({ tone: "epic", look: { film: "moonlight" } }, "cinematic").film, "moonlight", "look.film wins over the tone");
  assert.equal(resolveFinish({ tone: "epic", look: { film: "none" } }, "cinematic").film, null);

  const clear = resolveFinish({ tone: "epic" }, "clear");
  assert.equal(clear.film, null);
  assert.equal(clear.bloom, 0);
  assert.equal(clear.dof, 0);
  const external = resolveFinish({}, "cinematic", { external: true });
  assert.equal(external.dof, 0, "generated clips keep their own depth of field");
  assert.equal(external.bloom, 0);
  assert.ok(external.filmStrength < cine.filmStrength);

  const cube = buildFilmLutCube("cinema", 9, 1);
  assert.match(cube, /LUT_3D_SIZE 9/);
  assert.equal(cube.split(/\r?\n/).filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l.trim())).length, 9 * 9 * 9);
  const graph = deliveryFilterGraph(resolveQualityProfile({ quality: "standard" }), "cinematic", "subs.ass", "0:v", "v", { ...cine, lutName: "look.cube" });
  assert.match(graph, /lut3d=/);
  assert.match(graph, /bt709/);
  assert.ok(graph.indexOf("lut3d") < graph.indexOf("subs.ass"), "the film look is applied before the captions");
});

test("depth of field keeps the subject sharp and only softens what is off the focus plane", () => {
  assert.ok(encodeDepth(1) > encodeDepth(4) && encodeDepth(4) > encodeDepth(12), "nearer is a higher code");
  assert.ok(Math.abs(1 / decodeInverseDepth(encodeDepth(3)) - 3) < 0.15);
  assert.equal(autoAperture(2.8, 2.5), 2.8);
  assert.ok(autoAperture(2.8, 8) > 8, "wide shots are stopped down");

  const W = 64;
  const H = 96;
  const frame = (farDistance) => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const v = ((x >> 2) + (y >> 2)) & 1 ? 230 : 30;
        px[i] = px[i + 1] = px[i + 2] = v;
        px[i + 3] = encodeDepth(x < W / 2 ? 2.5 : farDistance);
      }
    }
    return px;
  };
  const contrast = (px, x0, x1) => {
    let sum = 0;
    let n = 0;
    for (let y = 8; y < H - 8; y++) for (let x = x0; x < x1; x++, n++) sum += Math.abs(px[(y * W + x) * 4] - 128);
    return sum / n;
  };
  const dof = createDepthOfField(W, H);
  const flat = frame(2.5);
  const before = Uint8ClampedArray.from(flat);
  assert.equal(dof.apply(flat, 2.5, 3.3, { aperture: 1.4, strength: 2 }), 0, "everything in focus: nothing to do");
  assert.deepEqual(flat, before);

  const deep = frame(14);
  const radius = dof.apply(deep, 2.5, 3.3, { aperture: 1.4, strength: 2.5 });
  assert.ok(radius > 0);
  assert.ok(contrast(deep, 4, W / 2 - 8) > 90, "the subject keeps its edges");
  assert.ok(contrast(deep, W / 2 + 8, W - 4) < contrast(deep, 4, W / 2 - 8) * 0.8, "the far wall is softer than the subject");
});

test("bloom lights up near-white highlights, not saturated walls, and leaves alpha alone", () => {
  const W = 80;
  const H = 120;
  const fill = (r, g, b) => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < px.length; i += 4) {
      px[i] = r;
      px[i + 1] = g;
      px[i + 2] = b;
      px[i + 3] = 77;
    }
    return px;
  };
  const bloom = createBloom(W, H);
  const wall = fill(250, 204, 21);
  bloom.apply(wall, 1);
  assert.ok(Math.abs(wall[0] - 250) <= 4 && Math.abs(wall[1] - 204) <= 6 && Math.abs(wall[2] - 21) <= 8, "a yellow wall does not glow");

  const room = fill(20, 20, 26);
  for (let y = 50; y < 70; y++) for (let x = 30; x < 50; x++) room.set([255, 255, 255], (y * W + x) * 4);
  bloom.apply(room, 1);
  const beside = (60 * W + 54) * 4;
  const far = (5 * W + 5) * 4;
  assert.ok(room[beside] - room[far] >= 5, `the lamp spills light around it and the glow falls off (${room[beside]} beside, ${room[far]} far away)`);
  assert.equal(room[beside + 3], 77, "alpha (the depth plate) is untouched");
});

test("finishStill gives a still the episode's finish; the clear style leaves colours alone", () => {
  const W = 24;
  const H = 40;
  const make = () => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < px.length; i += 4) {
      px[i] = 200;
      px[i + 1] = 120;
      px[i + 2] = 60;
      px[i + 3] = 90;
    }
    return px;
  };
  const clear = finishStill(make(), W, H, { spec: { look: { vignette: 0 } }, style: "clear" });
  assert.deepEqual([clear[0], clear[1], clear[2], clear[3]], [200, 120, 60, 255], "no film look, opaque output");
  const cine = finishStill(make(), W, H, { spec: { look: { vignette: 0 } }, style: "cinematic" });
  assert.equal(cine[3], 255);
  assert.ok(Math.abs(cine[0] - 200) + Math.abs(cine[1] - 120) + Math.abs(cine[2] - 60) > 4, "the film look moves the colours");
});

test("cover titles stay inside the 3:4 crop, top or bottom", () => {
  const spec = { captions: "zh" };
  const top = buildCoverAss(spec, { title: "今晚*不睡*", sub: "第二夜", badge: "第 2 集", position: "top", outW: 1080, outH: 1920 });
  const bottom = buildCoverAss(spec, { title: "No sleep *tonight*", position: "bottom", outW: 1080, outH: 1920 });
  for (const c of [top, bottom]) {
    assert.match(c.ass, /\[Events\]/);
    assert.ok(c.box.x0 >= 0 && c.box.x1 <= 1080, "inside the frame width");
    assert.ok(c.box.y0 >= 240 && c.box.y1 <= 1680, `inside the centre 3:4 area (${c.box.y0}..${c.box.y1})`);
  }
  assert.ok(top.box.y1 < 960 && bottom.box.y0 > 960);
  assert.match(top.ass, /今晚/);
  assert.ok(!/\*/.test(top.ass.split("[Events]")[1]), "emphasis marks become colour, not asterisks");
});

test("publish kit picks a readable cover frame and writes copy from the spec's own text", () => {
  const spec = {
    titleZh: "加班夜",
    titleEn: "Overtime Night",
    tone: "comedy",
    hookText: { zh: "晚上十一点，谁还在加班？", en: "11 PM. Who is still at work?" },
    logline: { zh: "两个人加班到深夜", en: "Two coworkers, one long night" },
    publish: { hashtags: ["roblox", "加班", "office"], part: 2 },
    shots: [
      { id: "a", beat: "establish", durationSec: 2, camera: { size: "ws", subject: ["mo", "noob"], move: "static" } },
      { id: "b", beat: "line", durationSec: 2, camera: { size: "mcu", subject: "mo", ots: "noob", move: "static" }, dialogue: [{ speaker: "mo", zh: "你好", en: "Hi" }] },
      { id: "c", beat: "reaction", durationSec: 2, camera: { size: "cu", subject: "noob", move: "push_in" }, actors: [{ castId: "noob", expression: "shocked" }] },
      { id: "e", beat: "line", durationSec: 2, camera: { size: "mcu", subject: "mo", move: "static" }, actors: [{ castId: "mo", expression: "angry" }], dialogue: [{ speaker: "mo", zh: "不行", en: "No way" }] },
      { id: "d", beat: "cta", durationSec: 2, camera: { size: "ws", subject: ["mo", "noob"], move: "static" }, titleCard: { zh: "你加过最晚的班是几点？", en: "What is the latest you ever worked?" } }
    ]
  };
  const timeline = buildEditTimeline(spec, planShotDurations(spec), resolveQualityProfile({ quality: "draft" }));
  const cover = planCover(spec, timeline);
  assert.equal(cover.shotId, "c", "the reaction close-up, not the over-the-shoulder shot");
  assert.equal(cover.explicit, false);
  assert.equal(cover.phase, 0.8, "a push-in is at its best near the end");
  const quiet = quietCoverTime(spec, timeline, cover);
  assert.ok(quiet >= timeline.shots[2].start && quiet <= timeline.shots[2].start + timeline.shots[2].dur);
  const own = planCover({ ...spec, publish: { cover: { shot: "b", at: 0.3 } } }, timeline);
  assert.equal(own.shot, 1);
  assert.equal(own.explicit, true);
  assert.equal(own.phase, 0.3);
  assert.equal(planCover({ shots: [] }), null);
  // With head data from the renderer, a face turned away from the lens loses to a readable one.
  const turned = planCover(spec, timeline, { faceOn: (i) => (i === 2 ? 0.3 : 0.95) });
  assert.equal(turned.shotId, "e", "the close-up shows the back of a cheek: the readable single wins");
  assert.equal(planCover(spec, timeline, { faceOn: () => null }).shotId, "c", "no head data: same choice as before");

  assert.equal(resolveKitLang(spec), "zh");
  assert.equal(resolveKitLang(spec, "en"), "en");
  assert.equal(resolveKitLang({ captions: "en", titleEn: "X" }), "en");
  assert.deepEqual(coverText(spec, "zh"), { title: "晚上十一点，谁还在加班？", sub: "", badge: "第 2 集", position: "auto" });
  assert.equal(coverText(spec, "en").badge, "Part 2");
  assert.equal(coverText({ ...spec, publish: { cover: { title: { zh: "今晚不睡", en: "No sleep" }, position: "bottom" } } }, "en").title, "No sleep");

  const zh = buildPublishCopy(spec, { lang: "zh" });
  assert.equal(zh.lang, "zh");
  assert.ok(zh.titles.length >= 1 && zh.titles.some((t) => /加班/.test(t)));
  assert.equal(zh.description, "两个人加班到深夜");
  assert.equal(zh.commentPrompt, "你加过最晚的班是几点？", "the closing question card is the comment prompt");
  assert.ok(zh.hashtags.length <= 8 && zh.hashtags.slice(0, 3).join(",") === "#roblox,#加班,#office", "the user's tags come first");
  assert.deepEqual(zh.platforms.map((p) => p.id), ["douyin", "xiaohongshu", "kuaishou", "wechat", "bilibili"]);
  const en = buildPublishCopy(spec, { lang: "en" });
  assert.ok(en.hashtags.includes("#roblox") && en.hashtags.includes("#office"));
  assert.ok(!en.hashtags.some((t) => /[一-鿿]/.test(t)), "no Chinese tags on the English post");
  const ownOnly = buildPublishCopy({ ...spec, publish: { ...spec.publish, hashtags: ["加班", "office"], baseTags: false } }, { lang: "zh" });
  assert.deepEqual(ownOnly.hashtags, ["#加班", "#office"], "baseTags: false keeps only the user's tags");
  assert.deepEqual(en.platforms.map((p) => p.id), ["tiktok", "shorts", "reels"]);
  assert.ok(!buildPublishCopy({ ...spec, logline: undefined }, { lang: "zh" }).description, "no invented description");

  const gate = inspectPublishReadiness(spec);
  assert.equal(gate.applicable, true);
  assert.equal(gate.checks.find((c) => c.gate.startsWith("Ending")).status, "PASS");
});

test("delivery check reads a finished file: format, loudness, silence, black and frozen pictures", () => {
  const dir = tmpDir();
  const fast = path.join(dir, "fast.mp4");
  const slow = path.join(dir, "slow.mp4");
  const box = (type, len = 8) => {
    const b = Buffer.alloc(len);
    b.writeUInt32BE(len, 0);
    b.write(type, 4, "latin1");
    return b;
  };
  fs.writeFileSync(fast, Buffer.concat([box("ftyp", 16), box("moov"), box("mdat")]));
  fs.writeFileSync(slow, Buffer.concat([box("ftyp", 16), box("mdat"), box("moov")]));
  assert.equal(hasFastStart(fast), true);
  assert.equal(hasFastStart(slow), false);
  assert.equal(hasFastStart(path.join(dir, "missing.mp4")), false);

  const probe = {
    width: 1080, height: 1920, fps: 30, durationSec: 10, frames: 300, vcodec: "h264", profile: "High", pixFmt: "yuv420p",
    colorSpace: "bt709", colorPrimaries: "bt709", colorTransfer: "bt709", colorRange: "tv", bitRate: 6e6, sizeBytes: 7.5e6,
    audio: { codec: "aac", channels: 2, sampleRate: 48000, bitRate: 192000 }
  };
  const scan = (edit) => {
    const n = 100;
    const s = { rate: 10, n, luma: new Float32Array(n).fill(0.5), sat: new Float32Array(n).fill(0.4), diff: new Float32Array(n).fill(0.02) };
    s.diff[0] = 0;
    if (edit) edit(s);
    return s;
  };
  const good = inspectDelivery(fast, { probe, scan: scan(), audio: { i: -14.1, lra: 5, tp: -2, silences: [] } });
  assert.equal(good.status, "PASS", JSON.stringify(good.checks.filter((c) => c.status === "WARN").map((c) => c.id)));
  assert.equal(good.metrics.width, 1080);

  const bad = inspectDelivery(slow, {
    probe: { ...probe, width: 720, height: 1280, pixFmt: "yuv444p", colorSpace: "", colorPrimaries: "", colorTransfer: "", audio: { codec: "aac", channels: 1, sampleRate: 22050, bitRate: 64000 } },
    scan: scan((s) => {
      for (let k = 30; k < 45; k++) s.luma[k] = 0.005;
      for (let k = 60; k < 100; k++) s.diff[k] = 0;
    }),
    audio: { i: -25, lra: 3, tp: -9, silences: [{ from: 2, to: 6 }] }
  });
  assert.equal(bad.status, "WARN");
  const warned = new Set(bad.checks.filter((c) => c.status === "WARN").map((c) => c.id));
  for (const id of ["format", "colour", "loudness", "silence", "black", "frozen"]) assert.ok(warned.has(id), `${id} should be flagged (${[...warned].join(", ")})`);
  assert.equal(bad.checks.find((c) => c.id === "faststart").status, "INFO");
  assert.equal(good.checks.find((c) => c.id === "faststart").status, "PASS");
  for (const c of bad.checks) assert.ok(c.reasonEn && c.reasonZh, `${c.id} explains itself in both languages`);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("director passes style, platform and posting text through, and labels shots apart", () => {
  const { spec } = directStory(parseScreenplay(OFFICE_SCRIPT));
  assert.equal(spec.style, "cinematic");
  assert.match(String(spec.platform), /douyin/);
  assert.equal(spec.logline.en, "Two coworkers, one long night");
  assert.equal(spec.publish.cover.title.zh, "今晚*不睡*");
  assert.deepEqual(spec.publish.hashtags, ["roblox", "加班", "office"]);
  assert.equal(spec.publish.part, 2);
  assert.equal(resolveFinish(spec, resolveEpisodeStyle(spec)).film, "blockbuster", "the epic tone picks the blockbuster look");

  // Two long lines are each split across speaker and listener; two inserts show the same prop.
  const actions = spec.shots.map((s) => s.actionEn);
  assert.equal(new Set(actions).size, actions.length, `every shot reads differently:\n${actions.join("\n")}`);
  assert.equal(actions.filter((a) => /starts the line "/.test(a)).length, 2);
  assert.equal(actions.filter((a) => /finishes the line "/.test(a)).length, 2);
  assert.equal(actions.filter((a) => /^detail of laptop/.test(a)).length, 2);
  assert.ok(actions.some((a) => /seen again/.test(a)));

  // Singles are shot from the side the character faces, so the lens sees the face.
  const builder = buildDeclarativeEpisodeBuilder(spec);
  let singles = 0;
  spec.shots.forEach((s, i) => {
    const cam = s.camera || {};
    if (typeof cam.subject !== "string" || cam.ots || !["mcu", "cu", "ecu"].includes(cam.size)) return;
    const sc = builder.buildShotScene(i, 0.55, 0.55 * s.durationSec);
    const head = actorHeadBoxes(sc, 1080, 1920).find((b) => b.castId === cam.subject);
    if (!head) return;
    singles++;
    assert.ok(head.facing > 0.8, `${s.id}: ${cam.subject} faces the lens (${head.facing.toFixed(2)})`);
  });
  assert.ok(singles >= 3, "the script has dialogue singles");

  const dir = tmpDir();
  const file = path.join(dir, "episode.json");
  fs.writeFileSync(file, JSON.stringify(spec));
  const rep = inspectPackageFile(file);
  assert.deepEqual(rep.duplicateShots, []);
  assert.notEqual(rep.overallStatus, "FAIL", JSON.stringify(rep.shotReports.filter((r) => r.failedGates.length)));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("seat=true sits on the seat slab, and a coloured carpet keeps its colour", () => {
  const chair = compileAsset({
    parts: [
      { shape: "box", size: [0.5, 0.06, 0.5], at: [0, 0.45, 0] },
      { shape: "box", size: [0.5, 0.55, 0.06], at: [0, 0.75, -0.22] },
      { shape: "box", size: [0.05, 0.42, 0.05], at: [-0.2, 0.21, 0.2] }
    ]
  });
  assert.ok(chair.height > 1, "the backrest is the top of the prop");
  assert.ok(Math.abs(seatSurfaceHeight(chair) - 0.48) < 0.005, "the seat is the slab");
  const cushioned = compileAsset({ parts: [{ shape: "box", size: [1.4, 0.36, 0.6], at: [0, 0.18, 0] }, { shape: "box", size: [1.0, 0.1, 0.5], at: [0, 0.41, 0.03] }, { shape: "box", size: [1.4, 0.8, 0.14], at: [0, 0.4, -0.3] }] });
  assert.ok(Math.abs(seatSurfaceHeight(cushioned) - 0.46) < 0.005, "a cushion on the slab counts");
  const crate = compileAsset({ parts: [{ shape: "box", size: [0.6, 0.5, 0.6], at: [0, 0.25, 0] }] });
  assert.ok(Math.abs(seatSurfaceHeight(crate) - crate.height) < 1e-6);
  assert.equal(seatSurfaceHeight(null), null);

  const { spec } = directStory(parseScreenplay(OFFICE_SCRIPT));
  const seated = spec.shots.flatMap((s) => s.actors || []).find((a) => a.castId === "mo" && a.pose === "sit");
  assert.ok(seated, "mo sits down");
  assert.ok(Math.abs(seated.pos[1] - (0.48 - 0.52)) < 0.02, `seated at slab height, not on the backrest (${seated.pos[1]})`);

  assert.equal(floorStyleName("carpet"), "hotel_carpet");
  assert.deepEqual(customBackdropEnv({ floor: "carpet" }), { floorStyle: "hotel_carpet" });
  const env = customBackdropEnv({ floor: parseSetSpec("floor=carpet:#2563eb").floor });
  assert.equal(env.floorStyle, "plain_carpet");
  assert.deepEqual(env.floorColor1, [37, 99, 235]);
  assert.notDeepEqual(env.floorColor2, env.floorColor1, "the fleck is a shade of the same colour");
  assert.deepEqual(customBackdropEnv({ floor: parseSetSpec("floor=地毯:#16a34a,#15803d").floor }).floorColor2, [21, 128, 61]);
  assert.equal(spec.backdrops.office.floor.style, "hotel_carpet", "the spec keeps what the writer asked for");
});

test("duplicate-shot gate compares words and framing; quoted lines are not actions", () => {
  const dir = tmpDir();
  const run = (shots, extra = {}) => {
    const file = path.join(dir, `pack_${Math.random().toString(36).slice(2)}.json`);
    fs.writeFileSync(file, JSON.stringify({ template: "custom-spec", cast: [{ id: "mo" }, { id: "noob" }], backdrop: "cafe", shots, ...extra }));
    return inspectPackageFile(file);
  };
  const single = (id, text, size = "mcu") => ({ id, durationSec: 2, actionEn: "Mo says the first half of the line", camera: { size, subject: "mo", move: "static" }, dialogue: [{ speaker: "mo", zh: text, en: text }] });
  const insert = (id) => ({ id, durationSec: 1.2, actionEn: "detail of laptop", camera: { size: "insert", subject: "laptop", move: "push_in" } });

  const lines = run([single("s1", "one"), insert("s2"), single("s3", "two")]);
  assert.deepEqual(lines.duplicateShots, [], "the same description with different words is not a copy");
  const callback = run([insert("s1"), single("s2", "one"), insert("s3")]);
  assert.deepEqual(callback.duplicateShots, []);
  assert.deepEqual(callback.repeatedShots.map((r) => [r.shotNumber, r.repeatsShot]), [["s3", "s1"]], "a picture the story returns to is listed");
  assert.notEqual(callback.geometryStatus, "FAIL");
  const copied = run([insert("s1"), insert("s2")]);
  assert.deepEqual(copied.duplicateShots.map((r) => [r.shotNumber, r.duplicatesShot]), [["s2", "s1"]], "back to back it is a copy");
  assert.equal(copied.geometryStatus, "FAIL");
  const pack = run([{ id: "p1", actionEn: "Mo waves at the camera" }, { id: "p2", actionEn: "Noob nods" }, { id: "p3", actionEn: "Mo waves at the camera" }]);
  assert.equal(pack.duplicateShots.length, 1, "prompt packs without framing still fail on a repeated action");

  const budget = (actionText) => inspectPrompt({ prompt: actionText, actionText }).checks.find((c) => c.gate.startsWith("Single-Action"));
  assert.notEqual(budget('Mo faces Noob (calm), delivering "Tap, tap, tap"').status, "FAIL", "a spoken line is one beat");
  assert.notEqual(budget("Mo面向Noob，说出「跑，跳，转身」").status, "FAIL");
  assert.equal(budget("Mo taps the desk, jumps up and spins around").status, "FAIL", "real action chains still fail");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("encoder falls back from libx264 with a bitrate instead of CRF", () => {
  assert.equal(VIDEO_ENCODERS[0], "libx264");
  assert.ok(VIDEO_ENCODERS.includes("libopenh264") && VIDEO_ENCODERS.includes("mpeg4"));
  const x264 = videoEncoderArgs("libx264", { preset: "slow", crf: 17, tune: "film" });
  assert.deepEqual(x264, ["-c:v", "libx264", "-preset", "slow", "-crf", "17", "-tune", "film", "-profile:v", "high"]);
  const open = videoEncoderArgs("libopenh264", { crf: 18, width: 1080, height: 1920, fps: 30 });
  assert.equal(open[1], "libopenh264");
  assert.equal(open[open.indexOf("-b:v") + 1], String(deliveryBitrate(1080, 1920, 30, 18)));
  assert.ok(!open.includes("-crf") && !open.includes("-preset") && !open.includes("-tune"), "no x264-only options");
  assert.deepEqual(videoEncoderArgs("mpeg4", { crf: 18 }), ["-c:v", "mpeg4", "-q:v", "3"]);
  assert.equal(deliveryBitrate(1080, 1920, 30, 18), 10_000_000);
  assert.ok(deliveryBitrate(720, 1280, 30, 21) < deliveryBitrate(1080, 1920, 30, 16));
  assert.equal(deliveryBitrate(64, 64, 10, 30), 1_500_000, "never starved");
  assert.equal(deliveryBitrate(4000, 8000, 60, 10), 30_000_000, "never absurd");

  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "templates", "custom_story_spec.json"), "utf8"));
  const plan = planAssembly(spec, path.join(ROOT, "no-such-dir"), { quality: "draft" });
  const viaX264 = buildAssemblyCommand(plan, { outPath: "out.mp4" }).args;
  assert.equal(viaX264[viaX264.indexOf("-c:v") + 1], "libx264");
  const viaOpen = buildAssemblyCommand(plan, { outPath: "out.mp4", videoEncoder: "libopenh264" }).args;
  assert.equal(viaOpen[viaOpen.indexOf("-c:v") + 1], "libopenh264");
  assert.ok(!viaOpen.includes("-crf"));
  assert.ok(viaOpen.includes("-movflags") && viaOpen.includes("yuv420p"), "delivery flags stay the same");
});

test("over-the-shoulder shots keep the near head at the edge of the frame", () => {
  const actors = { mo: { kind: "actor", pos: { x: -0.54, y: 0.01, z: -0.08 }, yaw: 0 }, noob: { kind: "actor", pos: { x: 0.62, y: 0, z: 0 }, yaw: 0 } };
  const W = 1080;
  const H = 1920;
  for (const [subject, ots] of [["mo", "noob"], ["noob", "mo"]]) {
    const cam = solveCinematicCamera({ size: "mcu", subject, ots, move: "static" }, { resolveSubject: (id) => actors[id] || null }, 0.5);
    const head = (id) => {
      const a = actors[id].pos;
      const c = projectPoint({ x: a.x, y: a.y + 0.69, z: a.z }, cam, W, H);
      const hw = ((0.2125 * cam.fov) / c.depth) * (H / 2);
      return { x0: c.x - hw, x1: c.x + hw, depth: c.depth };
    };
    const near = head(ots);
    const far = head(subject);
    assert.ok(near.depth < far.depth, "the shoulder is in front");
    const covered = Math.max(0, Math.min(W, near.x1) - Math.max(0, near.x0)) / W;
    assert.ok(covered > 0.02 && covered < 0.25, `${ots}'s head covers ${(covered * 100).toFixed(0)}% of the width`);
    assert.ok(Math.min(near.x1, far.x1) - Math.max(near.x0, far.x0) <= 0, "it does not cover the subject's head");
    assert.ok(far.x0 > 0 && far.x1 < W, "the subject's head is fully in frame");
  }
});

test("close shots frame the head in the upper part of the frame, clear of the captions", () => {
  const actors = { noob: { kind: "actor", pos: { x: 0, y: 0, z: 0 }, yaw: 0 } };
  const H = 1920;
  for (const size of ["mcu", "cu", "ecu"]) {
    const cam = solveCinematicCamera({ size, subject: "noob", move: "static" }, { resolveSubject: (id) => actors[id] || null }, 0.5);
    const c = projectPoint({ x: 0, y: 0.69, z: 0 }, cam, 1080, H);
    const hh = ((0.2 * cam.fov) / c.depth) * (H / 2);
    const centre = c.y / H;
    assert.ok(centre > 0.3 && centre < 0.43, `${size}: head centre at ${(centre * 100).toFixed(0)}% of the height`);
    assert.ok(c.y - hh > 0.05 * H, `${size}: the top of the head is in frame`);
    // The mouth (about 30% of the head height below its centre) stays above a two-line caption
    // stack over the widest platform margin (top of the stack near 60% of the height).
    if (size !== "ecu") assert.ok(c.y + hh * 0.6 < 0.6 * H, `${size}: the mouth is above the captions`);
  }
});

test("head boxes and loudness measurements feed the opening and audio checks", { timeout: 60_000 }, () => {
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "templates", "custom_story_spec.json"), "utf8"));
  const sc = buildDeclarativeEpisodeBuilder(spec).buildShotScene(0, 0.5, 1);
  const boxes = actorHeadBoxes(sc, 1080, 1920);
  assert.equal(boxes.length, sc.actorWorld.length);
  assert.ok(boxes.length >= 1);
  for (const b of boxes) {
    assert.ok(b.castId);
    if (b.visible) assert.ok(b.share > 0.01 && b.share < 1.5 && b.x1 > b.x0 && b.y1 > b.y0);
    assert.ok(b.facing >= -1 && b.facing <= 1, "facing is a cosine");
  }

  // ITU-R BS.1770: a 997 Hz sine at -23 dBFS in both channels reads about -23 LUFS.
  const sr = 44100;
  const n = sr * 4;
  const amp = 10 ** (-23 / 20);
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = amp * Math.sin((2 * Math.PI * 997 * i) / sr);
  const loud = integratedLoudness(L, Float32Array.from(L), sr);
  const lufs = typeof loud === "number" ? loud : loud.i;
  assert.ok(Math.abs(lufs + 23) < 1, `expected about -23 LUFS, got ${lufs}`);
});
