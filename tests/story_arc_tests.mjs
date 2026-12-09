// Story arc (1.10.0): the tension curve, the hero's fortune and attention notes that the
// director prints in the shot list and the audit prints as Gate 13. All of it is advisory.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { ARC_LIMITS, analyzeStoryArc, formatStoryArc, storyArcSummary, storyArcSvg } from "../scripts/story_arc.mjs";
import { directStory, formatShotList, parseScreenplay } from "../scripts/director.mjs";
import { inspectPackageFile, inspectStoryArc } from "../scripts/drift_check.mjs";
import { BUNDLE_FILES } from "../scripts/sync_skill_bundle.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "rsv-arc-"));
const readJson = (...parts) => JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), "utf8").replace(/^﻿/, ""));

// Ten calm lines and a statement for a hook: nothing is asked, nothing goes wrong.
const FLAT_SCRIPT = `TITLE: 下午茶闲聊 / Afternoon Chat
TONE: cozy  TARGET: 45  HOOK: text  QUALITY: draft
HOOKTEXT: 今天的下午茶 / Tea time today
CAST: mo=commuter:Mo:smile, noob=noob:Noob:smile

## SCENE cafe | 下午三点 / 3 PM | mo:left noob:right
[establish]
mo: 今天天气真不错。 / Nice weather today. (calm)
noob: 是啊，很舒服。 / Yes, very pleasant. (calm)
mo: 这家店的蛋糕很好吃。 / The cake here is good. (calm)
noob: 我上次也点了这个。 / I ordered it last time too. (calm)
mo: 周末你有什么安排？ / Any plans for the weekend? (calm)
noob: 在家休息一下。 / Just resting at home. (calm)
mo: 我也打算在家看看书。 / I plan to read at home too. (calm)
noob: 挺好的，放松一下。 / Sounds good, relax a bit. (calm)
mo: 那我们下周再约。 / Let's meet again next week. (happy)
noob: 好啊，下周见。 / Sure, see you next week. (happy)
`;

// The same café and cast: a question, a problem, and a hero who wins, loses, wins and loses.
const BILL_SCRIPT = `TITLE: 下午茶谁买单 / Who Pays for Tea
TONE: comedy  TARGET: 45  HOOK: text  QUALITY: draft
HOOKTEXT: 这顿下午茶，谁买单？ / Who is paying for this tea?
CAST: mo=commuter:Mo:smile, noob=noob:Noob:smile

## SCENE cafe | 下午三点 / 3 PM | mo:left noob:right
[establish]
mo: 今天我请客，随便点！ / My treat today, order anything! (proud)
noob: 真的？那我要最贵的蛋糕。 / Really? Then the most expensive cake. (excited)
mo: 点吧点吧。 / Go ahead. (smug)
[realize mo shocked]
mo: 等等……我钱包呢？ / Wait... where is my wallet? (panic)
[reaction noob deadpan]
noob: 又是这一招。 / This trick again. (deadpan)
mo: 这次是真的丢了！ / It is really gone this time! (panic)
noob: 没事，这顿我来。 / It's fine, this one is on me. (calm)
mo: 你真是我最好的朋友！ / You are my best friend! (happy)
noob: 用你上个月欠我的钱。 / With the money you owe me from last month. (smug)
[button mo tears]
[cta 你有这样的朋友吗？ / Do you have a friend like this?]
`;

// Hand-built specs: only the fields the analysis reads.
const CAST = [{ id: "a", name: "Ada" }, { id: "b", name: "Bo" }];
const say = (speaker, text, emotion = "calm") => ({ speaker, zh: text, en: text, emotion });
const shot = (beat, sec, extra = {}) => ({
  beat,
  role: beat,
  durationSec: sec,
  scene: 1,
  backdrop: "room",
  actors: [{ castId: "a", expression: "smile" }, { castId: "b", expression: "smile" }],
  ...extra
});
const talk = (speaker, text, emotion, sec = 3, extra = {}) => shot("line", sec, { dialogue: [say(speaker, text, emotion)], ...extra });
const mk = (shots, extra = {}) => ({ cast: CAST, shots: shots.map((s, i) => ({ id: `shot_${String(i + 1).padStart(2, "0")}`, ...s })), ...extra });
const chat = (n, sec = 3) => Array.from({ length: n }, (_, i) => talk(i % 2 ? "b" : "a", "Fine.", "calm", sec));
const check = (arc, name) => arc.checks.find((c) => c.name.startsWith(`${name} /`));
const notes = (arc) => arc.checks.filter((c) => c.status === "INFO").map((c) => c.name.split(" / ")[0]);

