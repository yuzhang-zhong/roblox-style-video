# Music and sound / 配乐与音效

Everything in the soundtrack is synthesized at render time from oscillators and noise (`scripts/sound_kit.mjs`): no samples, recordings or third-party licences, so the score and effects are original audio that can be used commercially like the rest of the project (MIT). A licensed track can still be used instead of the score with `audio.music`.

## 1. Choose the score from the story

Pick music the way an editor would: from what the audience should feel in that stretch, and from its pace.

1. **Episode music.** `MUSIC: lofi` in the screenplay header (or `audio.mood` in `episode.json`). Without it the score follows `TONE:`.
2. **Scene music.** A `MUSIC:` (or `MOOD:`) line inside a scene switches the score from that scene on, with a short crossfade: a sad flashback in a comedy, a heist in the middle, the win at the end. In `episode.json` the same thing is `music.mood` on the shot where the switch happens; it carries on until another shot names a mood.
3. **Automatic.** `MUSIC: auto` (or `audio.mood: "auto"`) picks the mood from the title, logline, lines, their emotions and the beats, with the tone as a starting point; a scene whose words clearly point elsewhere (several sad lines in a row, a chase) gets its own mood. The render prints the choice (`Soundtrack: score comedy > sad > triumph`); read it back to the user and name the mood yourself when it should be something else.
4. **Energy and cues** still shape the score inside a mood: `music.energy` (0 to 1) adds drums and parts as it rises; `music.cue` places `hit`, `stop` (music drops out for a deadpan beat), `drop`, `riser`, `swell`, `boom`, `braam`.

A lead melody plays only between spoken lines, so it never competes with a voice.

| Mood | BPM | Feels like / use for | Also answers to |
| --- | --- | --- | --- |
| `comedy` | 118 | bouncy major pop: everyday gags and mix-ups | – |
| `cozy` | 96 | warm, gentle: cafés, home, slice of life | – |
| `drama` | 84 | minor, slow: arguments, serious turns | – |
| `tension` | 76 | minor pulse: waiting, a standoff, a countdown | `suspense` |
| `action` | 136 | driving minor rock: fights, obbies, races | `fight`, `battle` |
| `horror` | 68 | dark, dissonant: DOORS-style scares | `scary` |
| `epic` | 100 | trailer drone, ostinato and taiko: big reveals, intros | `trailer` |
| `upbeat` | 112 | bright plucks and claps, light under a voice: explainers, business and tech stories, vlogs | `happy`, `bright`, `explainer`, `business`, `vlog`, `tutorial`, `corporate` |
| `lofi` | 80 | swung, dusty, relaxed: study, late night, calm talk | `chill`, `relaxed`, `study`, `calm` |
| `chiptune` | 140 | 8-bit square arps: games, levels, scores and power-ups | `game`, `8bit`, `retro`, `arcade`, `pixel` |
| `sneaky` | 104 | staccato pizzicato walk: pranks, heists, sneaking, someone hiding something | `mischief`, `heist`, `sneak`, `prank`, `sus` |
| `sad` | 70 | slow piano arpeggios: loss, failure, missing someone | `emotional`, `melancholy`, `sorrow`, `lonely` |
| `romance` | 88 | music box over soft seventh chords: crushes, cute moments, gifts | `love`, `sweet`, `cute`, `crush` |
| `triumph` | 120 | brass and march snare: winning, a comeback, a launch | `victory`, `win`, `heroic`, `celebrate`, `hero` |
| `funky` | 108 | slap bass and claps: swagger, dance, showing off | `groove`, `dance`, `funk`, `swagger` |
| `mystery` | 72 | celesta over a low pulse: clues, secrets, a puzzle | `spooky`, `detective`, `puzzle` |
| `circus` | 150 | oom-pah tuba: slapstick, chaos, everything going wrong | `silly`, `clown`, `goofy`, `chaos` |
| `dreamy` | 76 | shimmering arpeggios: magic, wishes, flashbacks | `magic`, `fantasy`, `dream`, `wonder`, `flashback` |
| `chase` | 160 | fast driving bass and rolls: being chased, running late | `pursuit`, `run`, `race` |
| `trap` | 140 | half-time 808 and hat rolls: cool, flexing, street | `hiphop`, `flex`, `cool`, `street` |

Quick picks: business and tech explainers → `upbeat` (or `lofi` for a calm story); Roblox game humour → `comedy`, `chiptune`, `circus`; pranks and secrets → `sneaky`; a loss → `sad`; the comeback or launch → `triumph`; trailers → `epic`.

