/**
 * cast_library.mjs - the expanded character library (v1.13.0).
 *
 * Every character is the same blocky R6 / R15 avatar (barrel head, 2x2x1 torso, 1x2x1 limbs).
 * What changes is what a classic avatar shop changes: the painted shirt and pants, one hat or head
 * accessory, an optional back accessory, hair, skin and the default face decal. Nothing here adds
 * fingers, noses, realistic anatomy or Lego studs, and nothing copies an official item or logo:
 * the outfits are original prints in the classic catalog style.
 *
 * Exports:
 *   CAST_LIBRARY          preset id -> palette + names + default face + prompt fields
 *   TORSO_PAINTERS        outfitStyle -> (tx, ty, isFront, isBack, pal, col) => col
 *   ARM_PAINTERS / LEG_PAINTERS  outfitStyle -> (p, pal) => col | null (null = default sleeve)
 *   EXTRA_HATS + addExtraHat(hit, p, hat, hatColor, H)   head accessories (H = SDF helpers)
 *   BACK_ITEMS + addBackItem(hit, x, y, z, pal, H)        capes and wings (upper-body frame)
 */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hyp2 = (x, y) => Math.sqrt(x * x + y * y);
const shade = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const WHITE = [246, 247, 249];
const BLACK = [26, 28, 34];
const GOLD = [250, 196, 40];
const SILVER = [196, 204, 216];
const REFLECT = [222, 255, 92];

// Classic skin tones (Roblox-like flat colours, not realistic shading).
const SKIN = {
  yellow: [245, 205, 48],
  light: [252, 212, 168],
  medium: [226, 172, 128],
  tan: [204, 142, 105],
  brown: [156, 98, 62],
  dark: [104, 64, 42],
  gray: [203, 213, 225],
  bone: [236, 232, 218],
  green: [116, 186, 98],
  blue: [120, 170, 236],
  red: [214, 64, 64],
  lilac: [190, 160, 236]
};

/**
 * Character presets. `group` is for the catalog atlas; `face` is the default decal; prompt fields
 * describe the same look for image / video models (flat painted clothes, no logos).
 */
