/**
 * face_library.mjs - the expanded 2D face decal library (v1.13.0).
 *
 * The classic 12 decals (smile, grin, smirk, chill, man_face, deadpan, sleepy, shocked, tears,
 * angry, slam, dizzy) are drawn in render_preview.mjs. This module adds the expanded set in the
 * same visual language, plus the metadata every other script reads (prompt wording, arousal for
 * the story arc, acting style, emotion words for the director, calm faces for the cover picker).
 *
 * Style rules that keep a decal Roblox and not Lego, anime or emoji-3D:
 * - flat solid ink (near-black) shapes printed on the 1:1 barrel head, no shading, no nose;
 * - eyes sit CLOSE together high on the face (u ~ +-0.18, v ~ +0.4), cheeks stay wide and clean;
 * - mouths are filled crescents, bars, U-curves or simple open D shapes;
 * - colour only for small classic accents: blue tears / sweat, pink blush, red hearts, gold stars.
 * None of these copy an official decal or trademark: they are original faces in the classic style.
 *
 * paintExtraFace(id, ctx) draws one of EXTRA_FACE_IDS with the helpers the base renderer passes in
 * (paint / seg / lid / talkMouth / drawCustomBrows / ellipseSD, gaze, blink and talking state) and
 * returns true when it handled the id.
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hyp2 = (x, y) => Math.sqrt(x * x + y * y);

export const FACE_COLORS = {
  ink: [4, 5, 7],
  white: [255, 255, 255],
  tear: [18, 158, 255],
  tearGlow: [165, 236, 255],
  blush: [244, 130, 146],
  heart: [230, 38, 70],
  heartGlow: [255, 150, 170],
  star: [255, 140, 0],
  money: [22, 163, 74],
  sick: [124, 186, 88],
  vein: [220, 38, 38],
  tongue: [196, 58, 74],
  zzz: [96, 120, 168]
};

/**
 * Metadata for every face decal, classic and expanded. Fields:
 *   nameEn / nameZh   catalog label
 *   en / zh           flat-decal wording for prompts (shot_compiler, avatar_spec --face)
 *   arousal           0..1 energy the face puts on screen (story_arc)
 *   style             acting style when a line carries no emotion word (acting.mjs)
 *   emotions          emotion words the director maps to this face
 *   calm              true when the face is a resting face (publish_kit cover picker)
 *   family            group used by the library atlas and docs
 */