test("a flat story and an eventful one read differently, with the same cast in the same place", () => {
  const flat = directStory(parseScreenplay(FLAT_SCRIPT)).arc;
  const bill = directStory(parseScreenplay(BILL_SCRIPT)).arc;

  assert.equal(flat.applicable, true);
  assert.equal(flat.status, "INFO");
  assert.equal(flat.turns.length, 0);
  assert.equal(flat.reversals.length, 0);
  for (const name of ["Opening question", "Attention gaps", "Turns", "Hero's fortune", "Rise and fall"]) {
    assert.equal(check(flat, name).status, "INFO", `flat story: ${name}`);
    assert.equal(check(bill, name).status, "PASS", `eventful story: ${name} (${check(bill, name).en})`);
  }

  assert.ok(bill.turns.length >= 3, `turns: ${bill.turns.length}`);
  assert.deepEqual(bill.reversals.map((r) => r.to), ["down", "up", "down"], "Mo loses the wallet, is rescued, then learns who pays");
  assert.equal(bill.hero, "mo");
  assert.equal(bill.heroName, "Mo");
  assert.equal(bill.rival, "noob");
  assert.ok(bill.rivalFortune.length >= 2, "the second lead's fortune is sampled for the chart");
  assert.ok(bill.curve.high - bill.curve.low > flat.curve.high - flat.curve.low + 0.2, "the eventful story covers a wider range of tension");
  assert.ok(bill.curve.swings > flat.curve.swings);
  assert.ok(notes(bill).length < notes(flat).length);
});

test("specs without director beats are not judged, and odd specs do not throw", () => {
  const legacy = readJson("templates", "custom_story_spec.json");
  const arc = analyzeStoryArc(legacy);
  assert.equal(arc.applicable, false);
  assert.equal(arc.status, "N/A");
  assert.deepEqual(arc.checks, []);
  assert.match(formatStoryArc(arc, "en"), /cannot be estimated/);
  assert.match(formatStoryArc(arc, "zh"), /无法估算/);
  assert.equal(inspectStoryArc(legacy).applicable, false);

  for (const odd of [undefined, {}, { shots: [] }, { shots: [{ beat: "line" }] }, { shots: [{ beat: "gag", durationSec: 0 }], durationSeconds: 5 }, { shots: [{ beat: "line", dialogue: [{}] }] }]) {
    const a = analyzeStoryArc(odd);
    assert.doesNotThrow(() => JSON.stringify(a));
    assert.equal(typeof formatStoryArc(a, "zh"), "string");
    assert.match(storyArcSvg(a, "en"), /^<svg[\s\S]*<\/svg>$/);
    assert.equal(typeof storyArcSummary(a, "en"), "string");
  }
});

test("the analysis reads the same clock as the renderer and leaves the spec alone", () => {
  const spec = mk([shot("establish", 4), talk("a", "Hello.", "calm", 6)], { durationSeconds: 20 });
  const before = JSON.stringify(spec);
  const arc = analyzeStoryArc(spec);
  assert.equal(JSON.stringify(spec), before, "the spec is not modified");
  assert.equal(arc.durationSec, 20);
  assert.deepEqual(arc.shots.map((r) => [r.start, r.dur]), [[0, 8], [8, 12]], "shots are rescaled to durationSeconds");
  assert.equal(arc.curve.values.length, 80, "the curve is sampled every quarter second");
  assert.ok(arc.curve.values.every((v) => v >= 0 && v <= 1));
});

