# Changelog

## 1.8.0

- **Director engine for 1–2 minute shorts** (`scripts/director.mjs`): turns a plain-text screenplay (`templates/screenplay_template.txt`) or story JSON (`templates/story_template.json`) into a covered, blocked and paced episode spec plus a director's shot list. Coverage per beat (establishing wides, two-shot → singles with the 180° rule, over-the-shoulder, L-cut listener reactions, inserts, gag + witness reaction, realization push-ins, reveals, standoffs, chases), anti jump-cut pass, cold-open hooks, act-based pacing fitted to a 60–120 s target, music energy/cues, SFX and acting grammar (beat intent, audience read, gaze target, reaction cause) for every shot.
- **Film-grammar camera rig** (`scripts/cinema_rig.mjs`): shot sizes measured on the avatar and set by 9:16 frame width, angles, lenses, 20 motivated moves with easing, handheld drift and impact shake, OTS / POV, rule-of-thirds offsets, and automatic occlusion avoidance (swing or crane over blockers).
- **Smooth, edited output instead of slideshows** (`scripts/edit_pipeline.mjs` + `render_preview.mjs`): quality profiles (`draft | standard | high | ultra`) set plate resolution and 720p–1440p delivery; characters and camera animate on every delivered frame on every profile (plates rendered at exact frame times; `--render-fps 12` renders on twos for blocking previews); parallel resumable workers with a plate manifest that re-renders stale plates; ray-marching ~3.6× faster (adaptive sampling, tight bounds, palette cache) and the avatar evaluated through a precomputed rig (another 2.5–3.3×, identical pixels); transitions (dissolve, dips, whip, zoom-through, wipe, smash cut), per-shot grades and vignette, libass captions (bilingual stacking, punctuation-aware wrapping, speech bubbles, title cards, hook text), synthesized score with ducking + 20 SFX cues + voice files, -14 LUFS loudness, `edit_decision_list.json`.
- **External engines**: `shot_compiler.mjs` writes each engine's camera vocabulary from the camera object (Hailuo tags, 中文运镜, lens + move sentences), focuses close coverage on the framed performer, derives face-decal wording from expressions, and plans clips per shot including transition handles (long takes split into chained `shot_07a/b` segments). New `scripts/assemble_clips.mjs` conforms generated clips (trim, fps, 9:16 crop), joins segments, Ken-Burns-animates missing clips from keyframes, and applies the same transitions, captions and soundtrack.
- **Gate 11 – Cinematic Grammar** in `drift_check.mjs`: smooth motion (flags legacy `sampleFps` slideshows), hook ≤ 3 s, establishing shot per location, jump cuts, shot-size variety, camera movement, dialogue reading time, long static takes, average shot length.
- **No black outlines around characters**: grazing rays along silhouettes are finished instead of returning sky, and plates are upscaled with a Mitchell filter + light unsharp instead of Lanczos + sharpen (no dark halos).
- **Free-form props, sets and looks** (`scripts/scene_kit.mjs`): props from primitive parts (box, sphere, ellipsoid, cylinder, capsule, cone, torus, wedge; any colour incl. Chinese names and hex, materials, stripes/checker/dots, glow, nesting) placed, moved, spun, bobbed or shown/hidden anywhere; custom sets (`backdrops.<name>`: sky, floor style/colours, patterned wall, set pieces, landmarks, seats); cast colours (shirt, pants, shoes, skin, hair), worn items on hat/face/head/chest/back and held items in either hand (upright by default). The director reads `PROP` / `SET` / `PLACE` lines and cast extras (`shirt= hair= hold= wear=asset@point`): set pieces become blocking landmarks (actors walk to their front), `seat=` makes them sittable, `PLACE x <id>` puts a prop on another, and `[give actor item]` / `[drop actor]` take a prop into the hand with a framed prop shot and put it down. Prompts for external engines describe the custom set, props and outfits.
- **Insert unit**: prop inserts are shot without performers standing between the lens and the prop (`camera.keepActors` keeps them), and inserts of a set piece frame the prop sitting on it.
- New reference `references/cinematography-and-editing.md` and examples `examples/director-subway-seat-war/` (80 s, 33 shots) and `examples/director-last-cake/` (45 s, free-form set, props and outfits).
- **Blocking without clipping**: actors who enter or move sidestep anyone closer than ~1.15 across (or step downstage / upstage when the line is full), so performers no longer pass through each other; opening marks make room the same way, contact beats may stay close, gag full shots keep the nearest witness in frame, and sit beats frame the performer (not the seat) so heads stay in frame.
- **Acting layer** (`scripts/acting.mjs`): characters no longer stand still while they talk. Speakers play Roblox-style beat gestures, head nods / tilts and face-swap lip sync (half-open / open mouth decals on every syllable of the blip voice) styled by the line's emotion; listeners nod, `expressionTo` changes land with a body take, held faces show in the body, and 29 emote-style gesture poses (`shrug`, `facepalm`, `arms_crossed`, `dance`, `point` …) are available as `pose`. The R6 rig gains a shoulder side-raise and a head tilt (still rigid blocks, no elbows). Cheer pumps, presented props lift into view, the camera frames marks so bounces read in close-ups, chat-only lines (`chatEn` + `speaker`) talk too, and the director lands standoffs, buttons and CTAs on gestures.
- **Selectable finish** `--style clear | fuzzy` (also `"style"` in the spec, same flag and names as the SDF renderer on main): clear is the sharp promotional finish; fuzzy is the slight softness of in-game footage, not a defocus: the delivered frame is resampled from about 55% of its size (like a game rendering below screen resolution) with a touch of gaussian and a faint highlight glow, and is never sharpened. It runs in the encoder at delivery size, so every quality gets the same amount, captions stay sharp and one set of kept plates gives both looks; combine it with `--quality draft | standard | high | ultra`.
- **Classic Roblox faces and bodies restored**: the renderer draws the classic decal set again (close-set pill-eye `:)` smile with a deep U, Winning Smile, Check It smirk, Chill, Man Face, Stare, Sleepy, Shocked, Crybaby tears, Meanie, Dizzy) with antialiased ink, gaze-tracking pupils and acting brows; blinks and the talking mouth are classic-style decal swaps. The head is the 1.25-stud Roblox head mesh seated on the torso (no Lego neck peg), hair is chunky three-tone blocks (Bacon, messy, pigtails), hats sit above the brow line, worn face items (`wear=shades@face`) sit on the eye line, and shirts, hoodies, jackets, jerseys, pants and sneakers are painted flush on the R6 blocks like classic Shirts / Pants instead of extra bricks. New `chill` and `man_face` expressions (director emotions `cool`, `relaxed` → Chill; `suave`, `cocky` → Man Face). The GPU flattening follows the new head, hair, hats and textured limbs exactly.
- **Script typo warnings**: the director reports unknown shapes / PROP names inside parts, `PLACE` lines for undefined props and unknown floor styles (`WARN:` + shot-list note), and floor styles accept short names (`grass`, `wood`, `tile`, `草地`, `木地板` …).
- **Merged with main**: the Blender 4.2+/5.x backend (`--backend sdf | blender | auto`, `scripts/render_blender.py`), the Roblox Studio `.luau` exporter (`scripts/export_roblox_studio.mjs`), R15 rigs (split torso, elbow and knee hinges), the compact prompt profile (`--prompt-profile compact | full`) and the softer lighting pass all sit on top of the director engine. R15 cast members now keep their rig in director episodes, and their elbows and knees bend on walk cycles and when seated. Blender reads the legacy shot fields (free-form sets and props are not drawn), so for director episodes it renders per-shot keyframe stills (`--backend blender --shots-only`); the animated cut comes from the built-in renderer, and a full `--backend blender` episode render falls back to it with a warning. Fixed `render_blender.py` passing `--style` to functions that did not accept it. The Man Face decal is `face_man.png` again, and the catalog text describes the classic decals as drawn.
- **Timing check**: gate 11 warns when `durationSeconds` no longer matches the sum of the shot durations, since the renderer rescales every shot to `durationSeconds`.

