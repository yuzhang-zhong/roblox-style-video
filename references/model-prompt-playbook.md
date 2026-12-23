# Model Prompt Playbook / 多模型图生视频与文生视频手册

Different AI video engines parse motion, camera trajectories, and style locks differently. A prompt written for a long cinematic engine often overloads Kling or Hailuo. Use this playbook to format prompts for the user's chosen engine.

## 1. Universal Golden Rule: First-Frame I2V Beats Raw T2V

For multi-shot Roblox shorts, **First-Frame Image-to-Video (首帧图生视频 I2V)** is the primary production path:

1. Generate the **3-View Turnaround Sheet** first (`scripts/avatar_spec.mjs`).
2. Generate each shot's **First-Frame Static Keyframe** using an image model that supports reference character consistency (Midjourney `--cref`, Flux Redux/PuLID, Jimeng 角色参考, or GPT-4o Image).
3. Feed the verified static keyframe into the video engine with a **motion-only + geometry-lock prompt**. When the first frame already locks the outfit and 2D decal face, the video model spends its capacity on clean blocky motion instead of inventing anatomy.

> **Weak-model prompt profile**: `scripts/shot_compiler.mjs` defaults to `--prompt-profile compact` (algorithmic dedupe/front-loading of geometry + acting constraints, no extra prompt bulk). Use `--prompt-profile full` only when you want the verbose legacy form.

## 2. Engine-Specific Syntax & Settings / 六大主流模型参数与语法

Which models are supported, and which are retired, is set in one place: [`scripts/engines.mjs`](../scripts/engines.mjs). The `--engine` flag and the clip-length planner read it, and `npm run validate` fails on any doc line that names a retired model without saying so.

| Engine | Best Mode | Clip Length | Camera Control Syntax | Recommended Settings |
| --- | --- | --- | --- | --- |
| **Kling (可灵 1.6 / 2.0)** | I2V (High Quality / Master) | 5s | Natural language (`Camera slowly pushes in`, `镜头快速推近`) or Camera Control sliders | Creativity `0.4–0.5`, Motion scale `Medium`, Negative prompt enabled |
| **Seedance 2.6 / Jimeng (即梦视频)** | I2V / 首尾帧控制, or one prompt for the whole story | 4–30s | Direct Chinese rhythm & camera phrases (`固定机位微俯拍`, `镜头跟随轻微震动`) | Lock first frame (and end frame for loop shots); concise single-clause motion |
| **Hailuo MiniMax (海螺 I2V-01-Director)** | I2V-01-Director | 6s | Bracketed English commands: `[Push in]`, `[Pull out]`, `[Pan left]`, `[Tilt up]`, `[Shake]`, `[Static shot]` | Place `[Camera Command]` at the exact timestamp or opening of the prompt |
| **Wan 2.1 / Wan 2.6 (通义万相)** | I2V / T2V (14B) | 5s | Explicit lens + lighting + motion sentence (`Medium shot, slow dolly in, 3D blocky toy style`) | CFG `5.0–6.0`, strong negative prompt block required to block human hands |
| **Sora** (discontinued 2026; legacy packs only) | I2V / Storyboard | 5s–10s | Cinematic physical description (`Wide-angle 35mm macro lens, low-angle tracking shot`) | Specify rigid hinge physics so limbs do not get soft-body deformation |
| **PixVerse V7** (Dec 2026) | I2V / multi-shot T2V | 3–60s, 2K | Time markers written into the prompt, one per beat (for example `[0.0s]`, `[3.5s]`) | Native audio in the same pass; up to 30 reference images, 5 video and 5 audio clips (30s total each) per the official V7 guide |
| **Runway Gen-3 / Gen-4** | I2V | 5s | `[Camera Moto]: Subject motion` structure (`Low angle static camera: The blocky character...`) | Structure prompt as `Camera: ... Subject: ... Scene: ...` |

## 3. Prompt Assembly Formula by Engine / 各模型提示词拼装公式

### Kling (可灵) Formula

- **Structure**: `[主体锚点 + 刚体关节声明] + [单一核心动作] + [表情贴图与配饰次级物理] + [运镜指令]`
- **Example (Chinese)**:
  `画面中的3D高光SmoothPlastic材质Roblox方块小人（1:1桶状圆角平滑头部、纯平2D印刷五官、1x2x1实心平头方柱手、2x2x1躯干配并拢方腿），刚性Motor6D肩部关节快速向上抬起双臂抱头，脸部2D贴图呈现出瞳孔缩小的震惊表情，头顶毛绒猫耳针织帽随之轻微弹跳。木纹地板与多部件书桌道具清晰细腻，镜头快速推近至中近景，严禁出现人类手指或乐高圆粒凸起。`

### Seedance / Jimeng (即梦) Formula

- **Structure**: `[画风与材质锁定] + [镜头机位] + [干脆利落的单步动作] + [光影氛围]`
- **Example (Chinese)**:
  `高光SmoothPlastic材质Roblox方块小人，中景微俯拍镜头快速推近。小人保持2x2x1倒角方柱躯干与1x2x1实心平头方块手，猛地向前倾倒扑在带键帽细节的微缩笔记本电脑键盘上，脸部2D贴图切换为流泪破防表情，桌面双铃闹钟与暖光台灯产生柔和塑料高光反射，动作干脆利落。`

### Seedance 2.6: the whole story in one generation / 一次生成整条