test("opening: a question or a look ahead, and what follows once the promise is paid", () => {
  const statement = mk([shot("establish", 3), ...chat(4)], { hookText: { zh: "今天的下午茶", en: "Tea time today" } });
  assert.equal(check(analyzeStoryArc(statement), "Opening question").status, "INFO");
  const asked = mk([shot("establish", 3), ...chat(4)], { hookText: { zh: "谁买单？", en: "Who pays?" } });
  assert.equal(check(analyzeStoryArc(asked), "Opening question").status, "PASS");
  const askedInLine = mk([shot("establish", 2), talk("a", "Where is it?", "calm"), ...chat(3)]);
  assert.equal(check(analyzeStoryArc(askedInLine), "Opening question").status, "PASS", "a question in the first three seconds counts");

  const teaser = shot("gag", 2, { role: "Cold open teaser / 冷开场预告", actionEn: "Flash-forward teaser: Ada falls over" });
  const fall = shot("gag", 3, { actionEn: "Ada falls over", actors: [{ castId: "a", expression: "smile", pose: "faceplant" }, { castId: "b", expression: "smile" }] });
  const arrival = shot("enter", 3);
  const slow = analyzeStoryArc(mk([teaser, shot("establish", 3), talk("a", "Fine.", "calm"), fall, ...chat(6), arrival, ...chat(2)]));
  assert.equal(slow.hook.teaser, true);
  assert.equal(slow.shots[0].teaser, true);
  assert.deepEqual(slow.shots[0].news, ["promise"]);
  assert.equal(slow.hook.paidAt.id, "shot_04");
  assert.equal(slow.hook.paidAt.t, 8);
  assert.equal(slow.hook.afterPayoff.wait, 21, "the next thing that opens a question is the arrival");
  assert.equal(check(slow, "After the promise").status, "INFO");
  assert.deepEqual(check(slow, "After the promise").shots, ["shot_04"]);
  assert.equal(check(slow, "Opening question").status, "PASS", "a look ahead is an opening question");

  const quick = analyzeStoryArc(mk([teaser, shot("establish", 3), talk("a", "Fine.", "calm"), fall, talk("b", "Fine.", "calm"), arrival, ...chat(8)]));
  assert.equal(quick.hook.afterPayoff.wait, 6);
  assert.equal(check(quick, "After the promise").status, "PASS");
  assert.equal(check(analyzeStoryArc(asked), "After the promise"), undefined, "no cold open, no promise to pay");
});

test("the first trouble should come early, in films long enough to have a shape", () => {
  const late = analyzeStoryArc(mk([shot("establish", 4), ...chat(4, 4), shot("realize", 3), ...chat(5)]));
  assert.equal(late.firstTrouble.id, "shot_06");
  assert.equal(late.firstTrouble.t, 20);
  assert.equal(check(late, "First trouble").status, "INFO");
  assert.deepEqual(check(late, "First trouble").shots, ["shot_06"]);

  const early = analyzeStoryArc(mk([shot("establish", 4), talk("a", "Fine.", "calm", 4), shot("realize", 3), ...chat(9)]));
  assert.equal(early.firstTrouble.t, 8);
  assert.equal(check(early, "First trouble").status, "PASS");

  const short = analyzeStoryArc(mk([shot("establish", 2), talk("a", "Is it safe?", "calm", 2.5), talk("b", "Sure.", "calm", 2.5), shot("insert", 2), shot("gag", 3), shot("reaction", 2)]));
  assert.ok(short.durationSec < 25);
  for (const name of ["First trouble", "Strongest moment", "Tail"]) assert.equal(check(short, name), undefined, `${name} is skipped under 25 s`);
  assert.deepEqual(notes(short), [], "a short gag with a question up front has nothing to look at again");
  assert.equal(short.status, "PASS");
  // A short piece that only climbs, with a hero who only loses, is not asked for a shape either.
  const climb = analyzeStoryArc(mk([shot("establish", 2), talk("a", "Is it safe?", "sad", 2.5), talk("b", "No.", "calm", 2.5), talk("a", "Oh.", "sad", 2), shot("chase", 5)]));
  assert.equal(climb.curve.swings < ARC_LIMITS.minSwings, true);
  assert.equal(climb.fortune.length, 2);
  assert.deepEqual(climb.reversals, []);
  for (const name of ["Hero's fortune", "Rise and fall"]) assert.equal(check(climb, name), undefined, `${name} is not asked of a film under 25 s`);
});