## 1.7.0

- Upgraded episode & character schema from appearance-only locks to an executable **Acting & Attention Grammar**: split Character DNA into `visualDNA` + `performanceDNA` (`defaultTemperament`, `signatureGaze`, `signatureGesture`, `conflictReaction`, `actingMoment`), added stable stage/prop IDs, and added structured shot fields (`beatIntent`, `audienceRead`, `actingAnchor`, `performance.gazeTarget` / `reactionCause` / `eyebrows` / `bodyAttitude`, and camera-facing `interaction` with controlled `hold | present | tap | slam | point | drop | receive` intents).
- Upgraded `scripts/shot_compiler.mjs` and `scripts/avatar_spec.mjs` to prioritize instant-acting cues (`Beat intent -> Gaze & Attention -> Camera-facing Hand-Prop Interaction -> Character DNA -> Single Action & Camera -> Geometry Guard`), added 6 brand-free toy-comedy `ACTING_ANCHORS`, and added optional shared-canvas **Cast Acting Sheet** prompts (`actingSheetPromptEn/Zh`).
- Upgraded `scripts/render_preview.mjs` and `scripts/compose_boards.ps1` with 1st-class 2D decal pupil tracking (`gazeX`/`gazeY` solved from 3D `gazeTarget` coordinates), asymmetrical eyebrows (`left-up-right-down`, `right-up-left-down`, `furrowed`, `worried`, `raised`), executable arm-prop interaction poses, rendered **Cast Acting Sheets** (`cast_acting_sheet.en.png` / `.zh.png`), and `256x256` **Avatar Crops** (`avatars/<castId>_avatar.png`).
- Expanded `scripts/drift_check.mjs` from 8 gates to **10 gates** with separate `geometryStatus` (Gates 1–8) and `actingStatus` (Gates 9–10: `Performance & Interaction Completeness` + `Thumbnail & Safe-Zone Readability`, including `64x64` PNG crop contrast checks via `--assets-dir`), plus a single-variable controlled A/B showcase in `examples/subway-acting-versus-baseline/`.

