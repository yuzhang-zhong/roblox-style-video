# Story Design: Rise, Fall and Attention / 故事设计：起伏与注意力

A viewer stays while something keeps changing: what they want to find out, how things stand for
the hero, how tight the moment is. This page is about designing those changes before writing
lines, and about reading the story-arc notes the director prints. It is not a template. The same
questions fit a quarrel, a chase and a quiet joke, and a story may be right to break any of them.

观众留下来，是因为一直有东西在变：他想知道的事、主角的处境、这一刻有多紧。这一页讲动笔前怎么设计这些变化，
以及怎么读导演脚本给出的“故事起伏”提示。它不是模板：吵架、追逐、冷笑话都可以用同一组问题去看，故事有理由时也可以不照做。

## 1. Three lines to draw before writing / 动笔前先画三条线

| Line | The question it answers | What moves it |
| --- | --- | --- |
| **Tension** 张力 | How tight is this moment? | a conflict, a threat, a strong feeling, an action |
| **Fortune** 处境 | Is the hero winning or losing? | getting or losing the thing they want, a plan working or failing |
| **News** 新东西 | What did the viewer just get that they did not have? | a turn, a new person or place, a detail, a question, a change of feeling |

Sketch all three across the running time before writing dialogue. A story is flat when all three
are flat. A calm story still holds when fortune and news keep moving: tension does not have to be
loud. / 三条线都平，故事就平。安静的故事只要处境和新东西一直在变，照样留得住人：张力不等于吵。

## 2. The opening / 开头

- **Open a question in the first three seconds**: a question, a threat, a goal or a moment from
  later. A statement of the situation ("tea time today") leaves nothing to wait for.
- **Bring the first trouble early**: inside about ten seconds, or the first fifth of a longer
  film. Until something goes wrong the viewer is watching a situation, not a story.
- **When the opening's promise is paid, open the next question at once.** A cold open shows the
  biggest moment first. When the story reaches that moment the viewer has their answer; what
  keeps them is a second question raised in the same breath (who is at the door, what happens to
  the loser, whether the winner gets to keep it).
- **Something moves in the first second.** On a feed the first frames are seen before any line
  is read. The director measures the first second from the poses the renderer will draw: how
  far the farthest-moving performer travels, how far a joint swings, whether the camera does
  more than hold or drift, whether there is a cut. If none of these happens the opening looks
  like a still picture. Open in the middle of this story's own action, at its peak (the fall,
  the grab, the arrival), and let the set-up come after it.

开头三秒里要有一个悬着的问题；第一个麻烦尽早出现；开头预告的那一幕兑现之后，马上抛出第二个问题；第一秒里要有东西在动（从这个故事自己的动作中段开场）。

## 3. Turns / 转折

A turn is a moment where the viewer expects one thing and gets another. The expectation comes
first: a turn without a setup is only an event.

- **Kinds**: a realization (somebody sees what they missed), a reveal (the viewer sees it), a gag
  (the plan fails in the body), a fortune flip (the winner becomes the loser), a button (one last
  small turn at the end).
- **Land it on a face.** A turn is finished by whoever takes it in. Hold for a reaction before
  moving on, and do not cut to a new scene on the turn itself.
- **Let the hero's fortune change side.** A hero who only wins or only loses has no story. Give
  them what they want and take it away, or let them lose and find another way. Two characters
  whose fortunes cross (one's gain is the other's loss) is the reversal a viewer reads fastest.
- **Give turns room.** A turn and its topper play as a pair; a third inside four seconds is lost.
- **How many**: under about 1.5 a minute the story runs in a straight line, and the viewer can
  guess the end from the start.

转折是“以为会这样，结果不是”。先有预期，才有转折；转折落在接住它的那张脸上；让主角的处境翻过去再翻回来；转折之间留出消化的时间。

## 4. Rise and fall / 起伏

- **Quiet before loud.** A peak is measured against the moment before it. Put a still beat, a
  silence or a small detail in front of the strongest moments.
- **No long plateau, no long sag.** Tension held high for more than about 14 seconds stops
  feeling high; held low for more than about 9 it reads as waiting.
- **The strongest moment belongs late**: in the second half, best in the last third. When the
  biggest physical moment has to come early (a cold open that is paid at 40%), give the second
  half a bigger moment of another kind: a harder choice, a worse loss, a fact that changes how
  the first half reads.
- **A scene ends tighter than it began**, on something still open.

