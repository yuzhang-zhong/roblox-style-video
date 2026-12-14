/**
 * sound_kit.mjs
 * The synthesized music and sound-effect library used by the soundtrack (edit_pipeline.mjs).
 * Everything here is generated from oscillators and noise at render time, so every score and
 * effect is original audio with no samples, recordings or third-party licences: it can be used
 * commercially like the rest of the project (MIT).
 *
 * - 20 score moods (MUSIC_MOODS), each a chord progression, tempo and an arrangement style
 *   (lo-fi, chiptune, sneaky pizzicato, sad piano, music box, brass march, funk, trap,
 *   explainer pluck …). A seeded lead melody plays only between spoken lines.
 * - About 75 sound-effect cues (SFX_CUES).
 * - suggestMood(): picks a mood from the story's words and feelings when the episode asks
 *   for "auto".
 */

export const SR = 44100;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function makeRng(seed = 1) {
  let s = (Math.floor(seed * 2147483646) || 1) >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const semi = (f, n) => f * Math.pow(2, n / 12);
const CHORD_SHAPES = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dom7: [0, 4, 7, 10],
  add9: [0, 4, 7, 14]
};
export function chordTones(rootHz, quality) {
  return (CHORD_SHAPES[quality] || CHORD_SHAPES.maj).map((n) => semi(rootHz, n));
}

export function addTone(buf, startSec, durSec, freqFn, amp, envFn, wave = "sine") {
  const s0 = Math.floor(startSec * SR);
  const n = Math.floor(durSec * SR);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const idx = s0 + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SR;
    phase += (2 * Math.PI * freqFn(t)) / SR;
    let w;
    if (wave === "square") w = Math.sin(phase) > 0 ? 0.6 : -0.6;
    else if (wave === "tri") w = (2 / Math.PI) * Math.asin(Math.sin(phase));
    else if (wave === "soft") w = Math.sin(phase) + 0.25 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
    else if (wave === "saw") w = 0.55 * (Math.sin(phase) + Math.sin(2 * phase) / 2 + Math.sin(3 * phase) / 3 + Math.sin(4 * phase) / 4 + Math.sin(5 * phase) / 5 + Math.sin(6 * phase) / 6);
    else w = Math.sin(phase);
    buf[idx] += w * amp * envFn(t, durSec);
  }
}

export function addNoise(buf, startSec, durSec, amp, envFn, rng, color = "white", sweep = null) {
  const s0 = Math.floor(startSec * SR);
  const n = Math.floor(durSec * SR);
  let lp = 0;
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const idx = s0 + i;
    if (idx < 0 || idx >= buf.length) continue;
    const t = i / SR;
    let x = rng() * 2 - 1;
    if (color === "high") {
      const y = x - prev;
      prev = x;
      x = y * 0.6;
    } else if (color === "low" || sweep) {
      const cutoff = sweep ? sweep(t, durSec) : 0.08;
      lp += (x - lp) * clamp(cutoff, 0.002, 1);
      x = lp * (sweep ? 1.6 : 2.2);
    }
    buf[idx] += x * amp * envFn(t, durSec);
  }
}

export const envDecay = (k) => (t) => Math.exp(-t * k);
export const envAD = (a, k) => (t) => (t < a ? t / a : Math.exp(-(t - a) * k));
export const envBell = (t, d) => Math.sin(Math.PI * clamp(t / d, 0, 1)) ** 2;


// ---------------------------------------------------------------------------------------
// Drum and instrument voices shared by the arrangement styles
// ---------------------------------------------------------------------------------------

const kick = (b, t, a = 0.5) => addTone(b, t, 0.22, (x) => 45 + 90 * Math.exp(-x * 30), a, envDecay(16));
const snare = (b, t, a, rng) => {
  addNoise(b, t, 0.18, a, envDecay(24), rng, "white");
  addTone(b, t, 0.12, () => 190, a * 0.6, envDecay(26));
};
const clap = (b, t, a, rng) => {
  for (let i = 0; i < 3; i++) addNoise(b, t + i * 0.011, 0.12, a * (i === 2 ? 1 : 0.6), envDecay(i === 2 ? 22 : 90), rng, "high");
};
const hat = (b, t, a, rng) => addNoise(b, t, 0.05, a, envDecay(85), rng, "high");
const shaker = (b, t, a, rng) => addNoise(b, t, 0.07, a, envAD(0.02, 45), rng, "high");
const bell = (b, t, f, a, d = 1.2) => {
  addTone(b, t, d, () => f, a, envAD(0.003, 3.2));
  addTone(b, t, d * 0.6, () => f * 2.76, a * 0.35, envAD(0.002, 7));
};
const pluck = (b, t, f, a, k = 10, wave = "tri") => addTone(b, t, 0.6, () => f, a, envAD(0.004, k), wave);

// ---------------------------------------------------------------------------------------
// Score moods
// ---------------------------------------------------------------------------------------

/**
 * Each mood: root (Hz), chords [[semitones from root, shape]], bpm, arrangement style, and
 * optionally a lead wave (the melody that plays between spoken lines) and a pad level.
 * The first seven are the original moods and sound as before.
 */
export const PROGRESSIONS = {
  comedy: { root: 261.63, chords: [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]], bpm: 118, lead: "tri" },
  cozy: { root: 261.63, chords: [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]], bpm: 96, lead: "soft" },
  drama: { root: 220.0, chords: [[0, "min"], [8, "maj"], [3, "maj"], [10, "maj"]], bpm: 84 },
  tension: { root: 220.0, chords: [[0, "min"], [0, "min"], [8, "maj"], [7, "maj"]], bpm: 76 },
  action: { root: 220.0, chords: [[0, "min"], [10, "maj"], [8, "maj"], [10, "maj"]], bpm: 136 },
  horror: { root: 207.65, chords: [[0, "min"], [1, "maj"], [0, "min"], [6, "dim"]], bpm: 68 },
  // Trailer writing: a low drone, a sixteenth-note ostinato and taiko hits.
  epic: { root: 293.66, chords: [[0, "min"], [8, "maj"], [3, "maj"], [10, "maj"]], bpm: 100, style: "epic" },
  // Added in 1.14.0.
  upbeat: { root: 293.66, chords: [[0, "maj"], [7, "maj"], [9, "min"], [5, "maj"]], bpm: 112, style: "pluck", lead: "tri", pad: 0.6 },
  lofi: { root: 220.0, chords: [[5, "maj7"], [4, "min7"], [2, "min7"], [0, "min7"]], bpm: 80, style: "lofi", lead: "soft", pad: 0.8 },
  chiptune: { root: 261.63, chords: [[0, "maj"], [9, "min"], [5, "maj"], [7, "maj"]], bpm: 140, style: "chip", lead: "square", pad: 0.35 },
  sneaky: { root: 220.0, chords: [[0, "min"], [0, "min"], [5, "min"], [7, "dom7"]], bpm: 104, style: "pizz", lead: "tri", pad: 0.45 },
  sad: { root: 196.0, chords: [[0, "min"], [8, "maj"], [5, "min"], [7, "sus4"]], bpm: 70, style: "piano", lead: "soft", pad: 0.7 },
  romance: { root: 349.23, chords: [[0, "maj7"], [9, "min7"], [2, "min7"], [7, "dom7"]], bpm: 88, style: "musicbox", lead: "sine", pad: 0.8 },
  triumph: { root: 261.63, chords: [[0, "maj"], [5, "maj"], [7, "maj"], [0, "maj"]], bpm: 120, style: "brass", lead: "saw", pad: 0.6 },
  funky: { root: 246.94, chords: [[0, "min7"], [0, "min7"], [5, "dom7"], [7, "min7"]], bpm: 108, style: "funk", pad: 0.4 },
  mystery: { root: 233.08, chords: [[0, "min"], [3, "maj"], [8, "maj"], [7, "sus4"]], bpm: 72, style: "celesta", pad: 0.9 },
  circus: { root: 261.63, chords: [[0, "maj"], [7, "dom7"], [7, "dom7"], [0, "maj"]], bpm: 150, style: "oompah", lead: "square", pad: 0.3 },
  dreamy: { root: 261.63, chords: [[0, "add9"], [9, "min7"], [5, "maj7"], [7, "sus2"]], bpm: 76, style: "dream", lead: "sine", pad: 1 },
  chase: { root: 196.0, chords: [[0, "min"], [8, "maj"], [10, "maj"], [7, "maj"]], bpm: 160, style: "chase", pad: 0.5 },
  trap: { root: 207.65, chords: [[0, "min"], [8, "maj"], [3, "maj"], [7, "min"]], bpm: 140, style: "trap", lead: "sine", pad: 0.5 }
};

