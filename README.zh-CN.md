<div align="center">

# Roblox Style Video Skill

把剧本做成 Roblox 风格的 9:16 竖屏短片。用 Claude Code、Codex、Cursor 或 GitHub Copilot 编排角色、镜头和表演，在本地免费导出带声音和字幕的 MP4。也可以把外部视频模型生成的片段剪成成片。

[![Agent Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-0f172a?style=flat-square)](skills/roblox-style-video/SKILL.md)
[![Skill validation](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml/badge.svg)](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml)
[![命令行需要 Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#深入使用与脚本工具)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)
[![Open Source in this Town](https://opensource-inthistown.com/badge/in-this-town.svg)](https://opensource-inthistown.com/#roblox-style-video)

**[看 45 秒成片](https://yuzhang-zhong.github.io/roblox-style-video/#exhibit)** · [复制第一条提示词](https://yuzhang-zhong.github.io/roblox-style-video/#start) · [安装](#作为-agent-skill-安装调用)

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

<p align="center">
  <a href="examples/obby-sky-run/assets/obby_sky_run.mp4"><img src="examples/obby-sky-run/assets/obby_sky_run.gif" width="24%" alt="Sky Obby 9:16 animated preview" /></a>
  <a href="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4"><img src="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.gif" width="24%" alt="Cozy Cafe 9:16 animated preview" /></a>
  <a href="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4"><img src="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.gif" width="24%" alt="Doors Hallway 9:16 animated preview" /></a>
  <a href="examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4"><img src="examples/crossroads-sword-duel/assets/crossroads_sword_duel.gif" width="24%" alt="Sword Duel 9:16 animated preview" /></a>
</p>
<p align="center"><sub>十二套短剧题材里的四套，都在本地渲染。点击动图可播放 MP4。</sub></p>

</div>

## 作为 Agent Skill 安装调用

一条命令即可装进 Claude Code、Codex、Cursor、GitHub Copilot、Gemini CLI 或 Pi（需要 Node.js 18+）：

```bash
npx skills add https://github.com/yuzhang-zhong/roblox-style-video --skill roblox-style-video
```

其他安装方式：

- **Claude Code 插件**（跟随默认分支更新）：

  ```text
  /plugin marketplace add yuzhang-zhong/roblox-style-video
  /plugin install roblox-style-video@roblox-style-video
  ```

- **GitHub CLI**，固定到 [v1.16.0 版本](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.16.0)（需要带 `skill` 命令的 `gh` 版本）：

  ```bash
  gh skill install yuzhang-zhong/roblox-style-video roblox-style-video@v1.16.0
  ```

- **手动复制**：把[该标签下的 Skill 目录](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.16.0/skills/roblox-style-video)放进 Agent 的 Skills 文件夹，保留 `SKILL.md`、`scripts/`、`references/`、`templates/` 和 `assets/` 在同一目录。

### 官方来源

这个 Skill 只在 `github.com/yuzhang-zhong/roblox-style-video` 发布。链接指回这里的目录和列表都没问题，装之前看一眼命令里写的是不是 `yuzhang-zhong/roblox-style-video`。

已经装好的，可以和本仓库比对一下。最后那个路径换成你的 Agent 存放 Skills 的位置：

```bash
git clone --depth 1 https://github.com/yuzhang-zhong/roblox-style-video rsv-official
diff -r rsv-official/skills/roblox-style-video ~/.claude/skills/roblox-style-video
```

没有任何输出就是完全一致。旧版本会列出后来改过的行；用 `gh skill` 装的，`SKILL.md` 开头会多几行 `github-` 信息。如果里面有 `node_modules` 文件夹、`.exe` 文件，或者要求装完马上运行某个东西，那一定不是从这里来的。

装好后，可以直接这样向 Agent 提需求：

```text
使用 $roblox-style-video 生成一支 15 秒 9:16 竖屏短片，场景用惊悚酒店走廊（doors-horror）：
穿蓝卫衣的 R6 小人举着手电筒走过 050 号木门时壁灯突然闪烁，身后出现白眼，最后躲进木衣柜。
请直接输出本地 MP4/GIF、角色设定卡、4 镜头分镜表，以及可选的可灵 / Seedance 图生视频提示词。
```

## 从剧本到成片

《最后一块蛋糕》是一条 45 秒、23 个镜头的竖屏喜剧。看看[原始剧本](examples/director-last-cake/script.txt)里的咖啡店、角色和蛋糕，如何变成[镜头表](examples/director-last-cake/shotlist.md)里的特写、交接动作和反应镜头。

1. **写故事，定角色。** 给出场景、对白和动作，设定 R6 或 R15 角色的外观。导演脚本安排机位、走位和节奏。
2. **拍成短片。** [在本地渲染样片](https://yuzhang-zhong.github.io/roblox-style-video/#make-film)，确认表演后输出 MP4。也可以导出分镜提示词，交给外部模型生成片段，再[合成成片](https://yuzhang-zhong.github.io/roblox-style-video/#external)。
3. **准备发布。** [发布工具](scripts/publish_kit.mjs)生成9:16 和 3:4 封面、分镜总览和文案建议，并检查成片格式。

导演模式用 Node.js 18+ 和 ffmpeg 即可在本地导出 MP4，无需 Roblox Studio 或视频模型密钥。想在渲染前查找重复动作，可以先试[四镜头检查](https://yuzhang-zhong.github.io/roblox-style-video/#audit)。 编程助手或外部视频服务可能单独收费。

<a name="subway-acting-comparison"></a>

## 同一个地铁场景，两种表演

[并排播放两段 15 秒预演](https://yuzhang-zhong.github.io/roblox-style-video/#compare-takes)。拖动同一条时间轴，比较乘客指向空座前的视线。

**方块小人眼神呆滞怎么办？** 先给视线一个落点。两段预演的角色、车厢、机位和节奏都一样。在[表演版分镜](examples/subway-acting-versus-baseline/acting_rich_spec.json)里，Mo 盯着空座（`gazeTarget: "empty_seat"`），挑起一侧眉毛（`eyebrows: "left-up-right-down"`）。等 Noob 抢先坐下，Mo 的视线就转向他（`gazeTarget: "noob"`）。静音播放，看看哪一版更容易看出 Mo 的反应。

[只锁定比例的基线版（MP4）](examples/subway-acting-versus-baseline/assets/baseline/subway_baseline.mp4) · [加入表演的版本（MP4）](examples/subway-acting-versus-baseline/assets/acting_rich/subway_acting_rich.mp4) · [中文对比图](examples/subway-acting-versus-baseline/assets/baseline_vs_acting_comparison.zh.png) · [示例输入](examples/subway-acting-versus-baseline/README.md)

<a name="示例与本地-3d-预览"></a>

## 短片示例

项目内置 12 套高频方块人短剧题材，涵盖天空跑酷、小镇警匪追逐、酒店恐怖走廊、咖啡店经营与日常搞笑。页面顶部和下面的每段 4 秒动图均由本地 3D 引擎离线渲染（点击动图可播放 MP4），方便你在投进外部视频模型前先看一遍角色比例、运镜和头顶气泡。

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

**1 到 2 分钟导演短片**（`scripts/director.mjs` 读纯文本剧本自动导演，逐帧动画）：[地铁最后一个座位](examples/director-subway-seat-war/)（80 秒、33 镜）与[最后一块蛋糕](examples/director-last-cake/)（45 秒，场景、道具、造型全部自由搭建）。[画质，你来选](examples/promo-quality-select/)是一支 57 秒的可选画质宣传片：同一组镜头按每档 `--quality` 和 `--style` 渲染后剪在一起。

<p align="center">
  <a href="examples/director-subway-seat-war/assets/the_last_subway_seat.mp4"><img src="examples/director-subway-seat-war/assets/the_last_subway_seat.gif" width="120" alt="地铁最后一个座位 80 秒导演短片" /></a>
  <a href="examples/director-last-cake/assets/the_last_cake.mp4"><img src="examples/director-last-cake/assets/the_last_cake.gif" width="120" alt="最后一块蛋糕 45 秒自由道具导演短片" /></a>
</p>

**表情和人物库**：41 种纯平表情贴图，外加 55 个方块人物（医生、消防员、宇航员、忍者、骑士、巫师、汉服书生、超级英雄、猫耳小孩等），每个都有原创服装、头饰或背饰和默认表情。把 id 写成表情或角色主题即可，完整清单和总览图见 [`references/face-and-cast-library.md`](references/face-and-cast-library.md)。

<p align="center">
  <a href="assets/library/face_library_atlas.png"><img src="assets/library/face_library_atlas.png" width="172" alt="表情库：41 种表情及其 id" /></a>
  <a href="assets/library/cast_library_atlas.png"><img src="assets/library/cast_library_atlas.png" width="113" alt="人物库：55 个人物及其 id" /></a>
</p>

## 同样的做法，另外两种画风

还有两个姊妹 Skill，也是做 9:16 竖屏短片，本地渲染同样免费：

- [minecraft-style-video](https://github.com/yuzhang-zhong/minecraft-style-video)：Minecraft 体素画风，有角色、生物和方块，能拍苦力怕偷袭，也能做红石机关的循环动画。
- [lego-style-video](https://github.com/yuzhang-zhong/lego-style-video)：乐高人仔的定格短片，动作一格一格的。

## 一支短片是怎么拆出来的

### 每个镜头只做一件事

在 4-5 秒的视频镜头里塞进三四个连续动作，刚体关节几乎必然变软变形。每支 15 秒短片拆成四个单动作节拍：开场钩子（`0-3.5s`）、两镜动作推进（`3.5-11.5s`）和反转或循环收尾（`11.5-15s`）。

| 镜头 01 · 开场钩子 (`0-3.5s`) | 镜头 02 · 动作推进 (`3.5-7.5s`) | 镜头 03 · 情绪升级 (`7.5-11.5s`) | 镜头 04 · 循环收尾 (`11.5-15s`) |
| :---: | :---: | :---: | :---: |
| <a href="examples/monday-alarm-meltdown/assets/shot_01_hook.png"><img src="examples/monday-alarm-meltdown/assets/shot_01_hook.png" width="163" alt="镜头 01：红闹钟狂响与惊醒特写" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_02_slam.png"><img src="examples/monday-alarm-meltdown/assets/shot_02_slam.png" width="163" alt="镜头 02：右侧实心方臂挥落拍停闹钟" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_03_tears.png"><img src="examples/monday-alarm-meltdown/assets/shot_03_tears.png" width="163" alt="镜头 03：电脑前瀑布流泪贴图" /></a> | <a href="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png"><img src="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png" width="163" alt="镜头 04：90度腰部刚体折弯扑倒键盘" /></a> |

<details>
<summary>展开 6 种常见 Roblox 短剧题材的四格分镜联系表</summary>

| 02 · 天空跑酷闯关 (`海螺` · 加速弹簧与红砖急停) | 08 · 小镇警匪追逐 (`海螺` · 警灯追击与消防栓平地摔) |
| :---: | :---: |
| <a href="examples/obby-sky-run/"><img src="examples/obby-sky-run/assets/obby_storyboard_sheet.zh.png" width="410" alt="天空跑酷闯关四镜头分镜表" /></a> | <a href="examples/brookhaven-police-chase/"><img src="examples/brookhaven-police-chase/assets/chase_storyboard_sheet.zh.png" width="410" alt="小镇警匪追逐四镜头分镜表" /></a> |
| **07 · 自然灾害高塔龙卷风 (`可灵` · 护栏掀飞与孤柱存活)** | **09 · 惊悚酒店闪灯走廊 (`Sora`, 旧版 · 手电筒扫光与躲柜)** |
| <a href="examples/disaster-tower-tornado/"><img src="examples/disaster-tower-tornado/assets/tornado_storyboard_sheet.zh.png" width="410" alt="高塔龙卷风四镜头分镜表" /></a> | <a href="examples/doors-flashlight-hallway/"><img src="examples/doors-flashlight-hallway/assets/doors_storyboard_sheet.zh.png" width="410" alt="惊悚酒店闪灯走廊四镜头分镜表" /></a> |
| **10 · 十字路口长剑对决 (`即梦` · 岩浆石桥拼刀与可乐言和)** | **12 · 木头人极限急停 (`Runway` · 红绿灯单腿定格)** |
| <a href="examples/crossroads-sword-duel/"><img src="examples/crossroads-sword-duel/assets/sword_storyboard_sheet.zh.png" width="410" alt="十字剑石桥对决四镜头分镜表" /></a> | <a href="examples/red-light-freeze/"><img src="examples/red-light-freeze/assets/redlight_storyboard_sheet.zh.png" width="410" alt="木头人极限急停四镜头分镜表" /></a> |

</details>

### 1 到 2 分钟短剧：从剧本到导演分镜与渲染

把故事写成节拍（台词、反应、笑点、反转），由 `director.mjs` 自动决定镜头覆盖、景别、运镜、走位、节奏、转场与音效；先出草稿检查节奏，再出交付画质，或把分镜交给外部模型生成后自动组装：

```bash
node scripts/director.mjs --script templates/screenplay_template.txt --out out/seat-war/episode.json   # 同时输出 shotlist.md 导演分镜表和 story_arc.svg 起伏曲线
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/draft --quality draft
node scripts/render_preview.mjs --spec out/seat-war/episode.json --out-dir out/seat-war/final --quality high
node scripts/shot_compiler.mjs --spec out/seat-war/episode.json --engine kling --lang zh-en --out out/seat-war/kling.md
node scripts/assemble_clips.mjs --spec out/seat-war/episode.json --clips out/seat-war/clips --out out/seat-war/final.mp4
```

画质档位：`draft`（720p 草稿）、`standard` / `high` / `ultra`（1080×1920、24fps，`high` 起边缘抗锯齿），成片风格可选 `--style cinematic` 电影感（整集默认：近景带景深、高光泛光、按故事基调选胶片色）、`--style clear` 清晰版（不加胶片色）或 `--style fuzzy` 模糊版（轻微柔和，像游戏实机画面，不是失焦）。所有档位的角色和镜头都逐帧运动，不再“一帧一帧”，角色也不再有黑边。详见[镜头与剪辑指南](references/cinematography-and-editing.md)与 [80 秒示例](examples/director-subway-seat-war/)。

**故事起伏。** 导演还会看这个故事的起落，以及观众的注意力可能在哪里掉下去。分镜表末尾有一节“故事起伏与注意力”，旁边生成一张曲线图 `story_arc.svg`：张力曲线、主角的处境、每一次转折，以及哪几段没有新东西。它会指出：开头没有悬着的问题、第一个麻烦来得太晚、主角的处境从头到尾没变过、最强的一刻出现得太早、结尾拖沓。这些都是根据剧本里的节拍、情绪和表情估出来的，只是提醒你回头再看一眼：不拦渲染，也不改分镜。要改就改剧本再导一遍；也可以对任何导演分镜单独运行 `node scripts/story_arc.mjs --spec episode.json --svg arc.svg`。详见[故事设计指南](references/story-design.md)。

**角色造型。** 每个角色都可以长得不一样：`"theme3d": "auto"` 自动生成一套配色协调、每集不同的造型；`"look": "红色卫衣、牛仔裤、黑色马尾、戴眼镜"`（中英文都行）用文字给任何角色换装：12 种发型、8 种帽子、11 种上衣（可加条纹、格子）、短裤短裙、眼镜、胡子、雀斑。剧本里用 CAST 的 `look=`、`LOOK <id>:` 和 `LOOKSEED:`。详见 [角色造型](references/character-looks.md)。

**弹性动作（可选）。** 在分镜里写 `"motion": "bounce"` 或加 `--motion bounce` 后，角色按“姿态到姿态”来演：关节先停住，两三帧内冲到下一个姿态，借弹簧略微过冲、回弹一次后静止。手势仍然落在台词上，慢动作仍然慢，摔倒会直接停住，走路循环保持原样。默认仍是缓动。导演还会按渲染器实际要画的姿态量出第一秒的运动量，第一秒没有东西在动时会提醒你。详见[动作风格](references/cinematography-and-editing.md#motion-style--动作风格)。

<p align="center">
  <a href="examples/director-subway-seat-war/"><img src="examples/director-subway-seat-war/assets/story_arc.zh.svg" width="480" alt="《地铁最后一个座位》的故事起伏：张力曲线、两位主角的处境、六次转折、一次换场，以及关于最强一刻的提示" /></a>
</p>

**出片即可发布。** 每次渲染或组装都会在视频旁生成 `publish/` 文件夹：9:16 与 3:4 封面（另有一张无字版）、开头 1.5 秒截图条、全片镜头总览，以及 `publish.md`（标题备选、简介、话题、评论区引导、各平台提示和成片质检：格式与色彩标记、响度、静音、黑帧与静帧、开头能否看清脸、字幕是否压脸）。也可以对任意 MP4 单独运行 `node scripts/publish_kit.mjs --video final.mp4 --spec episode.json`，不需要时加 `--no-publish-kit`。详见[传播度指南](references/shareability.md)。

**自由道具、场景与造型。** 不必套用预设模板：道具用基础形状拼（尺寸、颜色、材质、花纹随意），场景自己搭（天空、地板、墙面，以及角色能走过去、能坐、能往上放东西的布景），角色衣服颜色、穿戴物和手持物随意设置，还能用 `[give]` / `[drop]` 拿起、放下道具，全部写在剧本里：

```text
PROP cake "草莓蛋糕 / strawberry cake": cylinder 0.34x0.2 cream | cylinder 0.36x0.04 pink @0,0.21,0 | sphere 0.07 red glossy @0,0.27,0
SET cafe: base=none sky=#fde68a,#fff7ed floor=wood_planks:#c69260,#b6824f wall=#fef3c7,#fde68a
PLACE counter @0,0,-0.7 id=counter set=cafe
SET corner: world=street:golden floor=pavers   # 场景外加一整条街：楼房、路灯、树、车和行人
CAST: mo=commuter:Mo:grin:shirt=#14b8a6:pants=navy:hair=brown
```

详见[自由道具示例](examples/director-last-cake/)与[指南第 8 节](references/cinematography-and-editing.md#8-free-form-props-sets-and-looks--自由道具场景与造型)。

### 提前拦住画风跑偏

在把提示词送去外部模型之前，内置检查脚本会自动执行防五指（排查真人五根手指）、防乐高圆粒与 C 型爪、防像素体素混入、防单镜动作超载，以及手机小屏上看不清表情和道具的问题。

<p align="center">
  <a href="assets/showcase/drift_rescue_comparison.zh.png"><img src="assets/showcase/drift_rescue_comparison.zh.png" width="610" alt="真人五指、乐高圆粒与C型爪、MC像素方头与标准 R6 方块比例几何对比图" /></a>
</p>

<details>
<summary>查看内置 6 位经典 R6 角色、8 款表情图集与五步流程图</summary>

<p align="center">
  <a href="docs/pipeline.zh.svg"><img src="docs/pipeline.zh.svg" width="610" alt="Roblox Style Video Skill 五步工作流：锁定角色比例、三视图与本地预演、9:16 竖屏分镜、多模型提示词、防串味检查" /></a>
</p>

| 经典 Roblox R6 角色阵容 | 经典 Roblox 2D 表情图集 |
| :---: | :---: |
| <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_avatars_lineup.zh.png" width="410" alt="六位经典 Roblox R6 角色：Classic Noob、Classic Guest、Bacon Hair 培根头、Builder 安全帽、加速弹簧跑酷手与故事主角连帽卫衣" /></a> | <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_faces_atlas.zh.png" width="410" alt="八款正宗经典 Roblox 2D 表情：Normal Smile、Chill、Man Face、Check It、Winning Smile、Shocked、Crying 与 Angry" /></a> |

也可参考首帧[角色三视图示例](assets/showcase/momo_turnaround_sheet.zh.png)。

</details>

## 使用前须知

默认本地渲染器直接运行在 Node.js 18+ 标准库上，没有 npm 依赖，也不用安装 Roblox Studio 或登录视频模型账号；只有在打包 MP4 和 GIF 文件时需要本机装有 `ffmpeg`；没有 libx264 的 ffmpeg 也能用（自动改用 libopenh264 或硬件 H.264 编码器，也可用 `--encoder` 指定）。

本地输出的预演自带合成音效，方便你在花钱调用外部模型之前确认构图、角色比例和剧情节奏。需要最终 AI 视频成片时，把编译好的提示词放进可灵、即梦、海螺、通义万相或 Runway 即可（Sora 已在 2026 年停止服务）。

如果本机装有 Blender 4.2+，加上 `--backend auto` 就能切到真实多边形网格和经典贴图。导演短剧用 Blender 时输出逐镜关键帧静帧（`--backend blender --shots-only`），动画成片始终由内置渲染器完成。你也可以把任意分镜 JSON 导出成可在 Roblox Studio 直接运行的 `.luau` 脚本。

<a name="skill-工作流与安装使用"></a>
<a name="深入使用与脚本工具"></a>

<details>
<summary>深入使用：命令行脚本、参考手册与本地验证</summary>

以下脚本都能在仓库根目录直接用 Node.js 18+ 运行：

```bash
node scripts/render_preview.mjs --spec templates/custom_story_spec.json --out-dir out/subway-demo --backend auto --style clear --force
node scripts/shot_compiler.mjs --spec templates/custom_story_spec.json --engine local3d --lang zh
node scripts/drift_check.mjs --pack templates/custom_story_spec.json --engine local3d --lang zh
node scripts/export_roblox_studio.mjs --spec templates/custom_story_spec.json --out out/subway_studio.luau
```

用 `--style fuzzy` 可切换成轻微柔和、像游戏实机画面的模糊版（角色/道具/镜头不变）；默认 `clear` 更适合宣传展示。提示词编译默认使用紧凑档（更适合弱模型），需要完整长版时加 `--prompt-profile full`。

| 组件 | 作用 |
| --- | --- |
| [`skills/roblox-style-video/SKILL.md`](skills/roblox-style-video/SKILL.md) | Skill 主说明，定义制作模式（含 1 到 2 分钟短剧的导演模式 `Direct`）与角色造型规则。 |
| [`scripts/director.mjs`](scripts/director.mjs) | 1 到 2 分钟短剧的剧本转分镜导演：镜头覆盖、景别运镜、走位、防跳切、黄金三秒钩子、按目标时长分配节奏、配乐与音效提示（20 种配乐风格可按剧情自动选、74 种音效、人声优先混音），并输出导演分镜表（末尾附故事起伏提示）；支持自由 `PROP` / `SET` / `PLACE` 语句、自定义角色造型与 `[give]` / `[drop]` 道具动作。 |
| [`scripts/spring_motion.mjs`](scripts/spring_motion.mjs) | 弹性动作：从关节曲线里找出姿态，几帧内冲到下一个姿态，再用阻尼弹簧过冲、回弹、停住。可选：`"motion": "bounce"` 或 `--motion bounce` |
| [`scripts/story_arc.mjs`](scripts/story_arc.mjs) | 读导演分镜的故事起伏：张力曲线、主角处境、转折和注意力空档，输出分镜表里的提示、SVG 曲线图和只提示不拦截的故事检查。 |
| [`scripts/scene_kit.mjs`](scripts/scene_kit.mjs) | 用基础形状自由搭建道具、场景、穿戴物/手持物与角色配色，并为外部模型生成对应的提示词描述。 |
| [`scripts/assemble_clips.mjs`](scripts/assemble_clips.mjs) | 把外部模型生成的片段统一画幅帧率，并套用与本地渲染相同的转场、字幕、配乐和胶片色成片。 |
| [`scripts/film_finish.mjs`](scripts/film_finish.mjs) | 各成片风格的后期：基于深度的景深、泛光、3D LUT 胶片色与 BT.709 交付。 |
| [`scripts/publish_kit.mjs`](scripts/publish_kit.mjs) | 封面（9:16、3:4、无字版）、开头截图条、镜头总览、各平台发布文案与成片质检。 |
| [`scripts/avatar_spec.mjs`](scripts/avatar_spec.mjs) | 生成角色外观与表演设定、经典表情、群像表演卡和三视图提示词。 |
| [`scripts/shot_compiler.mjs`](scripts/shot_compiler.mjs) | 把自定义剧情 JSON、导演分镜或 12 套模板编译成按表演优先排序的分镜提示词。 |
| [`scripts/drift_check.mjs`](scripts/drift_check.mjs) | 11 项中英防跑偏检查，覆盖几何串味、动作过载、视线可读性、缩略图对比度与镜头语法（钩子、建立镜头、跳切、景别变化、台词阅读时长、总时长），另有两项只提示不拦截的检查：发布准备度（开头、节奏、场景、景别、结尾）和故事起伏（转折、主角处境、注意力空档、最强的一刻）。 |
| [`scripts/render_preview.mjs`](scripts/render_preview.mjs) | 本地 3D 预演渲染器（`--backend sdf|blender|auto`），输出 9:16 MP4/GIF 与合成音效；导演分镜逐帧动画，可选 `--quality draft|standard|high|ultra` 画质与 `--style cinematic|clear|fuzzy` 电影感/清晰版/模糊版，并生成 `publish/` 发布套件。 |
| [`scripts/render_blender.py`](scripts/render_blender.py) | 可选 Blender 4.2+/5.x 渲染后端，生成微倒角网格和经典贴图（展示图与逐镜关键帧静帧）。 |
| [`scripts/export_roblox_studio.mjs`](scripts/export_roblox_studio.mjs) | 把分镜 JSON 转成可在 Roblox Studio 直接运行的 `.luau` 场景脚本。 |

参考手册：[角色比例与材质](references/avatar-geometry-and-materials.md) · [经典道具词库](references/classic-roblox-catalog.md) · [各模型提示词](references/model-prompt-playbook.md) · [跑偏修复](references/rescue-and-anti-drift.md) · [镜头节奏与音效](references/short-video-beats-and-audio.md) · [配乐与音效库](references/music-and-sound.md) · [12 套分镜模板](references/viral-archetypes-catalog.md) · [镜头与剪辑](references/cinematography-and-editing.md) · [传播度与发布](references/shareability.md) · [故事设计](references/story-design.md)

本地验证：

```bash
npm run validate && npm run test:discovery && npm test
```

详见[发现效果评估协议](docs/discovery-evaluation.md)与[固定测试查询](tests/discovery_queries.json)。

</details>

## 常见问题

**这是什么？**
一个开源 Agent Skill：把剧本变成罗布乐思（Roblox）风格的 9:16 竖屏短视频。它负责分镜、锁定 R6/R15 方块人外形，并在本机免费渲染 MP4 或 GIF，适合发抖音、小红书和 YouTube Shorts。

**不装 Roblox Studio 能做 Roblox 视频吗？**
能，也不用买视频模型额度。本地渲染只要 Node.js 18+ 和 ffmpeg。想接着在 Studio 里调灯光和镜头，可以用 `export_roblox_studio.mjs` 导出 `.luau` 脚本。

**要花钱吗？**
不用。Skill 是 MIT 许可，本地渲染免费。你用的编程助手或外部视频服务可能按它们自己的规则收费。

**没有编程助手也能用吗？**
能。克隆仓库后，把剧本写进文本文件，自己运行 `director.mjs` 和 `render_preview.mjs` 就行。Claude Code、Codex 这类助手只是帮你写剧本、跑命令。

**能用我自己的 Roblox 角色形象吗？**
暂时不能从 Roblox 账号导入。可以用文字描述造型，比如 `"look": "红色卫衣、牛仔裤、黑色马尾、戴眼镜"`，或直接选内置角色。

**可灵、即梦生成的方块人长出五根人类手指，或者手变成乐高爪子，怎么办？**
生成前跑一遍 `drift_check.mjs`。它会查出提示词里容易跑偏的写法，补上负面词，保持光滑方块材质。一个镜头只放一个动作，也能大幅减少串味。

**支持哪些视频模型？**
可灵（Kling）、Seedance、即梦、海螺（Hailuo）、通义万相（Wan）和 Runway。Sora 已在 2026 年停止服务。Seedance 2.6（2026 年 12 月）一次最长能生成 30 秒，还自带声音，所以 `--engine seedance` 会多写一条覆盖整个故事的提示词。PixVerse V7（2026 年 12 月）能一次生成整段 15 秒分镜，手册里写了怎样把分镜时间码改成写在 V7 提示词里的时间标记（目前还没有专门的 pixverse 配置）。

**需要很好的显卡，或者 MAGI-2 这类开源视频模型吗？**
都不需要。本地渲染用 CPU 逐帧画，不用下载 AI 模型。MAGI-2 是 2026 年 12 月开放权重的视频模型，配置要求高得多：官方代码要 [8 张显存约 240 GB 的显卡](https://github.com/SandAI-org/MAGI-2)，官方列出的量化方案也要 80 GB 以上的卡。这个 Skill 没有 MAGI-2 的专门配置。如果你在别处用它生成视频，发布前先看[许可证](https://github.com/SandAI-org/MAGI-2/blob/main/LICENSE)：只要视频有收入，包括广告和打赏，就得先拿到 Sand.ai 的书面授权。

**在别处看到同名的 Skill，是你做的吗？**
只有来自 GitHub 上 `yuzhang-zhong/roblox-style-video` 的才是。2026 年 12 月，[JFrog 在 skills.sh 上发现了几千个假 Skill](https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/)，不少直接用了热门 Skill 的名字，专门偷 Windows 电脑上的浏览器密码、加密钱包，还有 Steam 和 Roblox 的登录。那里的安装量再高也说明不了什么，装之前先看来源，已经装了的可以[比对一下](#官方来源)。

## Star 历史

<a href="https://www.star-history.com/#yuzhang-zhong/roblox-style-video&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date" />
    <img alt="roblox-style-video 的 star 增长曲线" src="https://api.star-history.com/svg?repos=yuzhang-zhong/roblox-style-video&type=Date" />
  </picture>
</a>

## 语言

Agent Skill 回复与命令行 `--lang` 支持 `en`、`zh`、`zh-tw`、`ja`、`ko`、`es`、`fr`、`de`、`pt`、`ru`。

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT 许可证](LICENSE)。独立开源 Agent Skill 项目，使用原创几何三角形徽章，与 Roblox Corporation 无隶属或背书关系。

## 相关项目

来自 [Yuzhang Zhong](https://github.com/yuzhang-zhong) 的其他 AI 短视频、工作流与 Agent Skill 项目：

- [yuzhang-style-notion](https://github.com/yuzhang-zhong/yuzhang-style-notion)：面向论文精读、图文对应与文献综述的 Notion 研究笔记 Agent Skill。
- [Relay](https://github.com/yuzhang-zhong/Relay)：本地优先的可视化多智能体协作工作台，支持审批关卡、返工范围预览与产物核查。
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding)：新装 Agent Skill 安全只读探测与一页式速查卡生成工具。
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard)：用系统钥匙串替代明文 `.env` 的 API Key 隔离 CLI 与 Agent Skill。