强的时刻靠前一刻的安静衬出来；不要一直紧着，也不要一直松着；最强的一刻放在后半段；每场戏结束时比开始时更紧。

## 5. Attention / 注意力

Attention drops when nothing new arrives. Count what each shot gives the viewer:

| Weight | Counts as new |
| --- | --- |
| Strong | a turn, a fortune flip, somebody arriving, a new place, a jump in time, an action, an outburst (a calm character blows up), a look ahead |
| Light | a detail (insert), a question, a change of feeling, a character speaking for the first time, a question to the viewer |

- Something new at least every **6 seconds**, something strong at least every **14**.
- **A scene change is an easy place to leave.** End the scene on the thing that makes the next
  one necessary: a turn, a question or an arrival in its last seconds.
- **Leave soon after the last turn**: within about 8 seconds (or 15% of the film). Once it has
  landed there is little reason left to stay; a question to the viewer is enough of a coda.

每六秒左右给一点新东西，每十四秒左右给一次大的变化；换场是观众最容易划走的地方，让上一场停在“下一场非看不可”的点上；最后一个转折落地后尽快收尾。

## 6. Reading the story-arc notes / 怎么读“故事起伏”提示

`director.mjs` ends `shotlist.md` with a **Story arc and attention** section, writes
`story_arc.svg` next to it (`--arc <file>` to move it, `--no-arc` to skip it) and prints one
`NOTE:` line for each place worth a second look. `drift_check.mjs --pack episode.json` repeats
them as **Gate 13 (advisory)**, and `node scripts/story_arc.mjs --spec episode.json --svg arc.svg
--lang en` reads any directed spec. The notes never block a render and never change the spec:
fix the script and direct again. / 提示只供参考，不拦渲染、不改分镜；要改就改剧本，再导一遍。

| Note | What it saw | What to try in the script |
| --- | --- | --- |
| Opening question | no question and no cold open in the first 3 s | `HOOK: cold_open`, or a `HOOKTEXT:` that asks something |
| Opening motion | in the first second nobody travels 0.35 body heights or swings a joint 0.6 rad, the camera holds or drifts, and there is no cut | start on an `[action …]`, an `[enter …]` or a `[gag …]`; or make the cold open a moment with movement in it |
| After the promise | the cold open's moment is paid in the first half and nothing new opens for 12 s | an `[enter …]`, a question or a `[realize …]` right after the payoff |
| First trouble | no turn, action or outburst before 10 s (or 18% of the film) | cut setup lines, or start on the problem |
| Attention gaps | 6 s with nothing new, or 14 s with nothing strong | an `[insert …]`, a `[reaction …]` that changes a face, an arrival; or cut the stretch |
| Turns | fewer than 1.5 a minute | a `[realize …]`, `[reveal …]` or `[gag …]` where the expected thing does not happen |
| Room around turns | a third turn inside 4 s, or a cut to a new scene on the turn | a `[reaction …]` after it; move one turn later |
| Hero's fortune | the hero never changes side | a line or a reaction where the hero wins before losing, or the reverse |
| Rise and fall | tension inside a 0.25 band, or fewer than two swings | a quiet beat (an insert, a deadpan reaction) before the peak |
| Strongest moment | the peak is in the first half and the second half stays 0.1 under it | move the peak later, or give the last scene a stronger beat |
| Breathing room, Sag | 14 s held high, 9 s held low | a still beat between hits; a small problem inside the lull |
| Scene endings | nothing open in a scene's last 6 s | end the scene on a turn, a question or an `[enter …]` |
| Tail | more than 8 s (or 15%) after the last turn | trim the ending, or keep a `[button …]` for last |

In the chart, red is tension, the blue dashed line is the hero's fortune (up is good) and the
green dotted line the second lead's. Numbered circles are turns (a blue ring is a fortune flip),
orange bands are stretches with nothing new, dashed verticals are scene changes.

## 7. Cases / 例子

| Story | Turns | Fortune flips | Strongest moment | Notes |
| --- | --- | --- | --- | --- |
| [The Last Subway Seat](../examples/director-subway-seat-war/), 80 s, two scenes | 6 | 3 | 41% | Strongest moment |
| [The Last Cake](../examples/director-last-cake/), 45 s | 3 | 1 | 31% | Opening motion, After the promise, Strongest moment |
| A café chat, first draft, 36 s | 0 | 0 | 98% | Opening question, Opening motion, Attention gaps, Turns, Hero's fortune, Rise and fall, Sag |
| The same café and cast, rewritten, 43 s | 4 | 3 | 40% | Opening motion, First trouble |