/** Other words that select a mood (audio.mood, MUSIC:, MOOD:, music.mood). */
export const MOOD_ALIASES = {
  happy: "upbeat", bright: "upbeat", explainer: "upbeat", business: "upbeat", vlog: "upbeat", tutorial: "upbeat", corporate: "upbeat",
  chill: "lofi", relaxed: "lofi", study: "lofi", calm: "lofi",
  game: "chiptune", "8bit": "chiptune", retro: "chiptune", arcade: "chiptune", pixel: "chiptune",
  mischief: "sneaky", heist: "sneaky", sneak: "sneaky", prank: "sneaky", sus: "sneaky",
  emotional: "sad", melancholy: "sad", sorrow: "sad", lonely: "sad",
  love: "romance", sweet: "romance", cute: "romance", crush: "romance",
  victory: "triumph", win: "triumph", heroic: "triumph", celebrate: "triumph", hero: "triumph",
  groove: "funky", dance: "funky", funk: "funky", swagger: "funky",
  suspense: "tension", spooky: "mystery", detective: "mystery", puzzle: "mystery",
  silly: "circus", clown: "circus", goofy: "circus", chaos: "circus",
  magic: "dreamy", fantasy: "dreamy", dream: "dreamy", wonder: "dreamy", flashback: "dreamy",
  pursuit: "chase", run: "chase", race: "chase",
  hiphop: "trap", flex: "trap", cool: "trap", street: "trap",
  fight: "action", battle: "action", trailer: "epic", scary: "horror"
};

/** Score moods accepted anywhere a mood is (aliases resolve to these). */
export const MUSIC_MOODS = Object.keys(PROGRESSIONS);

/** One line per mood for documentation, the shot list and the agent choosing a score. */
export const MOOD_GUIDE = {
  comedy: "bouncy major pop: everyday gags and mix-ups",
  cozy: "warm, gentle: cafés, home, slice of life",
  drama: "minor, slow: arguments, serious turns",
  tension: "minor pulse: waiting, a standoff, a countdown",
  action: "driving minor rock: fights, obbies, races",
  horror: "dark, dissonant: DOORS-style scares",
  epic: "trailer drone, ostinato and taiko: big reveals, intros",
  upbeat: "bright plucks and claps, light under a voice: explainers, business and tech stories, vlogs",
  lofi: "swung, dusty, relaxed: study, late night, calm talk",
  chiptune: "8-bit square arps: games, levels, scores and power-ups",
  sneaky: "staccato pizzicato walk: pranks, heists, sneaking, someone hiding something",
  sad: "slow piano arpeggios: loss, failure, missing someone",
  romance: "music box over soft seventh chords: crushes, cute moments, gifts",
  triumph: "brass and march snare: winning, a comeback, a launch",
  funky: "slap bass and claps: swagger, dance, showing off",
  mystery: "celesta over a low pulse: clues, secrets, a puzzle",
  circus: "oom-pah tuba: slapstick, chaos, everything going wrong",
  dreamy: "shimmering arpeggios: magic, wishes, flashbacks",
  chase: "fast driving bass and rolls: being chased, running late",
  trap: "half-time 808 and hat rolls: cool, flexing, street"
};

export function resolveMood(m) {
  const k = String(m || "").toLowerCase().trim();
  if (PROGRESSIONS[k]) return k;
  if (MOOD_ALIASES[k]) return MOOD_ALIASES[k];
  return "";
}

// Keywords (English and Chinese) that point to a mood, for suggestMood().
const MOOD_WORDS = {
  sad: /\b(sad|cry|cries|crying|tears?|lonely|miss(?:ed|ing)? (?:you|her|him)|goodbye|lost|failed|sorry|grief)\b|哭|伤心|难过|眼泪|想你|再见|失去|失败|对不起|孤单|遗憾/i,
  romance: /\b(love|crush|date|kiss|heart|blush|cute|gift|valentine)\b|喜欢你|爱|约会|心动|脸红|礼物|表白|可爱/i,
  triumph: /\b(win|won|victory|champion|did it|first place|launch(?:ed)?|success|finally)\b|赢|胜利|冠军|成功|第一名|终于|上线|发布/i,
  sneaky: /\b(sneak|secret(?:ly)?|hide|hiding|steal|prank|shh+|quiet(?:ly)?|tiptoe|heist)\b|偷偷|悄悄|嘘|藏|偷|恶作剧|秘密/i,
  mystery: /\b(clue|mystery|who did|detective|strange|weird|puzzle|unknown)\b|线索|神秘|谁干的|侦探|奇怪|谜/i,
  chase: /\b(run!?|chase|hurry|late|faster|catch|escape|race)\b|快跑|追|来不及|迟到|赶紧|逃|比赛/i,
  horror: /\b(ghost|monster|scream|dark|creepy|blood)\b|鬼|怪物|尖叫|恐怖|好黑/i,
  action: /\b(fight|battle|attack|sword|boss|punch)\b|打架|战斗|攻击|剑|老板战/i,
  chiptune: /\b(level ?up|game|coins?|score|respawn|obby|power[- ]?up|lag)\b|升级|游戏|金币|分数|重生|跑酷|卡了/i,
  lofi: /\b(study|homework|night|rain|relax|sleepy|coffee)\b|学习|作业|深夜|下雨|放松|困|咖啡/i,
  upbeat: /\b(how to|tips?|startup|product|users?|business|revenue|founder|app|open[- ]source|tutorial)\b|教程|技巧|创业|产品|用户|营收|创始人|开源|融资|公司/i,
  circus: /\b(oops|disaster|chaos|mess|oh no|everything)\b|完了|翻车|乱套|糟了|一团糟/i,
  funky: /\b(dance|groove|swag|drip|outfit|flex)\b|跳舞|穿搭|显摆|帅/i,
  dreamy: /\b(magic|wish|dream|remember|flashback|stars?)\b|魔法|许愿|梦|回忆|星星/i
};
const EMOTION_MOODS = {
  sad: "sad", cry: "sad", crying: "sad", tears: "sad", lonely: "sad",
  love: "romance", blush: "romance", shy: "romance",
  scared: "horror", terrified: "horror", fear: "tension", nervous: "tension", worried: "tension",
  angry: "drama", rage: "drama", furious: "drama",
  excited: "upbeat", happy: "upbeat", proud: "triumph", triumphant: "triumph",
  sus: "sneaky", sneaky: "sneaky", smug: "funky", cool: "trap",
  panic: "chase", shocked: "circus", confused: "mystery", thinking: "mystery"
};