export const CAST_LIBRARY = {
  // ---------- jobs ----------
  doctor: { group: "jobs", nameEn: "Doctor", nameZh: "医生", face: "smile", skin: SKIN.light, top: [250, 251, 252], trim: [210, 218, 228], accent: [56, 132, 220], pants: [52, 70, 102], shoes: [40, 44, 52], outfitStyle: "lab_coat", hairStyle: "side_part", hairColor: [70, 44, 28], hat: "head_mirror", features: ["glasses"], outfitEn: "white lab coat over a blue shirt, chest pocket with a pen, navy pants", outfitZh: "白大褂内搭蓝衬衫、胸口口袋插笔、深蓝长裤", accessoriesEn: "round glasses, a head mirror band", accessoriesZh: "圆眼镜、额镜头带" },
  nurse: { group: "jobs", nameEn: "Nurse", nameZh: "护士", face: "happy", skin: SKIN.medium, top: [94, 200, 196], trim: [62, 160, 158], accent: [255, 255, 255], pants: [94, 200, 196], shoes: [244, 246, 250], sleeves: "short", outfitStyle: "scrubs", hairStyle: "bun", hairColor: [40, 26, 18], hat: "nurse_cap", outfitEn: "teal scrubs with a V-neck and chest pocket, matching scrub pants", outfitZh: "青绿色V领手术服、胸口口袋、同色手术裤", accessoriesEn: "small white nurse cap", accessoriesZh: "白色小护士帽" },
  firefighter: { group: "jobs", nameEn: "Firefighter", nameZh: "消防员", face: "determined", skin: SKIN.tan, top: [196, 150, 64], trim: [150, 110, 40], accent: REFLECT, pants: [196, 150, 64], shoes: [30, 32, 36], outfitStyle: "firefighter", hat: "fire_helmet", hatColor: [214, 40, 40], outfitEn: "tan turnout coat and pants with bright reflective bands", outfitZh: "卡其色消防服和裤子、亮黄反光条", accessoriesEn: "red firefighter helmet with a long back brim", accessoriesZh: "红色长后檐消防头盔" },
  police_officer: { group: "jobs", nameEn: "Police Officer", nameZh: "警察", face: "deadpan", skin: SKIN.brown, top: [30, 56, 128], trim: [18, 32, 78], accent: [250, 204, 21], pants: [24, 34, 68], shoes: [20, 26, 38], outfitStyle: "police", hat: "cap_navy", details: ["cuffs", "star_gold"], features: ["sunglasses"], outfitEn: "navy uniform shirt with a gold star badge, navy pants", outfitZh: "深蓝制服衬衫配金色星形徽章、深蓝长裤", accessoriesEn: "navy peaked cap, aviator shades", accessoriesZh: "深蓝大檐帽、飞行员墨镜" },
  astronaut: { group: "jobs", nameEn: "Astronaut", nameZh: "宇航员", face: "star_eyes", skin: SKIN.light, top: [240, 242, 246], trim: [180, 188, 200], accent: [52, 120, 230], pants: [240, 242, 246], shoes: [150, 160, 174], outfitStyle: "astronaut", hat: "space_helmet", back: "oxygen_tank", outfitEn: "white space suit with a chest control panel and blue mission patch, ringed joints", outfitZh: "白色宇航服、胸前控制面板和蓝色任务徽章、关节环纹", accessoriesEn: "open-face white space helmet, oxygen tank on the back", accessoriesZh: "开放式白色太空头盔、背后氧气罐" },
  chef_pro: { group: "jobs", nameEn: "Head Chef", nameZh: "主厨", face: "grin", skin: SKIN.light, top: [252, 250, 242], trim: [30, 32, 40], accent: [51, 65, 85], pants: [30, 32, 40], shoes: [30, 32, 40], outfitStyle: "chef", hat: "toque_white", details: ["cuffs"], features: ["mustache"], hairColor: [60, 40, 28], hairStyle: "short", outfitEn: "double-breasted white chef jacket, black apron and pants", outfitZh: "白色双排扣厨师服、黑围裙黑裤", accessoriesEn: "tall white toque, curled mustache", accessoriesZh: "高白厨师帽、翘胡子" },
  delivery_rider: { group: "jobs", nameEn: "Delivery Rider", nameZh: "外卖骑手", face: "nervous", skin: SKIN.medium, top: [250, 196, 20], trim: [40, 44, 52], accent: REFLECT, pants: [40, 44, 52], shoes: [244, 246, 250], outfitStyle: "rider", hat: "rider_helmet", hatColor: [250, 196, 20], back: "delivery_box", backColor: [250, 196, 20], outfitEn: "bright yellow rider jacket with reflective bands, dark pants", outfitZh: "亮黄色骑手外套带反光条、深色长裤", accessoriesEn: "yellow half helmet, square insulated delivery box on the back", accessoriesZh: "黄色半盔、背后方形保温外卖箱" },
  farmer: { group: "jobs", nameEn: "Farmer", nameZh: "农场主", face: "happy", skin: SKIN.tan, top: [214, 64, 54], trim: [150, 40, 34], accent: [250, 240, 230], pants: [58, 96, 164], shoes: [110, 70, 40], outfitStyle: "shirt", details: ["plaid", "overalls"], hat: "straw_hat", hairStyle: "short", hairColor: [150, 96, 50], features: ["freckles"], outfitEn: "red plaid shirt under blue denim overalls", outfitZh: "红格子衬衫外套蓝色牛仔背带裤", accessoriesEn: "wide straw hat with a red band", accessoriesZh: "红色帽带的宽檐草帽" },
  office_worker: { group: "jobs", nameEn: "Office Worker", nameZh: "打工人", face: "deadpan", skin: SKIN.light, top: [56, 64, 82], trim: [36, 42, 56], accent: [64, 120, 214], pants: [44, 50, 64], shoes: [26, 28, 32], outfitStyle: "suit", hairStyle: "side_part", hairColor: [30, 24, 20], features: ["glasses"], back: "laptop_bag", outfitEn: "gray suit, white shirt, blue tie", outfitZh: "灰西装白衬衫蓝领带", accessoriesEn: "square glasses, laptop bag", accessoriesZh: "方框眼镜、电脑包" },
  ceo: { group: "jobs", nameEn: "Big Boss", nameZh: "霸总", face: "smirk", skin: SKIN.light, top: [22, 24, 30], trim: [12, 12, 16], accent: [176, 20, 40], pants: [22, 24, 30], shoes: [12, 12, 16], outfitStyle: "suit", details: ["buttons"], hairStyle: "side_part", hairColor: [18, 16, 16], features: ["sunglasses"], outfitEn: "black tailored suit, white shirt, deep red tie", outfitZh: "黑色修身西装、白衬衫、深红领带", accessoriesEn: "black shades", accessoriesZh: "黑墨镜" },
  scientist: { group: "jobs", nameEn: "Mad Scientist", nameZh: "疯狂科学家", face: "evil", skin: SKIN.light, top: [250, 251, 252], trim: [210, 218, 228], accent: [120, 200, 60], pants: [60, 64, 76], shoes: [40, 44, 52], outfitStyle: "lab_coat", hairStyle: "spiky", hairColor: [236, 236, 240], features: ["glasses"], outfitEn: "white lab coat over a green shirt, gray pants", outfitZh: "白大褂内搭绿衬衫、灰裤", accessoriesEn: "round glasses, wild white hair", accessoriesZh: "圆眼镜、炸毛白发" },

  // ---------- school and city ----------
  student_boy: { group: "school", nameEn: "Schoolboy", nameZh: "男同学", face: "smile", skin: SKIN.light, top: [32, 44, 84], trim: [20, 28, 56], accent: [200, 40, 50], pants: [44, 52, 70], shoes: [26, 28, 32], outfitStyle: "blazer", hairStyle: "short", hairColor: [26, 22, 20], back: "backpack_purple", outfitEn: "navy school blazer over a white shirt and red tie, gray trousers", outfitZh: "深蓝校服西装外套、白衬衫红领带、灰长裤", accessoriesEn: "school backpack", accessoriesZh: "书包" },
  student_girl: { group: "school", nameEn: "Sailor Uniform", nameZh: "水手服女生", face: "cute", skin: SKIN.light, top: [250, 250, 252], trim: [32, 48, 104], accent: [214, 40, 60], pants: [32, 48, 104], shoes: [26, 28, 32], sleeves: "short", outfitStyle: "sailor", legStyle: "skirt", hairStyle: "long", hairColor: [30, 24, 22], hat: "hair_clip", outfitEn: "white sailor top with a navy square collar and red ribbon, navy pleated skirt", outfitZh: "白色水手服、深蓝方领、红色领结、深蓝百褶裙", accessoriesEn: "small star hair clip", accessoriesZh: "星星小发夹" },
  graduate: { group: "school", nameEn: "Graduate", nameZh: "毕业生", face: "joy_tears", skin: SKIN.medium, top: [28, 30, 38], trim: [16, 18, 24], accent: [234, 180, 40], pants: [28, 30, 38], shoes: [26, 28, 32], outfitStyle: "grad_gown", hat: "grad_cap", outfitEn: "black graduation gown with a gold stole", outfitZh: "黑色学位袍、金色披肩带", accessoriesEn: "black square graduation cap with a gold tassel", accessoriesZh: "黑色学士帽、金色流苏" },
  nerd: { group: "school", nameEn: "Study Nerd", nameZh: "学霸", face: "thinking", skin: SKIN.light, top: [230, 214, 170], trim: [168, 140, 92], accent: [120, 56, 40], pants: [110, 84, 60], shoes: [80, 56, 40], outfitStyle: "vest", hairStyle: "side_part", hairColor: [60, 40, 26], features: ["glasses"], outfitEn: "argyle sweater vest over a shirt, brown trousers", outfitZh: "菱格毛衣背心配衬衫、棕色长裤", accessoriesEn: "big round glasses", accessoriesZh: "大圆眼镜" },
  skater: { group: "city", nameEn: "Skater", nameZh: "滑板少年", face: "cool", skin: SKIN.tan, top: [24, 26, 32], trim: [240, 240, 240], accent: [255, 90, 40], pants: [86, 96, 110], shoes: [244, 244, 240], sleeves: "short", outfitStyle: "skate_tee", hat: "beanie", hatColor: [255, 90, 40], outfitEn: "black tee with an orange flame print and checker hem, gray cargo pants", outfitZh: "黑T恤印橙色火焰、棋盘格下摆、灰色工装裤", accessoriesEn: "orange beanie", accessoriesZh: "橙色毛线帽" },
  gamer: { group: "city", nameEn: "Gamer", nameZh: "游戏宅", face: "sus", skin: SKIN.light, top: [76, 52, 160], trim: [50, 32, 118], accent: [56, 220, 200], pants: [32, 36, 48], shoes: [244, 246, 250], outfitStyle: "hoodie", details: ["hood", "kangaroo", "controller"], hat: "headphones", hatColor: [40, 44, 54], hairStyle: "messy", hairColor: [40, 30, 26], outfitEn: "purple hoodie with a cyan game-pad print, dark joggers", outfitZh: "紫色卫衣印青色手柄图案、深色运动裤", accessoriesEn: "black gaming headset", accessoriesZh: "黑色游戏耳机" },
  tracksuit: { group: "city", nameEn: "Tracksuit Bro", nameZh: "运动套装大哥", face: "man_face", skin: SKIN.light, top: [30, 40, 120], trim: [20, 26, 80], accent: [250, 250, 252], pants: [30, 40, 120], shoes: [250, 250, 252], outfitStyle: "tracksuit", hairStyle: "buzz", hairColor: [40, 30, 24], outfitEn: "blue zip tracksuit with three white side stripes on sleeves and legs", outfitZh: "蓝色拉链运动套装、袖子和裤腿三道白条", accessoriesEn: "none", accessoriesZh: "无" },
  puffer: { group: "city", nameEn: "Winter Puffer", nameZh: "羽绒服", face: "chill", skin: SKIN.light, top: [236, 96, 60], trim: [190, 70, 40], accent: [40, 44, 54], pants: [40, 44, 54], shoes: [240, 236, 224], outfitStyle: "puffer", hat: "beanie", hatColor: [240, 236, 224], outfitEn: "orange quilted puffer jacket with horizontal channels, dark pants", outfitZh: "橙色绗缝羽绒服、横向压线、深色长裤", accessoriesEn: "cream beanie", accessoriesZh: "米白毛线帽" },
  idol: { group: "city", nameEn: "Stage Idol", nameZh: "舞台偶像", face: "wink", skin: SKIN.light, top: [236, 72, 153], trim: [190, 40, 120], accent: [255, 230, 120], pants: [24, 26, 34], shoes: [250, 250, 252], outfitStyle: "idol", hairStyle: "ponytail", hairColor: [250, 160, 200], hat: "headset_mic", outfitEn: "hot pink sequin stage jacket with gold sparkles, black pants", outfitZh: "亮粉色亮片舞台外套、金色闪片、黑裤", accessoriesEn: "headset microphone", accessoriesZh: "头戴麦克风" },
  baller: { group: "city", nameEn: "Hooper", nameZh: "篮球少年", face: "determined", skin: SKIN.brown, top: [214, 40, 52], trim: [250, 250, 252], accent: [250, 250, 252], pants: [214, 40, 52], shoes: [250, 250, 252], sleeves: "none", outfitStyle: "baller", legStyle: "shorts", hat: "sweatband", hatColor: [250, 250, 252], outfitEn: "red basketball tank with white trim and a star, red shorts", outfitZh: "红色篮球背心白边和星星、红色短裤", accessoriesEn: "white headband", accessoriesZh: "白色运动发带" },
  grandma: { group: "city", nameEn: "Grandma", nameZh: "奶奶", face: "happy", skin: SKIN.light, top: [176, 120, 168], trim: [130, 84, 124], accent: [236, 230, 220], pants: [90, 80, 100], shoes: [80, 60, 50], outfitStyle: "cardigan", details: ["buttons"], hairStyle: "bun", hairColor: [214, 214, 222], features: ["glasses", "blush"], outfitEn: "lilac knit cardigan with buttons over a cream blouse, plum pants", outfitZh: "淡紫针织开衫带纽扣、米白内衬、深紫长裤", accessoriesEn: "reading glasses, white bun", accessoriesZh: "老花镜、白发丸子头" },
  grandpa: { group: "city", nameEn: "Grandpa", nameZh: "爷爷", face: "chill", skin: SKIN.light, top: [120, 140, 110], trim: [84, 100, 76], accent: [236, 230, 210], pants: [110, 96, 80], shoes: [70, 50, 40], outfitStyle: "vest", hairStyle: "side_part", hairColor: [222, 222, 226], features: ["glasses", "mustache"], hat: "flat_cap", hatColor: [110, 96, 80], outfitEn: "sage argyle sweater vest, brown trousers", outfitZh: "灰绿菱格毛衣背心、棕色长裤", accessoriesEn: "flat cap, glasses, white mustache", accessoriesZh: "鸭舌平帽、眼镜、白胡子" },

  // ---------- fantasy and adventure ----------
  ninja: { group: "fantasy", nameEn: "Ninja", nameZh: "忍者", face: "determined", skin: SKIN.light, top: [30, 32, 40], trim: [18, 20, 26], accent: [210, 36, 48], pants: [30, 32, 40], shoes: [18, 20, 26], outfitStyle: "ninja", hat: "ninja_headband", hatColor: [210, 36, 48], back: "katana", outfitEn: "black wrap-front ninja outfit with a red sash and wrapped shins", outfitZh: "黑色交领忍者服、红色腰带、绑腿", accessoriesEn: "red headband with tails, sword on the back", accessoriesZh: "带飘带的红头带、背后长刀" },
  pirate: { group: "fantasy", nameEn: "Pirate Captain", nameZh: "海盗船长", face: "evil", skin: SKIN.tan, top: [244, 238, 226], trim: [60, 40, 30], accent: [190, 36, 40], pants: [46, 40, 36], shoes: [40, 28, 20], outfitStyle: "pirate", hat: "pirate_hat", hairStyle: "long", hairColor: [40, 26, 18], features: ["beard"], outfitEn: "white ruffled shirt under a dark vest, red sash, dark breeches with boots", outfitZh: "白色荷叶边衬衫外套深色马甲、红腰带、深色马裤配靴", accessoriesEn: "black bicorne pirate hat, beard", accessoriesZh: "黑色双角海盗帽、络腮胡" },
  knight: { group: "fantasy", nameEn: "Knight", nameZh: "骑士", face: "determined", skin: SKIN.light, top: SILVER, trim: [140, 150, 166], accent: [36, 84, 190], pants: [150, 160, 176], shoes: [110, 118, 132], outfitStyle: "knight", hat: "knight_helmet", back: "cape", backColor: [36, 84, 190], outfitEn: "silver armor with a blue tabard and gold diamond emblem, silver leg plates", outfitZh: "银色盔甲配蓝色罩袍和金色菱形纹章、银色护腿", accessoriesEn: "open-face knight helmet with a plume, blue cape", accessoriesZh: "带羽饰的开面骑士头盔、蓝色披风" },
  wizard: { group: "fantasy", nameEn: "Wizard", nameZh: "巫师", face: "thinking", skin: SKIN.light, top: [76, 56, 170], trim: [50, 36, 120], accent: GOLD, pants: [76, 56, 170], shoes: [40, 30, 80], outfitStyle: "wizard_robe", hat: "wizard_hat", hatColor: [76, 56, 170], features: ["beard"], hairStyle: "long", hairColor: [230, 230, 236], outfitEn: "violet star-print robe with gold trim down the front", outfitZh: "紫色星星图案长袍、前襟金边", accessoriesEn: "tall pointed wizard hat, long white beard", accessoriesZh: "高尖巫师帽、白色长胡子" },
  witch: { group: "fantasy", nameEn: "Witch", nameZh: "女巫", face: "evil", skin: SKIN.green, top: [34, 30, 44], trim: [20, 18, 26], accent: [150, 70, 200], pants: [34, 30, 44], shoes: [20, 18, 26], outfitStyle: "wizard_robe", hat: "wizard_hat", hatColor: [24, 22, 30], hairStyle: "long", hairColor: [120, 60, 170], outfitEn: "black robe with purple moon prints", outfitZh: "黑色长袍印紫色月亮", accessoriesEn: "black pointed witch hat with a purple band", accessoriesZh: "黑色尖顶女巫帽配紫色帽带" },
  vampire: { group: "fantasy", nameEn: "Vampire", nameZh: "吸血鬼", face: "smirk", skin: [222, 226, 236], top: [22, 22, 28], trim: [150, 20, 36], accent: [250, 250, 252], pants: [22, 22, 28], shoes: [12, 12, 16], outfitStyle: "vampire", hairStyle: "side_part", hairColor: [18, 18, 22], back: "cape", backColor: [150, 20, 36], outfitEn: "black suit with a white ruffle shirt and red high collar", outfitZh: "黑色礼服、白色荷叶领衬衫、红色高领", accessoriesEn: "long cape with red lining", accessoriesZh: "红色内衬长披风" },
  skeleton: { group: "fantasy", nameEn: "Skeleton", nameZh: "骷髅", face: "dead", skin: SKIN.bone, top: [24, 24, 28], trim: [14, 14, 16], accent: SKIN.bone, pants: [24, 24, 28], shoes: [14, 14, 16], outfitStyle: "skeleton", outfitEn: "black bodysuit printed with white bones (ribs, spine, arm and leg bones)", outfitZh: "黑色紧身衣印白色骨骼（肋骨、脊柱、四肢骨头）", accessoriesEn: "none", accessoriesZh: "无" },
  robot: { group: "fantasy", nameEn: "Robot", nameZh: "机器人", face: "surprised", skin: [176, 186, 200], top: [150, 162, 180], trim: [100, 110, 128], accent: [56, 220, 255], pants: [120, 130, 148], shoes: [80, 88, 104], outfitStyle: "robot", hat: "antenna", outfitEn: "gray metal plating with rivets and a glowing chest display", outfitZh: "灰色金属装甲、铆钉、胸前发光屏", accessoriesEn: "antenna with a red ball", accessoriesZh: "顶着红球的天线" },
  alien: { group: "fantasy", nameEn: "Alien", nameZh: "外星人", face: "sus", skin: [126, 220, 120], top: [190, 196, 210], trim: [120, 126, 140], accent: [126, 220, 120], pants: [190, 196, 210], shoes: [120, 126, 140], outfitStyle: "astronaut", hat: "alien_antennae", outfitEn: "silver jumpsuit with a green chest panel", outfitZh: "银色连体服、绿色胸前面板", accessoriesEn: "two bobbing antennae", accessoriesZh: "两根晃动的触角" },
  zombie_cop: { group: "fantasy", nameEn: "Zombie Cop", nameZh: "僵尸警察", face: "sick", skin: SKIN.green, top: [30, 56, 128], trim: [18, 32, 78], accent: [250, 204, 21], pants: [24, 34, 68], sleeves: "short", outfitStyle: "police", hat: "cap_navy", details: ["star_gold", "torn"], outfitEn: "torn navy police shirt, ragged sleeves", outfitZh: "破烂的深蓝警服、撕裂袖口", accessoriesEn: "navy cap", accessoriesZh: "深蓝警帽" },
  cowboy: { group: "fantasy", nameEn: "Cowboy", nameZh: "牛仔", face: "smirk", skin: SKIN.tan, top: [180, 60, 44], trim: [120, 76, 44], accent: GOLD, pants: [58, 96, 164], shoes: [110, 66, 36], outfitStyle: "western", hat: "cowboy_hat", hairStyle: "short", hairColor: [110, 70, 40], features: ["mustache"], outfitEn: "red shirt under a brown leather vest, neckerchief, sheriff star, jeans with a big buckle", outfitZh: "红衬衫外套棕色皮马甲、领巾、警长星、牛仔裤配大皮带扣", accessoriesEn: "brown cowboy hat", accessoriesZh: "棕色牛仔帽" },
  viking: { group: "fantasy", nameEn: "Viking", nameZh: "维京战士", face: "rage", skin: SKIN.light, top: [120, 84, 56], trim: [80, 54, 36], accent: [180, 180, 190], pants: [70, 60, 54], shoes: [60, 40, 28], outfitStyle: "viking", hat: "viking_helmet", hairStyle: "long", hairColor: [214, 140, 60], features: ["beard"], outfitEn: "brown fur-trimmed tunic with a belt, dark pants with wraps", outfitZh: "棕色毛边上衣系腰带、深色绑腿裤", accessoriesEn: "horned helmet, braided ginger beard", accessoriesZh: "牛角头盔、姜黄色大胡子" },
  hanfu_scholar: { group: "fantasy", nameEn: "Hanfu Scholar", nameZh: "汉服书生", face: "chill", skin: SKIN.light, top: [214, 232, 236], trim: [70, 110, 140], accent: [70, 110, 140], pants: [214, 232, 236], shoes: [30, 32, 40], outfitStyle: "hanfu", hairStyle: "bun", hairColor: [26, 22, 20], hat: "hair_pin", outfitEn: "pale blue cross-collar hanfu robe with dark trim and a wide sash", outfitZh: "浅蓝交领汉服长袍、深色衣缘、宽腰带", accessoriesEn: "topknot with a hairpin", accessoriesZh: "发髻插发簪" },
  qipao_lady: { group: "fantasy", nameEn: "Qipao", nameZh: "旗袍", face: "smile", skin: SKIN.light, top: [196, 30, 48], trim: GOLD, accent: GOLD, pants: [196, 30, 48], shoes: [30, 26, 30], sleeves: "short", outfitStyle: "qipao", legStyle: "skirt", hairStyle: "bob", hairColor: [24, 20, 20], hat: "flower", hatColor: [250, 230, 120], outfitEn: "red qipao with a mandarin collar, diagonal gold piping and frog buttons, small floral dots", outfitZh: "红色旗袍、立领、斜襟金色滚边和盘扣、小碎花", accessoriesEn: "flower hair clip", accessoriesZh: "花朵发夹" },
  kungfu: { group: "fantasy", nameEn: "Kung Fu Master", nameZh: "功夫大师", face: "determined", skin: SKIN.light, top: [250, 248, 240], trim: [30, 30, 36], accent: [30, 30, 36], pants: [30, 30, 36], shoes: [30, 30, 36], outfitStyle: "kungfu", hairStyle: "buzz", hairColor: [30, 26, 24], outfitEn: "white tang jacket with black frog-button rows and black trousers", outfitZh: "白色唐装配黑色盘扣排、黑色功夫裤", accessoriesEn: "none", accessoriesZh: "无" },

  // ---------- heroes and royals ----------
  superhero: { group: "heroes", nameEn: "Superhero", nameZh: "超级英雄", face: "determined", skin: SKIN.light, top: [36, 84, 214], trim: [24, 56, 150], accent: [250, 204, 21], pants: [36, 84, 214], shoes: [214, 36, 48], outfitStyle: "superhero", hairStyle: "short", hairColor: [26, 22, 20], back: "cape", backColor: [214, 36, 48], outfitEn: "blue hero suit with a gold lightning-bolt emblem, red belt and boots", outfitZh: "蓝色英雄服、金色闪电胸标、红色腰带和靴子", accessoriesEn: "red cape", accessoriesZh: "红色披风" },
  villain: { group: "heroes", nameEn: "Supervillain", nameZh: "大反派", face: "evil", skin: [190, 200, 214], top: [60, 24, 90], trim: [30, 10, 50], accent: [130, 220, 60], pants: [30, 10, 50], shoes: [130, 220, 60], outfitStyle: "superhero", hairStyle: "spiky", hairColor: [130, 220, 60], back: "cape", backColor: [30, 10, 50], outfitEn: "purple villain suit with a green lightning emblem, green boots", outfitZh: "紫色反派服、绿色闪电胸标、绿色靴子", accessoriesEn: "dark cape", accessoriesZh: "深色披风" },
  king: { group: "heroes", nameEn: "King", nameZh: "国王", face: "smirk", skin: SKIN.light, top: [170, 24, 40], trim: [250, 248, 244], accent: GOLD, pants: [110, 16, 30], shoes: [60, 30, 20], outfitStyle: "royal_robe", hat: "crown", features: ["beard"], hairStyle: "short", hairColor: [120, 80, 40], back: "cape", backColor: [170, 24, 40], outfitEn: "red royal robe with white spotted fur trim and gold buttons", outfitZh: "红色王袍、带黑点的白色毛边、金纽扣", accessoriesEn: "gold crown, red cape", accessoriesZh: "金色皇冠、红色披风" },
  princess: { group: "heroes", nameEn: "Princess", nameZh: "公主", face: "heart_eyes", skin: SKIN.light, top: [248, 150, 196], trim: [214, 96, 150], accent: [255, 255, 255], pants: [248, 150, 196], shoes: [250, 220, 120], sleeves: "short", outfitStyle: "gown", legStyle: "skirt", hairStyle: "long", hairColor: [250, 214, 110], hat: "tiara", outfitEn: "pink ball gown with a sweetheart bodice, pearl necklace and puffy short sleeves", outfitZh: "粉色舞会礼服、心形领口、珍珠项链、泡泡短袖", accessoriesEn: "small gold tiara", accessoriesZh: "金色小皇冠" },
  angel: { group: "heroes", nameEn: "Angel", nameZh: "天使", face: "happy", skin: SKIN.light, top: [252, 252, 250], trim: [232, 220, 180], accent: GOLD, pants: [252, 252, 250], shoes: [250, 220, 120], outfitStyle: "robe", hairStyle: "curly", hairColor: [250, 220, 140], hat: "halo", back: "angel_wings", outfitEn: "white robe with a gold rope belt", outfitZh: "白色长袍配金色绳腰带", accessoriesEn: "golden halo, white feathered wings", accessoriesZh: "金色光环、白色羽毛翅膀" },
  devil: { group: "heroes", nameEn: "Little Devil", nameZh: "小恶魔", face: "evil", skin: SKIN.red, top: [40, 24, 30], trim: [20, 10, 14], accent: [255, 80, 60], pants: [40, 24, 30], shoes: [20, 10, 14], outfitStyle: "robe", hat: "devil_horns", back: "bat_wings", backColor: [120, 22, 34], outfitEn: "black robe with a red belt", outfitZh: "黑色长袍配红腰带", accessoriesEn: "small red horns, bat wings", accessoriesZh: "红色小犄角、蝙蝠翅膀" },
  fairy: { group: "heroes", nameEn: "Fairy", nameZh: "小仙子", face: "star_eyes", skin: SKIN.light, top: [150, 220, 170], trim: [96, 180, 120], accent: [255, 200, 230], pants: [150, 220, 170], shoes: [255, 200, 230], sleeves: "none", outfitStyle: "gown", legStyle: "skirt", hairStyle: "pigtails", hairColor: [250, 170, 210], hat: "flower", hatColor: [255, 200, 230], back: "fairy_wings", outfitEn: "mint petal dress", outfitZh: "薄荷绿花瓣连衣裙", accessoriesEn: "flower crown clip, translucent fairy wings", accessoriesZh: "花朵发饰、透明仙子翅膀" },

  // ---------- cute and seasonal ----------
  cat_kid: { group: "cute", nameEn: "Cat Hoodie", nameZh: "猫耳卫衣", face: "cute", skin: SKIN.light, top: [250, 250, 252], trim: [220, 224, 232], accent: [250, 160, 190], pants: [60, 64, 80], shoes: [250, 160, 190], outfitStyle: "hoodie", details: ["hood", "kangaroo", "paw"], hat: "cat_ears", hatColor: [250, 250, 252], hairStyle: "bob", hairColor: [60, 40, 30], features: ["blush"], outfitEn: "white hoodie with a pink paw print", outfitZh: "白色卫衣印粉色猫爪", accessoriesEn: "white cat ears with pink insides", accessoriesZh: "粉色内耳的白色猫耳" },
  bunny_kid: { group: "cute", nameEn: "Bunny Onesie", nameZh: "兔兔连体衣", face: "happy", skin: SKIN.light, top: [250, 214, 226], trim: [236, 170, 196], accent: [255, 255, 255], pants: [250, 214, 226], shoes: [255, 255, 255], outfitStyle: "onesie", hat: "bunny_ears", hatColor: [250, 214, 226], outfitEn: "pink bunny onesie with a white belly patch", outfitZh: "粉色兔子连体衣、白色肚皮", accessoriesEn: "tall bunny ears", accessoriesZh: "长长的兔耳朵" },
  bear_kid: { group: "cute", nameEn: "Bear Onesie", nameZh: "小熊连体衣", face: "smile", skin: SKIN.light, top: [150, 100, 62], trim: [110, 70, 40], accent: [236, 210, 170], pants: [150, 100, 62], shoes: [110, 70, 40], outfitStyle: "onesie", hat: "bear_ears", hatColor: [150, 100, 62], outfitEn: "brown bear onesie with a tan belly patch", outfitZh: "棕色小熊连体衣、浅棕肚皮", accessoriesEn: "round bear ears", accessoriesZh: "圆圆的熊耳朵" },
  dino_kid: { group: "cute", nameEn: "Dino Hoodie", nameZh: "恐龙卫衣", face: "laugh", skin: SKIN.light, top: [110, 196, 90], trim: [70, 150, 60], accent: [250, 220, 80], pants: [60, 64, 80], shoes: [250, 220, 80], outfitStyle: "dino", hat: "dino_spikes", hatColor: [250, 220, 80], outfitEn: "green dinosaur hoodie with a yellow belly and back spikes", outfitZh: "绿色恐龙卫衣、黄色肚皮", accessoriesEn: "yellow dino spikes on the hood", accessoriesZh: "帽顶黄色恐龙背刺" },
  propeller_kid: { group: "cute", nameEn: "Propeller Kid", nameZh: "竹蜻蜓小孩", face: "laugh", skin: SKIN.yellow, top: [250, 200, 40], trim: [214, 160, 20], accent: [40, 120, 220], pants: [40, 120, 220], shoes: [214, 40, 48], sleeves: "short", outfitStyle: "jersey", legStyle: "shorts", hat: "propeller_cap", outfitEn: "yellow tee, blue shorts, red sneakers", outfitZh: "黄色T恤、蓝色短裤、红色球鞋", accessoriesEn: "rainbow propeller beanie", accessoriesZh: "彩虹竹蜻蜓帽" },
  santa: { group: "cute", nameEn: "Santa", nameZh: "圣诞老人", face: "laugh", skin: SKIN.light, top: [210, 30, 40], trim: [250, 250, 248], accent: GOLD, pants: [210, 30, 40], shoes: [26, 26, 30], outfitStyle: "santa", hat: "santa_hat", features: ["beard", "blush"], hairStyle: "short", hairColor: [250, 250, 250], back: "gift_sack", outfitEn: "red suit with white fur trim and a black belt with a gold buckle", outfitZh: "红色圣诞服、白色毛边、黑腰带金扣", accessoriesEn: "red hat with a white pompom, gift sack", accessoriesZh: "白绒球红帽、礼物袋" },
  snowman: { group: "cute", nameEn: "Snow Buddy", nameZh: "雪人", face: "happy", skin: [246, 248, 252], top: [246, 248, 252], trim: [214, 220, 232], accent: [210, 40, 50], pants: [246, 248, 252], shoes: [214, 220, 232], sleeves: "none", outfitStyle: "snowman", hat: "tophat", outfitEn: "white body with black coal buttons and a red scarf", outfitZh: "白色身体、黑色煤球纽扣、红围巾", accessoriesEn: "black top hat", accessoriesZh: "黑色礼帽" },
  pumpkin: { group: "cute", nameEn: "Pumpkin Kid", nameZh: "南瓜小孩", face: "evil", skin: SKIN.light, top: [250, 130, 30], trim: [200, 96, 20], accent: [30, 26, 24], pants: [40, 36, 40], shoes: [30, 26, 24], outfitStyle: "pumpkin", hat: "sprout", hatColor: [70, 150, 60], outfitEn: "orange pumpkin costume with a black jack-o-lantern grin print", outfitZh: "橙色南瓜装、黑色南瓜灯笑脸图案", accessoriesEn: "green stem sprout", accessoriesZh: "绿色南瓜蒂" },
  party: { group: "cute", nameEn: "Party Kid", nameZh: "派对达人", face: "star_eyes", skin: SKIN.brown, top: [70, 200, 230], trim: [40, 150, 190], accent: [250, 90, 160], pants: [40, 44, 60], shoes: [250, 250, 252], sleeves: "short", outfitStyle: "confetti", hat: "party_hat", outfitEn: "cyan tee covered in confetti dots", outfitZh: "青色T恤满是彩色纸屑圆点", accessoriesEn: "striped party cone hat", accessoriesZh: "条纹派对尖帽" },
  sprout_kid: { group: "cute", nameEn: "Little Sprout", nameZh: "小豆芽", face: "cute", skin: SKIN.yellow, top: [140, 210, 110], trim: [100, 170, 80], accent: [255, 255, 255], pants: [236, 226, 196], shoes: [110, 70, 40], sleeves: "short", outfitStyle: "plain_tee", hat: "sprout", hatColor: [90, 190, 70], outfitEn: "leaf-green tee, cream shorts", outfitZh: "叶绿色T恤、米白短裤", accessoriesEn: "tiny green sprout on top of the head", accessoriesZh: "头顶小豆芽" }
};

