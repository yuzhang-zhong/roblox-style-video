# Cinematography & Editing for 1–2 Minute Shorts / 1–2 分钟短剧的镜头与剪辑

Why long shorts made with this skill used to feel like slideshows, and the rules the director
(`scripts/director.mjs`), renderer (`scripts/render_preview.mjs`), prompt compiler
(`scripts/shot_compiler.mjs`) and clip assembler (`scripts/assemble_clips.mjs`) now follow.

## 1. The four causes of "frame-by-frame" video / “一帧一帧”的四个原因

| Cause | Old behaviour | Now |
| --- | --- | --- |
| Too few frames | 2.4–3.2 rendered frames per second, duplicated to 24 fps | **Characters and camera animate on every delivered frame** (24/30 fps) on every quality profile; each frame is rendered at its exact frame time (`--render-fps 12` renders "on twos" for quick blocking previews) |
| No camera language | One preset per shot, mostly locked-off | Film-grammar camera per shot: size, angle, lens, motivated move, handheld, impact shake, OTS / POV |
| No editing | Hard cuts at fixed slots, captions baked into frames | Edit timeline with transitions (dissolve, dip, whip, zoom-through, smash cut), libass captions at delivery resolution, score + SFX + ducking, -14 LUFS |
| No acting | Actors stood in `idle` while they talked; only breathing and the camera moved | **Acting layer** (`scripts/acting.mjs`): speakers gesture and lip-sync, listeners nod, face changes land with a body take, held faces show in the body, gesture poses (`shrug`, `facepalm`, `dance` …) |

### Acting layer / 表演层

The renderer adds body language on top of every actor's pose, as a deterministic function of
shot time (resumed and sharded renders match):

- **Talking** (from `dialogue[]`, or `chatEn` + `speaker`): beat gestures on the stressed words,
  head nods and tilts, and Roblox face swaps — the mouth snaps to a half-open / open decal on
  each syllable of the blip voice. The line's `emotion` picks the style: `excited` bounces with
  both arms up, `angry` leans in and jabs, `shocked` / `scared` recoil, `panic` flails, `sad`
  slumps, `smug` goes hands-on-hips, `confused` shrugs, `deadpan` barely moves.
- **Listening**: nods and a small lean while someone else talks. **Takes**: `expressionTo` lands
  with a body reaction (jerk back, bounce, slump, fists). **Held faces** show in the body (tears
  sniffle, grin bounces, angry folds the arms or balls the fists).
- **Gesture poses**: `talk point shrug facepalm think hands_on_hips arms_crossed clap nod
  shake_head laugh cry scared panic angry dance bow fist_pump stomp beckon thumbs_up flex stretch
  look_around shiver celebrate plead wave_both tiptoe`, modelled on Roblox emotes.
- Everything stays R6: rigid blocks rotating at the shoulders (forward swing and side raise),
  hips and neck (nod, turn, tilt). No elbows, no fingers, faces stay flat decals. The camera
  frames the actor's mark, so bounces read in close-ups instead of being followed away.
- `energy` (0–2) scales it, `acting: false` keeps an actor still on purpose.

### Motion style / 动作风格

`"motion": "bounce"` on the episode, or `--motion bounce` on the command line, plays the acting
layer pose to pose (optional since 1.11.0; the default is the eased motion, `smooth`). Each joint
holds its pose, travels to the next one in two or three frames, flies a little past it on a
spring, swings back once and is still. Smooth eased curves read as floaty on a blocky rig; a
dead hold followed by a two-frame snap reads as a decision.

- The poses are the turning points of the acting layer's own curves, and each travel is centred
  where the original move is half way, so gestures stay on their words and takes stay on their
  beat. Lip flap, marks, hops and the camera are not touched.
- A slow move stays slow: travel time scales with the original move (between 0.07 s and
  0.24 s), so a sad sway does not turn into ticks. A fifth of the original curve stays under
  each hold, so a held pose still breathes.
- Overlap: the head and the left arm trail the torso by one frame, the right arm by a frame
  and a half. A face swap therefore lands a frame before the body reacts.
- Not sprung: falls and frozen poses (`faceplant`, `plank_fall`, `fall_rigid`, `one_leg_freeze`,
  `hang_strap`, `ride_cart`) stop dead, and the arms and legs of a gait (`walk`, `run`, `sprint`,
  `push_cart`, `zombie_walk`, or any actor travelling between marks) keep their cycle.
