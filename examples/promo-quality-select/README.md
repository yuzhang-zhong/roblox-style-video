# Promo · Pick Your Quality / 画质，你来选（可选画质宣传片）

A ~57-second vertical (`9:16`, 1080×1920) promo for the selectable picture quality: the same script and the same shots rendered with `--quality draft | standard | high | ultra` and `--style clear | fuzzy`, cut together. Every frame comes from the local renderer. `compose_promo.mjs` only chooses which render is shown where, and burns in the labels.

约 57 秒的竖屏宣传片，介绍「可选画质」：同一个剧本、同一组镜头，分别用 `--quality draft | standard | high | ultra` 和 `--style clear | fuzzy` 渲染后剪在一起。所有画面都由本地渲染器真实渲染，`compose_promo.mjs` 只负责挑选每个时刻显示哪一版并叠加字幕标签。

<p align="center">
  <img src="assets/pick_your_quality.gif" width="270" alt="Pick Your Quality promo teaser: one wide shot stepping from draft to ultra, then the same detail from all four tiers in a 2x2 grid" />
</p>

## Structure / 结构

| Time | Shot | What changes |
| --- | --- | --- |
| 0–15.4 s | Hook, set-up dialogue | Bacon calls a draft take; Noob worries about looking blurry |
| 15.4–28.9 s | **Quality ladder** (one 13.5 s wide orbit of the studio) | draft → standard → high → ultra every 2.5 s, each wiping in over the last, with a ×2.5 detail magnifier; then the same detail from all four tiers, ×2, in a 2×2 grid |
| 28.9–36.4 s | Dialogue | "You can also pick clear or fuzzy" |
| 36.4–44.4 s | **Clear vs fuzzy** (8 s two-shot orbit) | a divider wipes from the clear finish to the fuzzy finish, with a ×2 magnifier across the divider |
| 44.4–57.4 s | Button, CTA, end card | the flags on screen |

## Files / 文件

- [`script.txt`](script.txt): the screenplay (studio set, props and beats)
- [`episode.json`](episode.json): the directed spec. Shot 5 (quality ladder) and shot 8 (clear vs fuzzy) were lengthened by hand after `director.mjs`, with hard cuts around both. Shot 5 was also reframed by hand from a close-up to a wide orbit: a close-up is mostly large smooth surfaces, so the four qualities look almost the same there, while thin poles, the floor grid and small faces show the difference. `durationSeconds` was updated to the new total: if it is left at the old value, the renderer rescales every shot to it.
- [`shotlist.md`](shotlist.md): the director's shot list (before the hand edits)
- [`compose_promo.mjs`](compose_promo.mjs): the frame-exact compositor (shot windows come from the edit pipeline's own timeline)
- [`assets/`](assets/): an 8-second GIF teaser (the quality ladder at 1.6× speed) and a 360p preview of the finished promo ([`pick_your_quality.mp4`](assets/pick_your_quality.mp4))

## Reproduce / 复现

```bash
E=examples/promo-quality-select
# 1. Main cut (standard, clear), keeping plates; the fuzzy cut reuses them (edit stage only)
node scripts/render_preview.mjs --spec $E/episode.json --out-dir out/promo/main --raw-dir out/promo/plates --keep-tmp --quality standard
node scripts/render_preview.mjs --spec $E/episode.json --out-dir out/promo/fuzzy --raw-dir out/promo/plates --keep-tmp --quality standard --style fuzzy
# 2. The ladder shot on its own (spec with only shot 5, durationSeconds 13.5), once per quality
for q in draft standard high ultra; do
  node scripts/render_preview.mjs --spec out/promo/ladder.json --out-dir out/promo/ladder_$q --quality $q
done
# 3. Cut the promo
node $E/compose_promo.mjs --spec $E/episode.json --main out/promo/main/pick_your_quality.mp4 --fuzzy out/promo/fuzzy/pick_your_quality.mp4 \
  --tiers draft=out/promo/ladder_draft/pick_your_quality.mp4,standard=out/promo/ladder_standard/pick_your_quality.mp4,high=out/promo/ladder_high/pick_your_quality.mp4,ultra=out/promo/ladder_ultra/pick_your_quality.mp4 \
  --out out/promo/pick_your_quality_promo.mp4
```

`out/promo/ladder.json` is `episode.json` with `"shots": [<shot 5>]`, `"durationSeconds": 13.5` and no `hookText`.
