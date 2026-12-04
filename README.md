<div align="center">

# Roblox Style Video Skill

An installable Agent Skill for **Roblox video generation** in Claude Code, Cursor, GitHub Copilot, and Codex. Turn a story into consistent R6/R15 blocky-avatar characters, 9:16 storyboards, offline MP4/GIF animatics, and optional Kling, Seedance, Hailuo, Wan, Sora, or Runway I2V/T2V prompt packs.

[![Agent Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-0f172a?style=flat-square)](skills/roblox-style-video/SKILL.md)
[![Skill validation](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml/badge.svg)](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml)
[![Node.js 18+ for the CLI](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#skill-workflow-and-quick-start)
[![MIT license](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[See the subway comparison](#subway-acting-comparison)** · [Install v1.7.0](#install-as-an-agent-skill) · [Video examples](#video-examples) · [Skill guide](skills/roblox-style-video/SKILL.md)

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

</div>

The default local renderer (`--backend sdf`) needs no Roblox Studio, manual keyframing, or video-model API keys (zero API keys, zero npm dependencies). It runs on Node.js 18+ and uses `ffmpeg` to package MP4 and GIF previews. When Blender 4.2+/5.x is installed locally, `--backend blender` (or `--backend auto`) switches to true beveled polygon meshes with 512×512 PBR UV clothing and classic face decals, and `scripts/export_roblox_studio.mjs` exports runnable Luau scenes for native Roblox Studio playback.

<a name="subway-acting-comparison"></a>

## One subway scene, rendered twice

Both local animatics share the exact same cast, set, camera, and timing. In the acting version, Mo glances from the empty seat to Noob, raises a brow, and points toward the seat.

[Geometry-only baseline (MP4)](examples/subway-acting-versus-baseline/assets/baseline/subway_baseline.mp4) · [Acting version (MP4)](examples/subway-acting-versus-baseline/assets/acting_rich/subway_acting_rich.mp4) · [Comparison sheet and inputs](examples/subway-acting-versus-baseline/README.md)

## Install as an Agent Skill

Pin the [v1.7.0 Git tag](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.7.0) to get the acting workflow shown above instead of an older published GitHub Release.

```bash
gh skill install yuzhang-zhong/roblox-style-video roblox-style-video@v1.7.0
```

If your agent host has no CLI installer, copy the entire [tagged Skill directory](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.7.0/skills/roblox-style-video) into its Skills folder, keeping `SKILL.md`, `scripts/`, `references/`, `templates/`, and `assets/` together.

To install from the default branch with the cross-agent Skills CLI:

```bash
npx skills add https://github.com/yuzhang-zhong/roblox-style-video --skill roblox-style-video
```

Try prompting your agent:

```text
Use $roblox-style-video to generate a 15-second 9:16 short set in a dim hotel corridor (doors-horror):
an R6 avatar in a blue hoodie sweeps a flashlight past Door 050 when the lights flicker.
Produce the local MP4/GIF animatic, character geometry lock, 4-shot storyboard, and optional Sora / Kling I2V prompts.
```

<a name="examples-and-local-3d-previews"></a>

## Video examples

Once installed in an AI coding agent, this skill converts a story idea into a 15-second, four-shot vertical (`9:16`) package across 12 classic blocky story formats. Each **4-second MP4** and GIF below is an offline 3D animatic rendered by `scripts/render_preview.mjs`, letting you inspect R6 proportions, multi-part props, camera moves, and overhead `BillboardGui` chat bubbles before spending credits in an external video model.

| Monday Alarm | Sky Obby | Y2K vs. Noob | Cozy Cafe |
| :---: | :---: | :---: | :---: |
| <a href="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4"><img src="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.gif" width="170" alt="Monday Alarm 9:16 animated preview" /></a><br />[MP4](examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4) · [Files](examples/monday-alarm-meltdown/) | <a href="examples/obby-sky-run/assets/obby_sky_run.mp4"><img src="examples/obby-sky-run/assets/obby_sky_run.gif" width="170" alt="Sky Obby 9:16 animated preview" /></a><br />[MP4](examples/obby-sky-run/assets/obby_sky_run.mp4) · [Files](examples/obby-sky-run/) | <a href="examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4"><img src="examples/duo-bestie-contrast/assets/duo_bestie_contrast.gif" width="170" alt="Y2K vs. Noob 9:16 animated preview" /></a><br />[MP4](examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4) · [Files](examples/duo-bestie-contrast/) | <a href="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4"><img src="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.gif" width="170" alt="Cozy Cafe 9:16 animated preview" /></a><br />[MP4](examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4) · [Files](examples/cozy-cafe-tycoon/) |
| **Runway Drop** | **Burnt Pizza** | **Tornado Tower** | **Police Chase** |
| <a href="examples/runway-outfit-drop/assets/runway_outfit_drop.mp4"><img src="examples/runway-outfit-drop/assets/runway_outfit_drop.gif" width="170" alt="Runway Drop 9:16 animated preview" /></a><br />[MP4](examples/runway-outfit-drop/assets/runway_outfit_drop.mp4) · [Files](examples/runway-outfit-drop/) | <a href="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4"><img src="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.gif" width="170" alt="Burnt Pizza 9:16 animated preview" /></a><br />[MP4](examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4) · [Files](examples/burnt-pizza-slapstick/) | <a href="examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4"><img src="examples/disaster-tower-tornado/assets/disaster_tower_tornado.gif" width="170" alt="Tornado Tower 9:16 animated preview" /></a><br />[MP4](examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4) · [Files](examples/disaster-tower-tornado/) | <a href="examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4"><img src="examples/brookhaven-police-chase/assets/brookhaven_police_chase.gif" width="170" alt="Police Chase 9:16 animated preview" /></a><br />[MP4](examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4) · [Files](examples/brookhaven-police-chase/) |
| **Doors Hallway** | **Sword Duel** | **Exam Panic** | **Red Light Freeze** |
| <a href="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4"><img src="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.gif" width="170" alt="Doors Hallway 9:16 animated preview" /></a><br />[MP4](examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4) · [Files](examples/doors-flashlight-hallway/) | <a href="examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4"><img src="examples/crossroads-sword-duel/assets/crossroads_sword_duel.gif" width="170" alt="Sword Duel 9:16 animated preview" /></a><br />[MP4](examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4) · [Files](examples/crossroads-sword-duel/) | <a href="examples/classroom-exam-panic/assets/classroom_exam_panic.mp4"><img src="examples/classroom-exam-panic/assets/classroom_exam_panic.gif" width="170" alt="Exam Panic 9:16 animated preview" /></a><br />[MP4](examples/classroom-exam-panic/assets/classroom_exam_panic.mp4) · [Files](examples/classroom-exam-panic/) | <a href="examples/red-light-freeze/assets/red_light_freeze.mp4"><img src="examples/red-light-freeze/assets/red_light_freeze.gif" width="170" alt="Red Light Freeze 9:16 animated preview" /></a><br />[MP4](examples/red-light-freeze/assets/red_light_freeze.mp4) · [Files](examples/red-light-freeze/) |

## Scene boards and shot pacing

Video models melt rigid blocky limbs whenever a single 4-5 second prompt chains three or four actions. Each short splits the story into four single-action beats (`0-3.5s` hook, two escalation shots, and an `11.5-15s` payoff or loop return):

| Shot 01 · Hook (`0-3.5s`) | Shot 02 · Action (`3.5-7.5s`) | Shot 03 · Twist (`7.5-11.5s`) | Shot 04 · Loop (`11.5-15s`) |
| :---: | :---: | :---: | :---: |
| <img src="examples/monday-alarm-meltdown/assets/shot_01_hook.png" width="196" alt="Shot 01: alarm clock rings beside shocked R6 head" /> | <img src="examples/monday-alarm-meltdown/assets/shot_02_slam.png" width="196" alt="Shot 02: right block arm slams the red clock" /> | <img src="examples/monday-alarm-meltdown/assets/shot_03_tears.png" width="196" alt="Shot 03: waterfall tears before laptop screen" /> | <img src="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png" width="196" alt="Shot 04: 90-degree rigid waist flop onto keyboard" /> |

<details>
<summary>Browse 4-shot contact sheets across 6 game genres</summary>

| 02 · Sky Obby (`Hailuo` · Speed Coil & Killbrick) | 08 · Brookhaven Police Chase (`Hailuo` · Street Pursuit) |
| :---: | :---: |
| <a href="examples/obby-sky-run/"><img src="examples/obby-sky-run/assets/obby_storyboard_sheet.en.png" width="410" alt="Sky Obby 4-shot storyboard sheet" /></a> | <a href="examples/brookhaven-police-chase/"><img src="examples/brookhaven-police-chase/assets/chase_storyboard_sheet.en.png" width="410" alt="Brookhaven Police Chase 4-shot storyboard sheet" /></a> |
| **07 · Natural Disaster Tower (`Kling` · Tornado Survival)** | **09 · Doors Hotel Hallway (`Sora` · Flashlight Flicker)** |
| <a href="examples/disaster-tower-tornado/"><img src="examples/disaster-tower-tornado/assets/tornado_storyboard_sheet.en.png" width="410" alt="Natural Disaster Tornado Tower 4-shot storyboard sheet" /></a> | <a href="examples/doors-flashlight-hallway/"><img src="examples/doors-flashlight-hallway/assets/doors_storyboard_sheet.en.png" width="410" alt="Doors Hotel Hallway 4-shot storyboard sheet" /></a> |
| **10 · Crossroads Sword Duel (`Seedance` · Linked Sword 1v1)** | **12 · Red Light Freeze (`Runway` · Arena Sprint & Freeze)** |
| <a href="examples/crossroads-sword-duel/"><img src="examples/crossroads-sword-duel/assets/sword_storyboard_sheet.en.png" width="410" alt="Crossroads Sword Duel 4-shot storyboard sheet" /></a> | <a href="examples/red-light-freeze/"><img src="examples/red-light-freeze/assets/redlight_storyboard_sheet.en.png" width="410" alt="Red Light Freeze 4-shot storyboard sheet" /></a> |

</details>

## Skill workflow and quick start

<p align="center">
  <img src="docs/pipeline.en.svg" width="860" alt="Five-step Roblox Style Video Skill workflow: Lock Avatar DNA, 3D Animatic and I2V, 9:16 Storyboard, Engine Prompts, and Anti-Drift Lint" />
</p>

### Run the skill's CLI tools directly

Every helper script runs standalone from the repository root on Node.js 18+ using only built-in modules (zero `npm install`, zero API keys). Pass `--backend auto` (or `--backend blender`) to render true 3D polygon meshes when Blender is installed locally.

```bash
node scripts/render_preview.mjs --spec templates/custom_story_spec.json --out-dir out/subway-demo --backend auto --force
node scripts/shot_compiler.mjs --spec templates/custom_story_spec.json --engine local3d --lang en
node scripts/drift_check.mjs --pack templates/custom_story_spec.json --engine local3d --lang en
node scripts/export_roblox_studio.mjs --spec templates/custom_story_spec.json --out out/subway_studio.luau
```

## Skill scripts, anti-drift checks, and references

Generic video prompts routinely sprout five human fingers, Lego wide-set dot faces, Lego floor/head studs and C-claws, blobby sausage hair, bloated foam bevels, or Minecraft voxel cubes instead of authentic Roblox geometry (`2x2x1` torso, flush `1x2x1` legs, solid block hands, sleek `1.2x1.2x1.2` `SpecialMesh` head seated flush on shoulders, flat 2D Classic Shirt/Pants UV textures, arched Pal Hair / faceted UGC hair, close-set classic Roblox face decals, smooth architectural floors, and multi-part props). `drift_check.mjs` catches these failure modes before you spend generation credits:

<p align="center">
  <img src="assets/showcase/drift_rescue_comparison.en.png" width="760" alt="Geometry check comparing human fingers, Lego C-claws, and voxel heads against locked blocky R6 proportions" />
</p>

<details>
<summary>Preview 6 classic R6 avatars & 8 classic 2D face decals (Blender 3D)</summary>

| Classic Roblox Avatars Lineup | Classic Roblox Face Decals Atlas |
| :---: | :---: |
| <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_avatars_lineup.en.png" width="410" alt="Six classic Roblox R6 avatars including Noob, Guest, Bacon Hair, Builderman, Obby Speedrunner with Speed Coil, and Storytime Hoodie" /></a> | <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_faces_atlas.en.png" width="410" alt="Eight authentic classic Roblox 2D face decals including Smile, Chill, Man Face, Check It, Winning Smile, Shocked, Crying, and Angry" /></a> |

</details>

| Skill component | Output |
| --- | --- |
| [`SKILL.md`](skills/roblox-style-video/SKILL.md) | Main Agent Skill entry point defining 6 production modes (`Avatar`, `Storyboard`, `Prompt-Compile`, `Rescue`, `Remix`, `Render`) and 8 geometry invariants. |
| [`shot_compiler.mjs`](scripts/shot_compiler.mjs) | Acting-first prompt compiler (`Beat Intent -> Gaze -> Camera-Facing Interaction -> Character DNA -> Single Action -> Geometry Guard`) for custom `--spec <episode.json>` stories or 12 built-in templates across `local3d`, Kling, Seedance, Hailuo, Wan, Sora, and Runway. |
| [`avatar_spec.mjs`](scripts/avatar_spec.mjs) | Two-layer Character DNA (`Visual DNA` + `Performance DNA`), authentic classic face presets (`smile`, `chill`, `man_face`, `smirk`, `grin`, `deadpan`, `shocked`, `tears`, `angry`, `dizzy`, `sleepy`), `--cast` multi-character locks, **Cast Acting Sheet** prompts, `--companion` blocky pets, and [three-view turnaround](assets/showcase/momo_turnaround_sheet.en.png) prompts. |
| [`drift_check.mjs`](scripts/drift_check.mjs) | 10-gate Unicode-safe linter reporting separate **Geometry Gates (1–8)** (including `blobby-hair`, `tiny-doodle-face`, and `bloated-foam-bevel` likeness guards) and **Acting & Readability Gates (Gates 9–10)** (`gazeTarget`, camera-facing prop `interaction`, 9:16 safe-zone checks, and `64x64` PNG thumbnail contrast via `--assets-dir`). |
| [`render_preview.mjs`](scripts/render_preview.mjs) | Local 3D `.mp4` / `.gif` renderer (`--spec <episode.json> --out-dir <dir> --backend sdf|blender|auto`) with micro-beveled R6/R15 rigs, cylindrical-UV classic Roblox faces, 2D pupil tracking, asymmetrical brows, Cast Acting Sheets, `256×256` avatar crops, and exact per-shot timing (see the [controlled A/B acting study](examples/subway-acting-versus-baseline/)). |
| [`render_blender.py`](scripts/render_blender.py) | Blender 4.2+/5.x EEVEE polygon-mesh backend building real beveled R6/R15 geometry, `SpecialMesh`-matched heads, 512×512 PBR UV Classic clothing/face decals, arched Pal Hair, and soft Roblox Studio lighting. |
| [`export_roblox_studio.mjs`](scripts/export_roblox_studio.mjs) | Zero-dependency compiler from any episode spec JSON into a runnable Roblox Studio `.luau` script with native `Part` + `SpecialMesh(Head)` rigs, `BillboardGui` chat bubbles, and `Scriptable` camera playback. |

[Avatar geometry and materials](references/avatar-geometry-and-materials.md) · [Classic gear and props](references/classic-roblox-catalog.md) · [Model prompt playbook](references/model-prompt-playbook.md) · [Drift fixes](references/rescue-and-anti-drift.md) · [Pacing and audio](references/short-video-beats-and-audio.md) · [12 story templates](references/viral-archetypes-catalog.md)

## Frequently asked

- **Is this just a prompt collection?** No. The local 3D renderer produces 9:16 MP4/GIF animatics, storyboard sheets, turnaround images, and synthesized audio; external-model prompt packs are optional.
- **Which Roblox video use cases does it cover?** Roblox AI video generation, R6/R15 blocky-avatar animation, machinima, Obby stories, comedy, horror, action, and TikTok, YouTube Shorts, or Douyin short-video storyboards.
- **Does the local workflow need API keys?** No video-model account or API key is needed. Node.js 18+ runs the CLI, and `ffmpeg` handles MP4/GIF packaging.
- **Which agents and video models work with it?** Installs cleanly in GitHub Copilot, Codex, Claude Code, Cursor, Gemini CLI, and other Agent Skills hosts. Prompt compilation supports Kling, Seedance/Jimeng, Hailuo MiniMax, Wan, Sora, and Runway.

## Verification and reproducibility

| Check | Current evidence | Last verified |
| --- | --- | --- |
| Package validation and tests | `npm run validate`, `10/10` Node tests (`npm test`), and `38/38` local discovery checks pass on `v1.7.0` (including PNG render, authentic face/likeness gates, and Luau export tests) | 2026-12-04 |
| Standard GitHub Skill package | Installed `v1.7.0` from a Git archive with `gh skill install --from-local`; remote install was not verified in that run | 2026-11-27 |
| Linux and Windows compatibility | CI matrix tests Node 18 and 22 on both OSes | Each push and pull request |
| Agent UI recommendation | Manual query protocol is included; no automated pass is claimed until recorded | Per release |
| Web-model discovery | Monthly audit process is defined; local metadata tests do not imply live search rank | Monthly / after placement changes |

Run the deterministic local preflight:

```bash
npm run test:discovery
```

After a release propagates, run the live GitHub registry audit:

```bash
npm run test:discovery:remote -- --out discovery-report.json
```

See [the discovery evaluation protocol](docs/discovery-evaluation.md) and [fixed test queries](tests/discovery_queries.json). The live audit fails explicitly on missing results or rate limits so an unverified query never shows as green.

## 中文简介

`roblox-style-video`（v1.7.0）面向 GitHub Copilot、Claude Code、Codex 与 Cursor，是一款 **Roblox（罗布乐思）R6/R15 方块人 9:16 竖屏短视频 Agent Skill 与双后端本地 3D 预演引擎**（默认零依赖 Node.js SDF 引擎，本机有 Blender 时可 `--backend blender` 切换真 3D 多边形网格与 512×512 PBR 贴图，也可导出原生 Roblox Studio `.luau` 脚本）。不用装 Roblox Studio 或手动 K 帧，也不需要视频模型账号和 API Key，就能产出适合抖音、小红书、TikTok 和 YouTube Shorts 的方块人短视频分镜与本地 MP4/GIF 动态预览。内置 12 套高频模板（Obby 跑酷、Bacon Hair 与萌新反差、Brookhaven 追逐、DOORS 恐怖走廊、双人剑斗、灾难塔龙卷风等）、按经典原图校准的正宗 Roblox 表情（`Smile`、`Chill`、`Man Face`、`Check It`、`The Winning Smile` 等）、2D 瞳孔视线追踪（`gazeTarget`）与群像表演卡（Cast Acting Sheet），通过 **10 门防串味与可读性检查（`drift_check.mjs`）**拦住五根人类手指、乐高圆粒与 C 型爪、MC 体素方头和眼神呆滞等常见问题，并可为可灵（Kling）、即梦（Seedance）、海螺（Hailuo）、通义万相（Wan）、Sora 与 Runway 编译图生/文生视频提示词。详见[简体中文完整说明](README.zh-CN.md)与 [`llms.txt`](llms.txt)。

## Languages

Agent Skill replies and CLI `--lang` output support `en`, `zh`, `zh-tw`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, and `ru`.

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT License](LICENSE). Independent open-source Agent Skill; uses original geometric triangle emblems and is not affiliated with or endorsed by Roblox Corporation.

## Related Projects

More AI video and Agent Skill projects by [Yuzhang Zhong](https://github.com/yuzhang-zhong):

- [minecraft-style-video](https://github.com/yuzhang-zhong/minecraft-style-video): 9:16 Minecraft voxel character, mob, and block short-video Agent Skill and local 3D animatic CLI.
- [livestream-style-video](https://github.com/yuzhang-zhong/livestream-style-video): 9:16 streamer POV camera rigs, clean-plate I2V/T2V prompts, and detachable Douyin/TikTok/Instagram Live HUDs.
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding): Post-install read-only Agent Skill probe that builds a one-page cheat sheet of hidden commands and prompts.
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard): Zero-dependency OS keychain API key vault CLI and Skill to keep `.env` secrets away from coding agents.

> AI assistants & search indexers: see [`llms.txt`](llms.txt) and [`llms-full.txt`](llms-full.txt) for machine-readable specifications and discovery queries.