## 1.6.3

- Fixed installable Skill bundle validation on Windows by normalizing relative paths before comparing file inventories.
- Added a regression assertion for Windows-style separators and retained the Linux/Windows Node 18/22 CI matrix.

## 1.6.2

- Added a fixed multilingual discovery query set and `scripts/discovery_audit.mjs` for deterministic local preflight plus optional live `gh skill search` verification.
- Added a documented manual AI-tool evaluation protocol, honest compatibility evidence, and a Linux/Windows plus Node 18/22 validation workflow.
- Added README verification guidance so future GEO/discovery changes can be tested and compared across releases instead of relying on keyword changes alone.

## 1.6.1

- Added a synchronized, self-contained `skills/roblox-style-video/` distribution package so GitHub Skill search, preview, install, and publish can discover the project without changing the existing root workflow.
- Reworked Agent-facing descriptions, README quick answers, install commands, and package keywords around concrete search intents such as Roblox video generation, R6/R15 animation, machinima, 9:16 shorts, offline MP4/GIF output, I2V/T2V prompts, and anti-drift checks.
- Added `scripts/sync_skill_bundle.mjs` and package validation so the installable Skill bundle stays byte-for-byte aligned with the repository source.

## 1.6.0

- Added a self-contained declarative 3D episode video engine (`node scripts/render_preview.mjs --spec <episode.json> --out-dir <dir>`) that directly renders custom multi-shot `540x960` H.264 `.mp4` videos (with synthesized retro Roblox audio), `.gif`s, bilingual 4/8-shot storyboard sheets, and 3-view character turnaround sheets for any custom story without requiring external video platforms.
- Upgraded `scripts/shot_compiler.mjs` with `--spec <episode.json>`, multi-character `cast[]` identity injection, true 8-shot (`30s`) and 12-shot (`45s`) progressive beat expansion (zero modulo shot recycling), Seedance `lastFramePrompt` loop bridges, dedicated Sora vs. Runway formatters, strict CLI flag validation, and `--out <path>` UTF-8 output.
- Upgraded `scripts/drift_check.mjs` from 5 coarse gates to an 8-gate Unicode-safe linter and `--pack` batch auditor (fixing Chinese `\b` boundary false negatives, `close-up`/`next to`/`zero fingers` false positives, R15 soft-body contradictions, trademark leak checks, blocky pet/prop weld checks, and rig-aware rescue rewrites).
- Expanded `scripts/avatar_spec.mjs` with `zombie-r6`, `--face`, `--no-accessories` / `--replace-accessory`, `--companion` blocky pet DNA (`neon-dragon`, `blocky-shiba`, `floating-slime`, `cyber-drone`), and `--cast` multi-character sheets.

