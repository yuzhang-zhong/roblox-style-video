#!/usr/bin/env node
/**
 * assemble_clips.mjs
 * Edit externally generated AI clips (Kling / Seedance / Hailuo / Wan / Sora / Runway) into a
 * finished short using the same episode spec, edit timeline, transitions, captions and
 * soundtrack as the local renderer.
 *
 * - Conform: every clip is trimmed to its editorial window (+ transition handles), resampled to
 *   the delivery fps, scaled/cropped to 9:16 at the delivery resolution, square pixels.
 * - Segments: shot_07a.mp4, shot_07b.mp4 ... (long shots split by shot_compiler) are joined.
 * - Missing clips: a keyframe still (shot_07.png/jpg) gets a motion-matched Ken Burns move;
 *   otherwise a dark slate keeps the timing intact so the edit can still be reviewed.
 * - Transitions: dissolve / dip to black / dip to white / whip / zoom-through / wipe via
 *   xfade, smash cuts with a flash frame, hard cuts via concat.
 * - Colour: every source is brought to BT.709 (stills and slates converted, untagged clips
 *   treated as BT.709, BT.601-tagged clips converted) and the output is tagged, so clips from
 *   different engines and the stills between them match.
 * - Finish: an optional film look that unifies clips from different engines (--style cinematic
 *   or look.film), grain and letterbox, from the same film_finish.mjs the renderer uses.
 * - Platform-safe captions (libass), the stereo score + SFX + voice files, optional clip audio
 *   and music bed, measured and set to -14 LUFS with one fixed gain.
 * - Publish kit (publish_kit.mjs): cover, delivery check and posting copy next to the video.
 *
 * Usage:
 *   node scripts/assemble_clips.mjs --spec episode.json --clips ./clips --out final.mp4
 *        [--quality standard|high] [--fps 24|30] [--resolution 720p|1080p|1440p]
 *        [--style clear|cinematic] [--platform douyin,tiktok] [--clip-audio] [--music bed.mp3]
 *        [--no-captions] [--no-publish-kit] [--dry-run]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  buildAssSubtitles,
  buildEditTimeline,
  buildSoundtrack,
  hasFfmpeg,
  loudnessChain,
  measureLoudness,
  planShotDurations,
  prepareFinish,
  resolveQualityProfile,
  resolveVideoEncoder,
  videoEncoderArgs
} from "./edit_pipeline.mjs";
import { BT709_OUTPUT_ARGS, TAG_BT709, TO_BT709, clipFinishChain, normalizeRenderStyle, resolveFinish } from "./film_finish.mjs";

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const XFADE_MAP = {
  dissolve: "fade",
  dip_black: "fadeblack",
  dip_white: "fadewhite",
  whip_left: "smoothleft",
  whip_right: "smoothright",
  zoom_through: "zoomin",
  wipe_left: "wipeleft"
};

const VIDEO_EXT = ["mp4", "mov", "webm", "mkv", "m4v"];
const IMAGE_EXT = ["png", "jpg", "jpeg", "webp"];

/** Editorial shot durations: the renderer's own rule (edit_pipeline planShotDurations). */
export function editorialDurations(spec = {}) {
  return planShotDurations(spec);
}

/** Find the media for shot i: lettered segments, a single clip, or a keyframe still. */
export function findShotMedia(clipsDir, shot = {}, i = 0, files = null) {
  const list = files || (fs.existsSync(clipsDir) ? fs.readdirSync(clipsDir) : []);
  const n = i + 1;
  const ids = new Set([String(shot.id || "").toLowerCase(), `shot_${String(n).padStart(2, "0")}`, `shot${String(n).padStart(2, "0")}`, `shot_${n}`, `shot${n}`, String(n).padStart(2, "0"), String(n)]);
  ids.delete("");
  const segs = [];
  let single = null;
  let still = null;
  for (const f of list) {
    const m = f.toLowerCase().match(/^(.*?)([a-h])?\.([a-z0-9]+)$/);
    if (!m) continue;
    const [, base, letter, ext] = m;
    if (VIDEO_EXT.includes(ext)) {
      if (ids.has(base + (letter || "")) && !letter) single = f;
      else if (letter && ids.has(base)) segs.push({ letter, f });
    } else if (IMAGE_EXT.includes(ext) && (ids.has(base + (letter || "")) || ids.has(`${base}${letter || ""}`.replace(/_?(first|start)$/, "")))) {
      if (!still) still = f;
    }
  }
  if (segs.length) return { kind: "segments", files: segs.sort((a, b) => a.letter.localeCompare(b.letter)).map((s) => path.join(clipsDir, s.f)) };
  if (single) return { kind: "clip", files: [path.join(clipsDir, single)] };
  if (still) return { kind: "still", files: [path.join(clipsDir, still)] };
  return { kind: "slate", files: [] };
}