- In a bounce episode, `"motion": "smooth"` on one actor keeps that performer eased and
  `"bounce": 0.5` halves the effect. It suits comedy, arguments and fast gags; a quiet or sad
  piece usually plays better eased.
- The track is sampled once per actor and shot (`scripts/spring_motion.mjs`) and is a pure
  function of the shot, so sharded and resumed renders still match.

`motion: "bounce"` 或 `--motion bounce`（1.11.0 新增，可选；默认仍是缓动 `smooth`）让表演按“姿态到姿态”来演：每个关节先停在一个姿态上，两三帧内冲到下一个姿态，借弹簧略微过冲、回弹一次后静止。慢动作仍然慢，摔倒和走路循环不加弹簧，口型、走位和镜头不变。适合喜剧、争吵和快节奏的梗；安静或伤感的片子通常用缓动更好。

## 2. Quality profiles / 画质档位

| `quality` | Plates | Delivery | Use |
| --- | --- | --- | --- |
| `draft` | 270×480, every frame | 720×1280 @ 24 fps | blocking / timing review (80 s ≈ 7 min on an 8-thread laptop) |
| `standard` | 360×640, every frame | 1080×1920 @ 24 fps | default delivery |
| `high` | 540×960, every frame + AA | 1080×1920 @ 24 fps | final upload |
| `ultra` | 720×1280, every frame + AA | 1080×1920 @ 24 fps | hero shots, overnight |

Plates are upscaled with a Mitchell filter and a light unsharp mask (no dark halos around the
characters), and grazing rays along silhouettes are finished instead of returning sky, so the
avatars have no black outline. Kept plates carry a manifest and are re-rendered when the spec,
profile or renderer changes. The director's shot list prints a render-time estimate.

Override with `--quality`, `--fps 30`, `--render-fps`, `--resolution 720p|1080p|1440p`, and pick the finish
with `--style cinematic|clear|fuzzy` (or `"style"` in the spec; episodes default to cinematic: depth of
field on closer shots, bloom on near-white highlights and a film look from the tone, see
[shareability](shareability.md) §7; clear is the sharp finish without a film look; fuzzy is the slight softness of in-game footage: the frame is
resampled from ~55% of delivery size with a faint highlight glow, applied by the encoder at
delivery size, so every quality gets the same amount and kept plates serve both looks). Renders run
in parallel workers (`--workers`, default CPU threads − 1) and resume from kept plates (`--keep-tmp`).

## 3. Camera object / 镜头对象

```json
"camera": {
  "size": "mcu",            // ews ws fs mws ms mcu cu ecu insert
  "subject": "mo",          // cast id, prop / stage-target id, landmark, or an array for two-shots
  "angle": "low",           // eye low worm high overhead dutch
  "side": "left",           // which side of the 180° line the lens sits on (or "azimuth": -30)
  "lens": 45,               // mm; defaults by size (24mm wide ... 75mm ECU)
  "move": "push_in",        // see table below
  "intensity": 0.6, "ease": "inOut",
  "handheld": 0.15, "shake": 0.4, "shakeAt": 0.55, "dutch": 8,
  "ots": "noob",            // over-the-shoulder of this actor
  "pov": "noob",            // point of view of this actor
  "frameOffset": [0.2, 0]   // rule-of-thirds nudge (half-frame units)
}
```

Sizes are set by **frame width** because 9:16 is width-limited and blocky heads/torsos are wide:
a CU keeps the head at about 65% of the frame width with the eyes near the upper third.
Other actors that would block the sightline (or fill the lower half of a close-up) make the
camera swing around the subject or crane up automatically.

| Move | Motivation | Hailuo tag |
| --- | --- | --- |
| `static` | let the performance play; deadpan; button beats | `[Static shot]` |
| `push_in` / `pull_out` | realization, rising tension / reveal, isolation, ending | `[Push in]` / `[Pull out]` |
| `zoom_punch` / `crash_zoom` | comedic emphasis / punchline | `[Zoom in]` |
| `dolly_zoom` | dread, world-shifting realization | `[Push in, Zoom out]` |
| `truck_left/right`, `follow` | parallax energy, walking, chase | `[Truck left/right]`, `[Tracking shot]` |
| `pan_*`, `tilt_*`, `whip_in/out` | redirect attention, reveal, energetic arrival/exit | `[Pan …]`, `[Tilt …]` |
| `crane_up/down`, `orbit_*` | establishing, ending / triumph, transformation | `[Pedestal …]`, `[Truck …, Pan …]` |