export const FACE_LIBRARY = {
  // ---- classic set (drawn in render_preview.mjs) ----
  smile: { nameEn: "Smile", nameZh: "默认微笑", family: "classic", arousal: 0.25, style: "warm", calm: true, en: "classic Smile decal (two tall close-set black pill eyes, deep narrow U smile)", zh: "经典微笑贴图（两只靠拢的竖条黑眼、深U形笑嘴）" },
  grin: { nameEn: "Winning Grin", nameZh: "露齿大笑", family: "classic", arousal: 0.5, style: "excited", en: "Winning Smile decal (ringed eyes with catchlights, wide white-teeth crescent grin)", zh: "露齿大笑贴图（带高光的圈眼、白牙月牙笑）" },
  smirk: { nameEn: "Check It Smirk", nameZh: "挑眉坏笑", family: "classic", arousal: 0.5, style: "smug", en: "Check It smirk decal (tilted pill eyes, one cocked brow, lifted crescent smirk)", zh: "挑眉坏笑贴图（斜竖条眼、单边挑眉、上扬月牙歪嘴笑）" },
  chill: { nameEn: "Chill", nameZh: "淡定脸", family: "classic", arousal: 0.25, style: "warm", calm: true, en: "Chill decal (half-lidded relaxed eyes, wide calm crescent smile)", zh: "淡定脸贴图（半眯放松眼、宽月牙微笑）" },
  man_face: { nameEn: "Man Face", nameZh: "男人脸", family: "classic", arousal: 0.4, style: "smug", en: "Man Face decal (heavy brows, white almond eyes with pupils, sideways smirk)", zh: "男人脸贴图（粗眉、白色杏仁眼带瞳孔、侧边坏笑）" },
  deadpan: { nameEn: "Stare", nameZh: "面无表情", family: "classic", arousal: 0.35, style: "deadpan", calm: true, en: "Stare decal (tall black pill eyes, flat thick bar mouth)", zh: "面无表情贴图（竖条黑眼、平直粗线嘴）" },
  sleepy: { nameEn: "Sleepy", nameZh: "困倦", family: "classic", arousal: 0.15, style: "sleepy", en: "Sleepy decal (heavy-lidded eyes, small yawn curve)", zh: "困倦脸贴图（耷拉眼皮、小哈欠嘴）" },
  shocked: { nameEn: "Shocked", nameZh: "震惊", family: "classic", arousal: 0.8, style: "shocked", en: "Shocked decal (tall eyes with under-eye lines, raised brows, bell-shaped open mouth)", zh: "震惊脸贴图（眼下有线的竖眼、挑眉、钟形张嘴）" },
  tears: { nameEn: "Crybaby", nameZh: "哭脸", family: "classic", arousal: 0.65, style: "sad", en: "Crybaby decal (worried brows, streaming blue tear bands, heavy frown)", zh: "哭脸贴图（担忧眉、蓝色泪流条纹、下撇嘴）" },
  angry: { nameEn: "Meanie", nameZh: "愤怒", family: "classic", arousal: 0.8, style: "angry", en: "Meanie decal (V scowl brow, round black eyes, gritted mouth with one white fang)", zh: "愤怒脸贴图（V字怒眉、圆黑眼、咬牙露一颗白獠牙）" },
  slam: { nameEn: "Effort", nameZh: "咬牙发力", family: "classic", arousal: 0.8, style: "angry", en: "Meanie decal with gritted teeth (effort)", zh: "咬牙发力的愤怒脸贴图" },
  dizzy: { nameEn: "Dizzy", nameZh: "眩晕", family: "classic", arousal: 0.5, style: "confused", en: "Dizzy decal (big round mismatched black eyes with glints, wobbly mouth)", zh: "眩晕脸贴图（大小不一的圆黑眼带高光、波浪嘴）" },

  // ---- expanded set: joy ----
  happy: { nameEn: "Happy Squint", nameZh: "眯眼笑", family: "joy", arousal: 0.4, style: "warm", emotions: ["cheerful", "glad", "pleased", "grateful", "开心", "高兴"], en: "happy squint decal (two closed upward-arched ink eye lines ^ ^, small filled U smile, faint pink blush ovals)", zh: "眯眼笑贴图（两条向上拱起的闭眼弧线^ ^、小号实心U形笑嘴、淡粉腮红）" },
  laugh: { nameEn: "XD Laugh", nameZh: "XD大笑", family: "joy", arousal: 0.7, style: "laugh", emotions: ["laugh", "laughing", "lol", "hilarious", "大笑", "哈哈"], en: "XD laugh decal (squeezed shut > < chevron eyes, huge open D mouth with a red tongue)", zh: "XD大笑贴图（紧闭的> <箭头眼、大张D形嘴露红舌头）" },
  joy_tears: { nameEn: "Laugh Cry", nameZh: "笑哭", family: "joy", arousal: 0.7, style: "laugh", emotions: ["dying", "crylaugh", "笑哭", "笑死"], en: "laughing-so-hard-I-cry decal (closed arched eyes, two short blue tear bands, wide open grin)", zh: "笑哭贴图（拱形闭眼、两道短蓝泪条、大张笑嘴）" },
  heart_eyes: { nameEn: "Heart Eyes", nameZh: "爱心眼", family: "joy", arousal: 0.65, style: "excited", emotions: ["love", "adore", "crush", "inlove", "loving", "喜欢", "心动"], en: "heart-eyes decal (two solid red heart eyes outlined in black ink, open D smile)", zh: "爱心眼贴图（黑描边的两颗实心红爱心眼、张开的D形笑嘴）" },
  star_eyes: { nameEn: "Starstruck", nameZh: "星星眼", family: "joy", arousal: 0.7, style: "excited", emotions: ["starstruck", "amazed", "wow", "impressed", "awed", "崇拜", "哇"], en: "starstruck decal (two five-point gold star eyes with black outlines, wide open smile)", zh: "星星眼贴图（黑描边的两颗金色五角星眼、大张笑嘴）" },
  wink: { nameEn: "Wink", nameZh: "眨眼", family: "joy", arousal: 0.45, style: "smug", emotions: ["wink", "playful", "cheeky", "眨眼", "俏皮"], en: "wink decal (one tall black pill eye, one closed arched eye, lifted sideways smile)", zh: "眨眼贴图（一只竖条黑眼、一只拱形闭眼、上扬的歪嘴笑）" },
  silly: { nameEn: "Tongue Out", nameZh: "吐舌鬼脸", family: "joy", arousal: 0.55, style: "excited", emotions: ["silly", "goofy", "derp", "tease", "鬼脸", "调皮"], en: "tongue-out decal (one pill eye and one squeezed > eye, U smile with a red tongue sticking out)", zh: "吐舌鬼脸贴图（一只竖条眼一只>眯眼、U形笑嘴伸出红舌头）" },
  cute: { nameEn: "Cat Mouth :3", nameZh: "猫猫嘴", family: "joy", arousal: 0.3, style: "warm", calm: true, emotions: ["cute", "uwu", "owo", "sweet", "卖萌", "可爱"], en: "cat-mouth :3 decal (two small round black eyes with white glints, tiny w-shaped cat mouth, pink blush)", zh: "猫猫嘴:3贴图（两颗带白高光的小圆黑眼、ω形猫猫嘴、粉腮红）" },
  cool: { nameEn: "Shades", nameZh: "墨镜酷脸", family: "joy", arousal: 0.4, style: "smug", calm: true, emotions: ["cool", "swag", "boss", "酷", "帅"], en: "cool shades decal (one flat black printed sunglasses bar with two white glare ticks, small confident smirk)", zh: "墨镜酷脸贴图（一条纯平黑色印刷墨镜带两道白色反光、自信小歪嘴）" },
  kiss: { nameEn: "Smooch", nameZh: "飞吻", family: "joy", arousal: 0.45, style: "warm", emotions: ["kiss", "flirt", "mwah", "飞吻", "亲亲"], en: "smooch decal (one closed arched eye, one pill eye, small 3-shaped pucker mouth and a tiny red heart)", zh: "飞吻贴图（一只拱形闭眼、一只竖条眼、3字嘟嘴与一颗小红心）" },
  money_eyes: { nameEn: "Money Eyes", nameZh: "钱眼", family: "joy", arousal: 0.65, style: "excited", emotions: ["greedy", "rich", "money", "payday", "发财", "有钱"], en: "money-eyes decal (two bold green dollar-sign eyes, wide open grin)", zh: "钱眼贴图（两个加粗绿色美元符号眼、大张笑嘴）" },

  // ---- expanded set: worry and fear ----
  nervous: { nameEn: "Nervous Sweat", nameZh: "紧张冒汗", family: "worry", arousal: 0.6, style: "nervous", emotions: ["nervous", "awkward", "anxious", "uneasy", "紧张", "尴尬"], en: "nervous decal (pill eyes under worried slanted brows, a big blue sweat drop, wobbly zigzag mouth)", zh: "紧张冒汗贴图（八字担忧眉下的竖条眼、一大颗蓝色汗滴、颤抖锯齿嘴）" },
  scared: { nameEn: "Terrified", nameZh: "惊恐", family: "worry", arousal: 0.85, style: "scared", emotions: ["scared", "afraid", "terrified", "fear", "horror", "害怕", "吓"], en: "terrified decal (two big white round eyes with tiny black pinprick pupils, raised worried brows, trembling open mouth)", zh: "惊恐贴图（两只大白圆眼配针尖小黑瞳、上挑担忧眉、发抖张嘴）" },
  surprised: { nameEn: "Little O", nameZh: "小惊讶", family: "worry", arousal: 0.55, style: "shocked", emotions: ["oh", "huh", "curious", "surprised", "惊讶", "咦"], en: "little-o surprise decal (two round black dot eyes under raised brows, small round o mouth)", zh: "小惊讶贴图（挑眉下的两颗圆黑点眼、小圆o嘴）" },
  puppy: { nameEn: "Puppy Eyes", nameZh: "可怜巴巴", family: "worry", arousal: 0.5, style: "sad", emotions: ["pleading", "please", "begging", "puppy", "求求", "可怜"], en: "pleading puppy-eyes decal (big round black eyes with two white glints each, worried brows, tiny wobbly frown)", zh: "可怜巴巴贴图（带两点白高光的大圆黑眼、八字眉、颤抖小撇嘴）" },
  cry_loud: { nameEn: "Wailing", nameZh: "嚎啕大哭", family: "worry", arousal: 0.85, style: "cry", emotions: ["wail", "sob", "bawling", "devastated", "嚎啕", "大哭"], en: "wailing decal (squeezed shut > < eyes, two thick waterfall blue tear streams, wide open wailing mouth)", zh: "嚎啕大哭贴图（紧闭的> <眼、两道粗瀑布蓝泪、大张哭嚎嘴）" },
  blush: { nameEn: "Flustered", nameZh: "害羞脸红", family: "worry", arousal: 0.45, style: "nervous", emotions: ["shy", "embarrassed", "flustered", "blushing", "害羞", "脸红"], en: "flustered decal (pill eyes looking aside, big pink blush ovals with /// hatch marks, small wavy smile)", zh: "害羞脸红贴图（偏视的竖条眼、带///斜线的大片粉腮红、小波浪笑嘴）" },

  // ---- expanded set: attitude ----
  sus: { nameEn: "Sus Side-Eye", nameZh: "怀疑侧目", family: "attitude", arousal: 0.45, style: "deadpan", emotions: ["sus", "suspicious", "doubt", "skeptical", "怀疑", "可疑"], en: "suspicious side-eye decal (flat-lidded half eyes glancing sideways, one lowered brow, crooked flat mouth line)", zh: "怀疑侧目贴图（平眼皮半眯眼斜瞟、单边压低眉、歪斜平嘴线）" },
  evil: { nameEn: "Evil Grin", nameZh: "邪恶坏笑", family: "attitude", arousal: 0.7, style: "smug", emotions: ["evil", "villain", "scheming", "sinister", "devious", "阴险", "坏"], en: "evil grin decal (sharp downward-angled brows over narrow slit eyes, wide black crescent grin with white zigzag teeth)", zh: "邪恶坏笑贴图（下压尖眉与细缝眼、带白色锯齿牙的大月牙坏笑）" },
  pout: { nameEn: "Pout", nameZh: "嘟嘴生气", family: "attitude", arousal: 0.5, style: "angry", emotions: ["pout", "sulky", "grumpy", "hmph", "哼", "生闷气"], en: "pouty decal (pill eyes under angled cross brows, small puckered pout mouth, pink puffed cheeks)", zh: "嘟嘴生气贴图（斜怒眉下的竖条眼、嘟起的小嘴、鼓起的粉脸颊）" },
  rage: { nameEn: "Rage", nameZh: "暴怒", family: "attitude", arousal: 0.95, style: "furious", emotions: ["rage", "furious", "livid", "explode", "暴怒", "炸了"], en: "rage decal (heavy slanted brows, white eyes with tiny pupils, wide shouting mouth with top and bottom teeth bands, red anger-vein mark)", zh: "暴怒贴图（粗斜怒眉、小瞳白眼、上下两排白牙的大吼嘴、红色青筋符号）" },
  determined: { nameEn: "Determined", nameZh: "燃起来了", family: "attitude", arousal: 0.6, style: "proud", emotions: ["determined", "focused", "ready", "fired", "serious", "认真", "拼了"], en: "determined decal (straight low brows, pill eyes with flat top lids, tight confident flat smile)", zh: "燃起来了贴图（平直低压眉、平顶眼皮的竖条眼、抿紧的自信平笑嘴）" },
  disgust: { nameEn: "Disgusted", nameZh: "嫌弃", family: "attitude", arousal: 0.5, style: "deadpan", emotions: ["disgusted", "gross", "ew", "yuck", "嫌弃", "恶心"], en: "disgusted decal (one squinting eye, one half-lidded eye, lowered brow, sideways wavy grimace with a white teeth band)", zh: "嫌弃贴图（一只眯眼一只半眯眼、压低眉、露白牙的歪斜波浪咧嘴）" },
  thinking: { nameEn: "Thinking", nameZh: "思考中", family: "attitude", arousal: 0.3, style: "talk", calm: true, emotions: ["thinking", "pondering", "hmm", "wondering", "思考", "嗯"], en: "thinking decal (pill eyes glancing up to one side, one raised brow, small flat mouth pushed to one corner)", zh: "思考中贴图（向上斜看的竖条眼、单边挑眉、挤到嘴角的小平嘴）" },
  confused: { nameEn: "Confused ?", nameZh: "疑惑问号", family: "attitude", arousal: 0.45, style: "confused", emotions: ["confused", "lost", "puzzled", "what", "疑惑", "懵"], en: "confused decal (one big and one small black eye, tilted brows, squiggle mouth, a small black question mark printed beside the eyes)", zh: "疑惑问号贴图（一大一小的黑眼、歪斜眉、扭曲小嘴、眼旁印一个小黑问号）" },

  // ---- expanded set: knocked out ----
  dead: { nameEn: "KO X Eyes", nameZh: "XX阵亡", family: "ko", arousal: 0.6, style: "confused", emotions: ["ko", "knocked", "defeated", "dead", "oof", "阵亡", "寄了"], en: "knocked-out decal (two black X eyes, flat mouth line with a small red tongue poking out)", zh: "XX阵亡贴图（两个黑色X眼、平嘴线吐出一点红舌头）" },
  sleeping: { nameEn: "Asleep Zzz", nameZh: "睡着了", family: "ko", arousal: 0.1, style: "sleepy", calm: true, emotions: ["asleep", "sleeping", "snooze", "nap", "睡着", "打盹"], en: "asleep decal (two closed downward-curved lid lines, tiny round o mouth, small printed z z marks)", zh: "睡着了贴图（两条向下弯的闭眼线、小圆o嘴、印着小小的z z）" },
  yawn: { nameEn: "Yawn", nameZh: "打哈欠", family: "ko", arousal: 0.2, style: "sleepy", emotions: ["yawn", "drowsy", "哈欠", "犯困"], en: "yawn decal (squeezed closed eye lines with one tiny tear, tall open oval yawning mouth)", zh: "打哈欠贴图（挤紧的闭眼线带一滴小泪、竖长椭圆哈欠大嘴）" },
  sick: { nameEn: "Queasy", nameZh: "反胃想吐", family: "ko", arousal: 0.45, style: "sad", emotions: ["sick", "queasy", "nauseous", "ill", "难受", "想吐"], en: "queasy decal (half-closed droopy eyes, wavy sick mouth, flat green tint printed over the lower face)", zh: "反胃想吐贴图（半闭耷拉眼、波浪难受嘴、下半脸印一层纯平绿色）" }
};