// ---------- torso paint (tx, ty in [-1, 1]; front +z) ----------
const inEllipse = (x, y, rx, ry) => (x / rx) * (x / rx) + (y / ry) * (y / ry) < 1;
const neck = (tx, ty) => ty > 0.86 && Math.abs(tx) < 0.3;

export const TORSO_PAINTERS = {
  lab_coat(tx, ty, F, B, pal, col) {
    if (!F) return col;
    if (Math.abs(tx) < 0.3 && ty > -0.86) col = ty > 0.84 && Math.abs(tx) < 0.18 ? pal.skin : pal.accent;
    if (Math.abs(tx) < 0.07 && ty > -0.3 && ty < 0.82 && pal.accent) col = shade(pal.accent, 0.7);
    if (Math.abs(Math.abs(tx) - 0.3) < 0.04 && ty > -0.86) col = shade(pal.top, 0.82);
    if (ty > 0.1 && ty < 0.36 && tx > 0.42 && tx < 0.74) col = Math.abs(ty - 0.36) < 0.035 ? shade(pal.top, 0.82) : col;
    if (Math.abs(tx - 0.52) < 0.022 && ty > 0.28 && ty < 0.48) col = [40, 90, 200];
    if (ty < -0.2 && ty > -0.5 && Math.abs(Math.abs(tx) - 0.6) < 0.2 && Math.abs(ty + 0.2) < 0.035) col = shade(pal.top, 0.82);
    return col;
  },
  scrubs(tx, ty, F, B, pal, col) {
    if (!F) return col;
    const vDepth = 0.98 - Math.abs(tx) * 1.15;
    if (ty > 0.5 && ty > vDepth && Math.abs(tx) < 0.42) col = pal.skin;
    else if (ty > 0.46 && Math.abs(ty - vDepth) < 0.05 && Math.abs(tx) < 0.44) col = pal.trim;
    if (tx < -0.36 && tx > -0.72 && ty < 0.42 && ty > 0.12) col = Math.abs(ty - 0.42) < 0.04 ? pal.trim : shade(pal.top, 0.94);
    return col;
  },
  firefighter(tx, ty, F, B, pal, col) {
    if (Math.abs(ty + 0.45) < 0.07 || (Math.abs(ty - 0.15) < 0.07 && B)) col = Math.abs(ty + 0.45) < 0.03 || Math.abs(ty - 0.15) < 0.03 ? SILVER : REFLECT;
    if (F && Math.abs(tx) < 0.05 && ty > -0.86) col = [60, 46, 26];
    if (F) for (const by of [0.55, 0.1, -0.2]) if (Math.abs(tx - 0.12) < 0.07 && Math.abs(ty - by) < 0.04) col = [40, 40, 44];
    return col;
  },
  astronaut(tx, ty, F, B, pal, col) {
    if (F) {
      if (Math.abs(tx) < 0.36 && ty > -0.4 && ty < 0.3) {
        col = Math.abs(tx) > 0.32 || ty < -0.36 || ty > 0.26 ? pal.trim : [70, 78, 96];
        const lights = [[-0.2, 0.08, [255, 80, 80]], [0, 0.08, [255, 210, 60]], [0.2, 0.08, [80, 230, 120]], [-0.2, -0.18, pal.accent], [0.2, -0.18, pal.accent]];
        for (const [lx, ly, lc] of lights) if (hyp2(tx - lx, ty - ly) < 0.07) col = lc;
        if (Math.abs(ty + 0.18) < 0.035 && Math.abs(tx) < 0.1) col = [220, 226, 236];
      }
      if (hyp2(tx + 0.58, ty - 0.55) < 0.17) col = hyp2(tx + 0.58, ty - 0.55) < 0.12 ? pal.accent : WHITE;
    }
    if (Math.abs(ty + 0.7) < 0.05) col = pal.trim;
    return col;
  },
  ninja(tx, ty, F, B, pal, col) {
    if (F) {
      // Wrap-front: left panel over right, a lighter inner layer at the V.
      const vEdge = 0.95 - Math.abs(tx + 0.05) * 1.6;
      if (ty > vEdge && Math.abs(tx) < 0.5 && ty > 0.3) col = shade(pal.top, 1.5);
      if (Math.abs(ty - (tx * 1.2 + 0.4)) < 0.045 && ty > -0.3) col = shade(pal.top, 0.7);
    }
    if (ty < -0.42 && ty > -0.72) col = Math.abs(ty + 0.57) < 0.018 ? shade(pal.accent, 0.8) : pal.accent;
    if (F && ty < -0.72 && Math.abs(tx - 0.3) < 0.08) col = pal.accent;
    return col;
  },
  pirate(tx, ty, F, B, pal, col) {
    // Vest over the shirt: dark panels on the sides and the back, shirt open V in the middle.
    if (!F || Math.abs(tx) > 0.42) col = pal.trim;
    if (F && Math.abs(tx) <= 0.42) {
      col = pal.top;
      if (ty > 0.2 && Math.abs(tx) < (ty - 0.2) * 0.45) col = pal.skin;
      if (Math.abs(Math.abs(tx) - (ty - 0.2) * 0.45) < 0.03 && ty > 0.2) col = shade(pal.top, 0.82);
      if (Math.abs(tx) < 0.06 && ty < 0.2 && ty > -0.4 && Math.abs(((ty + 1) * 8) % 1 - 0.5) < 0.2) col = shade(pal.top, 0.85);
    }
    if (ty < -0.45 && ty > -0.72) col = Math.abs(tx - 0.5) < 0.12 && F ? shade(pal.accent, 0.8) : pal.accent;
    if (F && ty < -0.72 && Math.abs(tx - 0.5) < 0.06) col = pal.accent;
    return col;
  },
  knight(tx, ty, F, B, pal, col) {
    // Chainmail dots on the sides, tabard down the front with a gold diamond.
    if (Math.abs(((tx + 1) * 12) % 1 - 0.5) < 0.2 && Math.abs(((ty + 1) * 12) % 1 - 0.5) < 0.2) col = shade(pal.top, 0.82);
    if (F && Math.abs(tx) < 0.44 && ty > -0.95 && ty < 0.86) {
      col = pal.accent;
      if (Math.abs(Math.abs(tx) - 0.44) < 0.04) col = GOLD;
      if (Math.abs(tx) + Math.abs(ty - 0.2) * 0.75 < 0.2) col = GOLD;
      if (Math.abs(tx) + Math.abs(ty - 0.2) * 0.75 < 0.12) col = pal.accent;
    }
    if (Math.abs(ty + 0.55) < 0.06) col = Math.abs(tx) < 0.1 && F ? GOLD : [70, 50, 34];
    return col;
  },
  wizard_robe(tx, ty, F, B, pal, col) {
    if (F && Math.abs(tx) < 0.07 && ty > -1) col = pal.accent;
    const sx = ((tx + 1) * 2.5) % 1 - 0.5;
    const sy = ((ty + 1) * 2.5 + Math.floor((tx + 1) * 2.5) * 0.5) % 1 - 0.5;
    const r = hyp2(sx, sy);
    const isMoon = pal.accent && pal.top[0] < 60;
    if (Math.abs(tx) > 0.14 || !F) {
      if (isMoon) {
        if (r < 0.2 && hyp2(sx + 0.08, sy - 0.06) > 0.16) col = pal.accent;
      } else {
        const a = Math.atan2(sy, sx);
        if (r < 0.1 + 0.08 * Math.cos(a * 5)) col = pal.accent;
      }
    }
    if (Math.abs(ty + 0.55) < 0.05) col = pal.accent;
    return col;
  },
  hanfu(tx, ty, F, B, pal, col) {
    if (F) {
      // Cross collar: right panel over left (y-shape), edged with the trim colour.
      const edge = ty - (0.95 - (tx + 0.02) * 1.35);
      const inner = 0.95 + (tx - 0.02) * 1.35;
      if (tx < 0.02 && ty > inner) col = shade(pal.top, 1.08);
      if (Math.abs(edge) < 0.07 && ty > -0.4 && tx > -0.45) col = pal.trim;
      if (Math.abs(ty - inner) < 0.05 && tx < 0.02 && ty > 0.55) col = pal.trim;
    }
    if (ty < -0.3 && ty > -0.62) col = Math.abs(ty + 0.46) < 0.02 ? shade(pal.accent, 1.25) : pal.accent;
    if (F && ty < -0.62 && Math.abs(tx - 0.08) < 0.05) col = pal.accent;
    return col;
  },
  qipao(tx, ty, F, B, pal, col) {
    // Small floral dots everywhere, a mandarin collar and a curved diagonal opening with frog buttons.
    const fx = ((tx + 1) * 5) % 1 - 0.5;
    const fy = ((ty + 1) * 5 + Math.floor((tx + 1) * 5) * 0.5) % 1 - 0.5;
    if (hyp2(fx, fy) < 0.13) col = shade(pal.top, 1.22);
    if (ty > 0.82) col = Math.abs(ty - 0.82) < 0.04 ? pal.trim : pal.top;
    if (F) {
      const curve = 0.82 - (tx > 0 ? Math.pow(tx / 0.9, 1.6) * 0.58 : 1e9);
      if (Math.abs(ty - curve) < 0.035 && tx > 0 && tx < 0.95) col = pal.trim;
      for (const k of [0.25, 0.55, 0.85]) if (hyp2(tx - k, ty - (0.82 - Math.pow(k / 0.9, 1.6) * 0.58)) < 0.05) col = pal.accent;
      if (hyp2(tx, ty - 0.82) < 0.05) col = pal.accent;
    }
    return col;
  },
  sailor(tx, ty, F, B, pal, col) {
    if (F) {
      const vDepth = 0.95 - Math.abs(tx) * 1.4;
      if (ty > vDepth && Math.abs(tx) < 0.62) col = Math.abs(tx) < 0.2 && ty > 0.78 ? pal.skin : pal.trim;
      if (ty > vDepth && Math.abs(tx) < 0.62 && Math.abs(ty - vDepth) < 0.06 && ty < 0.94) col = WHITE;
      // Ribbon bow at the V point.
      const bx = tx;
      const by = ty - 0.36;
      if (Math.abs(by) < 0.1 && Math.abs(bx) < 0.2 && Math.abs(by) < Math.abs(bx) * 0.7 + 0.03) col = pal.accent;
      if (by < -0.05 && by > -0.38 && Math.abs(bx) < 0.05 + (-0.05 - by) * 0.18 && Math.abs(bx) > (-0.05 - by) * 0.1) col = pal.accent;
    }
    if (B && ty > 0.2) col = Math.abs(ty - 0.24) < 0.05 || Math.abs(Math.abs(tx) - 0.8) < 0.04 ? WHITE : pal.trim;
    return col;
  },
  blazer(tx, ty, F, B, pal, col) {
    if (!F) return col;
    const vHalf = ty > -0.2 ? 0.06 + (ty + 0.2) * 0.28 : -1;
    if (Math.abs(tx) < vHalf) col = Math.abs(tx) < 0.06 && ty < 0.9 ? pal.accent : WHITE;
    else if (Math.abs(Math.abs(tx) - vHalf) < 0.035) col = shade(pal.top, 0.7);
    if (tx > 0.42 && tx < 0.78 && Math.abs(ty - 0.5) < 0.12) col = hyp2(tx - 0.6, ty - 0.5) < 0.08 ? GOLD : shade(pal.top, 0.88);
    for (const by of [-0.35, -0.6]) if (hyp2(tx - 0.1, ty - by) < 0.04) col = GOLD;
    return col;
  },
  grad_gown(tx, ty, F, B, pal, col) {
    if (F && Math.abs(Math.abs(tx) - 0.24) < 0.1 && ty > -0.95) col = Math.abs(Math.abs(tx) - 0.24) > 0.08 ? shade(pal.accent, 0.8) : pal.accent;
    if (F && neck(tx, ty)) col = WHITE;
    if (F && Math.abs(tx) < 0.02 && ty < 0.8) col = shade(pal.top, 0.7);
    return col;
  },
  vest(tx, ty, F, B, pal, col) {
    // Argyle diamonds in the vest body, shirt collar and tie at the V.
    const ax = ((tx + 1) * 2.5) % 1 - 0.5;
    const ay = ((ty + 1) * 1.8) % 1 - 0.5;
    if (Math.abs(ax) + Math.abs(ay) * 0.7 < 0.3) col = pal.trim;
    if (Math.abs(Math.abs(ax) - Math.abs(ay) * 0.7) < 0.025) col = pal.accent;
    if (F) {
      const vHalf = ty > 0.2 ? (ty - 0.2) * 0.55 : -1;
      if (Math.abs(tx) < vHalf) col = Math.abs(tx) < 0.05 ? [120, 40, 40] : [244, 244, 238];
      else if (Math.abs(Math.abs(tx) - vHalf) < 0.04) col = shade(pal.top, 0.76);
    }
    if (ty < -0.78) col = shade(pal.top, 0.8);
    return col;
  },
  skate_tee(tx, ty, F, B, pal, col) {
    if (ty < -0.62) col = (Math.floor((tx + 1) * 8) + Math.floor((ty + 1) * 8)) % 2 ? pal.trim : BLACK;
    if (F) {
      const fy = ty + 0.5;
      const flameTop = 0.35 + Math.sin(tx * 11) * 0.18 + Math.cos(tx * 5) * 0.1;
      if (fy > 0 && fy < flameTop && Math.abs(tx) < 0.7) col = fy > flameTop - 0.12 ? [255, 200, 40] : pal.accent;
    }
    return col;
  },
  tracksuit(tx, ty, F, B, pal, col) {
    if (Math.abs(tx) > 0.82) col = Math.abs(((tx * 30) % 2)) < 0.7 ? pal.accent : col;
    if (F && Math.abs(tx) < 0.03 && ty > -0.86) col = SILVER;
    if (F && ty > 0.8 && Math.abs(tx) < 0.32) col = pal.trim;
    return col;
  },
  puffer(tx, ty, F, B, pal, col) {
    const band = ((ty + 1) * 3.2) % 1;
    if (band < 0.1) col = shade(pal.top, 0.74);
    else col = shade(pal.top, 0.92 + Math.sin(band * Math.PI) * 0.12);
    if (F && Math.abs(tx) < 0.03) col = [60, 64, 74];
    if (ty > 0.8) col = shade(pal.top, 0.8);
    return col;
  },
  idol(tx, ty, F, B, pal, col) {
    const sx = ((tx + 1) * 7) % 1 - 0.5;
    const sy = ((ty + 1) * 7 + Math.floor((tx + 1) * 7) * 0.5) % 1 - 0.5;
    if (Math.abs(sx) + Math.abs(sy) < 0.18 && ((Math.floor((tx + 1) * 7) + Math.floor((ty + 1) * 7)) % 3 === 0)) col = pal.accent;
    if (F && Math.abs(tx) < 0.24 && ty > -0.86) col = ty > 0.8 && Math.abs(tx) < 0.18 ? pal.skin : [250, 250, 252];
    if (F && Math.abs(Math.abs(tx) - 0.24) < 0.04) col = pal.accent;
    return col;
  },
  baller(tx, ty, F, B, pal, col) {
    if (F || B) {
      if (ty > 0.4 && Math.abs(tx) < 0.18 + (ty - 0.4) * 0.6) col = pal.skin;
      if (ty > 0.4 && Math.abs(Math.abs(tx) - (0.18 + (ty - 0.4) * 0.6)) < 0.05) col = pal.trim;
    }
    if (Math.abs(tx) > 0.86) col = pal.trim;
    if (F) {
      const a = Math.atan2(ty + 0.05, tx);
      if (hyp2(tx, ty + 0.05) < 0.2 + 0.11 * Math.cos(a * 5 - Math.PI / 2)) col = pal.trim;
    }
    return col;
  },
  cardigan(tx, ty, F, B, pal, col) {
    if (F && Math.abs(tx) < 0.16 && ty > -0.86) col = ty > 0.84 && Math.abs(tx) < 0.12 ? pal.skin : pal.accent;
    if (F && Math.abs(Math.abs(tx) - 0.16) < 0.04 && ty > -0.86) col = pal.trim;
    if (ty < -0.78) col = Math.sin(tx * 40) > 0 ? pal.trim : shade(pal.trim, 0.9);
    if (Math.abs(((tx + 1) * 10) % 1 - 0.5) < 0.08) col = shade(col, 0.95);
    return col;
  },
  vampire(tx, ty, F, B, pal, col) {
    if (ty > 0.74) col = pal.trim;
    if (F) {
      const vHalf = ty > -0.3 ? 0.08 + (ty + 0.3) * 0.2 : -1;
      if (Math.abs(tx) < vHalf && ty < 0.74) col = Math.abs(((ty + 1) * 9) % 1 - 0.5) < 0.12 ? shade(pal.accent, 0.86) : pal.accent;
      if (hyp2(tx, ty - 0.62) < 0.07) col = [200, 20, 40];
    }
    return col;
  },
  skeleton(tx, ty, F, B, pal, col) {
    const bone = pal.accent;
    if (Math.abs(tx) < 0.06 && ty > -0.9) return bone;
    if (F || B) {
      for (const ry of [0.55, 0.3, 0.05, -0.2]) {
        const bend = ry - Math.abs(tx) * 0.22;
        if (Math.abs(ty - bend) < 0.05 && Math.abs(tx) < 0.7 - (0.55 - ry) * 0.3) return bone;
      }
      if (ty < -0.52 && ty > -0.86 && Math.abs(tx) < 0.55 && hyp2(tx / 0.55, (ty + 0.62) / 0.3) < 1 && hyp2(tx / 0.25, (ty + 0.62) / 0.14) > 1) return bone;
    }
    return col;
  },
  robot(tx, ty, F, B, pal, col) {
    if (Math.abs(Math.abs(tx) - 0.5) < 0.02 || Math.abs(ty + 0.3) < 0.02) col = pal.trim;
    for (const rx of [-0.88, 0.88]) for (const ry of [0.86, -0.86]) if (hyp2(tx - rx, ty - ry) < 0.05) col = shade(pal.trim, 0.8);
    if (F && Math.abs(tx) < 0.36 && ty > 0.0 && ty < 0.6) {
      col = Math.abs(tx) > 0.32 || ty < 0.04 || ty > 0.56 ? pal.trim : [24, 36, 52];
      if (Math.abs(ty - 0.3 - Math.sin(tx * 18) * 0.1) < 0.03 && Math.abs(tx) < 0.3) col = pal.accent;
    }
    if (F) for (const [lx, c] of [[-0.25, [255, 80, 80]], [0, [255, 210, 60]], [0.25, [80, 230, 120]]]) if (hyp2(tx - lx, ty + 0.55) < 0.07) col = c;
    return col;
  },
  western(tx, ty, F, B, pal, col) {
    if (!F || Math.abs(tx) > 0.36) col = pal.trim;
    if (F && Math.abs(tx) <= 0.36) {
      // Neckerchief triangle on the shirt.
      if (ty > 0.5 && Math.abs(tx) < (ty - 0.5) * 0.9) col = [36, 90, 180];
    }
    if (F && Math.abs(Math.abs(tx) - 0.36) < 0.03) col = shade(pal.trim, 0.72);
    if (F) {
      const a = Math.atan2(ty - 0.3, tx + 0.62);
      if (hyp2(tx + 0.62, ty - 0.3) < 0.12 + 0.05 * Math.cos(a * 5)) col = GOLD;
    }
    if (ty < -0.58 && ty > -0.78) col = F && Math.abs(tx) < 0.16 ? GOLD : [70, 44, 26];
    return col;
  },
  viking(tx, ty, F, B, pal, col) {
    if (ty > 0.7) col = Math.abs(((tx + 1) * 14) % 1 - 0.5) < 0.25 ? [214, 196, 160] : [190, 170, 130];
    if (ty < -0.45 && ty > -0.65) col = F && Math.abs(tx) < 0.13 ? pal.accent : [60, 40, 28];
    if (F && Math.abs(ty - (0.7 - (tx + 0.6) * 1.0)) < 0.06 && tx > -0.6 && tx < 0.3) col = [60, 40, 28];
    return col;
  },
  superhero(tx, ty, F, B, pal, col) {
    if (F) {
      // Diamond badge with a lightning bolt.
      const dx = tx;
      const dy = ty - 0.28;
      if (Math.abs(dx) * 0.9 + Math.abs(dy) < 0.42) col = Math.abs(dx) * 0.9 + Math.abs(dy) > 0.36 ? shade(pal.accent, 0.8) : pal.top === pal.accent ? WHITE : shade(pal.top, 0.82);
      const bolt = (x, y) => {
        if (y > 0.04 && y < 0.24 && x > -0.08 - y * 0.2 && x < 0.04 - y * 0.2 + 0.08) return true;
        if (y > -0.04 && y < 0.04 && x > -0.12 && x < 0.12) return true;
        if (y < -0.04 && y > -0.24 && x > -0.04 - y * 0.2 - 0.08 && x < 0.08 - y * 0.2) return true;
        return false;
      };
      if (bolt(dx, dy)) col = pal.accent;
    }
    if (ty < -0.58 && ty > -0.78) col = F && Math.abs(tx) < 0.14 ? pal.accent : pal.shoes || pal.trim;
    return col;
  },
  royal_robe(tx, ty, F, B, pal, col) {
    const fur = (x, y) => (hyp2(((x + 1) * 6) % 1 - 0.5, ((y + 1) * 5) % 1 - 0.5) < 0.12 ? [30, 28, 30] : pal.trim);
    if (ty > 0.68) return fur(tx, ty);
    if (F && Math.abs(tx) < 0.18) return fur(tx, ty);
    if (F) for (const by of [0.4, 0.05, -0.3]) if (hyp2(Math.abs(tx) - 0.28, ty - by) < 0.05) col = pal.accent;
    if (ty < -0.86) return fur(tx, ty);
    return col;
  },
  gown(tx, ty, F, B, pal, col) {
    if (F) {
      // Sweetheart neckline: two arcs dipping in the middle.
      const top = 0.55 + Math.abs(Math.sin((tx + 0.0) * 4.5)) * 0.18 - (Math.abs(tx) < 0.06 ? 0.08 : 0);
      if (ty > top && Math.abs(tx) < 0.72) col = pal.skin;
      if (Math.abs(ty - top) < 0.045 && Math.abs(tx) < 0.72) col = pal.trim;
      for (let k = -3; k <= 3; k++) if (hyp2(tx - k * 0.085, ty - (0.88 - Math.abs(k) * 0.025)) < 0.035) col = [252, 250, 246];
    }
    if (B && ty > 0.55) col = pal.skin;
    if (Math.abs(ty + 0.32) < 0.06) col = pal.trim;
    if (ty < -0.38 && Math.sin(tx * 16) > 0.7) col = shade(pal.top, 0.9);
    return col;
  },
  robe(tx, ty, F, B, pal, col) {
    if (F && ty > 0.5 && Math.abs(tx) < (ty - 0.5) * 0.5) col = shade(pal.top, 0.9);
    if (Math.abs(ty + 0.4) < 0.05) col = pal.accent;
    if (F && ty < -0.4 && ty > -0.8 && Math.abs(tx - 0.2 - Math.sin(ty * 10) * 0.04) < 0.035) col = pal.accent;
    if (ty < -0.4 && Math.sin(tx * 14) > 0.8) col = shade(col, 0.92);
    return col;
  },
  onesie(tx, ty, F, B, pal, col) {
    if (F && inEllipse(tx, ty + 0.12, 0.48, 0.66)) col = pal.accent;
    if (F && Math.abs(tx) < 0.025 && ty > 0.2) col = shade(pal.top, 0.8);
    if (B && inEllipse(tx, ty + 0.85, 0.14, 0.14)) col = pal.accent;
    return col;
  },
  dino(tx, ty, F, B, pal, col) {
    if (F && inEllipse(tx, ty + 0.15, 0.46, 0.62)) col = Math.abs(((ty + 1) * 5) % 1 - 0.5) < 0.06 ? shade(pal.accent, 0.82) : pal.accent;
    if (B && Math.abs(tx) < 0.12) col = Math.abs(((ty + 1) * 4) % 1 - 0.5) * 2 < 1 - Math.abs(tx) / 0.12 ? pal.accent : col;
    if (!F && !B) col = (Math.floor((ty + 1) * 4) % 2) ? col : shade(col, 0.88);
    return col;
  },
  santa(tx, ty, F, B, pal, col) {
    if (F && Math.abs(tx) < 0.14) col = pal.trim;
    if (ty < -0.78 || ty > 0.84) col = pal.trim;
    if (ty < -0.42 && ty > -0.64) col = F && Math.abs(tx) < 0.18 ? (Math.abs(tx) < 0.1 && Math.abs(ty + 0.53) < 0.06 ? BLACK : pal.accent) : BLACK;
    return col;
  },
  snowman(tx, ty, F, B, pal, col) {
    if (ty > 0.62) col = Math.abs(((tx + 1) * 6) % 1 - 0.5) < 0.1 ? shade(pal.accent, 0.8) : pal.accent;
    if (F && tx > 0.3 && tx < 0.56 && ty > -0.2 && ty < 0.7) col = pal.accent;
    if (F) for (const by of [0.3, 0.0, -0.3, -0.6]) if (hyp2(tx, ty - by) < 0.075) col = BLACK;
    return col;
  },
  pumpkin(tx, ty, F, B, pal, col) {
    if (Math.abs(((tx + 1) * 3) % 1 - 0.5) < 0.04) col = pal.trim;
    if (F) {
      for (const s of [-1, 1]) {
        const ex = tx - s * 0.32;
        const ey = ty - 0.36;
        if (ey > -0.1 && ey < 0.12 && Math.abs(ex) < (0.12 - ey) * 0.9) col = pal.accent;
      }
      const g = ty + 0.25 - tx * tx * 0.45;
      const teeth = Math.abs(((tx + 1) * 4) % 1 - 0.5) < 0.18;
      if (g < 0.08 && g > -0.18 && Math.abs(tx) < 0.62 && !(teeth && g > 0.0)) col = pal.accent;
    }
    return col;
  },
  confetti(tx, ty, F, B, pal, col) {
    const cx = ((tx + 1) * 6) % 1 - 0.5;
    const cy = ((ty + 1) * 6 + Math.floor((tx + 1) * 6) * 0.37) % 1 - 0.5;
    const pick = (Math.floor((tx + 1) * 6) * 7 + Math.floor((ty + 1) * 6) * 3) % 4;
    const cols = [pal.accent, [250, 210, 50], [130, 220, 90], [250, 250, 252]];
    if (hyp2(cx, cy) < 0.17) col = cols[pick];
    return col;
  },
  plain_tee(tx, ty, F, B, pal, col) {
    if (F && ty > 0.82 && Math.abs(tx) < 0.3 && inEllipse(tx, ty - 1.04, 0.3, 0.18)) col = shade(pal.trim, 0.9);
    return col;
  },
  kungfu(tx, ty, F, B, pal, col) {
    if (ty > 0.82) col = pal.trim;
    if (F && Math.abs(tx) < 0.025) col = shade(pal.top, 0.85);
    if (F) for (const by of [0.6, 0.3, 0.0, -0.3, -0.6]) if (Math.abs(ty - by) < 0.035 && Math.abs(tx) < 0.18) col = pal.trim;
    return col;
  },
  rider(tx, ty, F, B, pal, col) {
    if (Math.abs(ty + 0.3) < 0.08) col = Math.abs(ty + 0.3) < 0.035 ? SILVER : REFLECT;
    if (ty < -0.6) col = pal.trim;
    if (F && Math.abs(tx) < 0.03 && ty > -0.6) col = pal.trim;
    if (F && ty > 0.8 && Math.abs(tx) < 0.3) col = pal.trim;
    return col;
  }
};

