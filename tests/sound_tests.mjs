import test from "node:test";
import assert from "node:assert/strict";

import { MUSIC_MOODS, MOOD_GUIDE, SFX_CUES, SFX_GUIDE, addMusic, addSfx, makeRng, resolveMood, suggestMood, SR } from "../scripts/sound_kit.mjs";
import { buildSoundtrack, buildEditTimeline, planShotDurations, resolveQualityProfile, SCORE_MOODS } from "../scripts/edit_pipeline.mjs";
import { parseScreenplay, directStory } from "../scripts/director.mjs";

const scoreOf = (mood, sec = 6, opts = {}) => {
  const n = Math.ceil(sec * SR) + SR;
  const bus = { padL: new Float32Array(n), padR: new Float32Array(n), low: new Float32Array(n), perc: new Float32Array(n) };
  addMusic(bus, sec, () => 0.75, () => "", mood, makeRng(0.42), opts);
  const mono = new Float32Array(n);
  for (let i = 0; i < n; i++) mono[i] = bus.padL[i] + bus.padR[i] + bus.low[i] + bus.perc[i];
  return mono;
};
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

test("score: 20 moods, each with a guide line, and each sounds different", { timeout: 120_000 }, () => {
  assert.equal(MUSIC_MOODS.length, 20);
  assert.deepEqual(SCORE_MOODS, MUSIC_MOODS, "edit_pipeline re-exports the same list");
  for (const m of MUSIC_MOODS) assert.ok(MOOD_GUIDE[m], `guide line for ${m}`);
  const renders = Object.fromEntries(MUSIC_MOODS.map((m) => [m, scoreOf(m)]));
  for (const [m, a] of Object.entries(renders)) assert.ok(rms(a) > 0.02, `${m} is audible`);
  // Normalised correlation between two moods: identical renders would score 1.
  const corr = (a, b) => {
    let ab = 0;
    let aa = 0;
    let bb = 0;
    for (let i = 0; i < a.length; i++) {
      ab += a[i] * b[i];
      aa += a[i] * a[i];
      bb += b[i] * b[i];
    }
    return ab / Math.sqrt(aa * bb);
  };
  for (const [x, y] of [["comedy", "upbeat"], ["lofi", "cozy"], ["sad", "drama"], ["sneaky", "mystery"], ["chiptune", "comedy"], ["trap", "action"]]) {
    assert.ok(corr(renders[x], renders[y]) < 0.6, `${x} and ${y} differ`);
  }
});

test("score: the lead melody rests while someone speaks", () => {
  const quiet = scoreOf("upbeat", 8, { speakingAt: () => true });
  const free = scoreOf("upbeat", 8, { speakingAt: () => false });
  const lead = free.map((x, i) => x - quiet[i]);
  assert.ok(rms(lead) > 0.004, `the lead plays between lines (${rms(lead).toFixed(4)})`);

});

test("mood names: aliases resolve, unknown words do not", () => {
  assert.equal(resolveMood("Happy"), "upbeat");
  assert.equal(resolveMood("heist"), "sneaky");
  assert.equal(resolveMood("8bit"), "chiptune");
  assert.equal(resolveMood("victory"), "triumph");
  assert.equal(resolveMood("lofi"), "lofi");
  assert.equal(resolveMood("auto"), "");
});

test("sound effects: every cue is audible and fits its 2.8 s slot", () => {
  assert.ok(SFX_CUES.length >= 80, `${SFX_CUES.length} names`);
  const grouped = new Set(Object.values(SFX_GUIDE).flat());
  assert.ok(grouped.size >= 74, `${grouped.size} cues in the guide`);
  const buf = new Float32Array(Math.ceil(SR * 3.2));
  const rng = makeRng(0.7);
  for (const cue of SFX_CUES) {
    buf.fill(0);
    addSfx(buf, cue, 0, rng);
    let peak = 0;
    let last = 0;
    for (let i = 0; i < buf.length; i++) {
      if (Math.abs(buf[i]) > peak) peak = Math.abs(buf[i]);
      if (buf[i] !== 0) last = i;
    }
    assert.ok(peak > 0.05, `${cue} is audible (${peak.toFixed(3)})`);
    assert.ok(last <= SR * 2.8, `${cue} ends inside 2.8 s (${(last / SR).toFixed(2)} s)`);
  }
});