Seedance 2.6 (Dec 2026) makes clips of 4 to 30 seconds with sound, so a 15 or 30 second story fits in one generation. With `--engine seedance`, `shot_compiler.mjs` adds that prompt at the end of the storyboard (`onePass` in `--json`) whenever the story is 30 seconds or shorter. It names the look once and then gives each shot a line with its time window.

- **Cuts** have no switch of their own. They come from the prompt: numbered shots with times, such as `Shot 2 [0:04–0:08]`, and the words "hard cuts". ByteDance's own [Seedance 2.6 tutorial](https://ark.volcengine.com/region:cn-beijing/docs/seedance-2-5-and-2-6) writes them this way.
- **Sound** comes out with the picture. Put spoken lines in double quotes, once, in the shot where they are said. Sound notes from the storyboard go into the prompt when they are in the same language.
- **References**: up to 30 images, 10 videos and 10 audio clips in one request. Attach the turnaround sheet and say which character it shows. How you point at it in the prompt (`@图片1`, `[Image1]`) depends on the site you use.
- **When to stay with single shots**: a shot keeps drifting, you need an exact cut point, or your site still runs an older Seedance version with shorter clips. Cut times in one generation are a request to the model, not a guarantee.

### Hailuo MiniMax (海螺 Director) Formula

- **Structure**: `[Bracketed Camera Tag] + [Blocky Subject Lock] + [Single Hinged Action] + [Environment & Shader Tail]`
- **Example (English)**:
  `[Push in, Shake] A glossy SmoothPlastic Roblox-style blocky character with a 1:1 barrel-beveled cylindrical head, flat 2D painted face decal, and solid 1x2x1 rectangular block hands. The character rigidly slams its solid rectangular block hand onto a twin-bell red alarm clock with a white clock face on the wooden desk, causing the clock to bounce upward. Rigid Motor6D hinge joints, smooth floor and props, studio lighting, no human fingers.`

### Wan 2.1 / 2.6 (通义万相) Formula

- **Structure**: `Positive Prompt (Style + Subject + Action + Camera)` + `Explicit Negative Prompt`
- **Positive Example**:
  `9:16竖屏，3D纯正Roblox Studio画风，SmoothPlastic平滑塑料材质的Roblox方块小人，1:1桶状圆角圆柱头，纯平2D印刷五官，1x2x1实心平头方柱手，刚性Motor6D铰链四肢。小人迈着干脆的方块步向前跳跃踏上带发光圆环的重生点平台，背上的立体方块书包轻微晃动，镜头低角度跟随平移，柔和天空盒轮廓光。`
- **Negative Example**:
  `人类手指，五指手掌，乐高C型夹爪手，乐高头顶与地面凸起圆颗粒，真实人类皮肤毛孔，3D高鼻梁，我的世界像素方块，面条状弯曲手臂，脚底打滑，画面模糊，多手多脚`

### Runway Formula (also used by legacy Sora packs)

- **Structure**: `[Camera & Lens] + [Tactile Material & Rig Lock] + [Primary Physics Action] + [Constraint Tail]`
- **Example (English)**:
  `Camera: Medium close-up, 50mm macro lens, rapid dolly push-in. Subject: A stylized 3D Roblox R6/blocky figure made of satin-gloss SmoothPlastic, featuring a smooth 1:1 barrel-beveled cylindrical head, flat 2D screen-printed face decal, solid 1x2x1 rectangular block hands, and flush 1x2x1 blocky legs under a 2x2x1 torso. Action: The figure pivots its stiff right arm block at the shoulder hinge to slap a twin-bell red alarm clock on a wooden bedroom desk. Smooth flat architectural surfaces, rigid rectangular limbs.`

### PixVerse V7 Formula (multi-shot in one generation)

PixVerse V7 (released Dec 15, 2026) can render a whole 15s beat sheet in one pass instead of four separate clips. `shot_compiler.mjs` has no dedicated `pixverse` profile yet, so build the prompt by hand from the compiled shots:

1. Keep the beat timecodes from `references/short-video-beats-and-audio.md` and write each as an inline marker: `0.0s–3.5s` becomes `[0.0s]`, `3.5s–7.5s` becomes `[3.5s]`, `7.5s–11.5s` becomes `[7.5s]`, `11.5s–15.0s` becomes `[11.5s]`. The official guide asks for timestamps in the prompt but does not fix one syntax, so keep one format and use it for every beat.
2. Put the geometry lock once at the top, then one motion clause per marker, so the rig rules are not repeated four times.
3. Attach the 3-View Turnaround Sheet and the per-shot first-frame keyframes as reference images. This keeps the same avatar across every cut.
4. Put the sound cue for each beat (whoosh, record scratch, bass drop) in the same marker line, because V7 generates audio in the same pass.

- **Example (English)**:
  `Glossy SmoothPlastic Roblox-style blocky character, 1:1 barrel-beveled cylindrical head, flat 2D painted face decal, solid 1x2x1 rectangular block hands, rigid Motor6D hinge joints, 9:16. [0.0s] Extreme close-up on a vibrating red twin-bell alarm clock, the blocky head pops into frame with a shocked decal face, sharp alarm ring. [3.5s] Medium shot, the rigid block hand smashes the clock, which bounces off the wooden desk, plastic clack. [7.5s] Seated at a miniature desk, the avatar stares at a glowing laptop as waterfall tear decals appear, soft sad piano. [11.5s] The avatar pivots 90 degrees at the waist hinge and face-plants onto the keyboard with a comic bounce, record scratch, freeze.`

If a 60s generation drifts, fall back to the 15s version above and chain clips; the drift checks in `references/rescue-and-anti-drift.md` still apply.