/**
 * Pick a score mood from the words of a story: the title, logline, dialogue lines and their
 * emotions, beats' text, plus the tone as a prior. Returns { mood, scores, reason }.
 * `items` is an array of strings or { text, emotion } objects.
 */
export function suggestMood(items = [], tone = "") {
  const scores = {};
  const add = (m, w) => {
    if (m) scores[m] = (scores[m] || 0) + w;
  };
  const toneMood = resolveMood(tone);
  if (toneMood) add(toneMood, 1.5);
  for (const it of items) {
    const text = typeof it === "string" ? it : `${it.text || ""} ${it.zh || ""} ${it.en || ""}`;
    const emo = typeof it === "string" ? "" : String(it.emotion || "").toLowerCase();
    for (const [m, re] of Object.entries(MOOD_WORDS)) {
      const hits = text.match(new RegExp(re.source, "gi"));
      if (hits) add(m, Math.min(3, hits.length));
    }
    if (EMOTION_MOODS[emo]) add(EMOTION_MOODS[emo], 0.8);
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const mood = ranked.length ? ranked[0][0] : toneMood || "comedy";
  const best = ranked.length ? ranked[0][1] : 0;
  // A single stray word does not move a scene off its tone.
  if (toneMood && mood !== toneMood && best < (scores[toneMood] || 0) + 0.5) return { mood: toneMood, scores, reason: "tone" };
  return { mood, scores, reason: ranked.length ? "words" : "default" };
}

// ---------------------------------------------------------------------------------------
// Arrangement styles: what plays in one bar besides the pad
// ---------------------------------------------------------------------------------------

function genericGroove(c) {
  const { bus, t0, beat, tones, rootHz, energyAt, muted, rng, b } = c;
  for (let q = 0; q < 8; q++) {
    const tb = t0 + q * (beat / 2);
    const eNow = energyAt(tb);
    if (muted(tb)) continue;
    if (eNow > 0.25 && (q % 4 === 0 || (eNow > 0.75 && q % 2 === 0))) addTone(bus.low, tb, beat * 0.9, () => rootHz / 4, 0.2, envAD(0.005, 5), "soft");
    if (eNow > 0.35 && q % 4 === 0) kick(bus.low, tb, 0.5);
    if (eNow > 0.7 && q % 4 === 2) snare(bus.perc, tb, 0.16, rng);
    if (eNow > 0.5) hat(bus.perc, tb, 0.05, rng);
    if (eNow > 0.55 && !c.epic) {
      const f = tones[(q + b) % 3] * (q % 4 === 3 ? 2 : 1);
      addTone(q % 2 === 0 ? bus.padL : bus.padR, tb, beat * 0.45, () => f, (0.03 + 0.02 * eNow) * 1.25, envAD(0.004, 9), "tri");
    }
  }
}

function epicGroove(c) {
  const { bus, t0, beat, tones, energyAt, muted, rng } = c;
  for (let s = 0; s < 16; s++) {
    const ts = t0 + s * (beat / 4);
    const eNow = energyAt(ts);
    if (muted(ts) || eNow < 0.3) continue;
    const f = tones[[0, 0, 2, 0, 1, 0, 2, 0][s % 8]];
    addTone(s % 2 === 0 ? bus.padL : bus.padR, ts, beat * 0.22, () => f, (0.03 + 0.03 * eNow) * (s % 4 === 0 ? 1.3 : 1), envAD(0.003, 16), "saw");
    if (s === 0 || s === 6 || s === 8 || (eNow > 0.7 && (s === 13 || s === 14))) {
      addTone(bus.low, ts, 0.5, (t) => 52 + 70 * Math.exp(-t * 22), 0.55 * (0.6 + 0.4 * eNow), envDecay(7), "soft");
      addNoise(bus.perc, ts, 0.25, 0.1, envDecay(14), rng, "low");
    }
  }
}

const side = (bus, k) => (k % 2 === 0 ? bus.padL : bus.padR);

const STYLES = {
  pluck(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (q % 2 === 0) kick(bus.low, t, q % 4 === 0 ? 0.42 : 0.3);
      if (e > 0.4 && (q === 2 || q === 6)) clap(bus.perc, t, 0.12, rng);
      shaker(bus.perc, t, 0.025 + 0.02 * e, rng);
      if (e > 0.6) shaker(bus.perc, t + beat / 4, 0.018, rng);
      // Pumping eighth-note bass: quiet on the beat, up on the "and".
      addTone(bus.low, t, beat * 0.45, () => rootHz / 2, q % 2 ? 0.16 : 0.08, envAD(0.01, 7), "soft");
      pluck(side(bus, q), t, tones[[0, 1, 2, 1, 2, 1, 0, 2][q] % tones.length] * 2, 0.03 + 0.015 * e, 11);
    }
  },
  lofi(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    const swing = beat * 0.09;
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2) + (q % 2 ? swing : 0);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (q === 0 || q === 5) addTone(bus.low, t, 0.18, (x) => 42 + 70 * Math.exp(-x * 26), 0.34, envDecay(14));
      if (q === 2 || q === 6) {
        addNoise(bus.perc, t, 0.16, 0.08, envDecay(20), rng, "low");
        addNoise(bus.perc, t, 0.08, 0.04, envDecay(40), rng, "white");
      }
      hat(bus.perc, t, q % 2 ? 0.02 : 0.03, rng);
      if (q === 0) addTone(bus.low, t, beat * 1.8, () => rootHz / 2, 0.15, envAD(0.02, 1.6), "soft");
      if (q === 5) addTone(bus.low, t, beat * 0.9, () => semi(rootHz, 7) / 2, 0.11, envAD(0.02, 3), "soft");
      if (q === 0 || q === 3) {
        // Electric-piano chord with a slow tremolo.
        for (const f of tones) addTone(side(bus, q), t, beat * 1.4, (x) => f * (1 + 0.002 * Math.sin(x * 30)), 0.022 + 0.01 * e, (x, d) => envAD(0.01, 2.2)(x) * (0.85 + 0.15 * Math.sin(x * 32)), "soft");
      }
    }
    // Vinyl crackle.
    for (let i = 0; i < 6; i++) {
      const t = t0 + rng() * c.bar;
      if (!muted(t)) addNoise(bus.perc, t, 0.004, 0.05 * rng(), envDecay(800), rng, "white");
    }
  },
  chip(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * (beat / 4);
      if (muted(t)) continue;
      const e = energyAt(t);
      addTone(side(bus, s), t, beat * 0.22, () => tones[s % tones.length] * 2, 0.018 + 0.012 * e, envAD(0.002, 14), "square");
      if (s % 2 === 0) addTone(bus.low, t, beat * 0.45, () => (s % 4 === 0 ? rootHz / 2 : rootHz), 0.1, envAD(0.002, 6), "square");
      if (s % 8 === 4 && e > 0.3) addNoise(bus.perc, t, 0.12, 0.13, envDecay(28), rng, "white");
      if (s % 8 === 0) addTone(bus.low, t, 0.12, (x) => 160 * Math.exp(-x * 30) + 50, 0.4, envDecay(24), "square");
      if (s % 2 === 1 && e > 0.5) hat(bus.perc, t, 0.025, rng);
    }
  },
  pizz(c) {
    const { bus, t0, beat, rootHz, tones, energyAt, muted, rng, b } = c;
    const walk = [0, 3, 7, 9];
    for (let q = 0; q < 4; q++) {
      const t = t0 + q * beat;
      if (muted(t)) continue;
      const e = energyAt(t);
      addTone(bus.low, t, beat * 0.5, () => semi(rootHz / 2, walk[(q + b) % 4]), 0.2, envAD(0.004, 12), "tri");
      if (q % 2 === 1) addNoise(bus.perc, t, 0.06, 0.09, envDecay(60), rng, "high"); // finger snap
      if (e > 0.35) pluck(side(bus, q), t + beat / 2, tones[(q + b) % tones.length] * 2, 0.03, 20);
      if (e > 0.65 && q === 3) pluck(side(bus, q + 1), t + beat * 0.75, tones[0] * 4, 0.02, 24);
    }
  },
  piano(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted } = c;
    const order = [0, 1, 2, 3, 2, 1, 2, 3];
    const notes = [rootHz / 2, tones[1 % tones.length], tones[2 % tones.length], tones[0] * 2];
    if (!muted(t0)) addTone(bus.low, t0, c.bar, () => rootHz / 4, 0.1, envAD(0.01, 0.9), "soft");
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t)) continue;
      const e = energyAt(t);
      const f = notes[order[q]];
      addTone(side(bus, q), t, beat * 2, () => f, 0.04 + 0.015 * e, envAD(0.003, 2.4), "tri");
      addTone(side(bus, q), t, beat * 1.2, () => f * 2, 0.008, envAD(0.002, 4), "sine");
    }
  },
  musicbox(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t)) continue;
      const e = energyAt(t);
      bell(side(bus, q), t, tones[[0, 2, 1, 3, 2, 1, 2, 0][q] % tones.length] * 4, 0.018 + 0.008 * e, 1);
      if (q === 0) {
        addTone(bus.low, t, beat * 1.9, () => rootHz / 2, 0.12, envAD(0.02, 1.4), "soft");
        kick(bus.low, t, 0.22);
      }
      if (q === 4) addTone(bus.low, t, beat * 1.9, () => semi(rootHz, 7) / 2, 0.1, envAD(0.02, 1.4), "soft");
      if (e > 0.4 && q === 4) addNoise(bus.perc, t, 0.3, 0.04, envAD(0.04, 8), rng, "low"); // brush
    }
  },
  brass(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (q === 0 || q === 3 || (e > 0.6 && q === 6)) {
        for (const f of tones) {
          addTone(bus.padL, t, beat * 0.7, () => f * 0.998, 0.022 + 0.012 * e, envAD(0.02, 5), "saw");
          addTone(bus.padR, t, beat * 0.7, () => f * 1.002, 0.022 + 0.012 * e, envAD(0.02, 5), "saw");
        }
      }
      if (q % 2 === 0) addTone(bus.low, t, beat * 0.9, () => (q % 4 === 0 ? rootHz / 4 : semi(rootHz, 7) / 4), 0.18, envAD(0.006, 4), "soft");
      if (q % 4 === 0) kick(bus.low, t, 0.45);
      if (q % 4 === 2) snare(bus.perc, t, 0.13, rng);
      if (q >= 6 && e > 0.5) for (let r = 0; r < 4; r++) snare(bus.perc, t + r * (beat / 8), 0.05, rng); // march roll
    }
  },
  funk(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    const bassAt = { 0: 0, 3: 12, 6: 7, 8: 0, 10: 10, 13: 12 };
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * (beat / 4);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (bassAt[s] !== undefined) addTone(bus.low, t, beat * 0.3, () => semi(rootHz / 2, bassAt[s]), 0.2, envAD(0.002, 14), "square");
      if (s === 0 || s === 6 || s === 10) kick(bus.low, t, 0.45);
      if (s === 4 || s === 12) clap(bus.perc, t, 0.13, rng);
      if (e > 0.35) hat(bus.perc, t, s % 2 ? 0.02 : 0.035, rng);
      if ([2, 7, 11, 14].includes(s) && e > 0.3) for (const f of tones.slice(1)) addTone(side(bus, s), t, beat * 0.15, () => f * 2, 0.014, envAD(0.002, 30), "saw");
    }
  },
  celesta(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let q = 0; q < 4; q++) {
      const t = t0 + q * beat;
      if (!muted(t)) addTone(bus.low, t, 0.3, () => rootHz / 4, 0.16 + 0.08 * energyAt(t), envAD(0.01, 9), "soft");
    }
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t) || rng() > 0.38) continue;
      bell(side(bus, q), t, tones[Math.floor(rng() * tones.length)] * 4, 0.02, 1.4);
    }
  },
  oompah(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let q = 0; q < 4; q++) {
      const t = t0 + q * beat;
      if (muted(t)) continue;
      if (q % 2 === 0) addTone(bus.low, t, beat * 0.6, () => (q === 0 ? rootHz / 4 : semi(rootHz, 7) / 4), 0.26, envAD(0.01, 6), "soft");
      else for (const f of tones) addTone(side(bus, q), t, beat * 0.35, () => f, 0.02, envAD(0.003, 12), "square");
      if (q % 2 === 1 && energyAt(t) > 0.5) addNoise(bus.perc, t, 0.1, 0.06, envDecay(30), rng, "high");
    }
  },
  dream(c) {
    const { bus, t0, beat, tones, energyAt, muted } = c;
    const up = [...tones, ...tones.map((f) => f * 2)];
    for (let q = 0; q < 8; q++) {
      const t = t0 + q * (beat / 2);
      if (muted(t)) continue;
      addTone(side(bus, q), t, beat * 2.5, () => up[q % up.length], 0.018 + 0.01 * energyAt(t), envAD(0.01, 1.8), "tri");
    }
    if (!muted(t0)) addTone(bus.padR, t0, c.bar, (x) => tones[0] * 4 * (1 + 0.003 * Math.sin(x * 9)), 0.006, (x, d) => Math.sin(Math.PI * clamp(x / d, 0, 1)), "sine");
  },
  chase(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * (beat / 4);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (s % 2 === 0) addTone(bus.low, t, beat * 0.22, () => (s % 4 === 0 ? rootHz / 4 : rootHz / 2), 0.16, envAD(0.002, 10), "saw");
      if (s % 4 === 0) kick(bus.low, t, 0.45);
      if (s === 4 || s === 12) snare(bus.perc, t, 0.14, rng);
      if (s >= 14 && e > 0.6) snare(bus.perc, t, 0.07, rng);
      hat(bus.perc, t, 0.025, rng);
      if (s === 0 || s === 10) for (const f of tones) addTone(side(bus, s), t, beat * 0.3, () => f, 0.018, envAD(0.004, 9), "saw");
    }
  },
  trap(c) {
    const { bus, t0, beat, tones, rootHz, energyAt, muted, rng } = c;
    for (let s = 0; s < 16; s++) {
      const t = t0 + s * (beat / 4);
      if (muted(t)) continue;
      const e = energyAt(t);
      if (s === 0 || s === 7 || s === 10) {
        kick(bus.low, t, 0.4);
        addTone(bus.low, t, beat * 1.4, (x) => (rootHz / 4) * (1 + 0.5 * Math.exp(-x * 30)), 0.3, envAD(0.004, 1.8), "soft");
      }
      if (s === 8) clap(bus.perc, t, 0.15, rng);
      hat(bus.perc, t, s % 2 ? 0.018 : 0.03, rng);
      if (s >= 12 && e > 0.6) hat(bus.perc, t + beat / 8, 0.022, rng);
      if (s === 0 || s === 8) bell(side(bus, s), t, tones[s ? 2 % tones.length : 0] * 2, 0.014, 1.2);
    }
  }
};