/** One ffprobe call per clip: { duration, hasAudio, colorSpace, colorTransfer }. */
function probeClip(file) {
  try {
    const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,color_space,color_transfer", "-of", "json", file], { encoding: "utf8" });
    const j = JSON.parse(out);
    const streams = Array.isArray(j.streams) ? j.streams : [];
    const video = streams.find((s) => s.codec_type === "video") || {};
    return {
      duration: Number(j.format && j.format.duration) || 0,
      hasAudio: streams.some((s) => s.codec_type === "audio"),
      colorSpace: video.color_space && video.color_space !== "unknown" ? video.color_space : "",
      colorTransfer: video.color_transfer || ""
    };
  } catch {
    return { duration: 0, hasAudio: false, colorSpace: "", colorTransfer: "" };
  }
}

const HDR_TRANSFERS = ["smpte2084", "arib-std-b67"];
// Clips without a colour tag are HD video from an AI engine: BT.709 by convention. Tagging them
// first keeps the scaler from "converting" them as if they were BT.601.
const ASSUME_BT709 = "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709";

/** Ken Burns expression for a still, matched to the shot's camera move. */
function kenBurns(move = "static", frames, OW, OH, fps) {
  const N = Math.max(1, frames - 1);
  const zIn = `1+0.14*on/${N}`;
  const zOut = `1.14-0.14*on/${N}`;
  const cx = "iw/2-(iw/zoom/2)";
  const cy = "ih/2-(ih/zoom/2)";
  let z = `1+0.035*on/${N}`;
  let x = cx;
  let y = cy;
  if (["push_in", "zoom_punch", "crash_zoom", "dolly_zoom", "crane_down", "whip_in", "follow"].includes(move)) z = zIn;
  else if (["pull_out", "crane_up", "whip_out"].includes(move)) z = zOut;
  else if (["truck_right", "pan_right", "orbit_right", "arc_right"].includes(move)) {
    z = "1.12";
    x = `(iw-iw/zoom)*on/${N}`;
  } else if (["truck_left", "pan_left", "orbit_left", "arc_left"].includes(move)) {
    z = "1.12";
    x = `(iw-iw/zoom)*(1-on/${N})`;
  } else if (["tilt_up", "pedestal_up"].includes(move)) {
    z = "1.12";
    y = `(ih-ih/zoom)*(1-on/${N})`;
  } else if (["tilt_down", "pedestal_down"].includes(move)) {
    z = "1.12";
    y = `(ih-ih/zoom)*on/${N}`;
  }
  // Pre-upscale 2x so zoompan's integer crop does not visibly jitter.
  return `scale=${OW * 2}:${OH * 2}:force_original_aspect_ratio=increase:flags=lanczos,crop=${OW * 2}:${OH * 2},zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${OW}x${OH}:fps=${fps}`;
}

/**
 * Plan the assembly (pure, no ffmpeg): per-shot sources, trims, handles and transitions.
 */