test("attention: stretches with nothing new, and with nothing big", () => {
  const arc = analyzeStoryArc(mk([shot("establish", 3), ...chat(6), shot("realize", 3), talk("a", "Oh no!", "panic")]));
  // Both first lines are a new voice; after them nobody new speaks and no feeling changes.
  assert.deepEqual(arc.shots.slice(0, 4).map((r) => r.news), [["place"], ["voice"], ["voice"], []]);
  assert.deepEqual(arc.gaps.map((g) => [g.from, g.to, g.sec]), [[6, 21, 15]]);
  assert.deepEqual(arc.gaps[0].shots, ["shot_03", "shot_04", "shot_05", "shot_06", "shot_07"]);
  assert.deepEqual(arc.strongGaps.map((g) => [g.from, g.to]), [[0, 21]]);
  const c = check(arc, "Attention gaps");
  assert.equal(c.status, "INFO");
  assert.match(c.en, /^1 stretch with nothing new at all, the longest 15s/);
  assert.match(c.zh, /最长 15 秒/);
  assert.ok(ARC_LIMITS.newsGapSec < ARC_LIMITS.strongGapSec);

  // The same length with something new in every shot.
  const busy = analyzeStoryArc(mk([
    shot("establish", 3), talk("a", "Fine.", "calm"), talk("b", "Is it?", "calm"), shot("insert", 3), talk("a", "No!", "angry"), shot("realize", 3),
    talk("b", "Why?", "confused"), shot("gag", 3), shot("reaction", 3, { actors: [{ castId: "b", expression: "smile", expressionTo: "shocked" }], camera: { subject: "b" } })
  ]));
  assert.deepEqual(busy.gaps, []);
  assert.deepEqual(busy.strongGaps, []);
  assert.equal(check(busy, "Attention gaps").status, "PASS");
  assert.ok(busy.shots[4].news.includes("outburst"), "a calm speaker who blows up is big news");
  assert.ok(busy.shots[8].news.includes("feeling"), "a face that changes is news");
});

test("turns: counted, numbered, and each one needs room and a reaction", () => {
  const straight = analyzeStoryArc(mk([shot("establish", 3), ...chat(10)]));
  assert.equal(straight.turns.length, 0);
  assert.equal(check(straight, "Turns").status, "INFO");
  assert.match(check(straight, "Turns").en, /^No turns in 33s/);
  assert.match(check(straight, "Turns").zh, /^33 秒里没有转折/);
  assert.equal(check(straight, "Room around turns"), undefined, "no turns, nothing to give room to");

  const crowded = analyzeStoryArc(mk([shot("establish", 3), ...chat(3), shot("realize", 1.2), shot("gag", 1.2), shot("reveal", 1.2), ...chat(6)]));
  assert.deepEqual(crowded.turns.map((t) => [t.id, t.beat, t.crowded]), [["shot_05", "realize", false], ["shot_06", "gag", false], ["shot_07", "reveal", true]]);
  assert.equal(check(crowded, "Room around turns").status, "INFO");
  assert.match(check(crowded, "Room around turns").en, /third turn inside four seconds/);
  assert.equal(check(crowded, "Turns").status, "PASS");

  const street = { scene: 2, backdrop: "street" };
  const cutAway = analyzeStoryArc(mk([shot("establish", 3), ...chat(3), shot("reveal", 3), shot("establish", 3, street), talk("a", "Fine.", "calm", 3, street), shot("button", 3, street)]));
  assert.deepEqual(cutAway.turns.map((t) => [t.id, t.reaction]), [["shot_05", false], ["shot_08", true]]);
  assert.match(check(cutAway, "Room around turns").en, /cuts away before anyone reacts: shot_05/);

  const held = analyzeStoryArc(mk([shot("establish", 3), ...chat(3), shot("reveal", 3), shot("reaction", 2), shot("establish", 3, street), talk("a", "Fine.", "calm", 3, street), shot("button", 3, street)]));
  assert.equal(check(held, "Room around turns").status, "PASS");
  assert.deepEqual(held.turns.map((t) => t.setupSec), [12, 6], "time since the scene began or the previous turn ended");
});

