/**
 * Single source of truth for the video models this skill targets.
 *
 * Code (`shot_compiler.mjs`, `drift_check.mjs`) reads this list for valid
 * `--engine` ids, clip lengths and help text, and `validate_skill.mjs` checks the docs
 * against it. To retire or add a model, change this file only, then run
 * `npm run validate` to see every doc line that still needs updating.
 */

export const ENGINES = [
  { id: "local3d", name: "Local 3D", nameZh: "本地 3D", status: "active", compiler: true, nativeClipSeconds: 4.0, durations: [600], label: "Local 3D Direct Video Engine (render_preview.mjs)" },
  { id: "kling", name: "Kling", nameZh: "可灵", status: "active", compiler: true, nativeClipSeconds: 5.0, durations: [5, 10], label: "Kling I2V (5s native -> trim to beat)" },
  { id: "seedance", name: "Seedance/Jimeng", nameZh: "即梦", status: "active", compiler: true, aliases: ["jimeng"], nativeClipSeconds: 5.0, durations: [5, 10], label: "Seedance / Jimeng First+Last Frame I2V" },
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

/**
 * Names of retired engines that a line mentions without marking them legacy.
 * Each legacy marker counts only for the nearest engine mention in the same
 * sentence or table cell, so "Kling, Runway and the legacy Sora" marks Sora
 * but not Kling.
 */
export function unmarkedLegacyMentions(line) {
  const mentions = engineMentions(line).filter((m) => m.engine.status === "legacy");
  if (!mentions.length) return [];
  // A marker labels the nearest legacy mention in its own sentence or table cell.
  const breaks = [...line.matchAll(/[。；;！？!?|]|\.\s/g)].map((b) => b.index);
  const clause = (pos) => breaks.filter((b) => b < pos).length;
  const marked = new Set();
  for (const mk of line.matchAll(new RegExp(LEGACY_MARKERS.source, "gi"))) {
    const s = mk.index;
    const e = s + mk[0].length;
    let nearest = null;
    let best = Infinity;
    for (const m of mentions.filter((m) => clause(m.start) === clause(s))) {
      const gap = m.end <= s ? s - m.end : m.start >= e ? m.start - e : 0;
      if (gap <= best) {
        best = gap;
        nearest = m;
      }
    }
    if (nearest) marked.add(nearest.engine.id);
  }
  return [...new Set(mentions.filter((m) => !marked.has(m.engine.id)).map((m) => m.engine.name))];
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