test("suggestMood reads the story, and one stray word keeps the tone", () => {
  assert.equal(suggestMood(["She cried and said goodbye", "我好想你，对不起"], "comedy").mood, "sad");
  assert.equal(suggestMood(["shh, quietly steal the cake", { text: "嘘", emotion: "sus" }], "comedy").mood, "sneaky");
  assert.equal(suggestMood(["The founder launched the product to its first users", "创业公司融资"], "cozy").mood, "upbeat");
  assert.equal(suggestMood(["That is so funny", "I lost my pencil"], "comedy").mood, "comedy");
  assert.equal(suggestMood([], "").mood, "comedy");
});

const SPEC = (extra = {}) => ({
  slug: "sound-test",
  tone: "comedy",
  fps: 24,
  cast: [{ id: "a" }, { id: "b" }],
  shots: [
    { durationSec: 3, scene: 1, dialogue: [{ speaker: "a", zh: "这是我的蛋糕！", en: "This cake is mine!", start: 0.3, dur: 1.6 }] },
    { durationSec: 3, scene: 1, dialogue: [{ speaker: "b", zh: "不，是我的。", en: "No, it's mine.", start: 0.3, dur: 1.4 }] },
    { durationSec: 3, scene: 2 },
    { durationSec: 3, scene: 2, dialogue: [{ speaker: "a", zh: "好吧……", en: "Fine...", start: 0.3, dur: 1.2 }] }
  ],
  ...extra
});
const timelineOf = (spec) => buildEditTimeline(spec, planShotDurations(spec), resolveQualityProfile(spec));

test("voice-first mix: the voice sits well over the bed while speaking", () => {
  const spec = SPEC();
  const report = {};
  const wav = buildSoundtrack(spec, timelineOf(spec), { report });
  assert.ok(wav.length > 44 + SR * 4 * 10, "a stereo wav of the episode");
  assert.equal(report.mood, "comedy");
  assert.ok(report.voiceOverBedLu >= 6, `voice blips ${report.voiceOverBedLu} LU over the bed`);
  const loud = {};
  buildSoundtrack({ ...spec, audio: { musicGapLu: 0, duckDb: 0 } }, timelineOf(spec), { report: loud });
  assert.ok(report.voiceOverBedLu > loud.voiceOverBedLu + 4, "musicGapLu and duckDb move the bed down");
});

test("score switches mood per shot and picks one itself with auto", () => {
  const switched = SPEC();
  switched.shots[2].music = { mood: "sad" };
  const r1 = {};
  buildSoundtrack(switched, timelineOf(switched), { report: r1 });
  assert.deepEqual(r1.segments.map((g) => g.mood), ["comedy", "sad"]);

  const auto = SPEC({ audio: { mood: "auto" }, titleEn: "Secret heist", logline: "Two friends sneak in quietly to steal the last cake" });
  const r2 = {};
  buildSoundtrack(auto, timelineOf(auto), { report: r2 });
  assert.equal(r2.moodSource, "auto");
  assert.equal(r2.mood, "sneaky");
});

test("director: MUSIC header sets the score and a scene MUSIC line switches it", () => {
  const script = `TITLE: 测试 / Test
TONE: comedy
MUSIC: lofi
CAST: mo=commuter:Mo:grin, noob=noob:Noob:deadpan
## SCENE cafe | 下午 / Afternoon | mo:left noob:right
[establish]
mo: 今天好安静 / So quiet today
## SCENE cafe | 晚上 / Evening | mo:left noob:right
MUSIC: triumph
[establish]
noob: 我们赢了！ / We won! (excited)
[celebrate noob]`;
  const { spec } = directStory(parseScreenplay(script));
  assert.equal(spec.audio.mood, "lofi");
  const moods = spec.shots.map((s) => s.music && s.music.mood).filter(Boolean);
  assert.deepEqual(moods, ["lofi", "triumph"]);
  const report = {};
  buildSoundtrack(spec, timelineOf(spec), { report });
  assert.deepEqual(report.segments.map((g) => g.mood), ["lofi", "triumph"]);
});
