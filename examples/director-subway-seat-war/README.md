# Director · The Last Subway Seat / 地铁最后一个座位

80-second (`9:16`, 33 shots, 2 scenes) comedy directed from the plain-text screenplay in [`script.txt`](script.txt) (the same story as [`templates/screenplay_template.txt`](../../templates/screenplay_template.txt)).

80 秒、33 个镜头、2 场戏的竖屏喜剧，由 [`script.txt`](script.txt) 纯文本剧本自动导演生成：镜头覆盖、景别与运镜、走位、防跳切、冷开场钩子、按目标时长分配节奏、转场、配乐与音效都由 `director.mjs` 决定。

<p align="center">
  <img src="assets/storyboard_sheet.en.png" width="760" alt="The Last Subway Seat storyboard: cold open, establishing wide, insert, standoff, seat steal and time skip" />
</p>

## What it shows / 演示内容

- Coverage per beat: establishing wide per scene, two-shot → singles on the 180° line, over-the-shoulder, L-cut listener reactions, an insert of the empty seat, gag + witness reaction, realization push-in, low-angle standoff, reveal, time-skip title card.
- A cold-open teaser (the faceplant) before the story starts, then a dip-to-white flashback.
- Pacing fitted to the 80 s target without compressing any line below reading speed (gate 11 passes: hook ≤ 3 s, establishing shots, no jump cuts, shot-size variety, camera movement, reading time, smooth motion).
- Characters and camera animate on every delivered frame on every quality profile.

## Files / 文件

- [`script.txt`](script.txt): the screenplay
- [`episode.json`](episode.json): directed episode spec
- [`shotlist.md`](shotlist.md): the director's shot list (camera, duration, transition, dialogue and the reason for every shot, plus a render-time estimate)
- [`assets/`](assets/): storyboard sheets ([EN](assets/storyboard_sheet.en.png) / [中文](assets/storyboard_sheet.zh.png)), an 8-second GIF teaser and a 360p preview of the whole draft render ([`the_last_subway_seat.mp4`](assets/the_last_subway_seat.mp4))

## Reproduce / 复现

```bash
node scripts/director.mjs --script examples/director-subway-seat-war/script.txt --target 80 --out examples/director-subway-seat-war/episode.json --notes examples/director-subway-seat-war/shotlist.md
node scripts/drift_check.mjs --pack examples/director-subway-seat-war/episode.json
node scripts/render_preview.mjs --spec examples/director-subway-seat-war/episode.json --out-dir out/subway --quality draft
node scripts/render_preview.mjs --spec examples/director-subway-seat-war/episode.json --out-dir out/subway-final --quality high
```