## 2. Sound effects

Put a cue on the beat it sells: `[gag mo faceplant sfx=bonk]`, `[reveal noob sit smirk sfx=tada]`, or `sfx: [{ "cue": "coin", "at": 0.3, "pan": -0.4 }]` on a shot (`at` is seconds into the shot, `pan` -1 left to 1 right). The director already adds impacts for gags, clacks for slams and a win sting for celebrations; add the rest. One or two cues per beat; a silence (`crickets`) or a music `stop` can be funnier than another hit.

| Use | Cues |
| --- | --- |
| movement and cuts | `whoosh` `footstep` `jump` `land` `slip` `teleport` `riser` `swell` |
| hits and slapstick | `impact` `punch` `bonk` `boing` `slide_whistle_up` `slide_whistle_down` `squeak` `honk` `record_scratch` `explosion` `boom` `braam` `sub_drop` |
| game UI | `coin` `levelup` `powerup` `win` `fail` `confirm` `error` `click` `glitch` `zap` `laser` `pop` |
| phones, work and home | `clack` `notification` `phone_ring` `typing` `camera` `cash_register` `door_creak` `door_slam` `knock` `page_turn` `pour` `alarm` `clock` `bell` `tv_static` |
| reactions and punchlines | `laugh` `applause` `crickets` `gulp` `gasp` `aww` `sus` `drumroll` `rimshot` `tada` `dun_dun` `chime` `buzz` `drop` `heartbeat` |
| ambience and magic | `wind` `rain` `thunder` `bubble` `splash` `sparkle` `magic_wand` `siren` `snore` `whistle` `tick` |

Other names: `swoosh`→`whoosh`, `thud`→`impact`, `ding`→`chime`, `wrong`→`buzz`, `success`→`win`, `sad_trombone`→`fail`, `step`→`footstep`, `magic`→`sparkle`, `giggle`→`laugh`, `sub_boom`→`boom`, `reverse`→`swell`, `money`→`coin`, `collect`→`coin`, `1up`→`levelup`, `level_up`→`levelup`, `power_up`→`powerup`, `hop`→`jump`, `bonk_head`→`bonk`, `explode`→`explosion`, `kaboom`→`explosion`, `hit`→`punch`, `slap`→`punch`, `creak`→`door_creak`, `slam`→`door_slam`, `ring`→`phone_ring`, `ping`→`notification`, `message`→`notification`, `keyboard`→`typing`, `photo`→`camera`, `ka_ching`→`cash_register`, `cha_ching`→`cash_register`, `silence`→`crickets`, `awkward`→`crickets`, `clap`→`applause`, `cheer`→`applause`, `swallow`→`gulp`, `nervous`→`gulp`, `horn`→`honk`, `ba_dum_tss`→`rimshot`, `joke`→`rimshot`, `reveal`→`tada`, `dramatic`→`dun_dun`, `storm`→`thunder`, `fail_buzzer`→`error`, `ok`→`confirm`, `button`→`click`, `static`→`tv_static`, `tick_tock`→`clock`, `sleep`→`snore`, `wand`→`magic_wand`, `shimmer`→`magic_wand`.

## 3. Voice-first mix

| Setting (`audio.*`) | Default | What it does |
| --- | --- | --- |
| `musicGapLu` | 8 with recorded voice, 4 with voice blips | How far the music sits under the voice between lines. Bigger = quieter music. |
| `duckDb` | 9 | Extra dip while anyone speaks (half of it under voice blips), 20 ms down, 300 ms back up. |
| `voiceGain` | 1 | Voice level against everything else. |
| `sfxDuck` | 0.65 | Effects level while someone speaks. |
| `scoreVolume` | – | A fixed music level instead of one set against the voice. |
| `musicVolume` | 1 | Level of an `audio.music` file after it has been levelled to the score. |
| `loudness` | -14 | Delivery loudness (LUFS) of the finished mix. |

- Recorded lines (`dialogue[].audio`: TTS such as ElevenLabs, or a voice actor) are levelled together before the mix, so any voice file lands in the same place.
- With voice and the defaults, a recorded voice ends up about 17 LU over the music while speaking and 8 LU over it between lines; voice blips about 8 LU over the music.
- An `audio.music` file goes through the same ducking (it is mixed inside the soundtrack, looped to the length of the video and faded at the end), in `render_preview.mjs` and `assemble_clips.mjs` alike.
- For a narration-led explainer, keep the defaults; for a music-led montage with few lines, try `musicGapLu: 4`; to bring music down further, raise `musicGapLu` rather than `duckDb`.