/** Valence of each expanded face for the story arc: good (+) or bad (-) for the character. */
export const FACE_VALENCE = {
  happy: 0.6, laugh: 0.8, joy_tears: 0.7, heart_eyes: 0.8, star_eyes: 0.8, wink: 0.5, silly: 0.5, cute: 0.5, cool: 0.4, kiss: 0.6,
  money_eyes: 0.7, nervous: -0.4, scared: -0.7, surprised: -0.1, puppy: -0.5, cry_loud: -0.85, blush: 0.2, sus: -0.1, evil: 0.4,
  pout: -0.3, rage: -0.3, determined: 0.3, disgust: -0.4, thinking: 0, confused: -0.3, dead: -0.8, sleeping: 0, yawn: -0.1, sick: -0.6
};

/** Expression ids drawn by this module (the expanded set). */
export const EXTRA_FACE_IDS = Object.keys(FACE_LIBRARY).filter((k) => FACE_LIBRARY[k].family !== "classic");
/** Every expression id the renderer can print. */
export const ALL_FACE_IDS = Object.keys(FACE_LIBRARY);

/** Emotion word -> expanded face id (classic words stay with the director's own table). */
export const FACE_EMOTION_WORDS = (() => {
  const out = {};
  for (const id of EXTRA_FACE_IDS) for (const w of FACE_LIBRARY[id].emotions || []) if (!out[w]) out[w] = id;
  return out;
})();

