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
    label: "Sora Rigid-Physics I2V (5s native -> trim to beat)",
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
 * Resolve an `--engine` value. Unknown ids throw instead of silently falling
 * back to the default, and legacy ids come back with a warning to print.
 */
export function resolveEngine(raw) {
  const id = String(raw || DEFAULT_ENGINE).toLowerCase().trim();
  const entry = ENGINES.find((e) => e.compiler && (e.id === id || (e.aliases || []).includes(id)));
  if (!entry) {
    throw new Error(`Unknown --engine "${raw}". Use one of: ${engineHelpList()}`);
  }
  return {
    id,
    engine: entry,
    warning: entry.status === "legacy" ? `Warning: ${entry.note}` : ""
  };
}

/** Clip-length profile for a resolved engine id (aliases map to their engine). */
export function engineProfile(id) {
  return resolveEngine(id).engine;
}