// Shirt-style tops share the hoodie / plain base: give "shirt" a collar and buttons if missing.
TORSO_PAINTERS.shirt = (tx, ty, F, B, pal, col) => {
  if (F && Math.abs(tx) < 0.02 && ty < 0.86) col = shade(col, 0.8);
  if (F && ty > 0.74 && Math.abs(tx) > 0.04 && Math.abs(tx) < 0.36 && ty - 0.74 < (0.36 - Math.abs(tx)) * 0.9) col = mixc(pal.top, [255, 255, 255], 0.25);
  return col;
};

/** Details any top can carry (drawn after the style): game pad, paw print, torn edges. */
export function paintTorsoDetails(tx, ty, F, B, pal, col) {
  const d = pal.details || [];
  if (F && d.includes("controller")) {
    const gx = tx;
    const gy = ty - 0.22;
    const body = Math.max(Math.abs(gx) - 0.34, Math.abs(gy) - 0.12) < 0 || hyp2(Math.abs(gx) - 0.3, gy + 0.08) < 0.13;
    if (body) {
      col = pal.accent;
      if ((Math.abs(gx + 0.2) < 0.03 && Math.abs(gy) < 0.08) || (Math.abs(gy) < 0.03 && Math.abs(gx + 0.2) < 0.08)) col = pal.top;
      for (const [bx, by] of [[0.2, 0.05], [0.28, -0.02], [0.12, -0.02]]) if (hyp2(gx - bx, gy - by) < 0.03) col = pal.top;
    }
  }
  if (F && d.includes("paw")) {
    if (inEllipse(tx, ty - 0.12, 0.18, 0.15)) col = pal.accent;
    for (const [px, py] of [[-0.2, 0.36], [-0.07, 0.45], [0.07, 0.45], [0.2, 0.36]]) if (hyp2(tx - px, ty - py) < 0.07) col = pal.accent;
  }
  if (d.includes("torn") && ty < -0.6 && ty < -0.62 - Math.abs(Math.sin(tx * 9)) * 0.25) col = pal.skin;
  return col;
}