export function planAssembly(spec, clipsDir, overrides = {}) {
  const profile = resolveQualityProfile(spec, overrides);
  const durations = editorialDurations(spec);
  const timeline = buildEditTimeline(spec, durations, profile);
  const files = fs.existsSync(clipsDir) ? fs.readdirSync(clipsDir) : [];
  const shots = timeline.shots.map((e) => {
    const sh = spec.shots[e.index] || {};
    const media = findShotMedia(clipsDir, sh, e.index, files);
    const need = e.dur + e.hIn + e.hOut;
    const clipIn = Math.max(0, Number(sh.clipIn) || 0);
    return {
      index: e.index,
      start: e.start,
      dur: e.dur,
      hIn: e.hIn,
      hOut: e.hOut,
      need,
      clipIn,
      transIn: e.transIn,
      overlapIn: e.overlapIn,
      move: (sh.camera && sh.camera.move) || "static",
      media
    };
  });
  return { profile, timeline, shots };
}

/** Build ffmpeg args for the plan. Returns { args, warnings, report }. */
export function buildAssemblyCommand(plan, opts = {}) {
  const { profile, timeline } = plan;
  const OW = profile.outW;
  const OH = profile.outH;
  const fps = profile.fps;
  const args = ["-y", "-v", "error"];
  const filters = [];
  const warnings = [];
  const report = [];
  let inputIdx = 0;
  const audioInputs = [];
  const toDelivery = `setsar=1,format=yuv420p,${TAG_BT709}`;
  const conform = (info) => `fps=${fps},${info && info.colorSpace ? "" : `${ASSUME_BT709},`}scale=${OW}:${OH}:force_original_aspect_ratio=increase:flags=lanczos:${TO_BT709},crop=${OW}:${OH},${toDelivery}`;

  plan.shots.forEach((s, k) => {
    const label = `s${k}`;
    const { media } = s;
    let chain;
    if (media.kind === "clip" || media.kind === "segments") {
      const idxs = media.files.map((f) => {
        args.push("-i", f);
        return inputIdx++;
      });
      const infos = media.files.map((f) => (opts.probe ? probeClip(f) : null));
      const srcDur = infos.reduce((acc, info) => acc + (info ? info.duration : 0), 0);
      if (infos.some((info) => info && HDR_TRANSFERS.includes(info.colorTransfer))) warnings.push(`Shot ${k + 1}: the clip is HDR (${infos.find((info) => info && HDR_TRANSFERS.includes(info.colorTransfer)).colorTransfer}); convert it to SDR BT.709 first or it will look washed out.`);
      let joined;
      if (idxs.length > 1) {
        idxs.forEach((ix, j) => filters.push(`[${ix}:v]${conform(infos[j])}[seg${k}_${j}]`));
        filters.push(`${idxs.map((_, j) => `[seg${k}_${j}]`).join("")}concat=n=${idxs.length}:v=1:a=0[cat${k}]`);
        joined = `[cat${k}]`;
      } else {
        filters.push(`[${idxs[0]}:v]${conform(infos[0])}[cat${k}]`);
        joined = `[cat${k}]`;
      }
      const avail = srcDur > 0 ? srcDur - s.clipIn : s.need;
      const pad = Math.max(0, s.need - avail) + 0.05;
      if (srcDur > 0 && s.need - avail > 0.3) warnings.push(`Shot ${k + 1}: clip is ${avail.toFixed(2)}s but the edit needs ${s.need.toFixed(2)}s; the last frame is held for ${(s.need - avail).toFixed(2)}s (regenerate longer or shorten the shot).`);
      chain = `${joined}trim=start=${s.clipIn.toFixed(3)},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${pad.toFixed(3)},trim=duration=${s.need.toFixed(3)},setpts=PTS-STARTPTS`;
      report.push({ shot: k + 1, source: media.kind, files: media.files.map((f) => path.basename(f)), need: Number(s.need.toFixed(2)), available: srcDur ? Number(avail.toFixed(2)) : null });
      if (opts.clipAudio) audioInputs.push({ k, idx: idxs[0], file: media.files[0], hasAudio: Boolean(infos[0] && infos[0].hasAudio) });
    } else if (media.kind === "still") {
      args.push("-loop", "1", "-framerate", String(fps), "-t", (s.need + 0.1).toFixed(3), "-i", media.files[0]);
      const ix = inputIdx++;
      const frames = Math.round(s.need * fps);
      chain = `[${ix}:v]${kenBurns(s.move, frames, OW, OH, fps)},scale=${TO_BT709},${toDelivery},trim=duration=${s.need.toFixed(3)},setpts=PTS-STARTPTS`;
      warnings.push(`Shot ${k + 1}: no clip found, animating the keyframe still (${path.basename(media.files[0])}) with a ${s.move} Ken Burns move.`);
      report.push({ shot: k + 1, source: "still", files: [path.basename(media.files[0])], need: Number(s.need.toFixed(2)) });
    } else {
      args.push("-f", "lavfi", "-t", (s.need + 0.1).toFixed(3), "-i", `color=c=0x1c1d24:s=${OW}x${OH}:r=${fps}`);
      const ix = inputIdx++;
      chain = `[${ix}:v]scale=${TO_BT709},${toDelivery},trim=duration=${s.need.toFixed(3)},setpts=PTS-STARTPTS`;
      warnings.push(`Shot ${k + 1}: no clip or keyframe found (expected shot_${String(k + 1).padStart(2, "0")}.mp4); a slate holds its ${s.dur.toFixed(2)}s.`);
      report.push({ shot: k + 1, source: "slate", files: [], need: Number(s.need.toFixed(2)) });
    }
    if (s.transIn.type === "smash_cut") chain += `,fade=t=in:st=0:d=${Math.max(0.08, s.transIn.sec).toFixed(3)}:color=white`;
    // xfade needs identical timebases on both inputs: pin every shot (and every join) to 1/fps.
    filters.push(`${chain},settb=1/${fps}[${label}]`);
  });

  // Join: xfade for overlapping transitions, concat for cuts.
  let cur = "[s0]";
  let curDur = plan.shots[0].need;
  for (let k = 1; k < plan.shots.length; k++) {
    const s = plan.shots[k];
    const ov = s.overlapIn;
    const out = `[j${k}]`;
    if (ov > 0 && XFADE_MAP[s.transIn.type]) {
      filters.push(`${cur}[s${k}]xfade=transition=${XFADE_MAP[s.transIn.type]}:duration=${ov.toFixed(3)}:offset=${(curDur - ov).toFixed(3)}${out}`);
      curDur += s.need - ov;
    } else {
      filters.push(`${cur}[s${k}]concat=n=2:v=1:a=0,settb=1/${fps}${out}`);
      curDur += s.need;
    }
    cur = out;
  }
  // Finish (film look, grain, letterbox), BT.709 tags, then captions on top.
  const fin = clipFinishChain(profile, opts.finish || null, opts.assName || null);
  if (fin.chain) filters.push(`${cur}${fin.chain}[v]`);
  else filters.push(`${cur}${fin.extra[0]}`, fin.extra[1], `${fin.extra[2]}[v]`);

  // Audio: the mastered soundtrack, plus optional clip audio (aligned to each shot's window)
  // and a music bed. `audio` describes the same mix for a measuring pass (see main).
  let audio = null;
  if (opts.wavName) {
    args.push("-i", opts.wavName);
    const wavIdx = inputIdx++;
    const clips = opts.clipAudio ? audioInputs : [];
    let musicIdx = -1;
    if (opts.musicFile) {
      args.push("-stream_loop", "-1", "-i", opts.musicFile);
      musicIdx = inputIdx++;
    }
    const mix = audioMixGraph(plan, { ...opts, clips }, { wav: wavIdx, music: musicIdx, clip: (a) => a.idx });
    filters.push(...mix.filters);
    if (mix.mastered) filters.push(`${mix.label}anull[a]`);
    else filters.push(`${mix.label}${opts.loudnessChain || loudnessChain(null)}[a]`);
    // The same mix with its own inputs (audio only), for measureLoudness.
    const own = [];
    const ownClip = new Map();
    let ownCount = 0;
    for (const a of clips.filter((c) => c.hasAudio)) {
      ownClip.set(a.k, ownCount++);
      own.push("-i", a.file);
    }
    const ownWav = ownCount++;
    own.push("-i", opts.wavName);
    let ownMusic = -1;
    if (opts.musicFile) {
      ownMusic = ownCount++;
      own.push("-stream_loop", "-1", "-i", opts.musicFile);
    }
    const measure = audioMixGraph(plan, { ...opts, clips }, { wav: ownWav, music: ownMusic, clip: (a) => ownClip.get(a.k) });
    audio = { mastered: mix.mastered, inputs: own, graph: measure.filters.join(";"), label: measure.label.slice(1, -1) };
  }

  args.push("-filter_complex", filters.join(";"), "-map", "[v]");
  if (opts.wavName) args.push("-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2");
  args.push(
    ...videoEncoderArgs(opts.videoEncoder || "libx264", { preset: profile.preset, crf: profile.crf, tune: "film", width: OW, height: profile.outH, fps }),
    "-pix_fmt", "yuv420p", ...BT709_OUTPUT_ARGS, "-r", String(fps), "-t", timeline.totalSec.toFixed(3), "-movflags", "+faststart",
    opts.outPath || "out.mp4"
  );
  return { args, warnings, report, totalSec: timeline.totalSec, audio };
}

