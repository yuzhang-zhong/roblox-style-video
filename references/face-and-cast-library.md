# Face and character library / 表情和人物库

Every face is a flat 2D decal on the same barrel head, and every character is the same blocky R6 / R15 body (2x2x1 torso, 1x2x1 limbs, flat block hands). Characters differ the way a classic avatar shop does it: a painted shirt and pants, one hat or head accessory, one back accessory, hair, skin and a default face. Nothing adds fingers, noses, studs or official logos; all prints are original.

所有表情都是同一个圆柱头上的纯平 2D 贴图，所有人物都是同一套方块身体（2x2x1 躯干、1x2x1 四肢、平头方块手）。人物之间的区别和经典换装商城一样：印在身上的衣服和裤子、一个头饰、一个背饰、发型、肤色和默认表情。不加手指、鼻子、乐高凸点或官方商标，所有图案都是原创。

![Face library: 41 face decals with their ids](../assets/library/face_library_atlas.png)

## Faces / 表情 (41)

Use the id anywhere a face is accepted: `CAST: mo=commuter:Mo:heart_eyes`, `[reaction mo scared]`, `"expression": "laugh"` on a shot actor, `--face sus` in `avatar_spec.mjs`. Aliases such as `xd`, `heart-eyes`, `zzz`, `:3`, `smug` are accepted. When a feeling word in a line repeats (`(excited)` three times), the director moves through the family (grin → happy squint → XD → starstruck) instead of showing the same decal again; an id you write yourself is never changed.

在任何接受表情的地方写 id 即可：`CAST: mo=commuter:Mo:heart_eyes`、`[reaction mo scared]`、镜头演员的 `"expression": "laugh"`、`avatar_spec.mjs` 的 `--face sus`。也认 `xd`、`heart-eyes`、`zzz`、`:3`、`smug` 这类别名。台词后同一种情绪词反复出现时（例如三次 `(excited)`），导演会在同一家族里轮换（露齿笑 → 眯眼笑 → XD → 星星眼），不会一直用同一张脸；你自己写明的 id 不会被改。

| id | 中文 | English | Family / 家族 |
| --- | --- | --- | --- |
| `smile` | 默认微笑 | Smile | 经典 Classic |
| `grin` | 露齿大笑 | Winning Grin | 经典 Classic |
| `smirk` | 挑眉坏笑 | Check It Smirk | 经典 Classic |
| `chill` | 淡定脸 | Chill | 经典 Classic |
| `man_face` | 男人脸 | Man Face | 经典 Classic |
| `deadpan` | 面无表情 | Stare | 经典 Classic |
| `sleepy` | 困倦 | Sleepy | 经典 Classic |
| `shocked` | 震惊 | Shocked | 经典 Classic |
| `tears` | 哭脸 | Crybaby | 经典 Classic |
| `angry` | 愤怒 | Meanie | 经典 Classic |
| `slam` | 咬牙发力 | Effort | 经典 Classic |
| `dizzy` | 眩晕 | Dizzy | 经典 Classic |
| `happy` | 眯眼笑 | Happy Squint | 开心 Joy |
| `laugh` | XD大笑 | XD Laugh | 开心 Joy |
| `joy_tears` | 笑哭 | Laugh Cry | 开心 Joy |
| `heart_eyes` | 爱心眼 | Heart Eyes | 开心 Joy |
| `star_eyes` | 星星眼 | Starstruck | 开心 Joy |
| `wink` | 眨眼 | Wink | 开心 Joy |
| `silly` | 吐舌鬼脸 | Tongue Out | 开心 Joy |
| `cute` | 猫猫嘴 | Cat Mouth :3 | 开心 Joy |
| `cool` | 墨镜酷脸 | Shades | 开心 Joy |
| `kiss` | 飞吻 | Smooch | 开心 Joy |
| `money_eyes` | 钱眼 | Money Eyes | 开心 Joy |
| `nervous` | 紧张冒汗 | Nervous Sweat | 紧张难过 Worry |
| `scared` | 惊恐 | Terrified | 紧张难过 Worry |
| `surprised` | 小惊讶 | Little O | 紧张难过 Worry |
| `puppy` | 可怜巴巴 | Puppy Eyes | 紧张难过 Worry |
| `cry_loud` | 嚎啕大哭 | Wailing | 紧张难过 Worry |
| `blush` | 害羞脸红 | Flustered | 紧张难过 Worry |
| `sus` | 怀疑侧目 | Sus Side-Eye | 态度 Attitude |
| `evil` | 邪恶坏笑 | Evil Grin | 态度 Attitude |
| `pout` | 嘟嘴生气 | Pout | 态度 Attitude |
| `rage` | 暴怒 | Rage | 态度 Attitude |
| `determined` | 燃起来了 | Determined | 态度 Attitude |
| `disgust` | 嫌弃 | Disgusted | 态度 Attitude |
| `thinking` | 思考中 | Thinking | 态度 Attitude |
| `confused` | 疑惑问号 | Confused ? | 态度 Attitude |
| `dead` | XX阵亡 | KO X Eyes | 倒下 KO |
| `sleeping` | 睡着了 | Asleep Zzz | 倒下 KO |
| `yawn` | 打哈欠 | Yawn | 倒下 KO |
| `sick` | 反胃想吐 | Queasy | 倒下 KO |

