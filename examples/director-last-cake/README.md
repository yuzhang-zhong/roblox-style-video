# Director · The Last Cake / 最后一块蛋糕（自由道具示例）

45-second (`9:16`, 23 shots) comedy built entirely from a plain-text script, with **no preset set, props or outfits**: the café, counter, cakes, stool, neon sign, chalkboard, plant, sunglasses and apron are all `PROP` / `SET` / `PLACE` lines, and the cast colours and worn items are `CAST` extras.

45 秒、23 个镜头的竖屏喜剧。咖啡店场景、柜台、蛋糕、高脚凳、霓虹招牌、黑板、盆栽、墨镜、围裙全部在剧本里用 `PROP` / `SET` / `PLACE` 自由搭建，角色的衣服颜色和穿戴物用 `CAST` 扩展字段设置，没有套用任何预设模板。

<p align="center">
  <img src="assets/storyboard_sheet.en.png" width="760" alt="The Last Cake storyboard: custom café set, cake insert, prop hand-off and three-tier cake reveal" />
</p>

## What it shows / 演示内容

- **Custom set** (`SET cafe`): sky gradient, wood-plank floor in custom colours, striped wall, and set pieces placed with `PLACE … set=cafe`.
- **Set pieces as blocking**: `[action mo run -> counter]` walks Mo to the front of the counter; `seat=true` turns the stool into a sit spot for `[action noob sit -> stool1]`.
- **Props on props**: `PLACE cake counter` puts the cake on the counter top; `[insert counter]` frames the cake on it (the insert is shot without the performers in front of it).
- **Hand-offs**: `[give mo cake]` takes the cake off the counter into Mo's hand with a framed prop shot, Mo keeps carrying it, and `[drop mo]` puts it down. `[give bacon big_cake]` hands Bacon a cake that was never placed.
- **Custom looks**: `shirt=#14b8a6:pants=navy:hair=brown`, `wear=shades@face`, `wear=apron@chest`.

## Story arc / 故事起伏

<p align="center">
  <img src="assets/story_arc.en.svg" width="760" alt="Story arc of The Last Cake: tension curve, Mo's and Noob's fortunes crossing when the three-tier cake arrives, three numbered turns" />
</p>

- Mo wins early and loses late: the three-tier cake at 35 s turns his fortune down while Noob's goes up, and the film ends 3 s after its last turn.
- Three notes. The film opens on a stare: in the first second a joint moves 7° and the camera pushes in slowly, so the opening looks like a still picture. The stare-down the cold open promised arrives at 12.5 s (28%), and the next thing that opens a question, Bacon walking in, comes 15 s later. That stare-down is also the strongest moment (31%): the second half peaks at 0.76 against 0.88.

Mo 先赢后输：35 秒三层大蛋糕出现，Mo 的处境转坏，Noob 转好。三条提示：开头是一场对视，第一秒里几乎没有东西在动，看起来像一张静止的图；开头预告的对峙在 12.5 秒（28%）就兑现了，之后要等 15 秒 Bacon 进门才有新的悬念；最强的一刻也是这场对峙，后半段没有再到这个强度。完整报告见 [`story_arc.md`](story_arc.md)，读法见[故事设计](../../references/story-design.md)。

## Files / 文件

- [`script.txt`](script.txt): the screenplay (props, set, cast looks and beats)
- [`episode.json`](episode.json): directed episode spec (`assets`, `backdrops`, 23 shots with cameras, blocking, acting grammar, transitions, music and SFX)
- [`shotlist.md`](shotlist.md): the director's shot list with the reason for every shot
- [`story_arc.md`](story_arc.md): the story arc report for this episode (notes, a tension bar per shot, the turns), with its chart in [EN](assets/story_arc.en.svg) / [中文](assets/story_arc.zh.svg). A shot list directed today ends with this section.
- [`assets/`](assets/): storyboard sheets ([EN](assets/storyboard_sheet.en.png) / [中文](assets/storyboard_sheet.zh.png)), an 8-second GIF teaser and a 360p preview of the whole draft render ([`the_last_cake.mp4`](assets/the_last_cake.mp4))

## Reproduce / 复现

```bash
node scripts/director.mjs --script examples/director-last-cake/script.txt --out examples/director-last-cake/episode.json --notes examples/director-last-cake/shotlist.md
node scripts/drift_check.mjs --pack examples/director-last-cake/episode.json
node scripts/story_arc.mjs --spec examples/director-last-cake/episode.json --out examples/director-last-cake/story_arc.md --svg examples/director-last-cake/assets/story_arc.zh.svg
node scripts/render_preview.mjs --spec examples/director-last-cake/episode.json --out-dir out/last-cake --quality draft
node scripts/render_preview.mjs --spec examples/director-last-cake/episode.json --out-dir out/last-cake-final --quality standard
```

Syntax reference: [`references/cinematography-and-editing.md` §8](../../references/cinematography-and-editing.md#8-free-form-props-sets-and-looks--自由道具场景与造型).