// ---------- arm / leg paint (p.y in [-0.34, 0.34], hand / foot end at -0.34) ----------
const hand = (p, pal, glove = null) => (p.y < -0.205 ? glove || pal.skin : null);
const cuff = (p, pal, c) => (p.y < -0.145 ? c : null);

export const ARM_PAINTERS = {
  lab_coat: (p, pal) => hand(p, pal) || cuff(p, pal, shade(pal.top, 0.9)) || pal.top,
  firefighter: (p, pal) => hand(p, pal, [60, 50, 40]) || (Math.abs(p.y + 0.08) < 0.035 ? REFLECT : null) || pal.top,
  astronaut: (p, pal) => hand(p, pal, pal.trim) || (Math.abs(p.y - 0.04) < 0.03 ? pal.trim : null) || pal.top,
  ninja: (p, pal) => hand(p, pal, shade(pal.top, 0.7)) || (p.y < -0.1 && Math.abs(((p.y + 1) * 22) % 1 - 0.5) < 0.18 ? shade(pal.top, 1.6) : null) || pal.top,
  pirate: (p, pal) => hand(p, pal) || (p.y < -0.15 ? shade(pal.top, 0.9) : null) || pal.top,
  knight: (p, pal) => hand(p, pal, shade(pal.top, 0.8)) || (Math.abs(p.y - 0.1) < 0.025 || Math.abs(p.y + 0.08) < 0.025 ? pal.trim : null) || pal.top,
  wizard_robe: (p, pal) => hand(p, pal) || cuff(p, pal, pal.accent) || pal.top,
  hanfu: (p, pal) => hand(p, pal) || (p.y < -0.12 ? pal.trim : null) || pal.top,
  blazer: (p, pal) => hand(p, pal) || cuff(p, pal, WHITE) || pal.top,
  grad_gown: (p, pal) => hand(p, pal) || pal.top,
  tracksuit: (p, pal) => hand(p, pal) || (Math.abs(p.x) > 0.1 && Math.abs(((p.z + 1) * 40) % 1 - 0.5) < 0.25 ? pal.accent : null) || cuff(p, pal, pal.trim) || pal.top,
  puffer: (p, pal) => hand(p, pal) || (((p.y + 1) * 9) % 1 < 0.12 ? shade(pal.top, 0.74) : null) || cuff(p, pal, pal.trim) || pal.top,
  vampire: (p, pal) => hand(p, pal) || cuff(p, pal, pal.accent) || pal.top,
  skeleton: (p, pal) => (p.y < -0.205 ? (Math.abs(p.x) < 0.1 && Math.abs(p.z) < 0.1 ? pal.accent : pal.top) : Math.abs(p.x) < 0.035 || Math.abs(p.z) < 0.035 ? pal.accent : pal.top),
  robot: (p, pal) => hand(p, pal, pal.trim) || (Math.abs(p.y) < 0.03 ? pal.trim : null) || pal.top,
  western: (p, pal) => hand(p, pal) || pal.top,
  viking: (p, pal) => hand(p, pal) || (p.y < -0.1 ? [120, 90, 60] : null) || pal.top,
  superhero: (p, pal) => hand(p, pal, pal.shoes || pal.accent) || pal.top,
  royal_robe: (p, pal) => hand(p, pal) || cuff(p, pal, pal.trim) || pal.top,
  robe: (p, pal) => hand(p, pal) || cuff(p, pal, shade(pal.top, 0.9)) || pal.top,
  onesie: (p, pal) => hand(p, pal, pal.accent) || pal.top,
  dino: (p, pal) => hand(p, pal) || cuff(p, pal, pal.trim) || pal.top,
  santa: (p, pal) => hand(p, pal, BLACK) || cuff(p, pal, pal.trim) || pal.top,
  kungfu: (p, pal) => hand(p, pal) || cuff(p, pal, pal.trim) || pal.top,
  rider: (p, pal) => hand(p, pal, pal.trim) || (Math.abs(p.y + 0.06) < 0.03 ? REFLECT : null) || pal.top,
  cardigan: (p, pal) => hand(p, pal) || cuff(p, pal, pal.trim) || pal.top,
  vest: (p, pal) => hand(p, pal) || cuff(p, pal, pal.accent) || pal.accent,
  pumpkin: (p, pal) => hand(p, pal) || pal.top,
  snowman: (p, pal) => pal.skin,
  qipao: null,
  sailor: null,
  baller: null,
  gown: null,
  scrubs: null,
  idol: (p, pal) => hand(p, pal) || ((Math.floor((p.y + 1) * 16) + Math.floor((p.z + 1) * 16)) % 5 === 0 ? pal.accent : null) || pal.top
};