## 4. Coverage rules the director applies / 导演覆盖规则

1. **New location = wide first** (crane down / truck), with the scene heading as a title card.
2. **Dialogue**: the first exchange of a pair gets a two-shot, then singles shot from the side
   the character faces (the lens sees the face, the 180° rule holds) and an over-the-shoulder
   every few lines; no OTS when one actor is seated.
3. **Long lines** (> ~3.7 s to read) are split: speaker, then the listener's reaction while the
   line continues (L-cut).
4. **Intense lines** (angry, shocked, panic) go tighter with a snap zoom and impact shake.
5. **Gags** play wide and locked-off so the body reads, with a shake on the hit, followed by a
   **witness reaction** close-up.
6. **Realizations** get a slow push-in and a music drop-out (dolly zoom in drama/horror).
7. **Reveals** pull back; **standoffs** alternate low-angle ECUs then a dutch two-shot;
   **chases** cover the action in three sizes with consistent screen direction.
8. **No jump cuts**: consecutive shots on the same subject change size by two steps or change
   angle (physical beats keep their size and change angle instead).
9. **Hook ≤ 3 s**: cold open (flash-forward to the biggest moment + "A few minutes earlier…")
   or a hook text overlay; the first shot never runs longer than 2.4 s.
10. **Pacing curve**: hook → setup (slightly slower) → escalation (tightening) → climax (fast) →
    resolution (breathing room). Dialogue shots never drop below reading time; the rest flex
    to hit the target duration (60–120 s typical) and the director warns when the story is
    too thin or too long instead of stretching shots.
11. **Sound follows the arc**: music energy per shot, stops on deadpans and buttons, hits on gags.

## 5. Script formats / 剧本格式

Plain text (`templates/screenplay_template.txt`):

```text
TITLE: 地铁最后一个座位 / The Last Subway Seat
TONE: comedy  TARGET: 80  HOOK: cold_open  QUALITY: standard
MUSIC: comedy        # or auto; a MUSIC: line inside a scene switches the score (references/music-and-sound.md)
CAST: mo=commuter:Mo:sleepy, noob=noob:Noob:deadpan
## SCENE subway_car | 早高峰 8:02 / 8:02 AM rush hour | mo:left noob:right
[establish]
mo: 那里有个空座！ / There's an empty seat! (excited)
noob (calm->mo): 嗯。 / Mm.
[reaction noob deadpan]   [insert empty_seat]   [realize mo shocked]
[action mo run -> empty_seat]   [gag mo faceplant]   [reveal noob sit smirk]
[enter bacon offscreen_right->far_right walk]   [move noob center]   [exit mo]
[standoff mo noob]   [chase mo noob]   [celebrate bacon]
[time_skip 两站之后 / Two stops later]   [button mo tears]   [cta 你会让座吗？/ Would you?]
```

Blocking marks: `left right center far_left far_right back back_left back_right front`,
`offscreen_left/right`, backdrop landmarks (`empty_seat`, `counter_top`, …), ids of free-form
set pieces (section 8) and `who:mark:pose` (e.g. `noob:empty_seat:sit`). Or pass a story JSON
(`templates/story_template.json`) with the same beats. Custom props, sets, outfits and
`[give]` / `[drop]` beats: section 8.

Marks are a starting point, not a cage: whoever enters or moves sidesteps anyone closer than ~1.15
across (an R6 avatar is ~1.33 wide at the shoulders), or steps downstage / upstage when there is no
room on the line, so performers never clip into each other. Contact beats (`push`, `hug`, a
hand-off to another actor) may stay close to their partner. Gags are framed with the nearest
witness in the same full shot. / 走位自动避让：角色之间保持肩宽距离，挤不下就前后错位，不会穿模；笑点镜头把旁观者一起框进来。

## 6. External engines / 外部模型

`shot_compiler.mjs --spec episode.json --engine <id>` (ids listed in `scripts/engines.mjs`; `sora` is legacy) now:

- writes each engine's camera vocabulary from the shot's camera object (Hailuo bracket tags,
  Chinese 运镜 terms for Kling/Seedance, lens + move sentences for Runway and legacy Sora packs);
- focuses close coverage on the framed performer and derives face-decal wording from the
  actors' expressions (including on-camera expression changes);
- plans clips per shot: generation length from the engine's supported durations, **including
  transition handles**, and splits long takes into `shot_07a.mp4`, `shot_07b.mp4` … where each
  segment starts from the previous segment's last frame;
