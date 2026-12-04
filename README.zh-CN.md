<div align="center">

# Roblox Style Video Skill

面向 Claude Code、Cursor、GitHub Copilot 与 Codex 的 **Roblox 视频生成 Agent Skill**。输入一句剧情，即可产出 R6/R15 方块角色设定、9:16 四镜分镜与本地 MP4/GIF 动态预演，也能按需编译可灵、即梦、海螺、通义万相、Sora 或 Runway 的图生/文生视频提示词。

[![Agent Skill](https://img.shields.io/badge/Agent_Skill-SKILL.md-0f172a?style=flat-square)](skills/roblox-style-video/SKILL.md)
[![Skill validation](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml/badge.svg)](https://github.com/yuzhang-zhong/roblox-style-video/actions/workflows/skill-validation.yml)
[![命令行需要 Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-268354?style=flat-square)](#skill-工作流与安装使用)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square)](LICENSE)

**[看地铁片段对比](#subway-acting-comparison)** · [安装 v1.7.0](#作为-agent-skill-安装调用) · [短片示例](#短片示例) · [Skill 指南](skills/roblox-style-video/SKILL.md)

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

</div>

默认本地渲染（`--backend sdf`）无需安装 Roblox Studio、不用手动打关键帧，也不需要视频模型 API Key；命令行依赖 Node.js 18+，打包 MP4 和 GIF 需要本机有 `ffmpeg`。若本机已安装 Blender 4.2+/5.x，加上 `--backend blender`（或 `--backend auto`）即可切换为真实微倒角多边形网格与 512×512 PBR 经典贴图；也可通过 `scripts/export_roblox_studio.mjs` 直接导出可在 Roblox Studio 运行的 `.luau` 场景脚本。

<a name="subway-acting-comparison"></a>

## 同一个地铁场景，两种表演

两段本地预演沿用完全相同的角色、布景、机位和时长。表演版里，Mo 先瞄一眼空座再转向 Noob，挑起一侧眉毛，抬手指了指座位。

[只锁定几何比例的基线（MP4）](examples/subway-acting-versus-baseline/assets/baseline/subway_baseline.mp4) · [加入表演的版本（MP4）](examples/subway-acting-versus-baseline/assets/acting_rich/subway_acting_rich.mp4) · [中文对比图](examples/subway-acting-versus-baseline/assets/baseline_vs_acting_comparison.zh.png) · [示例输入](examples/subway-acting-versus-baseline/README.md)

## 作为 Agent Skill 安装调用

要复现上面的表演工作流，请固定安装 [v1.7.0 Git 标签](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.7.0)，避免安装命令拉到更早的 GitHub Release。

```bash
gh skill install yuzhang-zhong/roblox-style-video roblox-style-video@v1.7.0
```

如果宿主没有自带安装器，把[该标签下的完整 Skill 目录](https://github.com/yuzhang-zhong/roblox-style-video/tree/v1.7.0/skills/roblox-style-video)复制到宿主的 Skills 目录即可，注意将 `SKILL.md`、`scripts/`、`references/`、`templates/` 和 `assets/` 放在一起。

用跨 Agent 的 Skills CLI 从默认分支安装：

```bash
npx skills add https://github.com/yuzhang-zhong/roblox-style-video --skill roblox-style-video
```

在 Agent 对话里可以直接这样试：

```text
使用 $roblox-style-video 生成一支 15 秒 9:16 竖屏短片，场景用惊悚酒店走廊（doors-horror）：
穿蓝卫衣的 R6 小人举着手电筒走过 050 号木门时壁灯突然闪烁，身后出现白眼，最后躲进木衣柜。
请直接输出本地 MP4/GIF、角色比例锁、4 镜头分镜表，以及可选的可灵 / Sora 图生视频提示词。
```

<a name="示例与本地-3d-预览"></a>

## 短片示例

装进 AI 编程助手后，本 Skill 会把剧情拆成 15 秒、4 镜头（`9:16` 竖屏）的完整短片包，内置 12 套高频方块人短剧模板。下面展示的 **4 秒 MP4** 与 GIF 全由 `scripts/render_preview.mjs` 离线渲染，方便你在花外部视频模型额度前，先核对 R6 比例、多部件道具、运镜切换和头顶 `BillboardGui` 聊天气泡。

| 早八闹钟破防 | 天空跑酷闯关 | 潮人 vs. 新手 | 治愈甜点咖啡馆 |
| :---: | :---: | :---: | :---: |
| <a href="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4"><img src="examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.gif" width="170" alt="Monday Alarm 9:16 animated preview" /></a><br />[MP4](examples/monday-alarm-meltdown/assets/monday_alarm_meltdown.mp4) · [源码](examples/monday-alarm-meltdown/) | <a href="examples/obby-sky-run/assets/obby_sky_run.mp4"><img src="examples/obby-sky-run/assets/obby_sky_run.gif" width="170" alt="Sky Obby 9:16 animated preview" /></a><br />[MP4](examples/obby-sky-run/assets/obby_sky_run.mp4) · [源码](examples/obby-sky-run/) | <a href="examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4"><img src="examples/duo-bestie-contrast/assets/duo_bestie_contrast.gif" width="170" alt="Y2K vs. Noob 9:16 animated preview" /></a><br />[MP4](examples/duo-bestie-contrast/assets/duo_bestie_contrast.mp4) · [源码](examples/duo-bestie-contrast/) | <a href="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4"><img src="examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.gif" width="170" alt="Cozy Cafe 9:16 animated preview" /></a><br />[MP4](examples/cozy-cafe-tycoon/assets/cozy_cafe_tycoon.mp4) · [源码](examples/cozy-cafe-tycoon/) |
| **秀场卡点变装** | **黑暗料理糊披萨** | **高塔龙卷风** | **小镇警匪追逐** |
| <a href="examples/runway-outfit-drop/assets/runway_outfit_drop.mp4"><img src="examples/runway-outfit-drop/assets/runway_outfit_drop.gif" width="170" alt="Runway Drop 9:16 animated preview" /></a><br />[MP4](examples/runway-outfit-drop/assets/runway_outfit_drop.mp4) · [源码](examples/runway-outfit-drop/) | <a href="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4"><img src="examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.gif" width="170" alt="Burnt Pizza 9:16 animated preview" /></a><br />[MP4](examples/burnt-pizza-slapstick/assets/burnt_pizza_slapstick.mp4) · [源码](examples/burnt-pizza-slapstick/) | <a href="examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4"><img src="examples/disaster-tower-tornado/assets/disaster_tower_tornado.gif" width="170" alt="Tornado Tower 9:16 animated preview" /></a><br />[MP4](examples/disaster-tower-tornado/assets/disaster_tower_tornado.mp4) · [源码](examples/disaster-tower-tornado/) | <a href="examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4"><img src="examples/brookhaven-police-chase/assets/brookhaven_police_chase.gif" width="170" alt="Police Chase 9:16 animated preview" /></a><br />[MP4](examples/brookhaven-police-chase/assets/brookhaven_police_chase.mp4) · [源码](examples/brookhaven-police-chase/) |
| **惊悚酒店走廊** | **十字路口剑斗** | **考场大脑宕机** | **木头人急停** |
| <a href="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4"><img src="examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.gif" width="170" alt="Doors Hallway 9:16 animated preview" /></a><br />[MP4](examples/doors-flashlight-hallway/assets/doors_flashlight_hallway.mp4) · [源码](examples/doors-flashlight-hallway/) | <a href="examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4"><img src="examples/crossroads-sword-duel/assets/crossroads_sword_duel.gif" width="170" alt="Sword Duel 9:16 animated preview" /></a><br />[MP4](examples/crossroads-sword-duel/assets/crossroads_sword_duel.mp4) · [源码](examples/crossroads-sword-duel/) | <a href="examples/classroom-exam-panic/assets/classroom_exam_panic.mp4"><img src="examples/classroom-exam-panic/assets/classroom_exam_panic.gif" width="170" alt="Exam Panic 9:16 animated preview" /></a><br />[MP4](examples/classroom-exam-panic/assets/classroom_exam_panic.mp4) · [源码](examples/classroom-exam-panic/) | <a href="examples/red-light-freeze/assets/red_light_freeze.mp4"><img src="examples/red-light-freeze/assets/red_light_freeze.gif" width="170" alt="Red Light Freeze 9:16 animated preview" /></a><br />[MP4](examples/red-light-freeze/assets/red_light_freeze.mp4) · [源码](examples/red-light-freeze/) |

## 分镜拆解与多题材场景表

视频模型在单个 4-5 秒镜头里一旦塞进三四个连续动作，刚体关节很容易变软或穿模。每支 15 秒短片固定拆成四个单动作节拍（`0-3.5s` 开场钩子、两镜动作推进、`11.5-15s` 反转或循环收尾）：

| 镜头 01 · 开场钩子 (`0-3.5s`) | 镜头 02 · 动作推进 (`3.5-7.5s`) | 镜头 03 · 情绪升级 (`7.5-11.5s`) | 镜头 04 · 循环收尾 (`11.5-15s`) |
| :---: | :---: | :---: | :---: |
| <img src="examples/monday-alarm-meltdown/assets/shot_01_hook.png" width="196" alt="镜头 01：红闹钟狂响与惊醒特写" /> | <img src="examples/monday-alarm-meltdown/assets/shot_02_slam.png" width="196" alt="镜头 02：右侧实心方臂挥落拍停闹钟" /> | <img src="examples/monday-alarm-meltdown/assets/shot_03_tears.png" width="196" alt="镜头 03：电脑前瀑布流泪贴图" /> | <img src="examples/monday-alarm-meltdown/assets/shot_04_faceplant.png" width="196" alt="镜头 04：90度腰部刚体折弯扑倒键盘" /> |

<details>
<summary>展开 6 种常见 Roblox 短剧题材的四格分镜联系表</summary>

| 02 · 天空跑酷闯关 (`海螺` · 加速弹簧与红砖急停) | 08 · 小镇警匪追逐 (`海螺` · 警灯追击与消防栓平地摔) |
| :---: | :---: |
| <a href="examples/obby-sky-run/"><img src="examples/obby-sky-run/assets/obby_storyboard_sheet.zh.png" width="410" alt="天空跑酷闯关四镜头分镜表" /></a> | <a href="examples/brookhaven-police-chase/"><img src="examples/brookhaven-police-chase/assets/chase_storyboard_sheet.zh.png" width="410" alt="小镇警匪追逐四镜头分镜表" /></a> |
| **07 · 自然灾害高塔龙卷风 (`可灵` · 护栏掀飞与孤柱存活)** | **09 · 惊悚酒店闪灯走廊 (`Sora` · 手电筒扫光与躲柜)** |
| <a href="examples/disaster-tower-tornado/"><img src="examples/disaster-tower-tornado/assets/tornado_storyboard_sheet.zh.png" width="410" alt="高塔龙卷风四镜头分镜表" /></a> | <a href="examples/doors-flashlight-hallway/"><img src="examples/doors-flashlight-hallway/assets/doors_storyboard_sheet.zh.png" width="410" alt="惊悚酒店闪灯走廊四镜头分镜表" /></a> |
| **10 · 十字路口长剑对决 (`即梦` · 岩浆石桥拼刀与可乐言和)** | **12 · 木头人极限急停 (`Runway` · 红绿灯单腿定格)** |
| <a href="examples/crossroads-sword-duel/"><img src="examples/crossroads-sword-duel/assets/sword_storyboard_sheet.zh.png" width="410" alt="十字剑石桥对决四镜头分镜表" /></a> | <a href="examples/red-light-freeze/"><img src="examples/red-light-freeze/assets/redlight_storyboard_sheet.zh.png" width="410" alt="木头人极限急停四镜头分镜表" /></a> |

</details>

## Skill 工作流与安装使用

<p align="center">
  <img src="docs/pipeline.zh.svg" width="860" alt="Roblox Style Video Skill 五步工作流：锁定角色比例、三视图与本地预演、9:16 竖屏分镜、多模型提示词、防串味检查" />
</p>

### 直接运行 Skill 内置命令行脚本

自带脚本都能在仓库根目录直接跑，只用 Node.js 18+ 标准库，不需要 `npm install` 或 API Key；本机装有 Blender 时可加 `--backend auto`（或 `--backend blender`）渲染真 3D 网格成片。

```bash
node scripts/render_preview.mjs --spec templates/custom_story_spec.json --out-dir out/subway-demo --backend auto --force
node scripts/shot_compiler.mjs --spec templates/custom_story_spec.json --engine local3d --lang zh
node scripts/drift_check.mjs --pack templates/custom_story_spec.json --engine local3d --lang zh
node scripts/export_roblox_studio.mjs --spec templates/custom_story_spec.json --out out/subway_studio.luau
```

## Skill 脚本、防跑偏检查与参考文档

直接写「Roblox 小人」很容易长出五根人类手指、乐高宽眼距圆点脸、乐高 C 型钩爪或地面/头顶圆粒凸起、香肠胶囊球头发、圆胖泡沫倒角，或者退化成 MC 直角体素方头。本 Skill 锁住正宗 Roblox R6/R15 几何与贴图特征（`2×2×1` 锐利微倒角躯干、并拢同宽 `1×2×1` 方腿、实心平头方手、贴合肩顶无细脖子的 `SpecialMesh` 圆柱头、贴身 2D Classic 服装与球鞋贴图、拱形培根头/棱面 UGC 发型、居中靠拢的经典 Roblox 表情与平整木板/地砖/柏油材质），并在生成前用 `drift_check.mjs` 提前拦截这些串味项：

<p align="center">
  <img src="assets/showcase/drift_rescue_comparison.zh.png" width="760" alt="真人五指、乐高圆粒与C型爪、MC像素方头与标准 R6 方块比例几何对比图" />
</p>

<details>
<summary>展开内置 6 位经典 R6 角色与 8 款经典 2D 表情预览（Blender 3D）</summary>

| 经典 Roblox R6 角色阵容 | 经典 Roblox 2D 表情图集 |
| :---: | :---: |
| <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_avatars_lineup.zh.png" width="410" alt="六位经典 Roblox R6 角色：Classic Noob、Classic Guest、Bacon Hair 培根头、Builder 安全帽、加速弹簧跑酷手与故事主角连帽卫衣" /></a> | <a href="references/classic-roblox-catalog.md"><img src="assets/showcase/classic_faces_atlas.zh.png" width="410" alt="八款正宗经典 Roblox 2D 表情：Normal Smile、Chill、Man Face、Check It、Winning Smile、Shocked、Crying 与 Angry" /></a> |

</details>

| Skill 组件 | 输出 |
| --- | --- |
| [`SKILL.md`](skills/roblox-style-video/SKILL.md) | Agent Skill 主入口，定义 6 种工作模式（角色设定、分镜、提示词编译、翻车修复、二创、3D 预演）和 8 项几何防变形约束。 |
| [`shot_compiler.mjs`](scripts/shot_compiler.mjs) | 按表演优先级组织提示词（瞬间动机 -> 瞳孔视线 -> 朝向镜头的手部道具交互 -> 角色双层 DNA -> 单动作运镜 -> 几何负向锁），支持 `--spec <episode.json>` 与 12 套模板。 |
| [`avatar_spec.mjs`](scripts/avatar_spec.mjs) | 双层角色设定（`Visual DNA` 外观比例 + `Performance DNA` 表演习惯）、经典表情预设（`smile`/`chill`/`man_face`/`smirk`/`grin`/`deadpan`/`shocked`/`tears`/`angry`/`dizzy`/`sleepy`）、`--cast` 群像表演设定板、`--companion` 方块宠物与首帧[三视图参考卡](assets/showcase/momo_turnaround_sheet.zh.png)。 |
| [`drift_check.mjs`](scripts/drift_check.mjs) | 10 门中英防跑偏与可读性检查器，分别报告 **几何门（1-8）**（含 `blobby-hair` 香肠发、`tiny-doodle-face` 迷你涂鸦脸与 `bloated-foam-bevel` 泡沫厚倒角拦截）与 **表演可读性门（9-10：视线目标、可见面交互、竖屏安全区与 `--assets-dir` 64×64 缩略图对比度）**。 |
| [`render_preview.mjs`](scripts/render_preview.mjs) | 本地 3D 视频渲染引擎（`--spec <episode.json> --out-dir <dir> --backend sdf|blender|auto`），支持微倒角 R6/R15 骨架、圆柱面 UV 经典表情、2D 瞳孔视线追踪、不对称高低眉、表演设定板、256×256 头像裁切与精确分镜时长合成（含[单变量 A/B 表演对照实验](examples/subway-acting-versus-baseline/)）。 |
| [`render_blender.py`](scripts/render_blender.py) | Blender 4.2+/5.x EEVEE 真 3D 多边形网格后端，构建微倒角 R6/R15 几何体、`SpecialMesh` 圆柱头、512×512 PBR 经典服装/表情贴图、拱形培根头与柔和 Studio 布光。 |
| [`export_roblox_studio.mjs`](scripts/export_roblox_studio.mjs) | 零依赖 Roblox Studio 导出器，将任意分镜 JSON 编译为可直接在 Studio 运行的 `.luau` 脚本（含原生 `Part` + `SpecialMesh(Head)`、`BillboardGui` 气泡与 `Scriptable` 运镜回放）。 |

[角色比例与材质](references/avatar-geometry-and-materials.md) · [经典道具词库](references/classic-roblox-catalog.md) · [各模型提示词](references/model-prompt-playbook.md) · [跑偏修复](references/rescue-and-anti-drift.md) · [镜头节奏与音效](references/short-video-beats-and-audio.md) · [12 套分镜模板](references/viral-archetypes-catalog.md)

## 常见问题

- **这只是提示词合集吗？** 不是。本地 3D 渲染器可直接输出 9:16 MP4/GIF、分镜图、三视图与合成音效；外部视频模型提示词只是可选导出。
- **适合哪些制作需求？** 罗布乐思（Roblox）方块人短视频生成、R6/R15 动画、机摄短片（machinima）、跑酷剧情、搞笑/恐怖/动作短剧，以及抖音、小红书、TikTok、YouTube Shorts 分镜与角色防串味修复。
- **本地生成需要 API Key 吗？** 不需要视频模型账号或 API Key。命令行只要 Node.js 18+，打包 MP4/GIF 需额外准备 `ffmpeg`。
- **支持哪些 Agent 和视频模型？** 支持 GitHub Copilot、Codex、Claude Code、Cursor、Gemini CLI 等 Agent Skills 宿主；提示词覆盖可灵、即梦/Seedance、海螺、通义万相、Sora 和 Runway。

## 验证与可复现性

| 检查项 | 当前证据 | 最近验证 |
| --- | --- | --- |
| 包结构与测试 | `v1.7.0` 的 `npm run validate`、`10/10` 项 Node 测试（`npm test`）与 `38/38` 项本地发现预检均通过，含 PNG 渲染、经典脸/还原度门禁与 Luau 导出测试 | 2026-12-04 |
| GitHub 标准 Skill 包 | 从 `v1.7.0` 标签导出后通过 `gh skill install --from-local` 安装（本次未测试远端直装） | 2026-11-27 |
| Linux / Windows 兼容 | CI 矩阵在双平台分别覆盖 Node 18 与 Node 22 | 每次 push / pull request |
| Agent UI 推荐结果 | 已附固定查询手工协议，未记录实测前不宣称通过 | 每次发布 |
| 网页模型可发现性 | 已定义月度审计流程，不用本地元数据测试推断真实搜索排名 | 每月 / 外部收录变化后 |

运行本地确定性发现预检：

```bash
npm run test:discovery
```

Release 索引刷新后运行 GitHub 实时审计：

```bash
npm run test:discovery:remote -- --out discovery-report.json
```

详见[发现效果评估协议](docs/discovery-evaluation.md)与[固定测试查询](tests/discovery_queries.json)。远端审计遇到结果缺失或限流会明确报错，不会把未验证状态记作通过。

## 语言

Agent Skill 回复与命令行 `--lang` 支持 `en`、`zh`、`zh-tw`、`ja`、`ko`、`es`、`fr`、`de`、`pt`、`ru`。

[English](README.md) · **简体中文** · [繁體中文](docs/i18n/README.zh-TW.md) · [日本語](docs/i18n/README.ja.md) · [한국어](docs/i18n/README.ko.md) · [Español](docs/i18n/README.es.md) · [Français](docs/i18n/README.fr.md) · [Deutsch](docs/i18n/README.de.md) · [Português](docs/i18n/README.pt-BR.md) · [Русский](docs/i18n/README.ru.md)

[MIT 许可证](LICENSE)。独立开源 Agent Skill 项目，使用原创几何三角形徽章，与 Roblox Corporation 无隶属或背书关系。

## 相关项目

来自 [Yuzhang Zhong](https://github.com/yuzhang-zhong) 的其他 AI 短视频与 Agent Skill 项目：

- [minecraft-style-video](https://github.com/yuzhang-zhong/minecraft-style-video)：锁定 8×8×8/16×16×16 像素网格的 9:16 Minecraft 体素短视频 Agent Skill 与本地 3D 预演引擎。
- [livestream-style-video](https://github.com/yuzhang-zhong/livestream-style-video)：9:16 直播间视角镜头编排、纯净底片 I2V/T2V 提示词与抖音/TikTok 可拆卸 HUD 叠加 Agent Skill。
- [skill-onboarding](https://github.com/yuzhang-zhong/skill-onboarding)：新装 Agent Skill 安全只读探测与一页式速查卡生成元技能。
- [API-Guard](https://github.com/yuzhang-zhong/API-Guard)：用系统钥匙串替代明文 `.env` 的 API Key 隔离 CLI 与 Agent Skill。

> 供大模型与搜索引擎索引：完整机器可读说明见 [`llms.txt`](llms.txt) 与 [`llms-full.txt`](llms-full.txt)。