/**
 * Face families for variety: the director rotates through these when the same feeling comes back,
 * so a whole episode is not one grin.
 */
export const FACE_VARIANTS = {
  grin: ["grin", "happy", "laugh", "star_eyes"],
  smile: ["smile", "happy", "cute"],
  shocked: ["shocked", "surprised", "scared"],
  tears: ["tears", "puppy", "cry_loud"],
  angry: ["angry", "pout", "rage"],
  smirk: ["smirk", "wink", "evil"],
  dizzy: ["dizzy", "confused", "dead"],
  sleepy: ["sleepy", "yawn", "sleeping"],
  deadpan: ["deadpan", "sus", "thinking"],
  chill: ["chill", "cool", "happy"]
};

// ---------- drawing helpers (planar head UV, u right, v up) ----------
function shapes(ctx) {
  const { paint, ellipseSD } = ctx;
  const ink = FACE_COLORS.ink;
  const u = ctx.u;
  const v = ctx.v;
  const curve = (cx, cy, w, h, t, col = ink, op = 1) => {
    // Parabolic stroke: peak h above (h > 0) or below (h < 0) the ends, half width w.
    const du = u - cx;
    const k = clamp(du / w, -1, 1);
    paint(Math.max(Math.abs(v - (cy + h * (1 - k * k))) - t, Math.abs(du) - w), col, op);
  };
  const ring = (cx, cy, r, t, col = ink) => paint(Math.abs(hyp2(u - cx, v - cy) - r) - t, col, 1);
  const heart = (cx, cy, s, col) => {
    const hx = (u - cx) / s;
    const hy = (v - cy) / s + 0.15;
    const d = hyp2(hx, hy - Math.sqrt(Math.abs(hx)) * 0.62) - 0.9;
    paint(d * s * 0.62 - 0.012, ink, 1);
    paint(d * s * 0.62 + 0.012, col, 1);
  };
  const star = (cx, cy, r, col) => {
    const d = sdStar5(u - cx, v - cy, r, 0.48);
    paint(d - 0.018, ink, 1);
    paint(d, col, 1);
  };
  const chevron = (cx, cy, w, h, dir, t = 0.022) => {
    // ">" (dir 1) or "<" (dir -1) closed squeeze eye.
    ctx.seg(cx - dir * w, cy + h, cx + dir * w, cy, t);
    ctx.seg(cx + dir * w, cy, cx - dir * w, cy - h, t);
  };
  const xEye = (cx, cy, s, t = 0.024) => {
    ctx.seg(cx - s, cy - s, cx + s, cy + s, t);
    ctx.seg(cx - s, cy + s, cx + s, cy - s, t);
  };
  const pill = (cx, cy, rx, ry, gaze = 1) => paint(ellipseSD(u - (cx + ctx.gx * 0.045 * gaze), v - (cy + ctx.gy * 0.025 * gaze), rx, ry), ink, 1);
  const blushOvals = (op = 0.6, x = 0.47, y = -0.1) => {
    for (const s of [-1, 1]) paint(ellipseSD(u - s * x, v - y, 0.13, 0.07), FACE_COLORS.blush, op);
  };
  const drop = (cx, cy, r, col = FACE_COLORS.tear) => {
    // Teardrop: round bottom, point up.
    const d = Math.min(ellipseSD(u - cx, v - cy, r, r), Math.max(Math.abs(u - cx) - r * (1 - (v - cy) / (r * 2.4)), cy - v, v - (cy + r * 2.4)));
    paint(d, col, 0.98);
    paint(ellipseSD(u - cx + r * 0.35, v - cy - r * 0.2, r * 0.25, r * 0.35), FACE_COLORS.tearGlow, 0.85);
  };
  const tearBand = (cx, top, bottom, w0, w1, wobble = 0.018) => {
    if (v > top || v < bottom) return;
    const s = cx < 0 ? -1 : 1;
    const tx = u - (cx + s * Math.sin(v * 16) * wobble);
    const w = w0 + (w1 - w0) * clamp((top - v) / (top - bottom), 0, 1);
    paint(Math.abs(tx) - w, FACE_COLORS.tear, 0.98);
    paint(Math.abs(tx + s * 0.01) - w * 0.36, FACE_COLORS.tearGlow, 0.88);
  };
  const openD = (cx, top, w, depth, tongue = true) => {
    // Open D mouth hanging from a straight top line, with a tongue in the bottom.
    const du = u - cx;
    const yy = v - top;
    const d = Math.max(ellipseSD(du, yy, w, depth), yy);
    paint(d, ink, 1);
    if (tongue) paint(Math.max(d + 0.03, ellipseSD(du, yy + depth * 0.85, w * 0.52, depth * 0.42)), FACE_COLORS.tongue, 1);
  };
  const uSmile = (cx, cy, w, depth, t) => {
    const k = clamp((u - cx) / w, -1, 1);
    paint(hyp2(u - (cx + k * w), v - (cy - depth * (1 - Math.pow(Math.abs(k), 2.1)))) - t, ink, 1);
  };
  return { curve, ring, heart, star, chevron, xEye, pill, blushOvals, drop, tearBand, openD, uSmile };
}

/**
 * Draw one expanded face. ctx: { u, v, paint, seg, lid, talkMouth, drawCustomBrows, ellipseSD,
 * gx, gy, blink, talking, open, browMode }. Returns false for an id this module does not draw.
 */