// A seeded two-bar motif, repeated with a variation, that the lead plays between lines.
function makeMotif(rng, minor) {
  const scale = minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const rhythm = [];
  for (let q = 0; q < 16; q++) if (q === 0 || (q % 2 === 0 && rng() < 0.6) || (q % 2 === 1 && rng() < 0.18)) rhythm.push(q);
  let deg = 2 + Math.floor(rng() * 3);
  const notes = rhythm.map((q, i) => {
    deg = clamp(deg + [-2, -1, -1, 1, 1, 2, 0][Math.floor(rng() * 7)], 0, 9);
    const len = (rhythm[i + 1] ?? 16) - q;
    return { q, len: Math.min(len, 4), semis: scale[deg % 7] + 12 * Math.floor(deg / 7) };
  });
  return notes;
}

/**
 * Write the score into four buses (padL / padR: pad and melodic parts; low: bass and kick;
 * perc: snare, hats) over local time 0..durSec. energyAt / cueAt / speakingAt take local time.
 * With finale, the pattern stops a moment before the end and a tonic chord rings out to it.
 */
export function addMusic(bus, durSec, energyAt, cueAt, mood, rng, opts = {}) {
  const prog = PROGRESSIONS[resolveMood(mood)] || PROGRESSIONS.comedy;
  const bpm = opts.bpm || prog.bpm;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const bars = Math.ceil(durSec / bar) + 1;
  const epic = prog.style === "epic";
  const speakingAt = opts.speakingAt || (() => false);
  const padGain = prog.pad ?? 1;
  const finale = opts.finale !== false && durSec > bar * 1.5 ? durSec - Math.min(1.6, bar) : Infinity;
  if (Number.isFinite(finale) && cueAt(finale) !== "stop") {
    const hold = durSec - finale;
    const ring = (t, d) => clamp(t / 0.012, 0, 1) * Math.max(0, 1 - t / d) ** 1.4;
    const tonic = chordTones(prog.root, prog.chords[0][1]).slice(0, 3);
    for (const f of tonic) {
      addTone(bus.padL, finale, hold, () => (f / 2) * 0.9985, 0.07, ring, "soft");
      addTone(bus.padR, finale, hold, () => (f / 2) * 1.0015, 0.07, ring, "soft");
      addTone(bus.padL, finale, hold, () => f * 2, 0.018, ring, "tri");
      addTone(bus.padR, finale, hold, () => f * 2 * 1.002, 0.018, ring, "tri");
    }
    addTone(bus.low, finale, hold, () => prog.root / 4, 0.24, ring, "soft");
    addTone(bus.low, finale, 0.22, (t) => 45 + 90 * Math.exp(-t * 30), 0.45, envDecay(16));
  }
  const minor = prog.chords[0][1].startsWith("min");
  const motif = prog.lead ? makeMotif(rng, minor) : null;
  for (let b = 0; b < bars; b++) {
    const t0 = b * bar;
    if (t0 >= Math.min(durSec, finale)) break;
    const [off, qual] = prog.chords[b % prog.chords.length];
    const rootHz = semi(prog.root, off);
    const tones = chordTones(rootHz, qual);
    const eBar = energyAt(t0 + bar / 2);
    const muted = (t) => t >= finale || t >= durSec || cueAt(t) === "stop";
    const gate = (env) => (t, d) => (muted(t0 + t) ? 0 : env(t, d));
    const padEnv = gate((t, d) => clamp(t / 0.25, 0, 1) * clamp((d - t) / 0.2, 0, 1) * clamp((finale - t0 - t) / 0.12, 0, 1));
    for (const f of tones.slice(0, 3)) {
      addTone(bus.padL, t0, bar + 0.05, () => (f / 2) * 0.9985, (0.035 + 0.02 * eBar) * padGain, padEnv, "soft");
      addTone(bus.padR, t0, bar + 0.05, () => (f / 2) * 1.0015, (0.035 + 0.02 * eBar) * padGain, padEnv, "soft");
    }
    if (epic) addTone(bus.low, t0, bar + 0.05, () => rootHz / 4, 0.07 + 0.05 * eBar, padEnv, "soft");
    const ctx = { bus, t0, bar, beat, tones, rootHz, eBar, energyAt, muted, rng, b, epic, prog };
    if (epic) epicGroove(ctx);
    else if (prog.style && STYLES[prog.style]) STYLES[prog.style](ctx);
    else genericGroove(ctx);
    // The lead melody plays only while nobody is speaking, and only once the energy is up.
    if (motif && b % 2 === 0) {
      const variation = b % 8 === 6 ? 2 : 0;
      for (const nt of motif) {
        const t = t0 + nt.q * (beat / 2);
        const dur = nt.len * (beat / 2) * 0.92;
        if (muted(t) || t + dur > Math.min(durSec, finale)) continue;
        if (speakingAt(t - 0.15) || speakingAt(t + dur * 0.5) || speakingAt(t + dur + 0.1)) continue;
        if (energyAt(t) < 0.3) continue;
        // Follow the chord under the note: the motif is written against the bar's root.
        const chordRoot = semi(prog.root, prog.chords[(b + (nt.q >= 8 ? 1 : 0)) % prog.chords.length][0]);
        const f = semi(chordRoot * 2, nt.semis + variation);
        addTone(bus.padL, t, dur, () => f * 0.999, 0.028, envAD(0.012, 3.5), prog.lead);
        addTone(bus.padR, t, dur, () => f * 1.001, 0.028, envAD(0.012, 3.5), prog.lead);
      }
    }
  }
}

