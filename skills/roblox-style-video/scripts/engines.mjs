/**
 * Single source of truth for the video models this skill targets.
 *
 * Code (`shot_compiler.mjs`, `drift_check.mjs`) reads this list for valid
 * `--engine` ids, clip lengths and help text, and `validate_skill.mjs` checks the docs
 * against it. To retire or add a model, change this file only, then run
 * `npm run validate` to see every doc line that still needs updating.
 */

/**
 * Seedance 2.6 (Dec 2026) takes any length from 4 to 30 seconds, cuts between shots inside
 * one generation and makes the sound with the picture.
 */
const SEEDANCE_ONE_PASS = { model: "Seedance 2.6", minSeconds: 4, maxSeconds: 30 };
const wholeSeconds = ({ minSeconds, maxSeconds }) => Array.from({ length: maxSeconds - minSeconds + 1 }, (_, i) => minSeconds + i);

export const ENGINES = [
  { id: "local3d", name: "Local 3D", nameZh: "本地 3D", status: "active", compiler: true, nativeClipSeconds: 4.0, durations: [600], label: "Local 3D Direct Video Engine (render_preview.mjs)" },
  { id: "kling", name: "Kling", nameZh: "可灵", status: "active", compiler: true, nativeClipSeconds: 5.0, durations: [5, 10], label: "Kling I2V (5s native -> trim to beat)" },
  { id: "seedance", name: "Seedance/Jimeng", nameZh: "即梦", status: "active", compiler: true, aliases: ["jimeng"], nativeClipSeconds: 5.0, durations: wholeSeconds(SEEDANCE_ONE_PASS), onePass: SEEDANCE_ONE_PASS, label: "Seedance 2.6 / Jimeng First+Last Frame I2V" },
  { id: "hailuo", name: "Hailuo", nameZh: "海螺", status: "active", compiler: true, nativeClipSeconds: 6.0, durations: [6, 10], label: "Hailuo Director I2V (6s native -> trim to beat)" },
  { id: "wan", name: "Wan", nameZh: "通义万相", status: "active", compiler: true, nativeClipSeconds: 5.0, durations: [5], label: "Wan 2.6 I2V (5s native -> trim to beat)" },
  { id: "runway", name: "Runway", nameZh: "Runway", status: "active", compiler: true, nativeClipSeconds: 5.0, durations: [5, 10], label: "Runway Gen-4 I2V (5s native -> trim to beat)" },
  { id: "pixverse", name: "PixVerse V7", nameZh: "PixVerse V7", status: "active", compiler: false },
  {
    id: "sora",
    name: "Sora",
    nameZh: "Sora",
    status: "legacy",
    compiler: true,
    nativeClipSeconds: 5.0,
    durations: [5, 10, 15, 20],
    label: "Sora Rigid-Physics I2V (legacy; 5s native -> trim to beat)",
    note: "OpenAI discontinued Sora in 2026; this profile only recompiles old prompt packs."
  }
];

export const DEFAULT_ENGINE = "kling";

/** Ids `--engine` accepts, aliases included. */
export const COMPILER_ENGINE_IDS = ENGINES.filter((e) => e.compiler).flatMap((e) => [e.id, ...(e.aliases || [])]);

export const LEGACY_ENGINES = ENGINES.filter((e) => e.status === "legacy");

/** Words that mark a doc line as talking about a retired model, in every README language. */
export const LEGACY_MARKERS =
  /legacy|discontinu|旧版|舊版|停止|停服|已停|終了|중단|종료|eingestellt|descontinuad|arrêté|abandonn|прекращ|устаревш/i;

export function engineHelpList() {
  return ENGINES.filter((e) => e.compiler)
    .map((e) => [e.id, ...(e.aliases || [])].join("/") + (e.status === "legacy" ? " (legacy)" : ""))
    .join(" | ");
}

/**
 * Look up an engine id or alias without throwing. Case and spaces are ignored,
 * and `id` is always the canonical engine id, so callers never branch on the
 * raw value. Unknown values come back with `engine: null`.
 */