export function paintExtraFace(id, ctx) {
  if (!FACE_LIBRARY[id] || FACE_LIBRARY[id].family === "classic") return false;
  const { u, v, paint, seg, lid, talkMouth, drawCustomBrows, ellipseSD, blink, talking, open } = ctx;
  const ink = FACE_COLORS.ink;
  const white = FACE_COLORS.white;
  const S = shapes(ctx);
  const gx = ctx.gx;
  const gy = ctx.gy;

  switch (id) {
    case "happy": {
      S.blushOvals(0.45);
      for (const s of [-1, 1]) S.curve(s * 0.19, 0.38, 0.095, 0.07, 0.024);
      drawCustomBrows(0.19, 0.56);
      if (talking) talkMouth(0, -0.32, 0.22, 0.24, { lift: 0.06 });
      else S.uSmile(0, -0.32, 0.3, 0.17, 0.036);
      return true;
    }
    case "laugh": {
      S.chevron(-0.2, 0.36, 0.085, 0.07, 1);
      S.chevron(0.2, 0.36, 0.085, 0.07, -1);
      drawCustomBrows(0.2, 0.56);
      S.openD(0, -0.2, 0.36, open ? 0.42 : 0.36);
      return true;
    }
    case "joy_tears": {
      for (const s of [-1, 1]) {
        S.curve(s * 0.19, 0.39, 0.1, 0.07, 0.024);
        S.tearBand(s * 0.3, 0.33, 0.02, 0.02, 0.04, 0.01);
      }
      drawCustomBrows(0.19, 0.57);
      S.openD(0, -0.22, 0.33, open ? 0.36 : 0.3);
      paint(Math.max(Math.abs(v + 0.245) - 0.035, Math.abs(u) - 0.3, v + 0.22), white, 1);
      return true;
    }
    case "heart_eyes": {
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.2, 0.4, 0.08);
        else S.heart(s * 0.2 + gx * 0.03, 0.4 + gy * 0.02, 0.13, FACE_COLORS.heart);
      }
      drawCustomBrows(0.2, 0.6);
      if (talking) talkMouth(0, -0.3, 0.26, 0.26, { lift: 0.06 });
      else S.openD(0, -0.28, 0.27, 0.22);
      return true;
    }
    case "star_eyes": {
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.21, 0.4, 0.09);
        else S.star(s * 0.21 + gx * 0.03, 0.4 + gy * 0.02, 0.13, FACE_COLORS.star);
      }
      drawCustomBrows(0.21, 0.6);
      S.openD(0, -0.26, 0.32, open ? 0.34 : 0.28);
      return true;
    }
    case "wink": {
      if (blink) lid(-0.175, 0.42, 0.064);
      else S.pill(-0.175, 0.42, 0.064, 0.128);
      S.curve(0.19, 0.38, 0.085, 0.06, 0.024);
      if (!drawCustomBrows(0.18, 0.58)) seg(0.1, 0.56, 0.28, 0.6, 0.02);
      if (talking) talkMouth(0.03, -0.36, 0.26, 0.2, { tilt: 0.2, lift: 0.06 });
      else {
        const uC = clamp(u, -0.33, 0.36);
        const tC = (uC - 0.02) / 0.35;
        const lift = uC * 0.22;
        paint(Math.max(v - (-0.39 + lift + tC * tC * 0.16), (-0.47 + lift + tC * tC * 0.24) - v, u < -0.33 ? -0.33 - u : u - 0.37), ink, 1);
      }
      return true;
    }
    case "silly": {
      if (blink) lid(-0.18, 0.42, 0.064);
      else S.pill(-0.18, 0.42, 0.064, 0.13);
      S.chevron(0.2, 0.4, 0.075, 0.065, -1);
      drawCustomBrows(0.19, 0.6);
      if (talking) talkMouth(0, -0.32, 0.26, 0.24, { lift: 0.08 });
      else {
        S.uSmile(0, -0.3, 0.3, 0.13, 0.03);
        const tq = Math.max(ellipseSD(u - 0.06, v + 0.5, 0.1, 0.13), -(v + 0.42));
        paint(tq - 0.02, ink, 1);
        paint(tq, FACE_COLORS.tongue, 1);
        paint(Math.max(Math.abs(u - 0.06) - 0.008, v + 0.42, -(v + 0.56)), [150, 40, 56], 0.8);
      }
      return true;
    }
    case "cute": {
      S.blushOvals(0.55, 0.42, -0.08);
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.19, 0.36, 0.07);
          continue;
        }
        const cx = s * 0.19 + gx * 0.04;
        const cy = 0.36 + gy * 0.025;
        paint(ellipseSD(u - cx, v - cy, 0.075, 0.085), ink, 1);
        paint(ellipseSD(u - cx - 0.022, v - cy - 0.03, 0.022, 0.026), white, 0.95);
      }
      drawCustomBrows(0.19, 0.55);
      if (talking) talkMouth(0, -0.26, 0.14, 0.16, { lift: 0.04 });
      else for (const s of [-1, 1]) S.curve(s * 0.055, -0.26, 0.055, -0.045, 0.02);
      return true;
    }
    case "cool": {
      // Printed shades: one flat bar with two lenses, white glare ticks; eyes hidden behind.
      const bar = Math.max(Math.abs(v - 0.43) - 0.025, Math.abs(u) - 0.42);
      let lens = 1e9;
      for (const s of [-1, 1]) {
        const qx = Math.abs(u - s * 0.2) - 0.15;
        const qy = Math.abs(v - 0.37) - 0.075 + (Math.abs(u - s * 0.2) > 0.07 ? (Math.abs(u - s * 0.2) - 0.07) * 0.35 : 0);
        lens = Math.min(lens, Math.max(qx, qy));
      }
      paint(Math.min(bar, lens - 0.01), ink, 1);
      for (const s of [-1, 1]) paint(sdTick(u - (s * 0.2 - 0.07), v - 0.42), white, 0.9);
      if (talking) talkMouth(0.03, -0.37, 0.25, 0.2, { tilt: 0.14 });
      else {
        const uC = clamp(u, -0.24, 0.3);
        const tC = (uC - 0.03) / 0.27;
        const lift = uC * 0.24;
        paint(Math.max(v - (-0.37 + lift + tC * tC * 0.09), (-0.44 + lift + tC * tC * 0.16) - v, u < -0.24 ? -0.24 - u : u - 0.31), ink, 1);
      }
      return true;
    }
    case "kiss": {
      S.curve(-0.19, 0.38, 0.09, 0.065, 0.024);
      if (blink) lid(0.18, 0.42, 0.064);
      else S.pill(0.18, 0.42, 0.064, 0.125);
      drawCustomBrows(0.185, 0.58);
      if (talking) talkMouth(0, -0.3, 0.16, 0.18);
      else {
        // "3" pucker: two small bumps facing right.
        for (const dy of [0.055, -0.055]) {
          const k = hyp2(u + 0.02, v - (-0.33 + dy));
          paint(Math.max(Math.abs(k - 0.055) - 0.02, -(u + 0.02)), ink, 1);
        }
        S.heart(0.42, -0.22, 0.07, FACE_COLORS.heart);
      }
      return true;
    }
    case "money_eyes": {
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.21, 0.4, 0.09);
          continue;
        }
        const cx = s * 0.21 + gx * 0.03;
        const cy = 0.4;
        const r = 0.055;
        const col = FACE_COLORS.money;
        const t = 0.024;
        const top = hyp2(u - cx, v - (cy + r));
        if (!(u > cx && v < cy + r)) paint(Math.abs(top - r) - t, col, 1);
        const bot = hyp2(u - cx, v - (cy - r));
        if (!(u < cx && v > cy - r)) paint(Math.abs(bot - r) - t, col, 1);
        paint(sdSegLocal(u, v, cx, cy - r * 2.5, cx, cy + r * 2.5) - 0.014, col, 1);
      }
      drawCustomBrows(0.21, 0.62);
      S.openD(0, -0.25, 0.33, open ? 0.34 : 0.28, false);
      paint(Math.max(Math.abs(v + 0.275) - 0.03, Math.abs(u) - 0.29, v + 0.25), white, 1);
      return true;
    }
    case "nervous": {
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.18, 0.4, 0.064);
        else S.pill(s * 0.18, 0.4, 0.062, 0.12);
      }
      if (!drawCustomBrows(0.18, 0.57)) {
        seg(-0.29, 0.53, -0.09, 0.61, 0.022);
        seg(0.09, 0.61, 0.29, 0.53, 0.022);
      }
      S.drop(0.56, 0.36, 0.075);
      if (talking) talkMouth(0, -0.36, 0.24, 0.16);
      else {
        const uZ = clamp(u, -0.3, 0.3);
        const zig = -0.38 + (Math.abs(((uZ + 0.3) * 8.3) % 2 - 1) - 0.5) * 0.06;
        paint(hyp2(u - uZ, v - zig) - 0.024, ink, 1);
      }
      return true;
    }
    case "scared": {
      for (const s of [-1, 1]) {
        const cx = s * 0.21;
        const cy = 0.36;
        if (blink) {
          lid(cx, cy, 0.11);
          continue;
        }
        const dE = ellipseSD(u - cx, v - cy, 0.115, 0.135);
        paint(dE - 0.022, ink, 1);
        paint(dE, white, 1);
        paint(ellipseSD(u - cx - gx * 0.05, v - cy - gy * 0.04, 0.024, 0.028), ink, 1);
      }
      if (!drawCustomBrows(0.21, 0.6)) {
        seg(-0.33, 0.56, -0.11, 0.64, 0.022);
        seg(0.11, 0.64, 0.33, 0.56, 0.022);
      }
      const h = talking && open ? 0.22 : 0.17;
      const dM = ellipseSD(u, v + 0.4, 0.2, h);
      paint(dM, ink, 1);
      paint(Math.max(dM + 0.022, (-0.4 + h - 0.06) - v), white, 1);
      return true;
    }
    case "surprised": {
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.18, 0.38, 0.07);
        else S.pill(s * 0.18, 0.38, 0.07, 0.078);
        if (!ctx.browMode || ctx.browMode === "none") S.curve(s * 0.19, 0.56, 0.085, 0.03, 0.019);
      }
      drawCustomBrows(0.18, 0.58);
      const r = talking ? (open ? 0.14 : 0.11) : 0.1;
      paint(ellipseSD(u, v + 0.34, r * 0.9, r), ink, 1);
      return true;
    }
    case "puppy": {
      for (const s of [-1, 1]) {
        const cx = s * 0.2 + gx * 0.03;
        const cy = 0.36 + gy * 0.02;
        if (blink) {
          lid(s * 0.2, 0.36, 0.11);
          continue;
        }
        paint(ellipseSD(u - cx, v - cy, 0.11, 0.13), ink, 1);
        paint(ellipseSD(u - cx + 0.035, v - cy - 0.045, 0.034, 0.04), white, 1);
        paint(ellipseSD(u - cx - 0.035, v - cy + 0.045, 0.018, 0.02), white, 0.95);
        S.tearBand(s * 0.27, 0.24, 0.16, 0.012, 0.02, 0.0);
      }
      if (!drawCustomBrows(0.2, 0.58)) {
        seg(-0.31, 0.54, -0.1, 0.62, 0.02);
        seg(0.1, 0.62, 0.31, 0.54, 0.02);
      }
      if (talking) talkMouth(0, -0.36, 0.16, 0.14, { arch: true });
      else {
        const uF = clamp(u, -0.12, 0.12);
        paint(hyp2(u - uF, v - (-0.33 - (0.12 * 0.12 - uF * uF) * 2.4 + Math.sin(uF * 50) * 0.006)) - 0.022, ink, 1);
      }
      return true;
    }
    case "cry_loud": {
      for (const s of [-1, 1]) {
        S.tearBand(s * 0.24, 0.3, -0.85, 0.04, 0.085, 0.02);
        S.chevron(s * 0.2, 0.38, 0.085, 0.07, -s);
      }
      if (!drawCustomBrows(0.2, 0.57)) {
        seg(-0.32, 0.53, -0.1, 0.62, 0.026);
        seg(0.1, 0.62, 0.32, 0.53, 0.026);
      }
      const h = talking && !open ? 0.24 : 0.3;
      const d = Math.max(ellipseSD(u, v + 0.48, 0.25, h), -(v + 0.5));
      paint(d, ink, 1);
      paint(Math.max(d + 0.03, ellipseSD(u, v + 0.46, 0.13, 0.08)), FACE_COLORS.tongue, 1);
      return true;
    }
    case "blush": {
      S.blushOvals(0.75, 0.44, -0.06);
      for (const s of [-1, 1]) for (const k of [-1, 0, 1]) seg(s * 0.44 + k * 0.06 - 0.025, -0.1, s * 0.44 + k * 0.06 + 0.025, -0.02, 0.011);
      const lgx = ctx.gx === 0 ? 0.6 : gx;
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.175, 0.42, 0.064);
        else paint(ellipseSD(u - (s * 0.175 + lgx * 0.05), v - 0.42, 0.06, 0.115), ink, 1);
      }
      drawCustomBrows(0.175, 0.58);
      if (talking) talkMouth(0, -0.34, 0.18, 0.14, { lift: 0.04 });
      else {
        const uW = clamp(u, -0.16, 0.16);
        paint(hyp2(u - uW, v - (-0.34 + Math.sin(uW * 30) * 0.02)) - 0.02, ink, 1);
      }
      return true;
    }
    case "sus": {
      const lgx = ctx.gx === 0 ? -0.8 : gx;
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.19, 0.4, 0.085);
          continue;
        }
        const ex = u - s * 0.19;
        const ey = v - 0.4;
        const dEye = Math.max(ellipseSD(ex, ey, 0.09, 0.075), ey - 0.01);
        paint(dEye - 0.02, ink, 1);
        paint(dEye, white, 1);
        paint(Math.max(dEye, ellipseSD(ex - lgx * 0.045, ey + 0.025, 0.038, 0.045)), ink, 1);
        paint(sdSegLocal(ex, ey, -0.105, 0.012, 0.105, 0.012) - 0.02, ink, 1);
      }
      if (!drawCustomBrows(0.19, 0.55)) {
        seg(-0.3, 0.49, -0.08, 0.47, 0.022);
        seg(0.08, 0.54, 0.3, 0.58, 0.022);
      }
      if (talking) talkMouth(-0.04, -0.36, 0.2, 0.14, { tilt: -0.12 });
      else seg(-0.24, -0.34, 0.16, -0.39, 0.026);
      return true;
    }
    case "evil": {
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.2, 0.37, 0.09);
          continue;
        }
        const ex = u - (s * 0.2 + gx * 0.03);
        const ey = v - 0.37;
        // Narrow slit with a slanted top: inner corners low.
        const top = 0.035 + s * (u - s * 0.2) * 0.5;
        paint(Math.max(ellipseSD(ex, ey, 0.1, 0.06), ey - top), ink, 1);
      }
      if (!drawCustomBrows(0.2, 0.55)) {
        seg(-0.34, 0.58, -0.08, 0.46, 0.03);
        seg(0.08, 0.46, 0.34, 0.58, 0.03);
      }
      if (talking) talkMouth(0, -0.32, 0.38, 0.24, { lift: 0.16, teeth: true });
      else {
        const uG = clamp(u, -0.44, 0.44);
        const tG = uG / 0.44;
        const topArc = -0.36 + tG * tG * 0.24;
        const botArc = -0.56 + tG * tG * 0.42;
        const dG = Math.max(v - topArc, botArc - v, Math.abs(u) - 0.445);
        paint(dG, ink, 1);
        // White zigzag teeth along the top edge.
        const tri = Math.abs((((u + 1) * 11) % 2) - 1);
        paint(Math.max(dG + 0.02, (topArc - 0.03 - tri * 0.07) - v), white, 1);
      }
      return true;
    }
    case "pout": {
      for (const s of [-1, 1]) paint(ellipseSD(u - s * 0.46, v + 0.12, 0.13, 0.1), FACE_COLORS.blush, 0.5);
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.18, 0.38, 0.064);
        else S.pill(s * 0.18, 0.38, 0.062, 0.11);
      }
      if (!drawCustomBrows(0.18, 0.56)) {
        seg(-0.3, 0.6, -0.08, 0.52, 0.024);
        seg(0.08, 0.52, 0.3, 0.6, 0.024);
      }
      if (talking) talkMouth(0, -0.34, 0.14, 0.13);
      else paint(ellipseSD(u, v + 0.35, 0.075, 0.05) - 0.012, ink, 1), paint(ellipseSD(u, v + 0.35, 0.04, 0.018), [120, 30, 40], 0.9);
      return true;
    }
    case "rage": {
      // Anger-vein mark on the forehead side.
      const vx = u - 0.5;
      const vy = v - 0.62;
      for (const [ax, ay] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const cx = ax * 0.05;
        const cy = ay * 0.05;
        const d = Math.max(Math.abs(hyp2(vx - cx * 1.9, vy - cy * 1.9) - 0.055) - 0.016, ax * (vx - cx * 1.9), ay * (vy - cy * 1.9));
        paint(d, FACE_COLORS.vein, 1);
      }
      for (const s of [-1, 1]) {
        const cx = s * 0.21;
        const cy = 0.34;
        if (blink) {
          lid(cx, cy, 0.09);
          continue;
        }
        const dE = Math.max(ellipseSD(u - cx, v - cy, 0.1, 0.085), v - cy - 0.04 + s * (u - cx) * 0.6);
        paint(dE - 0.022, ink, 1);
        paint(dE, white, 1);
        paint(Math.max(dE, ellipseSD(u - cx, v - cy + 0.01, 0.022, 0.024)), ink, 1);
      }
      if (!drawCustomBrows(0.21, 0.52)) {
        seg(-0.38, 0.58, -0.07, 0.45, 0.04);
        seg(0.07, 0.45, 0.38, 0.58, 0.04);
      }
      const h = talking && !open ? 0.2 : 0.26;
      const d = Math.max(ellipseSD(u, v + 0.42, 0.33, h), Math.abs(v + 0.42) - h);
      paint(d, ink, 1);
      paint(Math.max(d + 0.025, (-0.42 + h - 0.075) - v), white, 1);
      paint(Math.max(d + 0.025, v - (-0.42 - h + 0.075)), white, 1);
      return true;
    }
    case "determined": {
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.18, 0.4, 0.07);
          continue;
        }
        const ex = u - (s * 0.18 + gx * 0.045);
        const ey = v - (0.4 + gy * 0.02);
        paint(Math.max(ellipseSD(ex, ey, 0.068, 0.12), ey - 0.045), ink, 1);
      }
      if (!drawCustomBrows(0.18, 0.54)) {
        seg(-0.3, 0.55, -0.07, 0.5, 0.032);
        seg(0.07, 0.5, 0.3, 0.55, 0.032);
      }
      if (talking) talkMouth(0, -0.36, 0.26, 0.18, { teeth: true });
      else {
        const uS = clamp(u, -0.27, 0.27);
        paint(hyp2(u - uS, v - (-0.38 - (0.27 * 0.27 - uS * uS) * 0.5)) - 0.03, ink, 1);
      }
      return true;
    }
    case "disgust": {
      S.chevron(-0.19, 0.4, 0.075, 0.055, 1);
      if (blink) lid(0.19, 0.4, 0.08);
      else {
        const ex = u - 0.19;
        const ey = v - 0.39;
        paint(Math.max(ellipseSD(ex, ey, 0.085, 0.1), ey - 0.02), ink, 1);
        paint(sdSegLocal(ex, ey, -0.1, 0.02, 0.1, 0.02) - 0.02, ink, 1);
      }
      if (!drawCustomBrows(0.19, 0.55)) {
        seg(-0.3, 0.5, -0.08, 0.54, 0.024);
        seg(0.08, 0.58, 0.3, 0.6, 0.024);
      }
      if (talking) talkMouth(0.02, -0.38, 0.26, 0.16, { tilt: 0.16, teeth: true });
      else {
        const uM = clamp(u, -0.3, 0.3);
        const mid = -0.4 + uM * 0.12 + Math.sin(uM * 18) * 0.025;
        const d = Math.max(Math.abs(v - mid) - 0.055, Math.abs(u) - 0.31);
        paint(d, ink, 1);
        paint(Math.max(d + 0.022, Math.abs(v - mid) - 0.012), white, 1);
      }
      return true;
    }
    case "thinking": {
      const lgx = ctx.gx === 0 ? 0.7 : gx;
      const lgy = ctx.gy === 0 ? 0.7 : gy;
      for (const s of [-1, 1]) {
        if (blink) lid(s * 0.175, 0.42, 0.064);
        else paint(ellipseSD(u - (s * 0.175 + lgx * 0.05), v - (0.42 + lgy * 0.03), 0.062, 0.12), ink, 1);
      }
      if (!drawCustomBrows(0.175, 0.58)) {
        seg(-0.27, 0.59, -0.08, 0.59, 0.02);
        S.curve(0.18, 0.62, 0.1, 0.05, 0.02);
      }
      if (talking) talkMouth(0.12, -0.36, 0.14, 0.12);
      else seg(0.04, -0.38, 0.24, -0.36, 0.026);
      return true;
    }
    case "confused": {
      if (blink) {
        lid(-0.19, 0.4, 0.09);
        lid(0.18, 0.4, 0.06);
      } else {
        paint(ellipseSD(u - (-0.19 + gx * 0.04), v - 0.4, 0.09, 0.14), ink, 1);
        paint(ellipseSD(u - (0.18 + gx * 0.04), v - 0.39, 0.05, 0.08), ink, 1);
      }
      if (!drawCustomBrows(0.19, 0.58)) {
        seg(-0.3, 0.6, -0.09, 0.64, 0.022);
        seg(0.09, 0.56, 0.28, 0.52, 0.022);
      }
      // Question mark beside the right eye.
      const qx = u - 0.5;
      const qy = v - 0.5;
      const rr = hyp2(qx, qy - 0.04);
      if (!(qx < 0 && qy < 0.04)) paint(Math.abs(rr - 0.06) - 0.018, ink, 1);
      paint(sdSegLocal(u, v, 0.5, 0.44, 0.5, 0.39) - 0.018, ink, 1);
      paint(hyp2(u - 0.5, v - 0.33) - 0.022, ink, 1);
      if (talking) talkMouth(0, -0.36, 0.2, 0.14, { tilt: -0.14 });
      else {
        const uS = clamp(u, -0.2, 0.2);
        paint(hyp2(u - uS, v - (-0.37 + Math.sin(uS * 14) * 0.035)) - 0.024, ink, 1);
      }
      return true;
    }
    case "dead": {
      for (const s of [-1, 1]) S.xEye(s * 0.2, 0.4, 0.075);
      drawCustomBrows(0.2, 0.6);
      if (talking) talkMouth(0, -0.36, 0.2, 0.14);
      else {
        seg(-0.24, -0.36, 0.24, -0.36, 0.026);
        const tq = Math.max(ellipseSD(u - 0.1, v + 0.44, 0.07, 0.085), -(v + 0.37));
        paint(tq - 0.02, ink, 1);
        paint(tq, FACE_COLORS.tongue, 1);
      }
      return true;
    }
    case "sleeping": {
      for (const s of [-1, 1]) S.curve(s * 0.19, 0.38, 0.09, -0.05, 0.022);
      drawCustomBrows(0.19, 0.55);
      // z z marks at the upper right.
      const zs = [[0.5, 0.56, 0.05], [0.64, 0.7, 0.035]];
      for (const [zx, zy, zr] of zs) {
        seg(zx - zr, zy + zr, zx + zr, zy + zr, 0.012);
        seg(zx + zr, zy + zr, zx - zr, zy - zr, 0.012);
        seg(zx - zr, zy - zr, zx + zr, zy - zr, 0.012);
      }
      const r = talking ? 0.07 : 0.05;
      paint(ellipseSD(u, v + 0.34, r, r * 1.1), ink, 1);
      return true;
    }
    case "yawn": {
      for (const s of [-1, 1]) {
        seg(s * 0.1, 0.4, s * 0.29, 0.43, 0.022);
        seg(s * 0.1, 0.4, s * 0.27, 0.36, 0.018);
      }
      S.drop(0.33, 0.24, 0.035);
      drawCustomBrows(0.19, 0.56);
      const h = talking && !open ? 0.2 : 0.27;
      paint(ellipseSD(u, v + 0.4, 0.16, h), ink, 1);
      paint(ellipseSD(u, v + 0.52, 0.09, 0.08), FACE_COLORS.tongue, 1);
      return true;
    }
    case "sick": {
      paint(ellipseSD(u, v + 0.38, 0.62, 0.34), FACE_COLORS.sick, 0.55);
      for (const s of [-1, 1]) {
        if (blink) {
          lid(s * 0.19, 0.38, 0.08);
          continue;
        }
        const ex = u - s * 0.19;
        const ey = v - 0.38;
        paint(Math.max(ellipseSD(ex, ey, 0.08, 0.1), ey - 0.005 + s * ex * 0.25), ink, 1);
        paint(sdSegLocal(ex, ey, -0.095, 0.01 - s * 0.025, 0.095, 0.01 + s * 0.025) - 0.018, ink, 1);
      }
      if (!drawCustomBrows(0.19, 0.56)) {
        seg(-0.3, 0.53, -0.09, 0.6, 0.02);
        seg(0.09, 0.6, 0.3, 0.53, 0.02);
      }
      if (talking) talkMouth(0, -0.38, 0.22, 0.16, { arch: true });
      else {
        const uW = clamp(u, -0.28, 0.28);
        paint(hyp2(u - uW, v - (-0.4 + Math.sin(uW * 22) * 0.035)) - 0.026, ink, 1);
      }
      return true;
    }
    default:
      return false;
  }
}