/**
 * The audio mix as filter graph segments. `idx` maps sources to ffmpeg input numbers:
 * { wav, music (-1 = none), clip(a) }. Returns { filters, label, mastered }: `mastered` is true
 * when the mix is the soundtrack alone, which buildSoundtrack already delivers at -14 LUFS.
 */
function audioMixGraph(plan, opts, idx) {
  const filters = [];
  const stereo = "aresample=48000,aformat=channel_layouts=stereo";
  let label = `[${idx.wav}:a]`;
  let mastered = true;
  const clips = Array.isArray(opts.clips) ? opts.clips : [];
  if (clips.length) {
    const byShot = new Map(clips.map((a) => [a.k, a]));
    // Shots without clip audio (stills, slates, silent clips) get silence so the track stays aligned.
    const ordered = plan.shots.map((s, k) => {
      const a = byShot.get(k);
      if (a && a.hasAudio) filters.push(`[${idx.clip(a)}:a]atrim=start=${(s.clipIn + s.hIn).toFixed(3)}:duration=${s.dur.toFixed(3)},asetpts=PTS-STARTPTS,${stereo},apad=whole_dur=${s.dur.toFixed(3)}[ca${k}]`);
      else filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${s.dur.toFixed(3)}[ca${k}]`);
      return `[ca${k}]`;
    });
    filters.push(`${ordered.join("")}concat=n=${ordered.length}:v=0:a=1[clipa]`);
    filters.push(`${label}${stereo},volume=${Number(opts.scoreUnderClipAudio ?? 0.55)}[sa]`);
    filters.push("[sa][clipa]amix=inputs=2:duration=first:normalize=0[mixa]");
    label = "[mixa]";
    mastered = false;
  }
  if (idx.music >= 0) {
    filters.push(`[${idx.music}:a]volume=${Number(opts.musicVolume ?? 0.35)},${stereo}[bed]`);
    filters.push(`${label}${clips.length ? "" : `${stereo}[sw];[sw]`}[bed]amix=inputs=2:duration=first:normalize=0[pre]`);
    label = "[pre]";
    mastered = false;
  }
  return { filters, label, mastered };
}

function printHelp() {
  console.log(`Usage:
  node scripts/assemble_clips.mjs --spec <episode.json> --clips <dir> --out <final.mp4> [options]

Clip naming (per shot, 1-based):  shot_01.mp4 | shot_01a.mp4 + shot_01b.mp4 (segments) | shot_01.png (still)
  or the shot's id from the spec (e.g. shot_07.mp4). Optional per-shot "clipIn" (seconds) skips a slow clip start.

Options:
  --quality <p>     draft | standard | high | ultra (delivery resolution / encoder settings)
  --fps <n>         delivery frame rate (default spec.fps or 24)
  --resolution <r>  720p | 1080p | 1440p
  --style <s>       clear (default: clips keep their own look) | cinematic (a film look that
                    unifies clips from different engines; pick one with look.film in the spec)
  --platform <p>    caption-safe area: universal (default) | douyin | tiktok | reels | shorts |
                    xiaohongshu | kuaishou | wechat | bilibili, or several separated by commas
  --clip-audio      keep each clip's own audio (lip-synced lines) under the score
  --music <file>    mix an external music bed
  --no-captions     skip burned-in captions
  --encoder <name>  video encoder (default: libx264, or the best one this ffmpeg has when it
                    was built without it: libopenh264, a hardware H.264 encoder, mpeg4)
  --no-publish-kit  skip the publish folder (cover.jpg, publish.md with titles / hashtags /
                    posting checklist, the delivery check of the finished MP4)
  --lang <zh|en>    language of publish.md (default: the language of the captions)
  --keep-tmp        keep the work folder (captions, soundtrack, film look LUT)
  --dry-run         print the plan and ffmpeg command without encoding`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const argv = process.argv.slice(2);
  const get = (f) => {
    const i = argv.indexOf(f);
    return i >= 0 && argv[i + 1] ? argv[i + 1] : null;
  };
  if (argv.includes("--help") || argv.includes("-h") || !get("--spec")) {
    printHelp();
    process.exit(argv.includes("--help") || argv.includes("-h") ? 0 : 1);
  }
  const specPath = path.resolve(get("--spec"));
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8").replace(/^﻿/, ""));
  const clipsDir = path.resolve(get("--clips") || path.join(path.dirname(specPath), "clips"));
  const slug = String(spec.slug || path.basename(specPath, ".json")).replace(/[^a-z0-9_-]/gi, "_");
  const outPath = path.resolve(get("--out") || path.join(path.dirname(specPath), `${slug}_final.mp4`));
  const overrides = { quality: get("--quality"), fps: get("--fps"), resolution: get("--resolution") };
  const plan = planAssembly(spec, clipsDir, overrides);
  const workDir = path.join(path.dirname(outPath), `.${slug}_assemble`);
  fs.mkdirSync(workDir, { recursive: true });

  const dry = argv.includes("--dry-run");
  const ffOk = !dry && hasFfmpeg();
  if (!dry && !ffOk) {
    console.error("ERROR: ffmpeg/ffprobe not found on PATH.");
    process.exit(1);
  }
  let assName = null;
  if (!argv.includes("--no-captions") && String(spec.captions || "zh") !== "none") {
    assName = `${slug}.ass`;
    const nameOf = new Map((spec.cast || []).map((c) => [c.id, c.displayName || c.name || c.id]));
    fs.writeFileSync(
      path.join(workDir, assName),
      buildAssSubtitles(spec, plan.timeline, { outW: plan.profile.outW, outH: plan.profile.outH, platform: get("--platform"), speakerLabel: spec.captionSpeakers ? (id) => nameOf.get(id) || id : null }),
      "utf8"
    );
  }
  const wavName = `${slug}_audio.wav`;
  // A music file (--music or audio.music) is mixed inside the soundtrack so it ducks under speech.
  const musicArg = get("--music") || (spec.audio && spec.audio.music ? path.resolve(path.dirname(specPath), spec.audio.music) : null);
  const soundSpec = musicArg ? { ...spec, audio: { ...(spec.audio || {}), music: musicArg } } : spec;
  fs.writeFileSync(path.join(workDir, wavName), buildSoundtrack(soundSpec, plan.timeline, { baseDir: path.dirname(specPath) }));
  // AI clips keep their own look unless a film look is asked for (--style cinematic, look.film).
  const style = normalizeRenderStyle(get("--style") || spec.style || (spec.look && spec.look.style) || "clear");
  const finish = prepareFinish(resolveFinish(spec, style, { external: true }), workDir, slug);
  const cmdOpts = {
    probe: !dry,
    assName,
    wavName,
    outPath,
    finish,
    clipAudio: argv.includes("--clip-audio"),
    // libx264, or the best encoder this ffmpeg really has (a dry run only prints the command).
    videoEncoder: dry ? get("--encoder") || "libx264" : resolveVideoEncoder(get("--encoder")),
    musicFile: null
  };
  let cmd = buildAssemblyCommand(plan, cmdOpts);
  if (!dry && cmd.audio && !cmd.audio.mastered) {
    // Clip audio or a music bed changes the level of the mastered soundtrack: measure the mix,
    // then set it with one fixed gain (single-pass loudnorm would ride the level instead).
    const measured = measureLoudness({ inputs: cmd.audio.inputs, graph: cmd.audio.graph, label: cmd.audio.label, cwd: workDir, durationSec: cmd.totalSec });
    if (measured) cmd = buildAssemblyCommand(plan, { ...cmdOpts, loudnessChain: loudnessChain(measured) });
    else console.log("  WARN: could not measure the mix; using single-pass loudness normalization.");
  }
  const finishNote = [finish.film ? `film ${finish.film}` : "", finish.grain > 0 ? "grain" : "", finish.letterbox > 0 ? "letterbox" : ""].filter(Boolean).join(", ");
  console.log(`Assembling ${plan.shots.length} shots / ${cmd.totalSec.toFixed(2)}s -> ${plan.profile.outW}x${plan.profile.outH}@${plan.profile.fps}fps${finishNote ? ` [${finishNote}]` : ""}`);
  const counts = cmd.report.reduce((acc, r) => ((acc[r.source] = (acc[r.source] || 0) + 1), acc), {});
  console.log(`  sources: ${Object.entries(counts).map(([k, v]) => `${k} x${v}`).join(", ")}`);
  for (const w of cmd.warnings) console.log(`  WARN: ${w}`);
  fs.writeFileSync(path.join(path.dirname(outPath), `${slug}_assembly_report.json`), JSON.stringify({ totalSec: cmd.totalSec, profile: plan.profile.name, shots: cmd.report, warnings: cmd.warnings }, null, 2));
  if (dry) {
    console.log(`ffmpeg ${cmd.args.map((a) => (/[\s;,[\]]/.test(a) ? JSON.stringify(a) : a)).join(" ")}`);
    process.exit(0);
  }
  // Long filter graphs go through a file (Windows command lines are capped at 32k chars).
  // ffmpeg >= 7 reads option values from files with "-/opt file"; older builds use -filter_complex_script.
  const fcIdx = cmd.args.indexOf("-filter_complex");
  if (cmd.args[fcIdx + 1].length > 12000) {
    fs.writeFileSync(path.join(workDir, "graph.txt"), cmd.args[fcIdx + 1], "utf8");
    let modern = true;
    try {
      const v = execFileSync("ffmpeg", ["-hide_banner", "-version"], { encoding: "utf8" }).match(/version\s+n?(\d+)/);
      modern = !v || Number(v[1]) >= 7;
    } catch {}
    cmd.args.splice(fcIdx, 2, modern ? "-/filter_complex" : "-filter_complex_script", "graph.txt");
  }
  const t0 = Date.now();
  const r = spawnSync("ffmpeg", cmd.args, { cwd: workDir, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`ERROR: ffmpeg exited ${r.status}`);
    process.exit(1);
  }
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${outPath}`);
  // Publish kit: cover from the cut, the check of the finished file, posting copy. Advisory.
  if (!argv.includes("--no-publish-kit")) {
    try {
      const kit = await import("./publish_kit.mjs");
      const { dir, report } = kit.writePublishKit({ videoPath: outPath, spec, timeline: plan.timeline, outDir: path.dirname(outPath), workDir, platform: get("--platform"), lang: get("--lang") });
      console.log(kit.summarizePublishKit(report));
      console.log(`Publish kit: ${dir}`);
    } catch (err) {
      console.log(`  WARN: publish kit skipped (${err.message}); the video itself is complete.`);
    }
  }
  if (!argv.includes("--keep-tmp")) fs.rmSync(workDir, { recursive: true, force: true });
}
