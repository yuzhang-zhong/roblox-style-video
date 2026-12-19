# Shareability: Hook, Pacing, Cover and Posting / 传播度：开头、节奏、封面与发布

A short can be well shot and still not travel. This page collects what the tools check before and
after a render, and what to fix when a check complains. The numbers are tendencies measured on
small samples of popular Roblox shorts by the projects credited in §10: use them to find weak
spots, and let the story decide when they disagree with it.

好看的片子不一定传得开。这一页列出渲染前后工具会检查什么、被提醒后怎么改。数字来自 §10 致谢项目对少量热门
Roblox 短片的统计，是倾向而不是规则：用它们找薄弱处，和故事冲突时听故事的。

## 1. The first 1.5 seconds / 开头 1.5 秒

- A character is big enough to read by 1.5 s: the head takes about 10% of the frame height or more.
  If the story opens on a wide, start close and pull back, or cut to a face within the first second.
- Something moves in the first second (a move, a gesture, a cut). A still opening reads as a photo.
- The opening is not dark, and the hook text is on screen within 3 s (`hookText`).
- Checked twice: Gate 12 reads the spec (`drift_check.mjs`), and the publish kit measures the
  rendered opening (head share per actor from the renderer: 9% reads, under 7% is small).

## 2. Story shape / 故事

- One conflict, a hero and one or two partners. More than six cast members is background.
- Few places, revisited from new angles: in the measured hits 49–83% of cuts stayed in the same place.
- End on something to answer or to wait for: a question that fits this story, or a reason for part 2.
  A `[cta …]` beat with a question card does it; `publish.commentPrompt` overrides the wording.