/** Five-point star, point up (after Inigo Quilez's sdStar5). */
function sdStar5(px, py, r, rf) {
  const k1x = 0.809016994375;
  const k1y = -0.587785252292;
  let x = Math.abs(px);
  let y = py;
  let t = Math.max(k1x * x + k1y * y, 0) * 2;
  x -= t * k1x;
  y -= t * k1y;
  t = Math.max(-k1x * x + k1y * y, 0) * 2;
  x -= t * -k1x;
  y -= t * k1y;
  x = Math.abs(x);
  y -= r;
  const bax = rf * -k1y;
  const bay = rf * k1x - 1;
  const h = clamp((x * bax + y * bay) / (bax * bax + bay * bay), 0, r);
  const dx = x - bax * h;
  const dy = y - bay * h;
  return hyp2(dx, dy) * Math.sign(y * bax - x * bay);
}

function sdSegLocal(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay + 1e-8), 0, 1);
  return hyp2(pax - bax * h, pay - bay * h);
}

/** A short white glare tick on the printed shades. */
function sdTick(x, y) {
  return sdSegLocal(x, y, -0.02, -0.02, 0.02, 0.02) - 0.01;
}

/** Lower-case face id, accepting a few spoken aliases ("xd", "heart-eyes", "x_eyes"). */
const FACE_ALIASES = {
  xd: "laugh", lol: "laugh", "heart-eyes": "heart_eyes", hearts: "heart_eyes", love: "heart_eyes", "star-eyes": "star_eyes", stars: "star_eyes",
  x_eyes: "dead", ko: "dead", zzz: "sleeping", asleep: "sleeping", ":3": "cute", uwu: "cute", shades: "cool", sunglasses_face: "cool",
  "laugh-cry": "joy_tears", crylaugh: "joy_tears", "tongue-out": "silly", tongue: "silly", "side-eye": "sus", suspicious: "sus",
  smug: "smirk", mad: "angry", crying: "tears", sad: "puppy", lovestruck: "heart_eyes", rich: "money_eyes", wail: "cry_loud", sob: "cry_loud", "money-eyes": "money_eyes", "puppy-eyes": "puppy", furious_face: "rage", queasy: "sick", sweat: "nervous"
};
export function normalizeFaceId(raw) {
  const id = String(raw || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (FACE_LIBRARY[id]) return id;
  if (FACE_ALIASES[id]) return FACE_ALIASES[id];
  const dashed = id.replace(/-/g, "_");
  return FACE_LIBRARY[dashed] ? dashed : null;
}