![Character library: 55 blocky characters with their ids](../assets/library/cast_library_atlas.png)

## Characters / 人物 (55 new, plus the 13 built-in themes)

Use the id as the cast theme: `CAST: kai=ninja:Kai`, `"theme3d": "astronaut"`, or `--archetype doctor` in `avatar_spec.mjs`. Without a face in the CAST line the character uses its default face. Colourways (`ninja~2`) and looks in words (`look=red cape`) work on these too.

把 id 写成角色主题即可：`CAST: kai=ninja:Kai`、`"theme3d": "astronaut"`，或在 `avatar_spec.mjs` 里用 `--archetype doctor`。CAST 行没写表情时用这个人物的默认表情。换色（`ninja~2`）和文字造型（`look=红色披风`）同样可用。

### 职业 / Jobs (11)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `doctor` | 医生 | Doctor | `smile` | 圆眼镜、额镜头带 |
| `nurse` | 护士 | Nurse | `happy` | 白色小护士帽 |
| `firefighter` | 消防员 | Firefighter | `determined` | 红色长后檐消防头盔 |
| `police_officer` | 警察 | Police Officer | `deadpan` | 深蓝大檐帽、飞行员墨镜 |
| `astronaut` | 宇航员 | Astronaut | `star_eyes` | 开放式白色太空头盔、背后氧气罐 |
| `chef_pro` | 主厨 | Head Chef | `grin` | 高白厨师帽、翘胡子 |
| `delivery_rider` | 外卖骑手 | Delivery Rider | `nervous` | 黄色半盔、背后方形保温外卖箱 |
| `farmer` | 农场主 | Farmer | `happy` | 红色帽带的宽檐草帽 |
| `office_worker` | 打工人 | Office Worker | `deadpan` | 方框眼镜、电脑包 |
| `ceo` | 霸总 | Big Boss | `smirk` | 黑墨镜 |
| `scientist` | 疯狂科学家 | Mad Scientist | `evil` | 圆眼镜、炸毛白发 |

### 校园 / School (4)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `student_boy` | 男同学 | Schoolboy | `smile` | 书包 |
| `student_girl` | 水手服女生 | Sailor Uniform | `cute` | 星星小发夹 |
| `graduate` | 毕业生 | Graduate | `joy_tears` | 黑色学士帽、金色流苏 |
| `nerd` | 学霸 | Study Nerd | `thinking` | 大圆眼镜 |

### 城市日常 / City life (8)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `skater` | 滑板少年 | Skater | `cool` | 橙色毛线帽 |
| `gamer` | 游戏宅 | Gamer | `sus` | 黑色游戏耳机 |
| `tracksuit` | 运动套装大哥 | Tracksuit Bro | `man_face` | 无 |
| `puffer` | 羽绒服 | Winter Puffer | `chill` | 米白毛线帽 |
| `idol` | 舞台偶像 | Stage Idol | `wink` | 头戴麦克风 |
| `baller` | 篮球少年 | Hooper | `determined` | 白色运动发带 |
| `grandma` | 奶奶 | Grandma | `happy` | 老花镜、白发丸子头 |
| `grandpa` | 爷爷 | Grandpa | `chill` | 鸭舌平帽、眼镜、白胡子 |

### 奇幻冒险 / Fantasy and adventure (15)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `ninja` | 忍者 | Ninja | `determined` | 带飘带的红头带、背后长刀 |
| `pirate` | 海盗船长 | Pirate Captain | `evil` | 黑色双角海盗帽、络腮胡 |
| `knight` | 骑士 | Knight | `determined` | 带羽饰的开面骑士头盔、蓝色披风 |
| `wizard` | 巫师 | Wizard | `thinking` | 高尖巫师帽、白色长胡子 |
| `witch` | 女巫 | Witch | `evil` | 黑色尖顶女巫帽配紫色帽带 |
| `vampire` | 吸血鬼 | Vampire | `smirk` | 红色内衬长披风 |
| `skeleton` | 骷髅 | Skeleton | `dead` | 无 |
| `robot` | 机器人 | Robot | `surprised` | 顶着红球的天线 |
| `alien` | 外星人 | Alien | `sus` | 两根晃动的触角 |
| `zombie_cop` | 僵尸警察 | Zombie Cop | `sick` | 深蓝警帽 |
| `cowboy` | 牛仔 | Cowboy | `smirk` | 棕色牛仔帽 |
| `viking` | 维京战士 | Viking | `rage` | 牛角头盔、姜黄色大胡子 |
| `hanfu_scholar` | 汉服书生 | Hanfu Scholar | `chill` | 发髻插发簪 |
| `qipao_lady` | 旗袍 | Qipao | `smile` | 花朵发夹 |
| `kungfu` | 功夫大师 | Kung Fu Master | `determined` | 无 |