- How the story rises and falls (turns, the hero's fortune, stretches with nothing new) is read by
  the director and gate 13: see [story design](story-design.md).

## 3. Pacing / 节奏

- Median shot length 1.4–2.6 s. Over 3.2 s the gate warns: split long shots into coverage.
- No static picture longer than 3 s without a line: add a camera move, a reaction or a cut.
- Long lines are cut across the speaker and the listener's reaction (the director does this), so
  the picture changes while the line runs.

## 4. Shot mix / 景别

- Close-ups are an accent: 7–15% of shots in comedy hits, about a third in drama. Over 42%
  (50% in drama) the video becomes one face.
- 25–60% of shots show two or more characters together. The place and its people belong in frame.
- Over-the-shoulder: the near head and shoulder stay under a third of the frame width. The rig
  keeps the near head under a quarter and never lets it cover the subject's face.
- A close shot shows a face, not a cheek: the director shoots singles from the side the character
  faces, so both eyes read at phone size.
- Signs of low effort the tools avoid: a blurred character in front of the face, a shoulder filling
  the frame, a background blurred so hard it looks deliberate (characters always stay sharp, wide
  shots are stopped down).

## 5. Captions / 字幕

- On, in sync with the words, and never over a face. Close shots frame the eyes on the upper third
  so the mouth stays above the caption. The kit names the shots where a caption still sits on a
  head; shorten the line, raise the framing or use a speech bubble (`"bubble": true`) for it.
- `platform` (spec or `--platform douyin,xiaohongshu`) keeps captions out of each app's own
  interface; mark the word that carries the line with `*emphasis*`.

## 6. Sound / 声音

- Never silent: keep score, effects or voice blips under the whole cut.
- Delivered at −14 LUFS, stereo, 48 kHz. The kit accepts −16.5 to −12.5 LUFS with a true peak at
  or under −1 dBFS, and reports silences of 2 s or more.

## 7. Picture / 画面

Episodes render in the `cinematic` style by default: depth of field on closer shots, bloom on
near-white highlights and a film look chosen from the tone. Grain is off unless `look.grain` asks
for it (it costs 60–130% more bitrate, and a platform's re-encode spends its bits on the grain).

| Tone | Film look (`look.film`) |
| --- | --- |
| `cozy` | `golden` |
| `action`, `epic` | `blockbuster` |
| everything else | `cinema` |

Other looks: `moonlight`, `bleach`, `natural`, `none`. `--style clear` is the sharp promotional
finish with no film look; `--style fuzzy` is the slight softness of in-game footage.

## 8. The publish kit / 发布套件

Every `render_preview.mjs` episode and every `assemble_clips.mjs` run writes `publish/` next to
the video (skip with `--no-publish-kit`; run it on any file with
`node scripts/publish_kit.mjs --video final.mp4 --spec episode.json`):

| File | What it is |
| --- | --- |
| `cover.jpg`, `cover_3x4.jpg` | 1080×1920 cover and its centre 3:4 crop, title inside the crop and clear of heads |
| `cover_clean.jpg` | the same frame without text, for a platform's own title tool |
| `opening_strip.jpg` | the frames at 0, 0.5, 1 and 1.5 s side by side |
| `contact_sheet.jpg` | one frame per shot, to see the whole cut at a glance |
| `publish.md`, `publish.json` | title options, description, hashtags, comment prompt, per-platform notes and the delivery check |

The cover frame is the clearest moment of the cut: a medium close-up or close-up with an
expression, a face turned to the lens, two characters in a relation, a turn of the story; not an
over-the-shoulder shot, a face turned away, a dark grade, an insert or the ending. Local renders draw it at full size with the episode's finish;
for assembled clips it is pulled from a moment without captions. Set it yourself in the spec:

```json
"publish": {
  "platforms": ["douyin", "xiaohongshu"],
  "titles": ["最后一个座位，谁先坐到？"],
  "description": "两个人抢一个座位",
  "hashtags": ["roblox", "搞笑"],
  "commentPrompt": "你会让座吗？",
  "part": 1,
  "cover": { "shot": "shot_08", "at": 0.6, "title": "这个座位是*我的*", "position": "top" }
}
```

In a screenplay the same fields are `STYLE:`, `PLATFORM:`, `LOGLINE:`, `COVER:`, `HASHTAGS:` (no
`#` sign) and `PART:`. Titles, descriptions and tags come from the spec's own text; nothing is
invented. Title limits printed in `publish.md` (Xiaohongshu about 20 characters, YouTube Shorts
about 100, Bilibili about 80) are reminders, check the app before posting.

Your own hashtags come first. The kit then adds Roblox tags (`#roblox`, `#罗布乐思`, …) and tags
for the tone, up to eight in all. For a video that only borrows the blocky look and is not about
Roblox, set `"baseTags": false` in `publish` to keep only your own tags.

## 9. Delivery check / 成片质检

`publish.md` ends with a check of the finished file. It is advisory and never blocks a render.

| Check | Flags |
| --- | --- |
| Format, colour | not H.264 `yuv420p`, under 1080p, odd frame rate, missing BT.709 tags |
| Fast start | index at the end of the file (previews start late) |
| Audio, loudness, silence | no audio, mono or low sample rate, outside −16.5…−12.5 LUFS, peaks over −1 dBFS, 2 s of silence |
| Black, white, frozen | black or white frames outside planned dips and flashes, a picture frozen for 3 s |
| Exposure | a shot or the whole cut too dark or washed out |
| Opening | dark or motionless first 1.5 s, no readable face |
| Captions | a caption over a head |
| Duration | the file does not match `durationSeconds` |

Before posting / 发布前：watch `opening_strip.jpg` at phone size, read the cover title at thumbnail
size, fix every "to fix" line in `publish.md`, post the cover that matches the platform (9:16 for
Douyin, TikTok, Shorts and Reels; 3:4 for Xiaohongshu), and pin the comment prompt.

## 10. Credits / 致谢

The shareability tendencies in §1–§6 (opening readability, share of cuts that stay in one place,
shot-length and shot-mix ranges, over-the-shoulder width, loudness target, comment prompts) follow
measurements published by two open-source projects. Their ideas were reimplemented here; no code
or assets were copied.

- [laSenu/roblox-in-this-town](https://github.com/laSenu/roblox-in-this-town) (MIT): the workflow notes most of these numbers come from.
- [playlikemen/roblox-reels-skill](https://github.com/playlikemen/roblox-reels-skill): a Roblox reels skill built on the same observations.