export const LEG_PAINTERS = {
  firefighter: (p, pal) => (p.y < -0.2 ? pal.shoes : Math.abs(p.y + 0.06) < 0.035 ? REFLECT : pal.pants),
  astronaut: (p, pal) => (p.y < -0.22 ? pal.shoes : Math.abs(p.y - 0.05) < 0.03 ? pal.trim : pal.pants),
  ninja: (p, pal) => (p.y < -0.26 ? pal.shoes : p.y < 0.0 && Math.abs(((p.y + 1) * 22) % 1 - 0.5) < 0.18 ? shade(pal.pants, 1.6) : pal.pants),
  pirate: (p, pal) => (p.y < -0.08 ? (p.y > -0.11 ? shade(pal.shoes, 1.3) : pal.shoes) : pal.pants),
  knight: (p, pal) => (p.y < -0.22 ? pal.shoes : Math.abs(p.y + 0.02) < 0.03 ? pal.trim : pal.pants),
  wizard_robe: (p, pal) => (p.y < -0.28 ? pal.shoes : pal.pants),
  hanfu: (p, pal) => (p.y < -0.29 ? pal.shoes : p.y < -0.22 ? pal.trim : pal.pants),
  grad_gown: (p, pal) => (p.y < -0.28 ? pal.shoes : p.y > -0.08 ? pal.top : [40, 44, 54]),
  skeleton: (p, pal) => (Math.abs(p.x) < 0.035 || Math.abs(p.z) < 0.035 || (p.y < -0.27 && Math.abs(p.z) < 0.12) ? pal.accent : pal.pants),
  robot: (p, pal) => (p.y < -0.24 ? pal.shoes : Math.abs(p.y) < 0.03 ? pal.trim : pal.pants),
  tracksuit: (p, pal) => (p.y < -0.27 ? pal.shoes : Math.abs(p.x) > 0.1 && Math.abs(((p.z + 1) * 40) % 1 - 0.5) < 0.25 ? pal.accent : pal.pants),
  western: (p, pal) => (p.y < -0.16 ? (p.y > -0.19 ? shade(pal.shoes, 1.3) : pal.shoes) : pal.pants),
  viking: (p, pal) => (p.y < -0.26 ? pal.shoes : p.y < 0.05 && Math.abs(p.y - 0.05 + Math.abs(p.x) * 0.6) % 0.08 < 0.02 ? [140, 110, 80] : pal.pants),
  superhero: (p, pal) => (p.y < -0.12 ? pal.shoes : pal.pants),
  royal_robe: (p, pal) => (p.y < -0.28 ? pal.shoes : pal.pants),
  robe: (p, pal) => (p.y < -0.3 ? pal.shoes : p.y > -0.3 && p.y < -0.25 ? shade(pal.top, 0.9) : pal.top),
  onesie: (p, pal) => (p.y < -0.27 ? pal.accent : pal.pants),
  dino: null,
  santa: (p, pal) => (p.y < -0.2 ? pal.shoes : p.y < -0.16 ? pal.trim : pal.pants),
  snowman: (p, pal) => (p.y < -0.3 ? pal.shoes : pal.pants),
  kungfu: (p, pal) => (p.y < -0.28 ? pal.shoes : p.y < -0.22 ? WHITE : pal.pants),
  puffer: null,
  rider: (p, pal) => (p.y < -0.27 ? pal.shoes : Math.abs(p.y + 0.12) < 0.03 ? REFLECT : pal.pants)
};

// ---------- head accessories ----------
export const EXTRA_HATS = [
  "wizard_hat", "cowboy_hat", "pirate_hat", "beret", "viking_helmet", "knight_helmet", "space_helmet", "fire_helmet", "rider_helmet",
  "straw_hat", "flat_cap", "grad_cap", "party_hat", "santa_hat", "propeller_cap", "nurse_cap", "head_mirror", "ninja_headband", "sweatband",
  "headset_mic", "cat_ears", "bunny_ears", "bear_ears", "alien_antennae", "antenna", "devil_horns", "halo", "tiara", "flower", "hair_clip",
  "hair_pin", "sprout", "dino_spikes"
];
export const EXTRA_HAT_SET = new Set(EXTRA_HATS);