export function lookupEngine(raw) {
  const key = String(raw ?? "").toLowerCase().trim();
  const engine = ENGINES.find((e) => e.compiler && (e.id === key || (e.aliases || []).includes(key))) || null;
  return {
    key,
    id: engine ? engine.id : key,
    engine,
    warning: engine && engine.status === "legacy" ? `Warning: ${engine.note}` : ""
  };
}

/**
 * Resolve an `--engine` value for compiling. An empty value means the default;
 * unknown values throw instead of silently falling back.
 */
export function resolveEngine(raw) {
  const hit = lookupEngine(raw == null || String(raw).trim() === "" ? DEFAULT_ENGINE : raw);
  if (!hit.engine) {
    throw new Error(`Unknown --engine "${raw}". Use one of: ${engineHelpList()}`);
  }
  return { id: hit.engine.id, engine: hit.engine, warning: hit.warning };
}

/** Every name a doc or keyword list may use for an engine: id, aliases, English and Chinese names. */
export function engineNames(engine) {
  const names = [engine.id, ...(engine.aliases || []), ...String(engine.name).split("/"), engine.nameZh];
  const seen = new Set();
  return names
    .map((n) => String(n || "").trim())
    .filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME_PATTERNS = ENGINES.flatMap((engine) =>
  engineNames(engine).map((name) => ({
    engine,
    // ASCII names match as whole words; CJK names have no word boundaries, so match as substrings.
    re: /^[\x00-\x7F]+$/.test(name)
      ? new RegExp(`(?<![A-Za-z0-9])${escapeRe(name)}(?![A-Za-z0-9])`, "gi")
      : new RegExp(escapeRe(name), "g")
  }))
);

function engineMentions(line) {
  const found = [];
  for (const { engine, re } of NAME_PATTERNS) {
    for (const m of line.matchAll(re)) found.push({ engine, start: m.index, end: m.index + m[0].length });
  }
  // Keep the longest match where names overlap ("PixVerse V7" over "PixVerse"), then order by position.
  return found
    .filter((a) => !found.some((b) => b !== a && b.start <= a.start && b.end >= a.end && b.end - b.start > a.end - a.start))
    .sort((a, b) => a.start - b.start);
}

/** The sentences and table cells of a line: how far a legacy marker reaches. A semicolon does not end a sentence. */
const sentences = (line) => line.split(/[。！？!?|]|\.\s/);

/**
 * Names of retired engines that a line mentions without marking them legacy.
 * Every sentence or table cell stands on its own: a marker labels the nearest
 * retired engine beside it and says nothing about the rest of the line, so
 * "Sora (legacy). Try Sora today." still names Sora unmarked.
 */
export function unmarkedLegacyMentions(line) {
  const unmarked = sentences(line).flatMap((sentence) => {
    const mentions = engineMentions(sentence).filter((m) => m.engine.status === "legacy");
    if (!mentions.length) return [];
    const gap = (m, start, end) => Math.max(start - m.end, m.start - end, 0);
    const marked = new Set(
      [...sentence.matchAll(new RegExp(LEGACY_MARKERS.source, "gi"))].map((mark) => {
        const distance = (m) => gap(m, mark.index, mark.index + mark[0].length);
        return mentions.reduce((near, m) => (distance(m) <= distance(near) ? m : near)).engine;
      })
    );
    return mentions.filter((m) => !marked.has(m.engine)).map((m) => m.engine.name);
  });
  return [...new Set(unmarked)];
}

/** Package keywords that still advertise a retired engine under any of its names. */
export function legacyKeywords(keywords = []) {
  return keywords.filter((k) =>
    LEGACY_ENGINES.some((e) => engineNames(e).some((n) => n.toLowerCase() === String(k).toLowerCase().trim()))
  );
}

/**
 * How generated docs and prompt headers name an engine. Legacy engines always
 * carry "(legacy)", so generated files never advertise a retired model.
 */
export function engineTag(id, { upper = false } = {}) {
  const { id: canonical, engine } = lookupEngine(id);
  const tag = upper ? canonical.toUpperCase() : canonical;
  return engine && engine.status === "legacy" ? `${tag} (legacy)` : tag;
}

/** Clip-length profile for an engine id or alias. */
export function engineProfile(id) {
  return resolveEngine(id).engine;
}

/** Seconds as m:ss, with a tenth only when the beat does not start on a whole second. */
function timecode(sec) {
  const tenths = Math.round(sec * 10);
  const rest = (tenths % 600) / 10;
  const [whole, part] = String(rest).split(".");
  return `${Math.floor(tenths / 600)}:${whole.padStart(2, "0")}${part ? `.${part}` : ""}`;
}

/** Sound notes come as a sentence (specs) or as the director's list of timed cues. */
const soundNote = (sfx) => (Array.isArray(sfx) ? sfx.map((c) => c.cue).filter(Boolean).join(", ") : sfx || "");

/**
 * One prompt for a whole story, for engines whose entry has a `onePass` range:
 * the look once, then one timed line per shot. Null for every other engine and
 * for stories outside the range, so callers print it only when it exists.
 *
 * `shots`: [{ seconds, en, zh, sfx, dialogue: [{ speaker, en, zh }] }], `look`: { en, zh }.
 */
export function onePassPrompt(id, shots, look) {
  const { onePass } = resolveEngine(id).engine;
  const total = shots.reduce((sum, s) => sum + s.seconds, 0);
  if (!onePass || total > onePass.maxSeconds) return null;
  const generateSec = Math.max(onePass.minSeconds, Math.ceil(total - 0.05));
  const line = (lang) => {
    const zh = lang === "zh";
    let start = 0;
    return shots.map((s, i) => {
      const window = `[${timecode(start)}–${timecode((start += s.seconds))}]`;
      const speech = (s.dialogue || [])
        .filter((d) => d[lang])
        .map((d) => (zh ? `${d.speaker}说：“${d[lang]}”` : `${d.speaker} says: "${d[lang]}"`));
      // Sound notes are written in one language; the English prompt only takes the English ones.
      const note = soundNote(s.sfx);
      const sound = note && (zh || !/\p{Script=Han}/u.test(note)) ? [zh ? `音效：${note}。` : `Sound: ${note}.`] : [];
      return `${zh ? "镜头" : "Shot"} ${i + 1} ${window}: ${[s[lang], ...speech, ...sound].join(zh ? "" : " ")}`;
    });
  };
  return {
    model: onePass.model,
    generateSec,
    promptEn: [`${look.en} ${shots.length} shots with hard cuts between them. No captions or on-screen text.`, ...line("en")].join("\n"),
    promptZh: [`${look.zh}共${shots.length}个镜头，镜头之间硬切。画面不出现字幕和文字。`, ...line("zh")].join("\n")
  };
}

/** The storyboard section for a one-pass prompt; empty when there is none. */
export function onePassMarkdown(onePass, { en = true, zh = false } = {}) {
  if (!onePass) return [];
  const { model, generateSec, promptEn, promptZh } = onePass;
  const block = (text) => ["```text", text, "```", ""];
  return [
    en ? `## The whole story in one generation (${model})` : `## 一次生成整条（${model}）`,
    "",
    en
      ? `Set the length to ${generateSec}s and keep sound on. Attach the turnaround sheet as a reference image and say in the prompt what it is for. If a shot drifts, or your account has an older version, use the prompts for single shots.`
      : `时长设为 ${generateSec} 秒，保持声音开启。把三视图作为参考图传上去，并在提示词里写明它的用途。某个镜头跑偏，或者账号里还是旧版本，就用单镜头提示词。`,
    "",
    ...(en ? block(promptEn) : []),
    ...(zh ? block(promptZh) : [])
  ];
}