- keeps dialogue out of image prompts (captions / voice are added in the edit).

Then `assemble_clips.mjs --spec episode.json --clips ./clips --out final.mp4` conforms every clip
(trim to the editorial window, fps, 9:16 crop, square pixels), joins segments, animates a
keyframe still with a matching Ken Burns move when a clip is missing, applies the same
transitions, captions and soundtrack as the local renderer, and normalizes loudness.
`--clip-audio` keeps lip-synced clip audio under the score.

## 7. Gate 11: cinematic grammar / 镜头语法检查

`drift_check.mjs --pack episode.json` adds gate 11 for episode specs: smooth motion
(fps / plate rate, legacy `sampleFps` flagged), hook ≤ 3 s, establishing shot per location,
jump cuts, shot-size variety, camera movement share, dialogue reading time (FAIL), static takes
over 6 s, and average shot length.

Two advisory gates follow it and never change the verdict: gate 12, publish readiness
([shareability](shareability.md)), and gate 13, the story arc: how the story rises and falls and
where attention may drop ([story design](story-design.md)). The director prints the same story
notes at the end of the shot list and draws them in `story_arc.svg`.

## 8. Free-form props, sets and looks / 自由道具、场景与造型

Nothing has to come from a preset list. Props, set pieces, worn items and held items are built
from primitive parts (any size, colour, material, pattern), placed anywhere, animated, sat on,
picked up and put down (`scripts/scene_kit.mjs`). Built-in backdrops, props and outfits are
still available as starting points.

World units: x = left/right (stage ≈ ±1.4), y = up (height above the floor), z = toward the
camera (back wall ≈ −1.2). A character is ≈ 1.85 tall; chairs ≈ 0.45–0.5, tables ≈ 0.75–0.95.

### Screenplay lines / 剧本写法

```text
PROP counter "木质柜台 / wooden counter": box 1.6x0.9x0.5 wood #b07a4a | box 1.7x0.06x0.6 @0,0.93,0 cream
PROP cake "草莓蛋糕 / strawberry cake": cylinder 0.34x0.2 cream | cylinder 0.36x0.04 pink @0,0.21,0 | sphere 0.07 red glossy @0,0.27,0
PROP stool: cylinder 0.4x0.06 @0,0.46,0 red | cylinder 0.06x0.44 metal silver
PROP shades "墨镜 / sunglasses": box 0.34x0.07x0.03 black glossy
PROP cape: box 0.5x0.8x0.03 @0,-0.35,0 red fabric
SET cafe: base=none sky=#fde68a,#fff7ed floor=wood_planks:#c69260,#b6824f wall=#fef3c7,#fde68a
PLACE counter @0,0,-0.7 id=counter set=cafe          # set piece; its id is a blocking landmark
PLACE stool @1.2,0,-0.2 id=stool1 seat=true set=cafe  # seat=true (its top) or seat=0.48 -> sit spot
CAST: mo=commuter:Mo:grin:shirt=#14b8a6:pants=navy:hair=brown, noob=noob:Noob:deadpan:wear=shades@face+cape@back
## SCENE cafe | 下午三点 / 3 PM | mo:left noob:right
PLACE cake counter            # in a scene: on top of the part "counter" (a mark name: on the floor there)
[action mo run -> counter]    # walks up to the front of the counter
[give mo cake]                # framed prop shot; the cake leaves the counter and stays in mo's hand
[action noob sit -> stool1]
[drop mo]                     # puts it down at mo's feet
```

| Part token | Meaning |
| --- | --- |
| shape | `box` (cube block panel slab plank), `sphere` (ball orb), `ellipsoid` (egg), `cylinder` (tube can disc disk), `capsule` (pill rod stick), `cone` (pyramid), `torus` (ring donut), `wedge` (ramp) |
| `WxHxD` or `D` | size: box width×height×depth, cylinder diameter×height, sphere diameter |
| `@x,y,z` | centre of the part inside the prop; without it the part rests on the prop's ground |
| `rot=x,y,z` | rotation in degrees |
| colour | English or 中文 name, `#hex`, `rgb()`; a second colour becomes `color2` (pattern) |
| material | `plastic smooth matte wood fabric stone rubber metal chrome glossy glass ice neon glow screen` |
| pattern | `stripes checker dots` (+ `color2=`, `patternscale=`) |
| `glow` | self-lit |
| `r= h= top= t= scale= bevel= roughness=` | radius, height, cone top radius, torus thickness, part scale, edge bevel, shine |
| any other word | another `PROP` used as a part (nesting) |