// ---------------------------------------------------------------------------------------
// Sound effects
// ---------------------------------------------------------------------------------------

const arp = (buf, at, freqs, step, amp, wave = "tri", k = 6) => freqs.forEach((f, i) => addTone(buf, at + i * step, 0.5, () => f, amp, envAD(0.004, k), wave));

/** Sound-effect bank. Unknown names fall back to a soft click. Every cue fits in 2.8 seconds. */
export function addSfx(buf, name, at, rng) {
  const n = String(name || "").toLowerCase();
  switch (SFX_ALIASES[n] || n) {
    case "whoosh":
      addNoise(buf, at, 0.38, 0.55, envBell, rng, "low", (t, d) => 0.02 + 0.25 * Math.sin(Math.PI * (t / d)));
      break;
    case "impact":
      addTone(buf, at, 0.42, (t) => 95 * Math.exp(-t * 6) + 38, 0.85, envDecay(9), "soft");
      addNoise(buf, at, 0.12, 0.35, envDecay(30), rng, "low");
      break;
    case "pop":
      addTone(buf, at, 0.09, (t) => 520 + 2400 * t * 10, 0.4, envDecay(40));
      break;
    case "boing":
      addTone(buf, at, 0.5, (t) => 220 + 380 * (t / 0.5) + 30 * Math.sin(t * 60), 0.45, envDecay(5));
      break;
    case "chime":
      addTone(buf, at, 0.9, () => 1046.5, 0.32, envAD(0.004, 4));
      addTone(buf, at + 0.11, 0.9, () => 1568, 0.22, envAD(0.004, 4.5));
      break;
    case "clack":
      addTone(buf, at, 0.16, () => 920, 0.35, envDecay(34));
      addTone(buf, at, 0.16, () => 410, 0.3, envDecay(28));
      break;
    case "siren":
      addTone(buf, at, 1.3, (t) => (Math.floor(t * 4) % 2 === 0 ? 660 : 520), 0.22, (t, d) => clamp(1 - t / d, 0, 1), "tri");
      break;
    case "buzz":
      addTone(buf, at, 0.55, () => 140, 0.32, envDecay(3), "square");
      break;
    case "drop":
      addTone(buf, at, 0.75, (t) => Math.max(110, 680 - 680 * (t / 0.75)), 0.4, envDecay(3));
      break;
    case "win":
      arp(buf, at, [523.25, 659.25, 783.99, 1046.5], 0.11, 0.3);
      break;
    case "fail":
      [392, 370, 349, 311].forEach((f, i) => addTone(buf, at + i * 0.32, i === 3 ? 0.9 : 0.34, (t) => f + (i === 3 ? 6 * Math.sin(t * 30) : 0), 0.26, envAD(0.02, i === 3 ? 1.6 : 4), "square"));
      break;
    case "record_scratch":
      addNoise(buf, at, 0.42, 0.45, envDecay(5), rng, "low", (t) => 0.05 + 0.4 * Math.abs(Math.sin(t * 38)));
      break;
    case "footstep":
      addTone(buf, at, 0.08, () => 85, 0.35, envDecay(45), "soft");
      break;
    case "heartbeat":
      addTone(buf, at, 0.16, () => 60, 0.75, envDecay(22), "soft");
      addTone(buf, at + 0.22, 0.16, () => 55, 0.6, envDecay(22), "soft");
      break;
    case "sparkle":
      for (let i = 0; i < 7; i++) addTone(buf, at + i * 0.06, 0.25, () => 1400 + rng() * 1800, 0.12, envDecay(14));
      break;
    case "riser":
      addNoise(buf, at, 1.6, 0.4, (t, d) => (t / d) ** 2, rng, "low", (t, d) => 0.01 + 0.4 * (t / d));
      addTone(buf, at, 1.6, (t) => 200 + 600 * (t / 1.6) ** 2, 0.12, (t, d) => (t / d) ** 2, "tri");
      break;
    case "glitch":
      for (let i = 0; i < 6; i++) addTone(buf, at + i * 0.045, 0.04, () => 300 + rng() * 2000, 0.25, () => 1, "square");
      break;
    case "laugh":
      for (let i = 0; i < 5; i++) addTone(buf, at + i * 0.12, 0.09, (t) => 520 - i * 18 + 40 * Math.sin(t * 80), 0.2, envAD(0.01, 18), "tri");
      break;
    case "boom":
      // Trailer hit: a sub sweep with a body that a phone speaker can still play.
      addTone(buf, at, 1.8, (t) => 34 + 46 * Math.exp(-t * 9), 0.9, envDecay(2.6), "soft");
      addTone(buf, at, 0.9, (t) => 78 + 60 * Math.exp(-t * 14), 0.5, envDecay(5), "soft");
      addNoise(buf, at, 0.5, 0.4, envDecay(9), rng, "low");
      addNoise(buf, at, 0.06, 0.22, envDecay(70), rng, "white");
      break;
    case "braam": {
      // Trailer brass blast: detuned saws on a low D with its fifth and octave.
      const env = (t) => clamp(t / 0.05, 0, 1) * Math.exp(-Math.max(0, t - 0.9) * 3.2) * (1 - 0.12 * Math.sin(t * 38) ** 2);
      for (const [f, a] of [[73.42, 0.3], [73.86, 0.22], [110, 0.16], [146.24, 0.14]]) addTone(buf, at, 2.2, () => f, a, env, "saw");
      addTone(buf, at, 2.2, () => 36.71, 0.45, env, "soft");
      addNoise(buf, at, 0.5, 0.18, envDecay(7), rng, "low");
      break;
    }
    case "swell":
      // Reverse-cymbal swell that cuts off on the beat it leads into.
      addNoise(buf, at, 1.2, 0.3, (t, d) => (t / d) ** 3, rng, "high");
      addNoise(buf, at, 1.2, 0.34, (t, d) => (t / d) ** 2.4, rng, "low", (t, d) => 0.05 + 0.6 * (t / d) ** 2);
      break;
    case "sub_drop":
      addTone(buf, at, 1.5, (t) => 28 + 70 * Math.exp(-t * 2.4), 0.8, (t, d) => clamp(t / 0.02, 0, 1) * clamp((d - t) / 0.5, 0, 1), "soft");
      break;
    case "tick":
      addTone(buf, at, 0.03, () => 2100, 0.3, envDecay(160));
      addTone(buf, at, 0.05, () => 1200, 0.2, envDecay(90));
      break;

    // ---- Added in 1.14.0: game, everyday, cartoon, reaction and ambience cues ----
    case "coin":
      addTone(buf, at, 0.08, () => 987.77, 0.26, () => 1, "square");
      addTone(buf, at + 0.08, 0.45, () => 1318.5, 0.26, envDecay(7), "square");
      break;
    case "levelup":
      arp(buf, at, [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568], 0.07, 0.18, "square", 9);
      addTone(buf, at + 0.42, 0.7, () => 2093, 0.12, envAD(0.004, 4), "square");
      break;
    case "powerup":
      addTone(buf, at, 0.7, (t) => 300 + 1300 * (t / 0.7) + 120 * Math.sin(t * 90), 0.2, (t, d) => clamp(1 - t / d, 0, 1) ** 0.5, "square");
      break;
    case "jump":
      addTone(buf, at, 0.22, (t) => 280 + 900 * (t / 0.22), 0.26, envDecay(8), "square");
      break;
    case "land":
      addTone(buf, at, 0.16, (t) => 120 * Math.exp(-t * 18) + 55, 0.55, envDecay(22), "soft");
      addNoise(buf, at, 0.1, 0.22, envDecay(40), rng, "low");
      break;
    case "bonk":
      addTone(buf, at, 0.25, () => 620, 0.3, envDecay(16));
      addTone(buf, at, 0.25, () => 905, 0.22, envDecay(20));
      addTone(buf, at, 0.2, (t) => 140 * Math.exp(-t * 20) + 70, 0.4, envDecay(20), "soft");
      break;
    case "slip":
      addTone(buf, at, 0.45, (t) => 900 * Math.exp(-t * 5) + 200 + 50 * Math.sin(t * 120), 0.22, envDecay(4), "tri");
      break;
    case "splash":
      addNoise(buf, at, 0.8, 0.45, envAD(0.01, 4.5), rng, "low", (t) => 0.5 * Math.exp(-t * 4) + 0.05);
      for (let i = 0; i < 5; i++) addTone(buf, at + 0.1 + rng() * 0.4, 0.06, (t) => 800 + rng() * 900 + 3000 * t, 0.08, envDecay(40));
      break;
    case "bubble":
      for (let i = 0; i < 4; i++) addTone(buf, at + i * 0.09, 0.07, (t) => 320 + i * 60 + 2200 * t, 0.2, envBell);
      break;
    case "zap":
      addTone(buf, at, 0.25, (t) => 1600 * Math.exp(-t * 14) + 120, 0.25, envDecay(10), "saw");
      addNoise(buf, at, 0.2, 0.15, envDecay(20), rng, "high");
      break;
    case "laser":
      addTone(buf, at, 0.3, (t) => 2400 * Math.exp(-t * 9) + 300, 0.24, envDecay(7), "square");
      break;
    case "teleport":
      addTone(buf, at, 0.6, (t) => 400 + 2400 * (t / 0.6) ** 2 + 200 * Math.sin(t * 160), 0.16, envBell, "tri");
      for (let i = 0; i < 5; i++) addTone(buf, at + 0.3 + i * 0.05, 0.2, () => 1800 + rng() * 1600, 0.07, envDecay(16));
      break;
    case "explosion":
      addNoise(buf, at, 1.6, 0.8, envAD(0.005, 2.2), rng, "low", (t) => 0.3 * Math.exp(-t * 2) + 0.02);
      addTone(buf, at, 1.2, (t) => 60 * Math.exp(-t * 3) + 30, 0.8, envDecay(3), "soft");
      break;
    case "punch":
      addTone(buf, at, 0.18, (t) => 160 * Math.exp(-t * 25) + 60, 0.8, envDecay(18), "soft");
      addNoise(buf, at, 0.06, 0.45, envDecay(60), rng, "white");
      break;
    case "door_creak":
      addTone(buf, at, 1.1, (t) => 240 + 120 * Math.sin(t * 3.2) + 30 * Math.sin(t * 47), 0.12, envBell, "saw");
      break;
    case "door_slam":
      addTone(buf, at, 0.4, (t) => 90 * Math.exp(-t * 8) + 45, 0.8, envDecay(10), "soft");
      addNoise(buf, at, 0.25, 0.4, envDecay(16), rng, "low");
      addNoise(buf, at + 0.03, 0.08, 0.15, envDecay(50), rng, "white");
      break;
    case "knock":
      for (let i = 0; i < 3; i++) {
        addTone(buf, at + i * 0.18, 0.1, () => 210, 0.5, envDecay(40), "soft");
        addNoise(buf, at + i * 0.18, 0.04, 0.2, envDecay(90), rng, "low");
      }
      break;
    case "phone_ring":
      for (let r = 0; r < 2; r++) addTone(buf, at + r * 0.55, 0.42, (t) => (Math.floor(t * 40) % 2 ? 1300 : 1050), 0.14, (t, d) => clamp(t / 0.01, 0, 1) * clamp((d - t) / 0.02, 0, 1), "square");
      break;
    case "notification":
      addTone(buf, at, 0.35, () => 880, 0.24, envAD(0.004, 9));
      addTone(buf, at + 0.12, 0.6, () => 1318.5, 0.24, envAD(0.004, 6));
      break;
    case "typing":
      for (let i = 0; i < 12; i++) {
        const t = at + i * 0.085 + rng() * 0.03;
        addNoise(buf, t, 0.025, 0.34, envDecay(160), rng, "high");
        addTone(buf, t, 0.02, () => 1800 + rng() * 800, 0.1, envDecay(200));
      }
      break;
    case "camera":
      addNoise(buf, at, 0.04, 0.5, envDecay(120), rng, "high");
      addNoise(buf, at + 0.09, 0.06, 0.45, envDecay(80), rng, "high");
      addTone(buf, at + 0.09, 0.05, () => 2400, 0.08, envDecay(80));
      break;
    case "cash_register":
      addTone(buf, at, 0.12, () => 300, 0.2, envDecay(30), "square");
      addTone(buf, at + 0.14, 1.0, () => 2637, 0.22, envAD(0.002, 4));
      addTone(buf, at + 0.14, 1.0, () => 3520, 0.14, envAD(0.002, 5));
      break;
    case "crickets":
      for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) addTone(buf, at + c * 0.5 + i * 0.045, 0.03, () => 4200, 0.17, envBell);
      break;
    case "applause":
      for (let i = 0; i < 110; i++) addNoise(buf, at + rng() * 2.2, 0.03, 0.18 + 0.1 * rng(), envDecay(120), rng, "high");
      addNoise(buf, at, 2.4, 0.12, envBell, rng, "low");
      break;
    case "gulp":
      addTone(buf, at, 0.18, (t) => 260 - 140 * Math.sin(Math.PI * (t / 0.18)), 0.35, envBell, "soft");
      break;
    case "slide_whistle_up":
      addTone(buf, at, 0.6, (t) => 400 + 1100 * (t / 0.6) + 12 * Math.sin(t * 40), 0.2, envBell);
      break;
    case "slide_whistle_down":
      addTone(buf, at, 0.7, (t) => 1500 - 1150 * (t / 0.7) + 12 * Math.sin(t * 40), 0.2, envBell);
      break;
    case "honk":
      addTone(buf, at, 0.32, () => 349, 0.3, (t, d) => clamp(t / 0.01, 0, 1) * clamp((d - t) / 0.03, 0, 1), "saw");
      addTone(buf, at, 0.32, () => 440, 0.2, (t, d) => clamp(t / 0.01, 0, 1) * clamp((d - t) / 0.03, 0, 1), "saw");
      break;
    case "alarm":
      for (let i = 0; i < 4; i++) addTone(buf, at + i * 0.28, 0.18, () => 1046.5, 0.16, (t, d) => clamp((d - t) / 0.02, 0, 1), "square");
      break;
    case "bell":
      addTone(buf, at, 2.2, () => 659.25, 0.25, envAD(0.003, 1.6));
      addTone(buf, at, 1.4, () => 659.25 * 2.76, 0.1, envAD(0.002, 3));
      addTone(buf, at, 1.0, () => 659.25 * 5.4, 0.05, envAD(0.002, 6));
      break;
    case "drumroll":
      for (let t = 0; t < 1.5; t += 0.035) addNoise(buf, at + t, 0.06, 0.08 + 0.12 * (t / 1.5), envDecay(50), rng, "white");
      addNoise(buf, at + 1.5, 0.5, 0.3, envDecay(8), rng, "high");
      addTone(buf, at + 1.5, 0.3, (t) => 100 * Math.exp(-t * 20) + 50, 0.6, envDecay(14), "soft");
      break;
    case "rimshot":
      addNoise(buf, at, 0.12, 0.25, envDecay(30), rng, "white");
      addTone(buf, at + 0.16, 0.2, (t) => 100 * Math.exp(-t * 30) + 50, 0.55, envDecay(18), "soft");
      addNoise(buf, at + 0.32, 0.9, 0.18, envDecay(4), rng, "high");
      break;
    case "tada":
      arp(buf, at, [392, 523.25], 0.12, 0.2, "saw", 8);
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => addTone(buf, at + 0.26, 1.1, () => f, 0.1, envAD(0.01, 2.4), "saw"));
      break;
    case "dun_dun":
      addTone(buf, at, 0.5, () => 98, 0.3, envAD(0.01, 3), "saw");
      addTone(buf, at + 0.55, 1.4, () => 92.5, 0.3, envAD(0.01, 1.5), "saw");
      addTone(buf, at + 0.55, 1.4, () => 46.25, 0.4, envAD(0.01, 1.5), "soft");
      break;
    case "wind":
      addNoise(buf, at, 2.6, 0.25, envBell, rng, "low", (t) => 0.02 + 0.03 * (1 + Math.sin(t * 2.1)));
      break;
    case "rain":
      addNoise(buf, at, 2.6, 0.12, envBell, rng, "high");
      for (let i = 0; i < 60; i++) addNoise(buf, at + rng() * 2.5, 0.01, 0.06, envDecay(300), rng, "high");
      break;
    case "thunder":
      addNoise(buf, at, 0.15, 0.4, envDecay(20), rng, "white");
      addNoise(buf, at + 0.05, 2.4, 0.6, (t) => clamp(t / 0.15, 0, 1) * Math.exp(-t * 1.6) * (0.75 + 0.25 * Math.sin(t * 9)), rng, "low", () => 0.03);
      break;
    case "page_turn":
      addNoise(buf, at, 0.3, 0.2, envBell, rng, "high");
      break;
    case "pour":
      addNoise(buf, at, 1.2, 0.18, envBell, rng, "low", (t) => 0.1 + 0.25 * (t / 1.2));
      break;
    case "squeak":
      addTone(buf, at, 0.12, (t) => 1800 + 1400 * Math.sin(Math.PI * (t / 0.12)), 0.18, envBell);
      break;
    case "whistle":
      addTone(buf, at, 0.25, () => 2200, 0.18, envBell);
      addTone(buf, at + 0.3, 0.45, (t) => 2200 - 900 * (t / 0.45), 0.18, envBell);
      break;
    case "gasp":
      addNoise(buf, at, 0.35, 0.3, (t, d) => clamp(t / 0.05, 0, 1) * clamp((d - t) / 0.1, 0, 1), rng, "low", () => 0.3);
      break;
    case "aww":
      addTone(buf, at, 0.9, (t) => 420 - 120 * (t / 0.9), 0.14, envBell, "tri");
      addTone(buf, at, 0.9, (t) => 525 - 150 * (t / 0.9), 0.1, envBell, "tri");
      break;
    case "sus":
      addTone(buf, at, 0.25, () => 233, 0.24, envAD(0.01, 6), "square");
      addTone(buf, at + 0.28, 0.25, () => 277, 0.24, envAD(0.01, 6), "square");
      addTone(buf, at + 0.56, 0.7, () => 220, 0.24, envAD(0.01, 3), "square");
      break;
    case "error":
      addTone(buf, at, 0.15, () => 300, 0.24, () => 1, "square");
      addTone(buf, at + 0.18, 0.3, () => 200, 0.24, envDecay(6), "square");
      break;
    case "confirm":
      addTone(buf, at, 0.1, () => 880, 0.22, envDecay(16), "tri");
      addTone(buf, at + 0.09, 0.3, () => 1760, 0.2, envDecay(10), "tri");
      break;
    case "click":
      addTone(buf, at, 0.02, () => 3000, 0.25, envDecay(300));
      break;
    case "tv_static":
      addNoise(buf, at, 0.8, 0.28, (t, d) => clamp((d - t) / 0.1, 0, 1), rng, "white");
      break;
    case "clock":
      for (let i = 0; i < 4; i++) addTone(buf, at + i * 0.5, 0.04, () => (i % 2 ? 1500 : 1900), 0.42, envDecay(120));
      break;
    case "snore":
      addNoise(buf, at, 1.2, 0.3, envBell, rng, "low", (t) => 0.02 + 0.06 * Math.abs(Math.sin(t * 35)));
      addTone(buf, at + 1.3, 0.9, (t) => 900 - 400 * (t / 0.9), 0.06, envBell);
      break;
    case "magic_wand":
      addTone(buf, at, 0.6, (t) => 800 + 1600 * (t / 0.6), 0.12, envBell, "tri");
      for (let i = 0; i < 9; i++) addTone(buf, at + 0.2 + i * 0.05, 0.3, () => 2000 + rng() * 2000, 0.07, envDecay(12));
      break;
    default:
      addTone(buf, at, 0.3, () => 640, 0.3, envDecay(10));
  }
}