/** Ellipsoid bound (approximate distance, good enough for ray-marched accessories). */
function sdEllipsoid(x, y, z, rx, ry, rz) {
  const k0 = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
  const k1 = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
/** A flat rounded plate in the xy plane (thickness 2t) - safe for corner radii larger than t. */
function sdPlate(x, y, z, bx, by, r, t) {
  const qx = Math.abs(x) - bx + r;
  const qy = Math.abs(y) - by + r;
  const d2 = hyp2(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  return Math.max(d2, Math.abs(z) - t);
}
/** Torus lying in the xz plane. */
const sdTorusY = (x, y, z, R, r) => hyp2(hyp2(x, z) - R, y) - r;
/** Cone along +y from base radius r0 at y = 0 to r1 at y = h (rounded capped cone approximation). */
function sdCone(x, y, z, h, r0, r1) {
  const q = hyp2(x, z);
  const t = clamp(y / h, 0, 1);
  const r = r0 + (r1 - r0) * t;
  const dSide = (q - r) * (h / Math.sqrt(h * h + (r0 - r1) * (r0 - r1)));
  return Math.max(dSide, -y, y - h);
}

/**
 * Draw one extra head accessory. p is head-local (front +z, top of the head at y ~ 0.21).
 * H = { v3, sub3, rotX, rotY, rotZ, sdRoundBox, sdRoundedCylinder, sdSphere, sdTaperedCapsule, sdRobloxHead }.
 */
export function addExtraHat(hit, p, hat, hatColor, H) {
  const { v3, sub3, rotX, rotZ, sdRoundBox, sdRoundedCylinder, sdSphere, sdTaperedCapsule, sdRobloxHead } = H;
  const ID = 5;
  const domeCap = (c, rough = 0.3, lift = 0.15) => Math.max(sdRobloxHead(sub3(p, v3(0, lift, -0.005)), 0.236, 0.082, 0.105, 0.008), -(p.y - (lift - 0.028)));
  switch (hat) {
    case "wizard_hat": {
      const c = hatColor || [76, 56, 170];
      const q = rotZ(sub3(p, v3(0, 0.2, -0.01)), 0.12);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.2, -0.01)), 0.33, 0.01, 0.012), c, 0.4, ID);
      hit.add(sdCone(q.x, q.y, q.z, 0.42, 0.21, 0.012) - 0.006, c, 0.4, ID);
      hit.add(Math.max(sdCone(q.x, q.y - 0.015, q.z, 0.42, 0.214, 0.012), q.y - 0.07, -(q.y - 0.02)), c[0] < 40 ? [150, 70, 200] : [250, 196, 40], 0.3, ID);
      // A small printed star on the crown front.
      hit.add(sdSphere(sub3(q, v3(0, 0.17, 0.15)), 0.028), [250, 220, 90], 0.2, ID);
      return;
    }
    case "cowboy_hat": {
      const c = hatColor || [140, 90, 50];
      const pb = sub3(p, v3(0, 0.19, 0));
      const curl = Math.abs(pb.x) > 0.2 ? (Math.abs(pb.x) - 0.2) * 0.6 : 0;
      hit.add(sdRoundedCylinder(sub3(pb, v3(0, curl, 0)), 0.36, 0.012, 0.014), c, 0.45, ID);
      const pc = sub3(p, v3(0, 0.29, -0.005));
      hit.add(Math.max(sdRoundBox(pc, v3(0.19, 0.1, 0.17), 0.07), -(sdSphere(sub3(pc, v3(0, 0.17, 0)), 0.09))), c, 0.45, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.225, -0.005)), 0.195, 0.006, 0.022), [60, 36, 20], 0.35, ID);
      return;
    }
    case "pirate_hat": {
      const c = hatColor || [24, 24, 28];
      const q = sub3(p, v3(0, 0.27, -0.01));
      const dHat = Math.max(sdEllipsoid(q.x, q.y, q.z, 0.36, 0.17, 0.12), -q.y - 0.06);
      hit.add(Math.min(dHat, domeCap(c, 0.3, 0.15)), c, 0.4, ID);
      hit.add(Math.max(Math.abs(sdEllipsoid(q.x, q.y, q.z, 0.362, 0.172, 0.122)) - 0.006, q.y + 0.03, -(q.y + 0.06)), [230, 190, 60], 0.25, ID);
      hit.add(sdPlate(q.x, q.y - 0.03, q.z - 0.12, 0.045, 0.045, 0.02, 0.008), [244, 244, 240], 0.3, ID);
      return;
    }
    case "beret": {
      const c = hatColor || [200, 40, 50];
      const q = rotZ(sub3(p, v3(0.04, 0.215, -0.02)), -0.22);
      hit.add(sdEllipsoid(q.x, q.y, q.z, 0.26, 0.075, 0.25), c, 0.55, ID);
      hit.add(sdTaperedCapsule(q, v3(0, 0.06, 0), v3(0, 0.1, 0), 0.012, 0.008), shade(c, 0.8), 0.5, ID);
      return;
    }
    case "viking_helmet": {
      const c = hatColor || [176, 184, 196];
      hit.add(domeCap(c, 0.2, 0.16), c, 0.2, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.135, -0.005)), 0.24, 0.01, 0.022), [130, 96, 60], 0.4, ID);
      for (const s of [-1, 1]) hit.add(Math.min(sdTaperedCapsule(p, v3(s * 0.2, 0.2, 0), v3(s * 0.3, 0.3, 0), 0.045, 0.03), sdTaperedCapsule(p, v3(s * 0.3, 0.3, 0), v3(s * 0.31, 0.42, 0), 0.03, 0.006)), [240, 232, 208], 0.3, ID);
      hit.add(sdRoundBox(sub3(p, v3(0, 0.25, 0.2)), v3(0.018, 0.06, 0.02), 0.01), [130, 96, 60], 0.4, ID);
      return;
    }
    case "knight_helmet":
    case "space_helmet":
    case "fire_helmet":
    case "rider_helmet": {
      const isSpace = hat === "space_helmet";
      const isKnight = hat === "knight_helmet";
      const c = hatColor || (isSpace ? [244, 246, 250] : isKnight ? [196, 204, 216] : hat === "fire_helmet" ? [214, 40, 40] : [250, 196, 20]);
      const shell = sdRobloxHead(sub3(p, v3(0, 0.02, -0.01)), 0.255, 0.11, 0.235, 0.0);
      // Open face: cut the front window so the face decal stays fully visible.
      const win = Math.max(0.04 - p.z, p.y - 0.15, -p.y - 0.3);
      let d = Math.max(shell, -win);
      if (hat === "fire_helmet" || hat === "rider_helmet") d = Math.max(d, -(p.y - 0.06));
      if (hat === "fire_helmet") d = Math.min(d, sdRoundBox(rotX(sub3(p, v3(0, 0.08, -0.2)), -0.35), v3(0.2, 0.012, 0.12), 0.01));
      hit.add(d, c, isKnight ? 0.18 : 0.3, ID);
      if (isKnight) {
        hit.add(sdTaperedCapsule(p, v3(0, 0.25, -0.02), v3(0, 0.33, -0.16), 0.05, 0.03), [36, 84, 190], 0.5, ID);
        hit.add(sdRoundBox(sub3(p, v3(0, 0.12, 0.22)), v3(0.018, 0.12, 0.012), 0.006), shade(c, 0.85), 0.2, ID);
      }
      if (isSpace) {
        hit.add(Math.max(Math.abs(hyp2(p.x, p.y + 0.07) - 0.235) - 0.02, Math.abs(p.z - 0.07) - 0.03, p.y - 0.17), [120, 170, 236], 0.2, ID);
        hit.add(sdRoundedCylinder(sub3(p, v3(0, -0.24, 0)), 0.24, 0.02, 0.035), shade(c, 0.85), 0.25, ID);
      }
      if (hat === "fire_helmet") hit.add(sdRoundBox(sub3(p, v3(0, 0.24, 0.17)), v3(0.06, 0.05, 0.012), 0.01), [250, 204, 40], 0.2, ID);
      return;
    }
    case "straw_hat": {
      const c = hatColor || [228, 196, 120];
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.19, 0)), 0.38, 0.01, 0.012), c, 0.65, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.27, -0.005)), 0.2, 0.05, 0.08), c, 0.65, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.225, -0.005)), 0.203, 0.006, 0.024), [200, 40, 50], 0.4, ID);
      return;
    }
    case "flat_cap": {
      const c = hatColor || [110, 96, 80];
      const q = sub3(p, v3(0, 0.205, 0.02));
      hit.add(Math.max(sdEllipsoid(q.x, q.y, q.z, 0.245, 0.07, 0.27), -q.y - 0.02), c, 0.6, ID);
      hit.add(sdRoundBox(rotX(sub3(p, v3(0, 0.17, 0.24)), 0.2), v3(0.17, 0.01, 0.07), 0.01), shade(c, 0.85), 0.6, ID);
      return;
    }
    case "grad_cap": {
      const c = hatColor || [24, 24, 30];
      hit.add(Math.max(sdRobloxHead(sub3(p, v3(0, 0.17, 0)), 0.232, 0.06, 0.08, 0.0), -(p.y - 0.13)), c, 0.4, ID);
      const q = H.rotY(sub3(p, v3(0, 0.27, 0)), Math.PI / 4);
      hit.add(sdRoundBox(q, v3(0.25, 0.012, 0.25), 0.006), c, 0.35, ID);
      hit.add(Math.min(sdTaperedCapsule(p, v3(0, 0.285, 0), v3(0.24, 0.28, 0.04), 0.008, 0.008), sdTaperedCapsule(p, v3(0.24, 0.28, 0.04), v3(0.24, 0.17, 0.05), 0.01, 0.022)), [250, 196, 40], 0.3, ID);
      return;
    }
    case "party_hat": {
      const c = hatColor || [250, 90, 160];
      const q = rotZ(sub3(p, v3(0.06, 0.19, 0)), -0.25);
      const d = sdCone(q.x, q.y, q.z, 0.3, 0.13, 0.01);
      const stripe = Math.floor((q.y + q.x * 0.3) * 18) % 2 === 0;
      hit.add(d, stripe ? c : [250, 220, 60], 0.35, ID);
      hit.add(sdSphere(sub3(q, v3(0, 0.31, 0)), 0.035), [80, 200, 230], 0.5, ID);
      return;
    }
    case "santa_hat": {
      const c = hatColor || [210, 30, 40];
      const q = sub3(p, v3(0, 0.2, -0.02));
      const bend = Math.max(0, q.y - 0.1) * Math.max(0, q.y - 0.1) * 2.2;
      hit.add(sdCone(q.x - bend, q.y, q.z, 0.28, 0.22, 0.02), c, 0.55, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.2, -0.02)), 0.245, 0.035, 0.04), [250, 250, 248], 0.8, ID);
      hit.add(sdSphere(sub3(q, v3(0.17, 0.27, 0)), 0.05), [250, 250, 248], 0.8, ID);
      return;
    }
    case "propeller_cap": {
      const segs = [[214, 40, 48], [250, 196, 20], [40, 160, 80], [40, 120, 220]];
      const a = Math.atan2(p.z, p.x);
      const col = segs[Math.floor(((a + Math.PI) / (Math.PI * 2)) * 4) % 4];
      hit.add(domeCap(col, 0.3, 0.15), col, 0.3, ID);
      hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.29, -0.005)), 0.012, 0.004, 0.04), [80, 80, 90], 0.3, ID);
      hit.add(sdRoundBox(H.rotY(sub3(p, v3(0, 0.335, -0.005)), 0.5), v3(0.2, 0.008, 0.035), 0.008), [250, 196, 20], 0.3, ID);
      return;
    }
    case "nurse_cap": {
      const c = hatColor || [250, 250, 252];
      hit.add(sdRoundBox(rotX(sub3(p, v3(0, 0.235, 0.06)), -0.3), v3(0.13, 0.05, 0.03), 0.015), c, 0.3, ID);
      hit.add(sdRoundBox(sub3(p, v3(0, 0.25, 0.098)), v3(0.012, 0.03, 0.004), 0.003), [220, 50, 60], 0.3, ID);
      hit.add(sdRoundBox(sub3(p, v3(0, 0.25, 0.098)), v3(0.03, 0.012, 0.004), 0.003), [220, 50, 60], 0.3, ID);
      return;
    }
    case "head_mirror": {
      hit.add(Math.max(Math.abs(hyp2(p.x, p.z) - 0.222) - 0.012, Math.abs(p.y - 0.17) - 0.016), [40, 44, 52], 0.4, ID);
      const q = sub3(p, v3(-0.09, 0.2, 0.22));
      hit.add(sdRoundedCylinder(rotX(q, Math.PI / 2 - 0.3), 0.065, 0.008, 0.01), [214, 222, 234], 0.08, ID);
      return;
    }
    case "ninja_headband":
    case "sweatband": {
      const c = hatColor || (hat === "sweatband" ? [250, 250, 252] : [210, 36, 48]);
      hit.add(Math.max(Math.abs(hyp2(p.x, p.z) - 0.222) - 0.014, Math.abs(p.y - 0.15) - 0.03), c, 0.6, ID);
      if (hat === "ninja_headband") {
        hit.add(sdRoundBox(sub3(p, v3(0, 0.15, 0.232)), v3(0.06, 0.022, 0.006), 0.004), [196, 204, 216], 0.2, ID);
        for (const s of [-1, 1]) hit.add(sdRoundBox(rotZ(sub3(p, v3(s * 0.06, 0.08, -0.26)), s * 0.35), v3(0.022, 0.1, 0.006), 0.006), c, 0.6, ID);
      }
      return;
    }
    case "headset_mic": {
      const c = hatColor || [40, 44, 54];
      hit.add(Math.max(Math.abs(hyp2(p.x, p.y - 0.02) - 0.255) - 0.012, Math.abs(p.z) - 0.02, -p.y + 0.02), c, 0.3, ID);
      hit.add(sdRoundBox(sub3(p, v3(0.24, 0.0, 0.0)), v3(0.03, 0.06, 0.055), 0.02), c, 0.3, ID);
      hit.add(sdTaperedCapsule(p, v3(0.24, -0.02, 0.04), v3(0.12, -0.12, 0.22), 0.008, 0.008), c, 0.3, ID);
      hit.add(sdSphere(sub3(p, v3(0.11, -0.125, 0.225)), 0.02), [20, 20, 24], 0.3, ID);
      return;
    }
    case "cat_ears":
    case "bear_ears":
    case "bunny_ears": {
      const c = hatColor || [250, 250, 252];
      const inner = [250, 170, 196];
      for (const s of [-1, 1]) {
        if (hat === "bear_ears") {
          const q = sub3(p, v3(s * 0.17, 0.21, -0.02));
          hit.add(sdEllipsoid(q.x, q.y, q.z, 0.075, 0.075, 0.035), c, 0.6, ID);
          hit.add(sdEllipsoid(q.x, q.y, q.z - 0.02, 0.04, 0.04, 0.02), shade(c, 1.35), 0.6, ID);
        } else if (hat === "cat_ears") {
          const q = rotZ(sub3(p, v3(s * 0.15, 0.2, -0.01)), -s * 0.3);
          const d = Math.max(sdCone(q.x, q.y, q.z * 2.4, 0.13, 0.08, 0.008) / 1.2, -q.y);
          hit.add(d, c, 0.55, ID);
          hit.add(Math.max(sdCone(q.x, q.y + 0.005, (q.z - 0.028) * 2.4, 0.1, 0.05, 0.004) / 1.2, -q.y), inner, 0.55, ID);
        } else {
          const q = rotZ(sub3(p, v3(s * 0.09, 0.2, -0.02)), -s * 0.15);
          hit.add(sdEllipsoid(q.x, q.y - 0.16, q.z, 0.05, 0.18, 0.025), c, 0.6, ID);
          hit.add(sdEllipsoid(q.x, q.y - 0.17, q.z - 0.016, 0.026, 0.13, 0.012), inner, 0.6, ID);
        }
      }
      return;
    }
    case "alien_antennae":
    case "antenna": {
      if (hat === "antenna") {
        hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.3, 0)), 0.01, 0.004, 0.09), [120, 130, 148], 0.25, ID);
        hit.add(sdRoundedCylinder(sub3(p, v3(0, 0.215, 0)), 0.05, 0.01, 0.015), [100, 110, 128], 0.25, ID);
        hit.add(sdSphere(sub3(p, v3(0, 0.41, 0)), 0.035), hatColor || [240, 50, 60], 0.15, ID);
      } else {
        for (const s of [-1, 1]) {
          hit.add(sdTaperedCapsule(p, v3(s * 0.08, 0.2, 0), v3(s * 0.16, 0.38, 0.03), 0.012, 0.008), hatColor || [100, 200, 100], 0.4, ID);
          hit.add(sdSphere(sub3(p, v3(s * 0.16, 0.39, 0.03)), 0.035), [250, 230, 90], 0.3, ID);
        }
      }
      return;
    }
    case "devil_horns": {
      const c = hatColor || [214, 40, 40];
      for (const s of [-1, 1]) hit.add(Math.min(sdTaperedCapsule(p, v3(s * 0.12, 0.19, 0.04), v3(s * 0.17, 0.27, 0.05), 0.04, 0.026), sdTaperedCapsule(p, v3(s * 0.17, 0.27, 0.05), v3(s * 0.14, 0.33, 0.05), 0.026, 0.004)), c, 0.3, ID);
      return;
    }
    case "halo": {
      hit.add(sdTorusY(p.x, p.y - 0.36, p.z + 0.02, 0.16, 0.02), hatColor || [255, 214, 70], 0.08, ID);
      return;
    }
    case "tiara": {
      const c = hatColor || [250, 200, 70];
      const band = Math.max(Math.abs(hyp2(p.x, p.z + 0.01) - 0.2) - 0.012, Math.abs(p.y - 0.2) - 0.018, -p.z - 0.04);
      let d = band;
      for (const k of [-1, 0, 1]) {
        const ax = k * 0.09;
        const az = Math.sqrt(Math.max(0, 0.04 - ax * ax)) - 0.01;
        d = Math.min(d, sdTaperedCapsule(p, v3(ax, 0.2, az), v3(ax, k === 0 ? 0.29 : 0.25, az), 0.022, 0.004));
      }
      hit.add(d, c, 0.12, ID);
      hit.add(sdSphere(sub3(p, v3(0, 0.235, 0.19)), 0.02), [236, 72, 153], 0.1, ID);
      return;
    }
    case "flower":
    case "hair_clip": {
      const c = hatColor || (hat === "flower" ? [250, 120, 170] : [250, 200, 60]);
      const q = sub3(p, v3(0.16, 0.17, 0.12));
      if (hat === "flower") {
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5;
          hit.add(sdSphere(sub3(q, v3(Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0)), 0.03), c, 0.5, ID);
        }
        hit.add(sdSphere(q, 0.025), [250, 220, 80], 0.4, ID);
      } else {
        hit.add(sdRoundBox(rotZ(q, 0.4), v3(0.045, 0.014, 0.012), 0.008), c, 0.3, ID);
        hit.add(sdSphere(sub3(q, v3(0.03, 0.02, 0.01)), 0.022), c, 0.3, ID);
      }
      return;
    }
    case "hair_pin": {
      hit.add(sdSphere(sub3(p, v3(0, 0.27, -0.04)), 0.07), [26, 22, 20], 0.4, ID);
      hit.add(sdTaperedCapsule(p, v3(-0.13, 0.25, -0.04), v3(0.13, 0.3, -0.04), 0.008, 0.008), hatColor || [210, 170, 60], 0.2, ID);
      hit.add(sdSphere(sub3(p, v3(0.135, 0.3, -0.04)), 0.016), [200, 40, 50], 0.2, ID);
      return;
    }
    case "sprout": {
      const c = hatColor || [90, 190, 70];
      hit.add(sdTaperedCapsule(p, v3(0, 0.2, 0), v3(0, 0.29, 0), 0.01, 0.008), c, 0.4, ID);
      for (const s of [-1, 1]) {
        const q = rotZ(sub3(p, v3(s * 0.045, 0.3, 0)), s * 0.5);
        hit.add(sdEllipsoid(q.x, q.y, q.z, 0.05, 0.022, 0.012), c, 0.4, ID);
      }
      return;
    }
    case "dino_spikes": {
      const c = hatColor || [250, 220, 80];
      for (let k = 0; k < 4; k++) {
        const z = 0.1 - k * 0.1;
        const yTop = Math.sqrt(Math.max(0, 0.05 - z * z * 0.4)) + 0.2;
        const q = sub3(p, v3(0, yTop - 0.03, z));
        hit.add(Math.max(sdCone(q.x * 2.2, q.y, q.z, 0.08, 0.05, 0.004) / 1.6, -q.y), c, 0.45, ID);
      }
      return;
    }
    default:
  }
}