`SET name:` fields: `base=` (a built-in backdrop to start from, or `none`), `sky=top,bottom`,
`floor=style:c1,c2 | c1,c2 | style | none` (styles: `studio_grid wood_planks checker_tile plaza_pavers
asphalt_street hotel_carpet grass_lawn sand_court runway_gloss molten_lava sidewalk`; short names such as
`grass wood tile carpet sand street lava pavement 草地 木地板 地砖 地毯 沙滩 马路 人行道` work too), `wall=colour[,colour2]`
(two colours = stripes) or `none`, `grade=`, `world=` (below). A scene whose set name is defined
this way renders it.

### A world around the set / 场景外的世界

A set is a small stage: everything past about four units used to be sky gradient, which is why
open scenes read as empty. `world=` surrounds the stage with a whole place, drawn in depth behind
(and around) the actors. Ideas taken from how Roblox Studio towns are built (see the
[roblox-in-this-town](https://github.com/29Sandesh/roblox-in-this-town) skill, MIT): a street with
depth, rows of buildings, lamps and trees at several distances, people and cars in the background,
interiors with ceilings and their lights, clouds and air that softens the distance.

```text
SET corner: world=street floor=pavers                    # town street, daylight
SET night_walk: world=street:night                       # lit shop windows, glowing lamps
SET block_party: world=suburb:golden                     # gabled houses, lawns, fences, sunset
SET school: world=hallway                                # lockers, classroom doors, ceiling lights
SET class: world=room:classroom   SET den: world=room:home   SET work: world=room:office
```

| world | what is around the actors |
|---|---|
| `street` | near curb right behind the stage, a two-lane road (yellow centre line, crosswalk), far sidewalk, a row of brick and shop buildings (window grids, shopfronts, striped awnings, signs), street lamps and trees in depth, a bench and a hydrant at the frame edges, cars driving both ways, townspeople walking or standing, clouds |
| `suburb` | the same road, then lawns, white picket fences and gabled houses with garages, trees, walkers, cars, clouds |
| `hallway` | a school corridor 5 wide running back 18: lockers on both walls, a stripe, posters, classroom doors, a ceiling tile grid with light panels that shine on the floor, double doors and an exit sign at the end |
| `room` | `classroom` (chalkboard, bookshelves, a wall of windows), `home` (curtained windows, bookshelf, lamp, plant, wood floor) or `office` (window row, filing cabinets, plant, carpet); ceiling with lights |

Options after the name, separated by `:`: `day | golden | night`, `seed=3` (another street
layout), `cars=0..6`, `walkers=0..14`, `lamps=false`, `trees=false`, `near=false` (no lamps,
trees, bench or hydrant beside the stage), `clouds=false`, `haze=0.05` (thicker air),
`buildings=brick | shops | stucco`. In JSON, `"world": "street:night"` or
`"world": { "kind": "street", "time": "night", "cars": 3 }` on the set.

- The world brings its own sky and floor (`street` and `suburb`: concrete `sidewalk` slabs;
  `hallway`: blue and white tiles; rooms: tiles, wood or carpet). A set's own `sky=` / `floor=`
  still wins, so `world=street floor=pavers` keeps a white plaza under the actors.
- Outdoors the road starts at z = -1.6: keep set parts in front of it (z > -1.5) or let the world
  replace them. The director warns about parts that would stand in the road.
- Traffic and walkers run on episode time, so they carry on across cuts instead of restarting.
- The world is drawn with simple ray-traced shapes beside the ray-marched stage, so a full street
  costs about as much as one more prop. Prompts for external engines describe the world.
- The experimental GPU backend (`gpu_scene.mjs`) does not draw worlds yet.

### Personal space / 人物间距

People on a set stand close, shoulder to shoulder or one a little behind the next. Marks such
as `left` and `center` are 0.62 apart while an R6 body with its arms is about 1.36 wide, so a
crowded shot used to put arms and torsos through each other. Before the camera is placed, the
renderer now settles the group the way people shuffle:
人站得近是正常的，问题是互相穿过去。现在渲染时这样处理：

- Bodies keep apart by their own size only (torso, head, arms hanging, and the legs' stride),
  not by how far a gesture swings, so groups stay as tight as written.
  只按身体本身算间距，群像保持原来的紧凑度。
- When marks are tighter than that, people stagger in depth: whoever was written further back,
  or further from the middle, steps behind by about a body's depth. The group reads as one
  person in front of another. Who is in front is fixed for the whole shot.
  站不下就前后错开，看起来是一个人站在另一个人前面。
- An arm whose gesture would swing into a neighbour makes the same move smaller (a raised arm
  stays up, others come in toward the body); nobody is pushed away by a gesture.
  手臂会打到旁人时，动作幅度变小，而不是把人推开。
- The group is settled step by step from the start of the shot, so people move smoothly from
  frame to frame and every render worker gets the same result.
- Seated (`sit`) and strap-hanging (`hang_strap`) people, and any actor with `"anchor": true`,
  stay where they are. Falls and rides (`faceplant`, `plank_fall`, `fall_rigid`, `ride_cart`)
  are left alone.
- Contact on purpose: `"overlap": true` on an actor (a hug, a pile-up) or `"personalSpace":
  false` on a shot or the whole episode keeps positions and gestures as written.
- The camera's crane over a blocker now stops at about 55 degrees, so a crowded shot is not
  turned into a view of the tops of heads.
- What changes for existing scripts: crowded marks stagger in depth and some gestures near a
  neighbour are smaller. The GPU backend does not do this yet.

`PLACE asset [@x,y,z | mark] [id=] [turn=deg] [scale=] [spin=deg/s] [bob=] [rot=x,y,z] [seat=] [set=]`:
with `set=` the piece belongs to that set in every scene, inside a scene it is a scene prop,
before any scene it is dressing for the whole episode.

`CAST` extras after the face: `shirt= pants= shoes= skin= hair=` (colour, or a hair style),
`hat=` (built-in hat or a PROP), `hold=asset`, `wear=asset@point+asset@point` with points
`hat face head chest torso back hand_l hand_r`.

Beats: `[give actor item]` (alias `[hold …]`) takes a placed prop (by id or name) or any PROP into
the right hand with a framed prop shot; the actor keeps carrying it (a readable carry arm) until
`[drop actor]`.

Typos are caught when directing: an unknown shape or PROP name in a part, a `PLACE` of an undefined
PROP or an unknown floor style prints a `WARN:` line (and a ⚠️ note in the shot list) instead of
silently drawing nothing. / 拼错的形状名、未定义的道具、未知地面样式都会在导演阶段给出 `WARN:` 提示。

### Episode / story JSON

```json
"assets": {
  "gold_cup": { "description": "gold trophy cup", "descriptionZh": "金色奖杯", "parts": [
    { "shape": "cylinder", "size": [0.18, 0.24], "color": "gold", "material": "metal" },
    { "shape": "torus", "radius": 0.06, "thickness": 0.015, "at": [0.1, 0.14, 0], "rotate": [0, 0, 90], "color": "#eab308" } ] }
},
"backdrops": { "cafe": { "base": "none", "sky": ["#fde68a", "#fff7ed"], "floor": { "style": "wood_planks", "colors": ["#c69260"] },
  "wall": { "color": "#fef3c7", "pattern": "stripes", "color2": "#fde68a" },
  "parts": [ { "asset": "counter", "id": "counter", "pos": [0, 0, -0.7] } ], "landmarks": { "door": [1.3, 0, -1] } } },
"dressing": [ { "asset": "plant", "pos": [-1.3, 0, -0.9] } ],
"cast": [ { "id": "mo", "theme3d": "commuter", "colors": { "shirt": "#14b8a6", "pants": "navy", "hair": "brown" },
  "accessories": [ { "asset": "shades", "attach": "face" } ], "holds": "gold_cup" } ],
"shots": [ { "backdrop": "cafe", "props": [ { "asset": "gold_cup", "id": "cup", "pos": [0, 0.96, -0.7], "spin": 45, "bob": 0.02 } ],
  "actors": [ { "castId": "mo", "handPropR": "gold_cup" } ] } ]
```

Placements also take `moveTo`, `moveWindow`, `scaleTo`, `turnTo`, `visiblePhase` and
`absoluteY`. Held items stay upright (`"upright": false` follows the arm). In a story JSON the
same objects go under `assets`, `sets.<name>` (set fields + `parts`), `scenes[].props` and
`dressing`. Prompts for external engines describe the custom set, props and outfits
(`shot_compiler.mjs`), and gate 9 accepts held items and set-piece ids as interaction targets.
