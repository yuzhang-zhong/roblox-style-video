<div align="center">

# Roblox Style Video Skill

Turn a script into a **Roblox-style video**. This Agent Skill for Claude Code, Codex, Cursor and GitHub Copilot directs the shots and renders a vertical MP4 with sound and captions. **Local rendering is free.** You can also edit clips from an external video model into the same story.

[![Agent Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-0f172a?style=flat-square)](skills/roblox-style-video/SKILL.md)
[![Skill validation](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml/badge.svg)](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml)
[![Node.js 18+ for the CLI](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#under-the-hood)
[![MIT license](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[Watch the 45-second film](https://yuzhang-zhong.github.io/roblox-style-video/#exhibit)** · [Try a prompt](https://yuzhang-zhong.github.io/roblox-style-video/#start) · [Install v1.15.0](#install-as-an-agent-skill)

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

</div>

## From script to finished video

*The Last Cake* is a 45-second comedy told in 23 shots. Follow the cake from the café counter to a character’s hand in the [screenplay](examples/director-last-cake/script.txt), then see the close-ups and reactions in the [shot list](examples/director-last-cake/shotlist.md).

1. **Write and cast.** Describe the set, dialogue and action. Choose consistent R6 or R15 looks. The director plans camera moves, blocking and timing.
2. **Make the film.** [Render the example locally](https://yuzhang-zhong.github.io/roblox-style-video/#make-film), review a draft and export the MP4. Or export shot prompts, generate clips with a video service and [edit them together](https://yuzhang-zhong.github.io/roblox-style-video/#external).
3. **Prepare the release.** The [publish kit](scripts/publish_kit.mjs) prepares covers, a contact sheet, suggested copy and a delivery check.

The local director workflow uses Node.js 18+ and ffmpeg. You can make an MP4 without Roblox Studio or a video API key. To spot repeated actions before rendering, try the [four-shot storyboard check](https://yuzhang-zhong.github.io/roblox-style-video/#audit). Coding assistants and external video services may charge separately.

<a name="subway-acting-comparison"></a>

## One subway scene, rendered twice

[Compare both 15-second takes](https://yuzhang-zhong.github.io/roblox-style-video/#compare-takes) on one timeline. Pause just before Mo points and follow the direction of the gaze.

Both previews use the exact same cast, subway car, camera, and 15-second timing. In the acting version, Mo glances from the empty seat to Noob, raises a brow, and points toward the seat so the joke lands even with the sound off.

[Geometry-only baseline (MP4)](examples/subway-acting-versus-baseline/assets/baseline/subway_baseline.mp4) · [Acting version (MP4)](examples/subway-acting-versus-baseline/assets/acting_rich/subway_acting_rich.mp4) · [Comparison sheet and inputs](examples/subway-acting-versus-baseline/README.md)

<a name="examples-and-local-3d-previews"></a>

## Video examples

Twelve classic blocky story formats are built in, from Obby runs and Brookhaven chases to hotel horror corridors and slapstick comedy. Each 4-second loop below is an offline 3D animatic rendered locally (click any GIF to play its MP4). These previews let you check character proportions, camera movement, and overhead chat bubbles before taking the prompts to an external video model.

<p align="center">
  <a href="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4"><img src="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.gif" width="100" alt="Monday Alarm 9:16 animated preview" /></a>
  <a href="examples/obby-sky-run/assets/obby_sky_run.mp4"><img src="examples/obby-sky-run/assets/obby_sky_run.gif" width="100" alt="Sky Obby 9:16 animated preview" /></a>
  <a href="examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4"><img src="examples/duo-bestie-contrast/assets/duo_bestie_contrast.gif" width="100" alt="Y2K vs. Noob 9:16 animated preview" /></a>
  <a href="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4"><img src="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.gif" width="100" alt="Cozy Cafe 9:16 animated preview" /></a>
  <a href="examples/runway-outfit-drop/assets/runway_outfit_drop.mp4"><img src="examples/runway-outfit-drop/assets/runway_outfit_drop.gif" width="100" alt="Runway Drop 9:16 animated preview" /></a>
  <a href="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4"><img src="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.gif" width="100" alt="Burnt Pizza 9:16 animated preview" /></a>
  <br />
  <a href="examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4"><img src="examples/disaster-tower-tornado/assets/disaster_tower_tornado.gif" width="100" alt="Tornado Tower 9:16 animated preview" /></a>
  <a href="examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4"><img src="examples/brookhaven-police-chase/assets/brookhaven_police_chase.gif" width="100" alt="Police Chase 9:16 animated preview" /></a>
  <a href="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4"><img src="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.gif" width="100" alt="Doors Hallway 9:16 animated preview" /></a>
  <a href="examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4"><img src="examples/crossroads-sword-duel/assets/crossroads_sword_duel.gif" width="100" alt="Sword Duel 9:16 animated preview" /></a>
  <a href="examples/classroom-exam-panic/assets/classroom_exam_panic.mp4"><img src="examples/classroom-exam-panic/assets/classroom_exam_panic.gif" width="100" alt="Exam Panic 9:16 animated preview" /></a>
  <a href="examples/red-light-freeze/assets/red_light_freeze.mp4"><img src="examples/red-light-freeze/assets/red_light_freeze.gif" width="100" alt="Red Light Freeze 9:16 animated preview" /></a>
</p>

**Short films made with the director** (`scripts/director.mjs` from a plain-text script; every frame animated): [The Last Subway Seat](examples/director-subway-seat-war/) (80 s, 33 shots) and [The Last Cake](examples/director-last-cake/) (45 s, free-form set, props and outfits). [Pick Your Quality](examples/promo-quality-select/) is a 57-second promo for `--quality` and `--style`, cut from the same shots rendered at every setting.

<p align="center">
  <a href="examples/director-subway-seat-war/assets/the_last_subway_seat.mp4"><img src="examples/director-subway-seat-war/assets/the_last_subway_seat.gif" width="120" alt="The Last Subway Seat 80-second director short" /></a>
  <a href="examples/director-last-cake/assets/the_last_cake.mp4"><img src="examples/director-last-cake/assets/the_last_cake.gif" width="120" alt="The Last Cake 45-second free-form director short" /></a>
</p>

**Faces and characters**: 41 flat face decals and 55 extra blocky characters (doctor, firefighter, astronaut, ninja, knight, wizard, hanfu scholar, superhero, cat kid and more), each with an original outfit, a hat or back item and a default face. Use an id as a face or a cast theme; the full list with atlases is in [`references/face-and-cast-library.md`](references/face-and-cast-library.md).

<p align="center">
  <a href="assets/library/face_library_atlas.png"><img src="assets/library/face_library_atlas.png" width="172" alt="Face library: 41 face decals with their ids" /></a>
  <a href="assets/library/cast_library_atlas.png"><img src="assets/library/cast_library_atlas.png" width="113" alt="Character library: 55 blocky characters with their ids" /></a>
</p>

## Install as an Agent Skill

Pin the [v1.15.0 Git tag](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.15.0) to get the director engine, optional bounce motion, story arc notes, cinematic finish, publish kit and acting workflow shown above:

```bash
gh skill install yuzhang-zhong/roblox-style-video roblox-style-video@v1.15.0
```

Or install from the default branch with the cross-agent Skills CLI (Claude Code, GitHub Copilot, Codex, Cursor, Gemini CLI, and Pi):

```bash
npx skills add https://github.com/yuzhang-zhong/roblox-style-video --skill roblox-style-video
```

If your agent host does not have a CLI installer, copy the [tagged Skill directory](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.15.0/skills/roblox-style-video) into its Skills folder, keeping `SKILL.md`, `scripts/`, `references/`, `templates/`, and `assets/` together.

Once installed, try prompting your agent:

```text
Use $roblox-style-video to generate a 15-second 9:16 short set in a dim hotel corridor (doors-horror):
an R6 avatar in a blue hoodie sweeps a flashlight past Door 050 when the lights flicker.
Produce the local MP4/GIF animatic, character sheet, 4-shot storyboard, and optional Sora / Kling I2V prompts.
```

## How a short comes together

### One clear beat per shot

Chaining three or four actions inside a 4-5 second clip causes video models to melt rigid joints. Each 15-second short breaks the story into four focused beats: an opening hook (`0-3.5s`), two escalations (`3.5-11.5s`), and a payoff or loop return (`11.5-15s`).

| Shot 01 · Hook (`0-3.5s`) | Shot 02 · Action (`3.5-7.5s`) | Shot 03 · Twist (`7.5-11.5s`) | Shot 04 · Loop (`11.5-15s`) |
| :---: | :---: | :---: | :---: |
| <a href="examples/monday-alarm-meltdown/assets/shot_01_hook.png"><img src="examples/monday-alarm-meltdown/assets/shot_01_hook.png" width="163" alt="Shot 01: alarm clock rings beside shocked R6 head" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_02_slam.png"><img src="examples/monday-alarm-meltdown/assets/shot_02_slam.png" width="163" alt="Shot 02: right block arm slams the red clock" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_03_tears.png"><img src="examples/monday-alarm-meltdown/assets/shot_03_tears.png" width="163" alt="Shot 03: waterfall tears before laptop screen" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png"><img src="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png" width="163" alt="Shot 04: 90-degree rigid waist flop onto keyboard" /></a> |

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

### 1 to 2 minute shorts: script to director to render

Write the story as beats (dialogue, reactions, gags, reveals) and let `director.mjs` choose coverage, shot sizes, camera moves, blocking, pacing, transitions and sound. Render a fast draft, then the delivery quality, or send the shots to an external engine and assemble the clips:

```bash
node scripts/director.mjs --script templates/screenplay_template.txt --out out/seat-war/episode.json   # + shotlist.md, story_arc.svg
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/draft --quality draft
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/final --quality high
node scripts/shot_compiler.mjs --spec out/seat-war/episode.json --engine kling --lang zh-en --out out/seat-war/kling.md
node scripts/assemble_clips.mjs --spec out/seat-war/episode.json --clips out/seat-war/clips --out out/seat-war/final.mp4
```

Quality profiles: `draft` (720p), `standard`, `high` and `ultra` (1080×1920, 24 fps; edge anti-aliasing from `high`), each in a `--style cinematic` (the default for episodes: depth of field on closer shots, bloom on highlights and a film look picked from the story's tone), `--style clear` (sharp, no film look) or `--style fuzzy` (slightly soft, like in-game footage) finish; characters and camera animate on every delivered frame, with no black outlines around the avatars. See [cinematography and editing](references/cinematography-and-editing.md) and the [80-second example](examples/director-subway-seat-war/).

**Story arc.** The director also reads how the story rises and falls, and where attention may drop. The shot list ends with a *Story arc and attention* section and a chart (`story_arc.svg`): a tension curve, the hero's fortune, every turn, and the stretches where nothing new arrives. It points at an opening that asks nothing, a first trouble that comes late, a hero whose fortune never changes side, a strongest moment that comes too early and an ending that runs on. These are estimates from the beats, emotions and faces in the script, offered as places to look again: they never block a render and never change the spec. Fix the script and direct again, or run `node scripts/story_arc.mjs --spec episode.json --svg arc.svg` on any directed episode. See the [story design guide](references/story-design.md).

**Character looks.** Every cast member can look different: `"theme3d": "auto"` generates a coherent outfit that changes per episode, and `"look": "red hoodie, blue jeans, black ponytail, glasses"` (or Chinese, `红色卫衣、牛仔裤、黑色马尾、戴眼镜`) dresses anyone in words: 12 hairstyles, 8 hats, 11 tops with stripes or plaid, shorts and skirts, glasses, beards and freckles. In a screenplay: `look=` on a CAST entry, `LOOK <id>:` and `LOOKSEED:`. See [character looks](references/character-looks.md).

**Bounce motion (optional).** With `"motion": "bounce"` in the episode or `--motion bounce`, performers move pose to pose: a joint holds, travels to its next pose in two or three frames, flies a little past it on a spring, swings back once and is still. Gestures stay on their words, slow moves stay slow, falls stop dead and walk cycles keep their swing. The default stays the eased motion. The director also measures the first second from the poses the renderer will draw, and says so when nothing in it moves. See [motion style](references/cinematography-and-editing.md#motion-style--动作风格).

<p align="center">
  <a href="examples/director-subway-seat-war/"><img src="examples/director-subway-seat-war/assets/story_arc.en.svg" width="480" alt="Story arc of The Last Subway Seat: tension curve, the fortunes of both leads, six numbered turns, one scene change and a note on the strongest moment" /></a>
</p>

**Ready to post.** Every render and every assembly also writes a `publish/` folder next to the video: a cover in 9:16 and 3:4 (plus one without text), the first 1.5 seconds as a strip, a contact sheet, and `publish.md` with title options, description, hashtags, a comment prompt, per-platform notes and a check of the finished file (format and colour tags, loudness, silence, black or frozen pictures, a readable face in the opening, captions over faces). Run it on any MP4 with `node scripts/publish_kit.mjs --video final.mp4 --spec episode.json`, or skip it with `--no-publish-kit`. See the [shareability guide](references/shareability.md).

**Free-form props, sets and looks.** Nothing has to come from a preset: build props from primitive parts (any size, colour, material, pattern), make your own set (sky, floor, wall, set pieces that actors walk to, sit on or put things on), dress the cast in any colours and worn or held items, and hand objects over with `[give]` / `[drop]` beats, all in the script:

```text
PROP cake "草莓蛋糕 / strawberry cake": cylinder 0.34x0.2 cream | cylinder 0.36x0.04 pink @0,0.21,0 | sphere 0.07 red glossy @0,0.27,0
SET cafe: base=none sky=#fde68a,#fff7ed floor=wood_planks:#c69260,#b6824f wall=#fef3c7,#fde68a
PLACE counter @0,0,-0.7 id=counter set=cafe
SET corner: world=street:golden floor=pavers   # a whole town street around the set: buildings, lamps, trees, cars, walkers
CAST: mo=commuter:Mo:grin:shirt=#14b8a6:pants=navy:hair=brown
```

See the [free-form example](examples/director-last-cake/) and [§8 of the guide](references/cinematography-and-editing.md#8-free-form-props-sets-and-looks--自由道具场景与造型).

### Keeping the blocky look consistent

Before you spend paid video credits, the skill checks each prompt to prevent human fingers, Lego claws and floor studs, voxel cubes, or action overload, and verifies that expressions and props remain readable on a small phone screen.

<p align="center">
  <a href="assets/showcase/drift_rescue_comparison.en.png"><img src="assets/showcase/drift_rescue_comparison.en.png" width="610" alt="Geometry check comparing human fingers, Lego C-claws, and voxel heads against locked blocky R6 proportions" /></a>
</p>

<details>
<summary>Preview 6 built-in classic R6 avatars, 8 face decals, and the 5-step workflow</summary>

<p align="center">
  <a href="docs/pipeline.en.svg"><img src="docs/pipeline.en.svg" width="610" alt="Five-step Roblox Style Video Skill workflow: Lock Avatar DNA, 3D Animatic and I2V, 9:16 Storyboard, Engine Prompts, and Anti-Drift Lint" /></a>
</p>

| Classic Roblox Avatars Lineup | Classic Roblox Face Decals Atlas |
| :---: | :---: |
| <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_avatars_lineup.en.png" width="410" alt="Six classic Roblox R6 avatars including Noob, Guest, Bacon Hair, Builderman, Obby Speedrunner with Speed Coil, and Storytime Hoodie" /></a> | <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_faces_atlas.en.png" width="410" alt="Eight authentic classic Roblox 2D face decals including Smile, Chill, Man Face, Check It, Winning Smile, Shocked, Crying, and Angry" /></a> |

See also the [three-view character turnaround example](assets/showcase/momo_turnaround_sheet.en.png).

</details>

## Good to know

The default local renderer runs on Node.js 18+ with zero npm dependencies, and needs no Roblox Studio installation or video-model API key. You only need `ffmpeg` when packaging MP4 and GIF files; a build without libx264 works too (the encoder falls back to libopenh264 or a hardware H.264 encoder, and `--encoder` picks one).

Local previews come with synthesized sound so you can judge pacing, staging, and proportions before paying for video generation. When you want finished AI video clips, paste the generated prompts into Kling, Seedance, Hailuo, Wan, Sora, or Runway.

If Blender 4.2+ is installed locally, passing `--backend auto` switches the previewer to beveled polygon meshes and classic clothing textures. For director episodes, Blender renders per-shot keyframe stills (`--backend blender --shots-only`); the animated cut always comes from the built-in renderer. You can also export any story spec into a runnable Roblox Studio Luau (`.luau`) script.

<a name="skill-workflow-and-quick-start"></a>
<a name="under-the-hood"></a>

<details>
<summary>Under the hood: CLI commands, scripts, references, and verification</summary>

Every script runs standalone from the repository root on Node.js 18+:

```bash
node scripts/render_preview.mjs --spec templates/custom_story_spec.json --out-dir out/subway-demo --backend auto --style clear --force
node scripts/shot_compiler.mjs --spec templates/custom_story_spec.json --engine local3d --lang en
node scripts/drift_check.mjs --pack templates/custom_story_spec.json --engine local3d --lang en
node scripts/export_roblox_studio.mjs --spec templates/custom_story_spec.json --out out/subway_studio.luau
```

Use `--style fuzzy` for the slight softness of in-game footage with the same characters, props, and camera. The compiler defaults to a compact prompt profile for weaker models (`--prompt-profile full` for the verbose form).

| Component | Role |
| --- | --- |
| [`skills/roblox-style-video/SKILL.md`](skills/roblox-style-video/SKILL.md) | Skill instructions, production modes (including `Direct` for 1 to 2 minute shorts), and geometry rules. |
| [`scripts/director.mjs`](scripts/director.mjs) | Script to shot list for 1 to 2 minute shorts: coverage, film-grammar cameras, blocking, anti jump-cut, hooks, pacing to a target duration, music and SFX cues (20 score moods chosen from the story, 74 effects, a voice-first mix), plus a director's shot list that ends with the story arc notes. Reads free-form `PROP` / `SET` / `PLACE` lines, custom cast looks and `[give]` / `[drop]` beats. |
| [`scripts/spring_motion.mjs`](scripts/spring_motion.mjs) | Bounce motion: finds the poses in a joint's curve, travels between them in a few frames and lands on a damped spring. Optional: `"motion": "bounce"` or `--motion bounce` |
| [`scripts/story_arc.mjs`](scripts/story_arc.mjs) | Story arc of a directed episode: tension curve, the hero's fortune, turns and attention gaps, as shot-list notes, an SVG chart and the advisory story gate. |
| [`scripts/scene_kit.mjs`](scripts/scene_kit.mjs) | Free-form props, sets, worn / held items and character colours built from primitive parts, plus their prompt descriptions for external engines. |
| [`scripts/assemble_clips.mjs`](scripts/assemble_clips.mjs) | Conforms and edits external AI clips with the same transitions, captions, soundtrack and film look as the local renderer. |
| [`scripts/film_finish.mjs`](scripts/film_finish.mjs) | The finish of each style: depth of field from the plate's depth, bloom, film looks as a 3D LUT, BT.709 delivery. |
| [`scripts/publish_kit.mjs`](scripts/publish_kit.mjs) | Covers (9:16, 3:4, clean), opening strip, contact sheet, posting copy per platform and a delivery check of the finished MP4. |
| [`scripts/avatar_spec.mjs`](scripts/avatar_spec.mjs) | Builds character specs, face presets, multi-character casts, and turnaround/acting sheet prompts. |
| [`scripts/shot_compiler.mjs`](scripts/shot_compiler.mjs) | Compiles custom JSON specs, director episodes, or 12 built-in templates into acting-first shot prompts across supported models. |
| [`scripts/drift_check.mjs`](scripts/drift_check.mjs) | Checks prompts and rendered assets for geometry leaks, action overload, gaze/prop readability, `64x64` thumbnail contrast, and cinematic grammar (hook, establishing shots, jump cuts, shot variety, reading time, timing), plus two advisory gates: publish readiness (opening, pacing, places, shot mix, ending) and the story arc (turns, the hero's fortune, attention gaps, strongest moment). |
| [`scripts/render_preview.mjs`](scripts/render_preview.mjs) | Renders local 3D MP4/GIF animatics (`--backend sdf|blender|auto`) with exact shot timing and synthesized audio; director episodes animate every frame at `--quality draft|standard|high|ultra` in a `--style cinematic|clear|fuzzy` finish, and write the `publish/` kit. |
| [`scripts/render_blender.py`](scripts/render_blender.py) | Optional Blender 4.2+/5.x backend for beveled R6/R15 meshes and PBR clothing/face decals (showcase renders and per-shot keyframe stills). |
| [`scripts/export_roblox_studio.mjs`](scripts/export_roblox_studio.mjs) | Exports an episode spec to a runnable Roblox Studio `.luau` scene. |

Reference guides: [Avatar geometry and materials](references/avatar-geometry-and-materials.md) · [Classic gear and props](references/classic-roblox-catalog.md) · [Model prompt playbook](references/model-prompt-playbook.md) · [Drift fixes](references/rescue-and-anti-drift.md) · [Pacing and audio](references/short-video-beats-and-audio.md) · [Music and sound](references/music-and-sound.md) · [12 story templates](references/viral-archetypes-catalog.md) · [Cinematography and editing](references/cinematography-and-editing.md) · [Shareability and posting](references/shareability.md) · [Story design](references/story-design.md)

Local verification:

```bash
npm run validate && npm run test:discovery && npm test
```

See [the discovery evaluation protocol](docs/discovery-evaluation.md) and [fixed test queries](tests/discovery_queries.json).

</details>

<details>
<summary>Roblox R6 animatic · Roblox 竖屏分镜本地渲染与常见场景</summary>

### Roblox 竖屏分镜本地渲染与 R6/R15 方块人分镜

面向罗布乐思（Roblox）R6 与 R15 方块人动画的 `9:16` Roblox 竖屏分镜本地渲染 Agent Skill（适配 Claude Code、Codex、Cursor 与 GitHub Copilot 的方块人动画技能）。从故事梗概或剧本出发锁定方块人外形、41 款平面表情与视线，拆出竖屏短片分镜；不装 Roblox Studio 也能做本地 3D 渲染，导出 MP4 或 GIF 动画预览（发群预览核对跑酷节奏），并支持 `export_roblox_studio.mjs` 做 Luau 场景导出，把跑酷平台、角色骨骼与运镜导入 Roblox Studio。

- **手型纠偏、防跑偏与负面词检查：** 针对画风跑偏，生成场景前检查提示词有没有写出五根手指、体素化皮肤或玩具积木爪，补充负面词与 R6 手型纠偏（修正手掌变成积木爪，避免远景切特写变成人类比例，让 Sora R6 特写画面保持稳定）。R15 动画锁定骨骼，修正 R15 胳膊弯曲变成一整块，保持 R15 腿部关节在镜头间一致。
- **竖屏运镜、剧情模板与抖音字幕留白：** 内置 Obby 跑酷模板（可灵跳跃起跳到落地参考、即梦跑酷接续镜头、Obby 失误循环导出 GIF）、Brookhaven 剧情与搬家竖屏模板（小镇两个人换位对话镜头保持同套骨骼、Runway 双人对话分镜）、DOORS 走廊运镜（海螺门缝光线提示词、电梯开门第一视角悬念分镜）、Crossroads 高塔俯拍到地面转场预演，以及海螺雨夜街景保住方块人特写脸型。发抖音或小红书短片时检查封面不裁头取景，在竖屏追逐画面底部给抖音字幕留白。
- **常见创作问答（跑酷预演、手型防跑偏与 Studio 导出）：**
  - **免模型本地预览与 Blender 校验：** 如果我想先在电脑上看看方块人跳过平台的节奏，有没有不用外部视频模型就能导出预览的办法？运行 `render_preview.mjs` 即可完成 Roblox 竖屏分镜本地渲染并生成样片；若我想拍一段从城堡高处跳下来的画面，思考怎样运镜才不会让观众看不清落点在哪，可用俯拍接跟拍预演；能用 Blender 先演一遍跑酷摔倒那段吗，我想确认转身时不会被墙遮住：装有 Blender 4.2+ 时用 `--backend blender` 渲染低模关键帧导入无头 Blender 调灯光再看剪影与遮挡（不单独导出 `.blend`）。
  - **防五指、防积木钩爪与光滑材质：** 能帮我写一段可灵提示词吗，我的方块人只要一挥手就会多出五根像真人的手指？或者为什么第二个镜头里方块人的手变成了积木钩爪，还有办法在出图前就检查出来吗？运行 `shot_compiler.mjs` 与 `drift_check.mjs` 即可在生成前拦截改写手指提示词；如果即梦做出来的角色表面总像小方格拼的，思考我要怎么写才能保住光滑的方块外形，提示词会保持 `SmoothPlastic` 光滑材质与可灵、即梦防跑偏负面词。
  - **Studio 协作、对话摆位置与电梯灯光：** 我想把这段方块人分镜导成脚本给朋友，请他在游戏编辑器里接着调灯光和镜头，可用 `export_roblox_studio.mjs` 导出 `.luau` 脚本导入 Studio；新手常问：“我是第一次做方块人短片，六段骨骼和十五段骨骼的角色一起出镜会不会显得很违和？”统一材质与贴图即可保持自然；做小镇便利店偶遇那一幕时，若两个人一说话就挡住彼此，竖屏里该怎么摆位置，导演脚本用错位对话站位解决；排一段电梯里逐个亮起楼层灯的镜头，让观众只靠灯光就知道角色到了哪一层，可用霓虹灯道具实现。

这套 Roblox 方块人竖屏短视频分镜工具链将角色外形锁定、出图前防五指检查与本地 3D 预演串联在一起，方便在付费生成前快速核对镜头节奏。

完整中文文档见 [README.zh-CN.md](README.zh-CN.md)。

### Roblox R6 animatic & local 3D Roblox animatic 9:16 camera MP4

- **Preventing finger drift, toy claws, voxels, and R15 joint loss:** In a **Roblox R6 animatic**, when R6 hands keep growing human fingers, R6 avatars get rounded shoulders, Roblox arms look like minifigures with toy claw hands, or surfaces break into voxels, run `drift_check.mjs` as a preflight prompt checker to flag and catch anatomy drift on blocky hands and attach negative prompts before sending scene shots to Kling, Seedance, Sora, Wan, Hailuo, or Runway. For R15 scenes or face zooms, locking the avatar card keeps R15 elbows consistent across shots, stops an R15 avatar from the front from losing elbow joints when the camera turns, and lets you split a dialogue scene into reaction cuts without changing rigs.
- **9:16 TikTok & Shorts framing across Brookhaven, DOORS, Obby, and Crossroads:** Plan a **Roblox R6 animatic** and export a **local 3D Roblox animatic 9:16 camera MP4** with vertical TikTok framing that leaves room at the bottom for captions while keeping blocky avatar silhouettes and hands readable. Presets cover a Brookhaven roleplay shot list (two-character school pickup short or bus stop mixup that reads clearly), a DOORS hallway storyboard with flashlight POV or Hailuo elevator scene prompt, a Crossroads tower climb or rooftop camera pass with overhead angles, and Wan Obby prompts for jumping between moving platforms, comparing two shortcut camera angles without rebuilding the map, checking jump landing before spending credits, or timing an obby fail freeze.

### Local 3D Roblox animatic 9:16 camera MP4: Luau exporter & Blender Q&A

- **How do I preview R6 or R15 timing without Studio installed?** Run `render_preview.mjs` to render a fast **local 3D Roblox animatic 9:16 camera MP4** or GIF preview locally (such as a door opening or platform jump) so an editor or friend can check timing and share feedback before paid generation. `export_roblox_studio.mjs` acts as a Luau animation exporter to import `.luau` rigs and tweak lighting or camera tracks in the Roblox Studio editor, while Blender 4.2+ `--backend blender` renders beveled keyframe stills for checking avatar silhouettes and closeups (without exporting a `.blend` file for manual Blender import).

</details>

## Star history

<a href="https://www.star-history.com/#yuzhang-zhong/roblox-style-video&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date" />
    <img alt="Star history chart for roblox-style-video" src="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date" />
  </picture>
</a>

## Languages

Agent replies and CLI `--lang` output support `en`, `zh`, `zh-tw`, `ja`, `ko`, `es`, `fr`, `de`, `pt`, and `ru`.

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT License](LICENSE). Independent open-source Agent Skill; uses original geometric triangle emblems and is not affiliated with or endorsed by Roblox Corporation.

## Related projects

More AI video, workflow, and Agent Skill projects by [Yuzhang Zhong](https://github.com/yuzhang-zhong):

- [lego-style-video](https://github.com/yuzhang-zhong/lego-style-video): 9:16 LEGO-style brickfilm stop-motion short-video Agent Skill and local 3D previewer.
- [minecraft-style-video](https://github.com/yuzhang-zhong/minecraft-style-video): 9:16 Minecraft voxel character, mob, and block short-video Agent Skill and local 3D animatic CLI.
- [yuzhang-style-notion](https://github.com/yuzhang-zhong/yuzhang-style-notion): Agent Skill for figure-led Notion research notes, skimmable paper walkthroughs, and literature reviews.
- [Relay](https://github.com/yuzhang-zhong/Relay): Local-first visual multi-agent workspace with approval checkpoints, rework impact previews, and artifact checks.
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding): Post-install read-only Agent Skill probe that builds a one-page cheat sheet of hidden commands and prompts.
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard): Zero-dependency OS keychain API key vault CLI and Skill to keep `.env` secrets away from coding agents.