// ---------- back accessories (upper-body frame: torso centre at y = 0.18, back at -z) ----------
export const BACK_ITEMS = ["cape", "angel_wings", "bat_wings", "fairy_wings", "katana", "oxygen_tank", "delivery_box", "gift_sack", "laptop_bag"];

/** Draw pal.back behind the torso. x, y, z are in the upper-body frame (front +z). */
export function addBackItem(hit, x, y, z, pal, H) {
  const item = pal.back;
  if (!item) return;
  const { v3, rotX, rotY, rotZ, sdRoundBox, sdTaperedCapsule, sdRoundedCylinder, sdSphere } = H;
  const c = pal.backColor || pal.accent || [200, 40, 50];
  const ID = 3;
  const p = { x, y, z };
  switch (item) {
    case "cape": {
      // Flat cape hanging from the shoulders, flaring a little at the hem.
      const q = { x, y: y - 0.1, z: z + 0.2 + Math.max(0, 0.36 - y) * 0.12 };
      const halfW = 0.33 + Math.max(0, 0.36 - y) * 0.14;
      const d = Math.max(Math.abs(q.x) - halfW, Math.abs(q.y) - 0.48, Math.abs(q.z) - 0.014);
      hit.add(d - 0.006, c, 0.55, ID);
      hit.add(sdRoundBox({ x, y: y - 0.52, z: z + 0.15 }, v3(0.3, 0.03, 0.03), 0.012), shade(c, 0.8), 0.5, ID);
      return;
    }
    case "angel_wings":
    case "bat_wings":
    case "fairy_wings": {
      const col = item === "angel_wings" ? [250, 250, 252] : item === "fairy_wings" ? [190, 236, 250] : c;
      for (const s of [-1, 1]) {
        // Root just behind the shoulder blade; the wing spreads outward and up, swept a little back.
        const rel = rotY({ x: x - s * 0.1, y: y - 0.3, z: z + 0.22 }, -s * 0.3);
        const q = rotZ(rel, -s * 0.5);
        const lx = q.x * s; // distance outward from the root
        if (item === "angel_wings") {
          let d = 1e9;
          for (let k = 0; k < 4; k++) d = Math.min(d, sdPlate(lx - (0.34 - k * 0.06), q.y + 0.03 - k * 0.085, q.z - k * 0.012, 0.34 - k * 0.07, 0.055, 0.05, 0.02));
          hit.add(d, col, 0.6, ID);
        } else if (item === "fairy_wings") {
          const d = Math.min(sdPlate(lx - 0.28, q.y + 0.04, q.z, 0.24, 0.16, 0.12, 0.008), sdPlate(lx - 0.18, q.y - 0.22, q.z, 0.14, 0.1, 0.08, 0.008));
          hit.add(d, col, 0.1, ID);
        } else {
          const scallop = lx > 0 && lx < 0.56 ? Math.abs(Math.sin(lx * 8.5)) * 0.08 : 0;
          const d = Math.max(Math.abs(q.z) - 0.012, lx - 0.56, -lx, q.y - 0.12 - lx * 0.25, -(q.y + 0.2 - scallop - lx * 0.12));
          hit.add(d - 0.004, col, 0.4, ID);
          hit.add(sdTaperedCapsule({ x: lx, y: q.y, z: q.z }, v3(0, 0.0, 0), v3(0.56, 0.12 + 0.14, 0), 0.018, 0.01), shade(col, 0.7), 0.4, ID);
        }
      }
      return;
    }
    case "katana": {
      const q = rotZ({ x, y: y - 0.2, z: z + 0.22 }, 0.7);
      hit.add(sdRoundBox(q, v3(0.025, 0.36, 0.02), 0.01), [30, 30, 34], 0.3, ID);
      hit.add(sdRoundBox({ x: q.x, y: q.y - 0.38, z: q.z }, v3(0.022, 0.1, 0.022), 0.008), [210, 36, 48], 0.5, ID);
      hit.add(sdRoundBox({ x: q.x, y: q.y - 0.27, z: q.z }, v3(0.06, 0.012, 0.04), 0.006), [196, 160, 60], 0.2, ID);
      return;
    }
    case "oxygen_tank": {
      for (const s of [-1, 1]) hit.add(sdRoundedCylinder({ x: x - s * 0.11, y: y - 0.2, z: z + 0.25 }, 0.085, 0.04, 0.22), [214, 222, 234], 0.2, ID);
      hit.add(sdRoundBox({ x, y: y - 0.2, z: z + 0.22 }, v3(0.24, 0.04, 0.06), 0.02), [120, 130, 148], 0.3, ID);
      return;
    }
    case "delivery_box": {
      hit.add(sdRoundBox({ x, y: y - 0.3, z: z + 0.34 }, v3(0.3, 0.3, 0.19), 0.03), c, 0.45, ID);
      hit.add(sdPlate(x, y - 0.3, z + 0.535, 0.2, 0.2, 0.02, 0.008), shade(c, 0.82), 0.45, ID);
      return;
    }
    case "gift_sack": {
      hit.add(sdSphere({ x: x - 0.05, y: y - 0.25, z: z + 0.32 }, 0.26), [150, 104, 60], 0.75, ID);
      hit.add(sdTaperedCapsule(p, v3(-0.05, 0.47, -0.3), v3(-0.05, 0.56, -0.28), 0.05, 0.03), [130, 90, 50], 0.75, ID);
      return;
    }
    case "laptop_bag": {
      hit.add(sdRoundBox({ x: x - 0.18, y: y + 0.02, z: z + 0.23 }, v3(0.2, 0.15, 0.06), 0.025), [40, 44, 54], 0.5, ID);
      hit.add(sdPlate(x - 0.18, y + 0.06, z + 0.295, 0.2, 0.08, 0.01, 0.008), [56, 60, 72], 0.5, ID);
      return;
    }
    default:
  }
  void rotX;
}

/** Default face, group and prompt fields for a preset id (null for unknown). */
export function castLibraryEntry(id) {
  return CAST_LIBRARY[id] || null;
}
/** Palette fields only (what render_preview's CAST_PRESETS holds). */
export function castPalette(id) {
  const e = CAST_LIBRARY[id];
  if (!e) return null;
  const { group, nameEn, nameZh, face, outfitEn, outfitZh, accessoriesEn, accessoriesZh, ...pal } = e;
  void group; void nameEn; void nameZh; void face; void outfitEn; void outfitZh; void accessoriesEn; void accessoriesZh;
  return pal;
}
export const CAST_LIBRARY_IDS = Object.keys(CAST_LIBRARY);
export const CAST_GROUPS = {
  jobs: { en: "Jobs", zh: "职业" },
  school: { en: "School", zh: "校园" },
  city: { en: "City life", zh: "城市日常" },
  fantasy: { en: "Fantasy and adventure", zh: "奇幻冒险" },
  heroes: { en: "Heroes and royals", zh: "英雄与王室" },
  cute: { en: "Cute and seasonal", zh: "萌系与节日" }
};