The subway film opens on Mo's fall (his body swings 49° in the first second). The cake film
opens on a stare: a joint moves 7° and the camera pushes in slowly, so it gets the note.

- **Subway**: the face-plant at 32 s is the moment the cold open promised and the peak of the
  film (0.96). Scene 2 turns Mo's fortune twice more but tops out at 0.84, so the ending plays a
  little under the middle. A worse loss for Mo in the last beats would lift it.
- **Cake**: the stare-down the cold open promised arrives at 12.5 s, 28% in. From there the
  story plays out what the viewer expects (Mo grabs the cake, Noob sulks), and the next thing
  that opens a question, Bacon arriving, comes 15 s later. Bring Bacon in sooner, or let Noob's
  loss raise a question of its own.
- **Café**: same place, same two friends, no chase and no slapstick.

```text
# first draft: a statement for a hook, ten calm lines
HOOKTEXT: 今天的下午茶 / Tea time today
mo: 今天天气真不错。 / Nice weather today. (calm)
noob: 是啊，很舒服。 / Yes, very pleasant. (calm)
mo: 这家店的蛋糕很好吃。 / The cake here is good. (calm)
# ... seven more lines like these

# rewritten: a question, a problem, a hero who wins, loses, wins and loses
HOOKTEXT: 这顿下午茶，谁买单？ / Who is paying for this tea?
mo: 今天我请客，随便点！ / My treat today, order anything! (proud)
noob: 真的？那我要最贵的蛋糕。 / Really? Then the most expensive cake. (excited)
mo: 点吧点吧。 / Go ahead. (smug)
[realize mo shocked]
mo: 等等……我钱包呢？ / Wait... where is my wallet? (panic)
[reaction noob deadpan]
noob: 又是这一招。 / This trick again. (deadpan)
mo: 这次是真的丢了！ / It is really gone this time! (panic)
noob: 没事，这顿我来。 / It's fine, this one is on me. (calm)
mo: 你真是我最好的朋友！ / You are my best friend! (happy)
noob: 用你上个月欠我的钱。 / With the money you owe me from last month. (smug)
[button mo tears]
```

What changed is not the volume. The opening asks something, a problem arrives, and Mo's fortune
changes side three times. One note is left, and it is fair: the wallet goes missing at 13 s,
after three lines of setup. Cut one, or open on the empty pocket.

## 8. Limits / 局限

- Everything is estimated from beat labels, the emotion written after a line, faces and poses.
  The meaning of a line is not read: a crushing line marked `(calm)` counts as calm. Write the
  emotion you mean.
- The thresholds (`ARC_LIMITS` in `scripts/story_arc.mjs`) are first values chosen by reading
  directed stories. They are not calibrated against retention data.
- Tone decides. A cozy or deadpan piece may sit low and level on purpose, and a 15-second gag
  needs one turn, not three (the shape checks are skipped under 25 s).
- Only specs made by the director can be read; a hand-written spec without `beat` fields
  reports N/A.
- The hero is the first cast member unless somebody else has 1.5 times the screen weight.
- Opening motion counts performers and the camera. A prop that moves on its own in the first
  second is not measured, and a stare can be the right opening: the note says the frame is
  still, not that it is wrong.

这些都是根据节拍、台词后面的情绪词、表情和姿势估出来的，读不懂台词的意思；阈值是初值，没有用留存数据校准；调性说了算。

## 9. Before directing / 动笔前问自己

1. What does the viewer want to find out in the first three seconds? / 开头三秒，观众想知道什么？
2. When does the first thing go wrong? / 第一个麻烦什么时候出现？
3. Where does the hero's fortune change side? / 主角的处境在哪里翻过来？
4. Which is the strongest moment, and is it in the second half? / 最强的一刻是哪一刻，在后半段吗？
5. What is quiet just before it? / 它之前的那一拍安静吗？
6. Why would someone stay through each scene change? / 每次换场，观众凭什么留下？
7. How long after the last turn does it end? / 最后一个转折之后多久收尾？

The director paces the shots (see [cinematography](cinematography-and-editing.md) §4) and the
[shareability](shareability.md) checks cover the opening frames, the cover and delivery; this
page is about what the story gives them to work with.
