<div align="center">

# Roblox Style Video Skill

Turn a script into a **Roblox-style video**. This Agent Skill for Claude Code, Codex, Cursor and GitHub Copilot directs the shots and renders a vertical MP4 with sound and captions. **Local rendering is free.** You can also edit clips from an external video model into the same story.

[![Agent Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-0f172a?style=flat-square)](skills/roblox-style-video/SKILL.md)
[![Skill validation](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml/badge.svg)](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml)
[![Node.js 18+ for the CLI](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#under-the-hood)
[![MIT license](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)
[![Open Source in this Town](https://opensource-inthistown.com/badge/in-this-town.svg)](https://opensource-inthistown.com/#roblox-style-video)

**[Watch the 45-second film](https://yuzhang-zhong.github.io/roblox-style-video/#exhibit)** · [Try a prompt](https://yuzhang-zhong.github.io/roblox-style-video/#start) · [Install](#install-as-an-agent-skill)

**English** · [简体中文](README.zh-CN.md) · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

<p align="center">
  <a href="examples/obby-sky-run/assets/obby_sky_run.mp4"><img src="examples/obby-sky-run/assets/obby_sky_run.gif" width="24%" alt="Sky Obby 9:16 animated preview" /></a>
  <a href="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4"><img src="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.gif" width="24%" alt="Cozy Cafe 9:16 animated preview" /></a>
  <a href="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4"><img src="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.gif" width="24%" alt="Doors Hallway 9:16 animated preview" /></a>
  <a href="examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4"><img src="examples/crossroads-sword-duel/assets/crossroads_sword_duel.gif" width="24%" alt="Sword Duel 9:16 animated preview" /></a>
</p>
<p align="center"><sub>Four of the twelve story formats, rendered locally. Click one to play its MP4.</sub></p>

</div>

## Install as an Agent Skill

One command installs the skill for Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI or Pi (needs Node.js 18+):

```bash
npx skills add https://github.com/yuzhang-zhong/roblox-style-video --skill roblox-style-video
```

Other ways to install:

- **Claude Code plugin**, which follows the default branch:

  ```text
  /plugin marketplace add yuzhang-zhong/roblox-style-video
  /plugin install roblox-style-video@roblox-style-video
  ```

- **GitHub CLI**, pinned to the [v1.16.0 release](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.16.0) (needs a `gh` version with the `skill` command):

  ```bash
  gh skill install yuzhang-zhong/roblox-style-video roblox-style-video@v1.16.0
  ```

- **Manual copy**: put the [tagged Skill directory](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.16.0/skills/roblox-style-video) in your agent's Skills folder, keeping `SKILL.md`, `scripts/`, `references/`, `templates/` and `assets/` together.

### Official source

This repository, `github.com/yuzhang-zhong/roblox-style-video`, is the only place the skill is published. Directories and lists that link here are fine; check that the command they give you names `yuzhang-zhong/roblox-style-video`.

To check a copy you already have, compare it with this repository. Change the last path to where your agent keeps its skills:

```bash
git clone --depth 1 https://github.com/yuzhang-zhong/roblox-style-video rsv-official
diff -r rsv-official/skills/roblox-style-video ~/.claude/skills/roblox-style-video
```

No output means the two are the same. An older copy shows the lines that changed since, and `gh skill` adds a few `github-` lines at the top of `SKILL.md`. A `node_modules` folder, an `.exe` or an instruction to run something right after installing never comes from here.

Once installed, try prompting your agent:

```text
Use $roblox-style-video to generate a 15-second 9:16 short set in a dim hotel corridor (doors-horror):
an R6 avatar in a blue hoodie sweeps a flashlight past Door 050 when the lights flicker.
Produce the local MP4/GIF animatic, character sheet, 4-shot storyboard, and optional Kling / Seedance I2V prompts.
```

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

Twelve classic blocky story formats are built in, from Obby runs and Brookhaven chases to hotel horror corridors and slapstick comedy. Each 4-second loop, here and at the top of the page, is an offline 3D animatic rendered locally (click any GIF to play its MP4). These previews let you check character proportions, camera movement, and overhead chat bubbles before taking the prompts to an external video model.

<p align="center">
  <a href="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4"><img src="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.gif" width="98" alt="Monday Alarm 9:16 animated preview" /></a>
  <a href="examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4"><img src="examples/duo-bestie-contrast/assets/duo_bestie_contrast.gif" width="98" alt="Y2K vs. Noob 9:16 animated preview" /></a>
  <a href="examples/runway-outfit-drop/assets/runway_outfit_drop.mp4"><img src="examples/runway-outfit-drop/assets/runway_outfit_drop.gif" width="98" alt="Runway Drop 9:16 animated preview" /></a>
  <a href="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4"><img src="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.gif" width="98" alt="Burnt Pizza 9:16 animated preview" /></a>
  <a href="examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4"><img src="examples/disaster-tower-tornado/assets/disaster_tower_tornado.gif" width="98" alt="Tornado Tower 9:16 animated preview" /></a>
  <a href="examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4"><img src="examples/brookhaven-police-chase/assets/brookhaven_police_chase.gif" width="98" alt="Police Chase 9:16 animated preview" /></a>
  <a href="examples/classroom-exam-panic/assets/classroom_exam_panic.mp4"><img src="examples/classroom-exam-panic/assets/classroom_exam_panic.gif" width="98" alt="Exam Panic 9:16 animated preview" /></a>
  <a href="examples/red-light-freeze/assets/red_light_freeze.mp4"><img src="examples/red-light-freeze/assets/red_light_freeze.gif" width="98" alt="Red Light Freeze 9:16 animated preview" /></a>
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

## The same workflow in two other styles

Two sister skills make 9:16 shorts the same way, and local rendering is free there too:

- [minecraft-style-video](https://github.com/yuzhang-zhong/minecraft-style-video): voxel characters, mobs and blocks, from creeper ambushes to redstone loops.
- [lego-style-video](https://github.com/yuzhang-zhong/lego-style-video): brickfilms with minifigures that move like stop motion.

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
| **07 · Natural Disaster Tower (`Kling` · Tornado Survival)** | **09 · Doors Hotel Hallway (`Sora`, legacy · Flashlight Flicker)** |
| <a href="examples/disaster-tower-tornado/"><img src="examples/disaster-tower-tornado/assets/tornado_storyboard_sheet.en.png" width="410" alt="Natural Disaster Tornado Tower 4-shot storyboard sheet" /></a> | <a href="examples/doors-flashlight-hallway/"><img src="examples/doors-flashlight-hallway/assets/doors_storyboard_sheet.en.png" width="410" alt="Doors Hotel Hallway 4-shot storyboard sheet" /></a> |
| **10 · Crossroads Sword Duel (`Seedance` · Linked Sword 1v1)** | **12 · Red Light Freeze (`Runway` · Arena Sprint & Freeze)** |
| <a href="examples/crossroads-sword-duel/"><img src="examples/crossroads-sword-duel/assets/sword_storyboard_sheet.en.png" width="410" alt="Crossroads Sword Duel 4-shot storyboard sheet" /></a> | <a href="examples/red-light-freeze/"><img src="examples/red-light-freeze/assets/redlight_storyboard_sheet.en.png" width="410" alt="Red Light Freeze 4-shot storyboard sheet" /></a> |

</details>

### 1 to 2 minute shorts: script to director to render

Write the story as beats (dialogue, reactions, gags, reveals). `director.mjs` picks the coverage, shot sizes, camera moves, blocking, pacing, transitions and sound. Render a fast draft, then the delivery quality, or send the shots to an external engine and assemble the clips:

```bash
node scripts/director.mjs --script templates/screenplay_template.txt --out out/seat-war/episode.json   # + shotlist.md, story_arc.svg
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/draft --quality draft
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/final --quality high
node scripts/shot_compiler.mjs --spec out/seat-war/episode.json --engine kling --lang zh-en --out out/seat-war/kling.md
node scripts/assemble_clips.mjs --spec out/seat-war/episode.json --clips out/seat-war/clips --out out/seat-war/final.mp4
```

What the director adds on top of the render:

- **Quality and look.** `--quality draft|standard|high|ultra` (720p up to 1080×1920 at 24 fps) and `--style cinematic|clear|fuzzy`. Cinematic adds depth of field, bloom and a film look chosen from the story's tone. See [cinematography and editing](references/cinematography-and-editing.md).
- **Story arc notes.** The shot list ends with a tension curve (`story_arc.svg`) and points at slow openings, late trouble, an early peak or an ending that runs on. The notes are advice only and never block a render. See the [story design guide](references/story-design.md).
- **Character looks in words.** `"look": "red hoodie, blue jeans, black ponytail, glasses"` (or `红色卫衣、牛仔裤、黑色马尾、戴眼镜`) dresses any cast member. See [character looks](references/character-looks.md).
- **Bounce motion (optional).** `--motion bounce` moves performers pose to pose with a small spring overshoot. The default stays eased motion. See [motion style](references/cinematography-and-editing.md#motion-style--动作风格).
- **Ready to post.** Every render writes a `publish/` folder: 9:16 and 3:4 covers, a contact sheet, title and hashtag options, and a delivery check of the MP4 (loudness, silence, black frames, captions over faces). See the [shareability guide](references/shareability.md).
- **Free-form props and sets.** Build props, sets and outfits from primitive parts in the script and hand objects over with `[give]` / `[drop]` beats. See the [free-form example](examples/director-last-cake/).

<p align="center">
  <a href="examples/director-subway-seat-war/"><img src="examples/director-subway-seat-war/assets/story_arc.en.svg" width="480" alt="Story arc of The Last Subway Seat: tension curve, the fortunes of both leads, six numbered turns, one scene change and a note on the strongest moment" /></a>
</p>

<details>
<summary>Example: a cake prop, a café set and a cast line in screenplay syntax</summary>

```text
PROP cake "草莓蛋糕 / strawberry cake": cylinder 0.34x0.2 cream | cylinder 0.36x0.04 pink @0,0.21,0 | sphere 0.07 red glossy @0,0.27,0
SET cafe: base=none sky=#fde68a,#fff7ed floor=wood_planks:#c69260,#b6824f wall=#fef3c7,#fde68a
PLACE counter @0,0,-0.7 id=counter set=cafe
SET corner: world=street:golden floor=pavers   # a whole town street around the set: buildings, lamps, trees, cars, walkers
CAST: mo=commuter:Mo:grin:shirt=#14b8a6:pants=navy:hair=brown
```

See [§8 of the guide](references/cinematography-and-editing.md#8-free-form-props-sets-and-looks--自由道具场景与造型).

</details>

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

The default local renderer runs on Node.js 18+ with zero npm dependencies. It needs no Roblox Studio installation and no video-model API key. You only need `ffmpeg` to package MP4 and GIF files; a build without libx264 works too (`--encoder` picks libopenh264 or a hardware H.264 encoder).

Local previews come with synthesized sound, so you can judge pacing, staging and proportions before you pay for video generation. For finished AI clips, `shot_compiler.mjs` writes prompts for Kling, Seedance, Jimeng, Hailuo, Wan and Runway. OpenAI discontinued Sora in 2026; the `sora` profile stays only so older prompt packs still compile.

If Blender 4.2+ is installed, `--backend auto` switches the previewer to beveled meshes and classic clothing textures. For director episodes, Blender renders per-shot keyframe stills (`--backend blender --shots-only`); the animated cut always comes from the built-in renderer. You can also export any story spec to a runnable Roblox Studio Luau (`.luau`) script.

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

## FAQ

**What is roblox-style-video?**
An open-source Agent Skill that turns a script into a Roblox-style vertical video. It plans the shots, keeps R6/R15 blocky avatars consistent, and renders a 9:16 MP4 or GIF on your own computer for free. It works in Claude Code, Codex, Cursor, GitHub Copilot and other agents that read `SKILL.md`.

**Can I make a Roblox video without Roblox Studio?**
Yes, and without a video API key. The local renderer only needs Node.js 18+ and ffmpeg, with zero npm dependencies. Roblox Studio is optional: `export_roblox_studio.mjs` writes a `.luau` scene if you want to keep working there.

**Is it free?**
Yes. The skill is MIT-licensed and local rendering costs nothing. Your coding agent or an external video service may charge for their own use.

**Do I need a coding agent?**
No. From a clone of the repository you can write a screenplay in a text file and run `director.mjs` and `render_preview.mjs` yourself, with the [commands above](#1-to-2-minute-shorts-script-to-director-to-render). An agent such as Claude Code or Codex writes the screenplay and runs them for you.

**Can I use my own Roblox avatar?**
It does not import an avatar from a Roblox account. Describe the look in words, such as `"look": "red hoodie, blue jeans, black ponytail, glasses"`, or pick one of the built-in characters.

**Why does the AI video model give my R6 avatar five human fingers?**
Video models drift toward human hands, Lego C-claws, floor studs or voxel skin, especially when one clip holds too many actions. Run `drift_check.mjs` before you spend credits: it flags those words, adds negative prompts, keeps the `SmoothPlastic` material and checks that faces and props still read at `64x64`. The [drift fixes guide](references/rescue-and-anti-drift.md) lists each symptom and its fix.

**Which video models does it write prompts for?**
Kling, Seedance, Jimeng, Hailuo, Wan and Runway, with clip lengths matched to each engine. OpenAI discontinued Sora in 2026, so new projects should pick another engine. Seedance 2.6 (Dec 2026) makes up to 30 seconds with sound in one go, so `--engine seedance` also writes one prompt for the whole story. PixVerse V7 (Dec 2026) can render a whole 15-second beat sheet in one generation; the playbook shows how to turn the shot timecodes into time markers in a V7 prompt by hand, since there is no dedicated `pixverse` profile yet. See the [model prompt playbook](references/model-prompt-playbook.md).

**Do I need a powerful graphics card, or an open model like MAGI-2?**
No. The local renderer draws every frame on your CPU and downloads no AI model. MAGI-2, a video model with open weights from December 2026, needs far more: its own code asks for [eight GPUs with about 240 GB of memory each](https://github.com/SandAI-org/MAGI-2), and the quantized setups it lists are for cards with 80 GB or more. This skill has no MAGI-2 profile. If you use that model anyway, read [its license](https://github.com/SandAI-org/MAGI-2/blob/main/LICENSE) before you post: a video that earns money, even from ads or tips, needs Sand.ai's written permission.

**Can it make longer stories, not just 15-second loops?**
Yes. The director mode turns a plain-text screenplay into a 1 to 2 minute short with coverage, camera moves, music, sound effects and a story arc check. [The Last Subway Seat](examples/director-subway-seat-war/) runs 80 seconds over 33 shots.

**I found a skill with the same name somewhere else. Is it yours?**
Only if it comes from `yuzhang-zhong/roblox-style-video` on GitHub. In December 2026 [JFrog found thousands of fake skills](https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/) on skills.sh, many under the names of popular ones. They were built to steal browser passwords, crypto wallets, and Steam and Roblox logins from Windows computers. A high install count proved nothing there, so check the source before you install, or [compare your copy](#official-source).

**Is it affiliated with Roblox?**
No. It is an independent MIT-licensed project and is not endorsed by Roblox Corporation.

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

- [yuzhang-style-notion](https://github.com/yuzhang-zhong/yuzhang-style-notion): Agent Skill for figure-led Notion research notes, skimmable paper walkthroughs, and literature reviews.
- [Relay](https://github.com/yuzhang-zhong/Relay): Local-first visual multi-agent workspace with approval checkpoints, rework impact previews, and artifact checks.
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding): Post-install read-only Agent Skill probe that builds a one-page cheat sheet of hidden commands and prompts.
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard): Zero-dependency OS keychain API key vault CLI and Skill to keep `.env` secrets away from coding agents.