/** Other names a cue answers to. */
export const SFX_ALIASES = {
  swoosh: "whoosh", thud: "impact", ding: "chime", wrong: "buzz", success: "win", sad_trombone: "fail", step: "footstep", magic: "sparkle",
  giggle: "laugh", sub_boom: "boom", reverse: "swell",
  money: "coin", collect: "coin", "1up": "levelup", level_up: "levelup", power_up: "powerup", hop: "jump", bonk_head: "bonk",
  explode: "explosion", kaboom: "explosion", hit: "punch", slap: "punch", creak: "door_creak", slam: "door_slam", ring: "phone_ring",
  ping: "notification", message: "notification", keyboard: "typing", photo: "camera", ka_ching: "cash_register", cha_ching: "cash_register",
  silence: "crickets", awkward: "crickets", clap: "applause", cheer: "applause", swallow: "gulp", nervous: "gulp", horn: "honk",
  ba_dum_tss: "rimshot", joke: "rimshot", reveal: "tada", dramatic: "dun_dun", storm: "thunder", fail_buzzer: "error",
  ok: "confirm", button: "click", static: "tv_static", tick_tock: "clock", sleep: "snore", wand: "magic_wand", shimmer: "magic_wand"
};

/** Cue names addSfx knows (shot.sfx[].cue, and music cues that are effects), aliases included. */
export const SFX_CUES = [
  "whoosh", "impact", "pop", "boing", "chime", "clack", "siren", "buzz", "drop", "win", "fail", "record_scratch", "footstep", "heartbeat",
  "sparkle", "riser", "glitch", "laugh", "boom", "braam", "swell", "sub_drop", "tick",
  "coin", "levelup", "powerup", "jump", "land", "bonk", "slip", "splash", "bubble", "zap", "laser", "teleport", "explosion", "punch",
  "door_creak", "door_slam", "knock", "phone_ring", "notification", "typing", "camera", "cash_register", "crickets", "applause", "gulp",
  "slide_whistle_up", "slide_whistle_down", "honk", "alarm", "bell", "drumroll", "rimshot", "tada", "dun_dun", "wind", "rain", "thunder",
  "page_turn", "pour", "squeak", "whistle", "gasp", "aww", "sus", "error", "confirm", "click", "tv_static", "clock", "snore", "magic_wand",
  "swoosh", "thud", "ding", "wrong", "success", "sad_trombone", "step", "magic", "giggle", "sub_boom", "reverse"
];

/** What each cue is for, grouped, for the skill's cue table and the agent choosing effects. */
export const SFX_GUIDE = {
  "movement and cuts": ["whoosh", "footstep", "jump", "land", "slip", "teleport", "riser", "swell"],
  "hits and slapstick": ["impact", "punch", "bonk", "boing", "slide_whistle_up", "slide_whistle_down", "squeak", "honk", "record_scratch", "explosion", "boom", "braam", "sub_drop"],
  "game UI": ["coin", "levelup", "powerup", "win", "fail", "confirm", "error", "click", "glitch", "zap", "laser", "pop"],
  "phones, work and home": ["clack", "notification", "phone_ring", "typing", "camera", "cash_register", "door_creak", "door_slam", "knock", "page_turn", "pour", "alarm", "clock", "bell", "tv_static"],
  "reactions and punchlines": ["laugh", "applause", "crickets", "gulp", "gasp", "aww", "sus", "drumroll", "rimshot", "tada", "dun_dun", "chime", "buzz", "drop", "heartbeat"],
  "ambience and magic": ["wind", "rain", "thunder", "bubble", "splash", "sparkle", "magic_wand", "siren", "snore", "whistle", "tick"]
};