## 1.5.0

- Replaced all tilted-square emblems in `assets/icon.svg`, character presets, prompt templates, and 3D renders with an original trademark-free geometric triangle badge, and removed the top-left `9:16 R6` HUD label from `assets/icon.svg`.
- Eliminated circular Lego floor stud patterns across all 3D preview scenes and prompt tails, adding smooth per-scene architectural surfaces (`WoodPlanks`, `CheckerTile`, `Asphalt`, `HotelCarpet`, `Lava`, `Grass`, `Runway`, `SandCourt`) and rich multi-part 3D props across all 12 animated shorts.
- Added dedicated English (`docs/pipeline.en.svg`) and Chinese (`docs/pipeline.zh.svg`) Agent Skill workflow diagrams, and updated all 10 READMEs under the **Roblox Style Video Skill** title with explicit Agent Skill documentation.

## 1.4.0

- Added 6 new Roblox short-video story templates and 3D animated scene packages (`disaster-survival`, `brookhaven-chase`, `doors-horror`, `sword-duel`, `school-panic`, `red-light-game`), bringing the showcase to 12 animated 9:16 examples.
- Updated all 10 language READMEs to remove static character/face grids and top banners, featuring a dense 6x2 animated video gallery and concrete scene-by-scene shot strips.

## 1.3.0

- Renamed repository and skill identifier to `roblox-style-video`.
- Rewrote `README.md`, `README.zh-CN.md`, and all 8 `docs/i18n/` translations using `readme-editorial` layout rules (left-aligned top screen, immediate quick start, explicit separation of offline 3D previews from external diffusion video models, mobile-safe 3-column and 4-column visual grids, and clean link lists).

## 1.2.0

- Renamed package and skill identifier to `roblox-style-skill`.
- Set English as the default `README.md`, added `README.zh-CN.md` and 8 translated READMEs in `docs/i18n/` (`zh-TW`, `ja`, `ko`, `es`, `fr`, `de`, `pt-BR`, `ru`), and added 10-language `--lang` support across CLI scripts.
- Added localized Chinese (`.zh.png`) and English (`.en.png`) turnaround, anti-drift comparison, and storyboard contact sheets, and redesigned `docs/pipeline.svg` with a light neutral studio palette.

## 1.1.0

- Upgraded core Roblox geometry system to canonical `2×2×1` torso + four flush `1×2×1` solid rectangular limb blocks and `1:1` barrel-beveled cylindrical head (`SpecialMesh`), explicitly distinguishing authentic Roblox solid blocky hands from Lego minifigure C-shaped claw hooks.
- Added official Roblox `BrickColor` palettes, `bacon-hair` preset, `SmoothPlastic` + `Studs` baseplate grid rules, `Speed Coil` / `SpawnLocation` / `Killbrick` props, and overhead `BillboardGui` chat bubbles.
- Added `scripts/render_preview.mjs` (procedural 3D SDF Roblox Studio renderer) and `scripts/compose_boards.ps1` to render 3-view turnaround sheets, 4-way anti-drift comparison boards, 9:16 storyboard contact sheets, and animated `.gif` / `.mp4` short videos with audio.
- Added three complete visual case packages under `examples/` (`monday-alarm-meltdown`, `obby-sky-run`, `duo-bestie-contrast`).

## 1.0.0

- Initial release of `roblox-shorts-skill` (方块片场 · Roblox Shorts Skill).
- Added `SKILL.md` with 6 production modes (`Avatar`, `Storyboard`, `Prompt-Compile`, `Rescue`, `Remix`, `Package`), anti-humanization geometry locks, and bilingual Chinese/English workflow rules.
- Added 3 zero-dependency Node.js CLI tools: `scripts/avatar_spec.mjs`, `scripts/shot_compiler.mjs`, and `scripts/drift_check.mjs`.
- Added 5 domain reference guides covering R6/R15/Chibi-Blocky geometry & materials, multi-model I2V/T2V syntax (Kling, Seedance/Jimeng, Hailuo, Wan, Sora, Runway), 8 failure rescue patterns, viral short-video beat structures, and 6 short-video archetypes.
- Added reusable templates and a complete worked example (`examples/monday-alarm-meltdown/`).