### 英雄与王室 / Heroes and royals (7)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `superhero` | 超级英雄 | Superhero | `determined` | 红色披风 |
| `villain` | 大反派 | Supervillain | `evil` | 深色披风 |
| `king` | 国王 | King | `smirk` | 金色皇冠、红色披风 |
| `princess` | 公主 | Princess | `heart_eyes` | 金色小皇冠 |
| `angel` | 天使 | Angel | `happy` | 金色光环、白色羽毛翅膀 |
| `devil` | 小恶魔 | Little Devil | `evil` | 红色小犄角、蝙蝠翅膀 |
| `fairy` | 小仙子 | Fairy | `star_eyes` | 花朵发饰、透明仙子翅膀 |

### 萌系与节日 / Cute and seasonal (10)

| id | 中文 | English | Default face / 默认表情 | Accessories / 配饰 |
| --- | --- | --- | --- | --- |
| `cat_kid` | 猫耳卫衣 | Cat Hoodie | `cute` | 粉色内耳的白色猫耳 |
| `bunny_kid` | 兔兔连体衣 | Bunny Onesie | `happy` | 长长的兔耳朵 |
| `bear_kid` | 小熊连体衣 | Bear Onesie | `smile` | 圆圆的熊耳朵 |
| `dino_kid` | 恐龙卫衣 | Dino Hoodie | `laugh` | 帽顶黄色恐龙背刺 |
| `propeller_kid` | 竹蜻蜓小孩 | Propeller Kid | `laugh` | 彩虹竹蜻蜓帽 |
| `santa` | 圣诞老人 | Santa | `laugh` | 白绒球红帽、礼物袋 |
| `snowman` | 雪人 | Snow Buddy | `happy` | 黑色礼帽 |
| `pumpkin` | 南瓜小孩 | Pumpkin Kid | `evil` | 绿色南瓜蒂 |
| `party` | 派对达人 | Party Kid | `star_eyes` | 条纹派对尖帽 |
| `sprout_kid` | 小豆芽 | Little Sprout | `cute` | 头顶小豆芽 |

## Head and back accessories / 头饰和背饰

Head (33, plus the 8 classic hats): `wizard_hat`, `cowboy_hat`, `pirate_hat`, `beret`, `viking_helmet`, `knight_helmet`, `space_helmet`, `fire_helmet`, `rider_helmet`, `straw_hat`, `flat_cap`, `grad_cap`, `party_hat`, `santa_hat`, `propeller_cap`, `nurse_cap`, `head_mirror`, `ninja_headband`, `sweatband`, `headset_mic`, `cat_ears`, `bunny_ears`, `bear_ears`, `alien_antennae`, `antenna`, `devil_horns`, `halo`, `tiara`, `flower`, `hair_clip`, `hair_pin`, `sprout`, `dino_spikes`.

Back (9): `cape`, `angel_wings`, `bat_wings`, `fairy_wings`, `katana`, `oxygen_tank`, `delivery_box`, `gift_sack`, `laptop_bag`.

In a look written in words these are understood in English and Chinese (`wizard hat` / `巫师帽`, `cat ears` / `猫耳`, `lab coat` / `白大褂`, `汉服`, `旗袍`, `盔甲` …); see `character-looks.md`.

文字造型里中英文都认，例如 `wizard hat` / `巫师帽`、`cat ears` / `猫耳`、`lab coat` / `白大褂`、`汉服`、`旗袍`、`盔甲`；详见 `character-looks.md`。

## Checks and limits / 检查与限制

- `drift_check.mjs` warns (Library IDs / 表情和人物) when an episode names a face or character that is not in the library, with the closest id, because it would render as the default smile or preset.
- The experimental GPU scene (`gpu_scene.mjs`) draws only the classic faces and outfits; it lists library looks under `unsupported` so callers stay on the CPU renderer.
- Export to Roblox Studio keeps the colours and falls back to the classic Smile decal for new faces.

- 剧集里写了库里没有的表情或人物时，`drift_check.mjs` 会给出“表情和人物”警告并提示最接近的 id，否则会退回默认笑脸或默认人物。
- 实验性的 GPU 场景（`gpu_scene.mjs`）只画经典表情和服装；遇到新库里的造型会列在 `unsupported` 里，调用方继续用 CPU 渲染器。
- 导出到 Roblox Studio 时保留配色，新表情会退回经典笑脸贴图。