test("fortune: the hero changes side, the leads are picked by who carries the film", () => {
  const swing = analyzeStoryArc(mk([shot("establish", 3), talk("a", "I won.", "happy"), talk("b", "Did you.", "calm"), talk("a", "I lost.", "sad"), talk("b", "Take mine.", "kind"), talk("a", "I won again.", "joy"), ...chat(4)]));
  assert.equal(swing.hero, "a");
  assert.equal(swing.rival, "b");
  assert.deepEqual(swing.reversals.map((r) => [r.id, r.to]), [["shot_04", "down"], ["shot_06", "up"]]);
  assert.equal(check(swing, "Hero's fortune").status, "PASS");
  assert.match(check(swing, "Hero's fortune").en, /^Ada's fortune flips 2 times: down at 9s, up at 15s/);
  assert.deepEqual(swing.turns.map((t) => t.kind), ["reversal", "reversal"], "a fortune flip is a turn");
  // The moment the luck turns is a high point even when the line is quiet.
  const quietLoss = analyzeStoryArc(mk([shot("establish", 3), talk("a", "I won.", "happy"), talk("a", "Oh.", "sad")]));
  const plainSad = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Oh.", "sad")]));
  assert.equal(quietLoss.shots[2].tension, Number((plainSad.shots[1].tension + 0.15).toFixed(2)));

  const luckyShots = [shot("establish", 3), talk("a", "Good.", "happy"), talk("b", "Yes.", "calm"), talk("a", "Great.", "joy")];
  const lucky = analyzeStoryArc(mk([...luckyShots, ...chat(6)]));
  assert.equal(check(lucky, "Hero's fortune").status, "INFO");
  assert.match(check(lucky, "Hero's fortune").en, /things only go well/);
  assert.match(check(lucky, "Hero's fortune").zh, /一路顺/);
  assert.equal(check(analyzeStoryArc(mk(luckyShots)), "Hero's fortune"), undefined, "a 12-second piece is not asked for a reversal");

  // A body tells the fortune too: the fall is a loss whatever the face says.
  const fall = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Mine!", "excited"), shot("gag", 3, { actors: [{ castId: "a", expression: "grin", pose: "faceplant" }] })]));
  assert.deepEqual(fall.reversals.map((r) => r.to), ["down"]);

  // The first cast member is the hero unless somebody else clearly carries the film.
  const bLeads = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Hi.", "calm"), talk("b", "One.", "calm"), talk("b", "Two.", "calm"), talk("b", "Three.", "calm")]));
  assert.equal(bLeads.hero, "b");
  assert.equal(bLeads.heroName, "Bo");
  assert.equal(bLeads.rival, "a");
});

test("shape: range, the strongest moment, breathing room and sag", () => {
  const earlyPeak = analyzeStoryArc(mk([shot("establish", 3), shot("chase", 6), ...chat(10)]));
  assert.ok(earlyPeak.curve.peak.share < 0.3, `peak at ${earlyPeak.curve.peak.share}`);
  assert.ok(earlyPeak.curve.secondHalfPeak < earlyPeak.curve.firstHalfPeak - ARC_LIMITS.peakDrop);
  assert.equal(check(earlyPeak, "Strongest moment").status, "INFO");
  assert.match(check(earlyPeak, "Strongest moment").zh, /后半段再没有到过这个强度/);

  const latePeak = analyzeStoryArc(mk([shot("establish", 3), ...chat(10), shot("chase", 6)]));
  assert.ok(latePeak.curve.peak.share > 0.8);
  assert.equal(check(latePeak, "Strongest moment").status, "PASS");
  // A wide range reached in one climb is a slope, not a level.
  assert.equal(latePeak.curve.swings, 1);
  assert.equal(check(latePeak, "Rise and fall").status, "INFO");
  assert.match(check(latePeak, "Rise and fall").en, /changes direction only once: one long slope/);
  assert.match(check(latePeak, "Rise and fall").zh, /只换了一次方向/);

  const level = analyzeStoryArc(mk([shot("establish", 3), ...chat(10)]));
  assert.ok(level.curve.high - level.curve.low < ARC_LIMITS.flatRange);
  assert.equal(check(level, "Rise and fall").status, "INFO");
  assert.match(check(level, "Rise and fall").en, /the film plays at one level/);

  // Fifteen seconds of calm talk, eighteen of chase: a sag, then a peak that never lets go.
  const lopsided = analyzeStoryArc(mk([shot("establish", 3), ...chat(5), ...Array.from({ length: 6 }, () => shot("chase", 3)), shot("button", 3)]));
  assert.deepEqual(notes(lopsided).filter((n) => ["Breathing room", "Sag"].includes(n)), ["Breathing room", "Sag"]);
  assert.match(check(lopsided, "Breathing room").en, /stays high for \d+(\.\d+)?s/);
  assert.match(check(lopsided, "Sag").en, /stays low for \d+(\.\d+)?s/);
  assert.equal(lopsided.shots.filter((r) => r.news.includes("action")).length, 1, "the same action repeated is not new each time");

  // Quiet, loud, quiet, loud: nothing to report.
  const waves = analyzeStoryArc(mk([shot("establish", 3), ...chat(2), shot("chase", 4), ...chat(2), shot("standoff", 4), ...chat(2), shot("chase", 4), shot("button", 3)]));
  assert.equal(check(waves, "Rise and fall").status, "PASS");
  assert.ok(waves.curve.swings >= ARC_LIMITS.minSwings);
  assert.equal(check(waves, "Breathing room"), undefined);
  assert.equal(check(waves, "Sag"), undefined);
});

test("scenes end on something open, and the film leaves soon after its last turn", () => {
  const street = { scene: 2, backdrop: "street" };
  const second = [shot("establish", 3, street), talk("a", "Fine.", "calm", 3, street), shot("gag", 3, street), shot("button", 3, street)];
  const closed = analyzeStoryArc(mk([shot("establish", 3), shot("realize", 3), ...chat(4), ...second]));
  assert.deepEqual(closed.shots.map((r) => r.segment), [0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
  assert.ok(closed.shots[6].news.includes("place"), "a new scene is a new place");
  assert.equal(check(closed, "Scene endings").status, "INFO");
  assert.match(check(closed, "Scene endings").en, /^Scene 1 ends with nothing open/);
  assert.deepEqual(check(closed, "Scene endings").shots, ["shot_06"]);

  const open = analyzeStoryArc(mk([shot("establish", 3), shot("realize", 3), ...chat(3), talk("b", "Who is that?", "calm"), ...second]));
  assert.equal(check(open, "Scene endings").status, "PASS");
  assert.equal(check(analyzeStoryArc(mk([shot("establish", 3), ...chat(4)])), "Scene endings"), undefined, "one scene has no scene change");

  const dragging = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Fine.", "calm"), shot("gag", 3), ...chat(10)]));
  assert.equal(dragging.tailSec, 30);
  assert.equal(check(dragging, "Tail").status, "INFO");
  const tight = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Fine.", "calm"), shot("gag", 3), ...chat(6), shot("button", 3), shot("cta", 3)]));
  assert.equal(tight.tailSec, 3);
  assert.equal(check(tight, "Tail").status, "PASS");
});

test("the report: markdown section, summary line and chart", () => {
  const arc = directStory(parseScreenplay(BILL_SCRIPT)).arc;

  const zh = formatStoryArc(arc, "zh", { image: "story_arc.svg" });
  for (const part of ["## 故事起伏与注意力", "![故事起伏](story_arc.svg)", "### 提示", "### 逐镜头", "### 转折", "| 开头的问题 | 好 |", "再看看"]) assert.ok(zh.includes(part), `zh report has ${part}`);
  const en = formatStoryArc(arc, "en");
  for (const part of ["## Story arc and attention", "### Notes", "### Shot by shot", "### Turns", "| Opening question | ok |", "look again", "fortune flips"]) assert.ok(en.includes(part), `en report has ${part}`);
  assert.ok(!en.includes("!["), "no chart link unless a chart was written");
  assert.equal(en.split("\n").filter((l) => /^\d\d +\d+\.\ds [█░]{10} \d\.\d\d /.test(l)).length, arc.shots.length, "one bar per shot");
  assert.equal(en.split("\n").filter((l) => /^\| \d+ \| shot_\d+ \|/.test(l)).length, arc.turns.length, "one row per turn");
  assert.ok(!/undefined|NaN/.test(zh + en));

  assert.match(storyArcSummary(arc, "en"), /^\d+ turns · 3 fortune flips · strongest moment at \d+% · 2 notes to look at again$/);
  assert.match(storyArcSummary(arc, "zh"), /^转折 \d+ 次 · 主角处境反转 3 次 · 最强的一刻在 \d+% · 2 处值得回头再看$/);
  const calm = analyzeStoryArc(mk([shot("establish", 3), talk("a", "Is it?", "calm"), shot("gag", 3)]));
  assert.match(storyArcSummary(calm, "en"), /^1 turn · 0 fortune flips · /, "singular and plural read naturally");

  const svg = storyArcSvg(arc, "en", "Tom & Jerry <test>");
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[\s\S]*<\/svg>$/);
  assert.ok(svg.includes("Tom &amp; Jerry &lt;test&gt;"), "the title is escaped");
  assert.equal((svg.match(/r="6\.5"/g) || []).length, arc.turns.length, "one numbered marker per turn");
  assert.ok(svg.includes("Mo's fortune (up is good)") && svg.includes("Noob's fortune"));
  assert.ok(svg.includes("First trouble:"), "the notes to look at are printed under the chart");
  assert.ok(!/undefined|NaN/.test(svg));
  assert.ok(storyArcSvg(arc, "zh").includes("故事起伏与注意力"), "a default title when none is given");
  const clean = { ...arc, checks: arc.checks.filter((c) => c.status === "PASS") };
  assert.ok(storyArcSvg(clean, "en").includes("Nothing to look at again."));
  assert.match(storyArcSummary(clean, "zh"), /没有需要回看的地方$/);
});

test("the director ends the shot list with the story arc and keeps the spec as it was", () => {
  const plain = directStory(parseScreenplay(BILL_SCRIPT));
  assert.ok(plain.arc.applicable);
  assert.ok(plain.notes.includes("- 故事起伏: 转折"), "the header carries the one-line summary");
  assert.ok(plain.notes.includes("## 故事起伏与注意力"));
  assert.ok(plain.notes.indexOf("## 故事起伏与注意力") > plain.notes.indexOf("> 规则："), "the section comes after the shot table");
  assert.ok(!plain.notes.includes("!["), "no chart link unless the caller wrote a chart");

  const en = directStory(parseScreenplay(BILL_SCRIPT), { lang: "en", arcImage: "charts/story_arc.svg" });
  assert.ok(en.notes.includes("- Story arc: "));
  assert.ok(en.notes.includes("## Story arc and attention"));
  assert.ok(en.notes.includes("![Story arc](charts/story_arc.svg)"));
  assert.deepEqual(en.spec, plain.spec, "the arc options change the notes, never the spec");
  assert.ok(!JSON.stringify(plain.spec).includes("storyArc") && !("arc" in plain.spec), "nothing about the arc is written into the spec");

  assert.ok(formatShotList(plain.spec, [], [], "en").includes("## Story arc and attention"), "formatShotList works without a precomputed arc");
  const legacy = readJson("templates", "custom_story_spec.json");
  assert.equal(analyzeStoryArc(legacy).applicable, false);

  // The two shipped director examples read as stories with turns and a cold open that is paid.
  for (const name of ["director-subway-seat-war", "director-last-cake"]) {
    const arc = analyzeStoryArc(readJson("examples", name, "episode.json"));
    assert.equal(arc.applicable, true, name);
    assert.ok(arc.turns.length >= 3 && arc.reversals.length >= 1, `${name}: ${arc.turns.length} turns, ${arc.reversals.length} flips`);
    assert.ok(arc.hook.teaser && arc.hook.paidAt, `${name}: the cold open is paid`);
    assert.equal(arc.hero, "mo", name);
    for (const lang of ["en", "zh"]) assert.ok(fs.existsSync(path.join(ROOT, "examples", name, "assets", `story_arc.${lang}.svg`)), `${name} ships its ${lang} chart`);
  }
});

test("Gate 13 reports the story arc next to the verdict without changing it", () => {
  const dir = tmpDir();
  try {
    const { spec } = directStory(parseScreenplay(FLAT_SCRIPT));
    const gate = inspectStoryArc(spec);
    assert.equal(gate.applicable, true);
    assert.equal(gate.status, "INFO");
    assert.ok(gate.checks.length >= 5);
    assert.ok(gate.checks.every((c) => ["PASS", "INFO"].includes(c.status) && c.gate && c.reasonEn && c.reasonZh && Array.isArray(c.shots)), "advisory: PASS or INFO only");
    assert.equal(gate.metrics.turns, 0);
    assert.equal(gate.metrics.fortuneFlips, 0);
    assert.equal(gate.metrics.hero, "mo");

    const file = path.join(dir, "episode.json");
    fs.writeFileSync(file, JSON.stringify(spec));
    const rep = inspectPackageFile(file);
    assert.equal(rep.storyStatus, "INFO");
    assert.deepEqual(rep.storyChecks, gate.checks);
    assert.deepEqual(rep.storyMetrics, gate.metrics);
    const gates = [rep.geometryStatus, rep.actingStatus, rep.cinematicStatus];
    assert.equal(rep.overallStatus, gates.includes("FAIL") ? "FAIL" : gates.includes("WARN") ? "WARN" : "PASS", "the verdict comes from gates 1-11 only");

    const cli = spawnSync(process.execPath, [path.join(ROOT, "scripts", "drift_check.mjs"), "--pack", file], { encoding: "utf8" });
    assert.match(cli.stdout, /\*\*Story Arc Gate \(13, advisory\)\*\*: `INFO`/);
    assert.match(cli.stdout, /INFO Turns \/ 转折: No turns in \d+s/);

    const legacy = inspectPackageFile(path.join(ROOT, "templates", "custom_story_spec.json"));
    assert.equal(legacy.storyStatus, "N/A");
    assert.deepEqual(legacy.storyChecks, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command lines: story_arc.mjs on a spec, and the chart the director writes", () => {
  const dir = tmpDir();
  const node = (...args) => spawnSync(process.execPath, args, { encoding: "utf8" });
  try {
    const script = path.join(dir, "script.txt");
    fs.writeFileSync(script, BILL_SCRIPT);
    const spec = path.join(dir, "ep", "episode.json");

    const directed = node(path.join(ROOT, "scripts", "director.mjs"), "--script", script, "--out", spec, "--lang", "en");
    assert.equal(directed.status, 0, directed.stderr);
    assert.match(directed.stdout, /story: \d+ turns · 3 fortune flips/);
    assert.match(directed.stdout, /NOTE: First trouble: /);
    const chart = path.join(dir, "ep", "story_arc.svg");
    assert.match(fs.readFileSync(chart, "utf8"), /^<svg[\s\S]*Who Pays for Tea[\s\S]*<\/svg>$/);
    assert.ok(fs.readFileSync(path.join(dir, "ep", "shotlist.md"), "utf8").includes("![Story arc](story_arc.svg)"));
    const withChart = fs.readFileSync(spec, "utf8");

    const bare = node(path.join(ROOT, "scripts", "director.mjs"), "--script", script, "--out", path.join(dir, "bare", "episode.json"), "--no-arc");
    assert.equal(bare.status, 0, bare.stderr);
    assert.ok(!fs.existsSync(path.join(dir, "bare", "story_arc.svg")), "--no-arc writes no chart");
    const bareNotes = fs.readFileSync(path.join(dir, "bare", "shotlist.md"), "utf8");
    assert.ok(bareNotes.includes("## 故事起伏与注意力") && !bareNotes.includes("!["), "the notes stay, the picture link goes");
    assert.equal(fs.readFileSync(path.join(dir, "bare", "episode.json"), "utf8"), withChart, "the spec is the same with or without the chart");

    const moved = node(path.join(ROOT, "scripts", "director.mjs"), "--script", script, "--out", path.join(dir, "moved", "episode.json"), "--arc", path.join(dir, "moved", "charts", "arc.svg"));
    assert.equal(moved.status, 0, moved.stderr);
    assert.ok(fs.existsSync(path.join(dir, "moved", "charts", "arc.svg")));
    assert.ok(fs.readFileSync(path.join(dir, "moved", "shotlist.md"), "utf8").includes("](charts/arc.svg)"));

    const json = node(path.join(ROOT, "scripts", "director.mjs"), "--script", script, "--json");
    assert.equal(JSON.parse(json.stdout).arc.turns.length >= 3, true, "--json carries the arc");

    const md = path.join(dir, "out", "arc.md");
    const svg = path.join(dir, "out", "pics", "arc.svg");
    const arc = node(path.join(ROOT, "scripts", "story_arc.mjs"), "--spec", spec, "--out", md, "--svg", svg, "--lang", "en");
    assert.equal(arc.status, 0, arc.stderr);
    assert.ok(fs.readFileSync(md, "utf8").includes("![Story arc](pics/arc.svg)"));
    assert.match(fs.readFileSync(svg, "utf8"), /^<svg/);
    const asJson = node(path.join(ROOT, "scripts", "story_arc.mjs"), "--spec", spec, "--json");
    assert.equal(JSON.parse(asJson.stdout).status, "INFO");
    const printed = node(path.join(ROOT, "scripts", "story_arc.mjs"), "--spec", path.join(ROOT, "templates", "custom_story_spec.json"));
    assert.equal(printed.status, 0);
    assert.match(printed.stdout, /无法估算/);
    assert.equal(node(path.join(ROOT, "scripts", "story_arc.mjs")).status, 1, "no spec: usage and a non-zero exit");
    assert.equal(node(path.join(ROOT, "scripts", "story_arc.mjs"), "--help").status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("every script a bundled script imports is bundled too", () => {
  assert.ok(BUNDLE_FILES.includes("scripts/story_arc.mjs"));
  assert.ok(BUNDLE_FILES.includes("references/story-design.md"));
  for (const rel of BUNDLE_FILES.filter((f) => /^scripts\/.*\.mjs$/.test(f))) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*)["']\.\/([\w.-]+\.mjs)["']/g)) {
      assert.ok(BUNDLE_FILES.includes(`scripts/${m[1]}`), `${rel} imports ./${m[1]}, which is not in the skill bundle`);
    }
  }
});
