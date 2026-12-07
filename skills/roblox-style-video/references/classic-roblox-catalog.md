# Classic Roblox Characters, Outfits, Faces, and Gear Library / Roblox 经典形象、服饰、表情与道具素材库

All visual assets in this catalog are pre-rendered in [`assets/library/`](../assets/library/) and [`assets/showcase/`](../assets/showcase/), and their prompt tokens are wired into `scripts/avatar_spec.mjs` and `scripts/render_preview.mjs`.

## 1. Six Iconic Roblox Character Archetypes (`classic_avatars_lineup.en.png`)

![Classic Roblox Avatars Lineup](../assets/showcase/classic_avatars_lineup.en.png)

| Preset ID | Era & Name | Official BrickColors & Outfit Details | Individual Asset |
| --- | --- | --- | --- |
| `classic-noob` | **Classic Noob (2006)** | Bright yellow (`#F5CD30`) head & `1×2×1` bare arms, Bright blue (`#0D69AC`) `2×2×1` torso, Br. yellowish green (`#A4BD47`) flush `1×2×1` legs | [`avatar_noob.png`](../assets/library/avatars/avatar_noob.png) |
| `classic-guest` | **Classic Guest Style** | Institutional white (`#F8F8F8`) head, Really black (`#111827`) jacket with white geometric triangle chest emblem (unbranded), plain red sport cap, black blocky pants | [`avatar_guest.png`](../assets/library/avatars/avatar_guest.png) |
| `bacon-hair` | **Bacon Hair / Pal Hair** | Light stone grey (`#E5E4DF`) skin, brown 3D strip-textured **Pal Hair**, dark grey open moto jacket over blue tee, black pants | [`avatar_bacon.png`](../assets/library/avatars/avatar_bacon.png) |
| `builderman` | **Builder Hard Hat** | Yellow ribbed construction hard hat, Bright orange (`#F97316`) zip hoodie with kangaroo pocket, dark blue jeans | [`avatar_builderman.png`](../assets/library/avatars/avatar_builderman.png) |
| `obby-runner` | **Obby Speedrunner + Speed Coil** | Plain red visor cap, Cyan (`#00A2E8`) jersey with white geometric triangle chest emblem (unbranded), glowing red **Speed Coil** on right arm | [`avatar_obby.png`](../assets/library/avatars/avatar_obby.png) |
| `brookhaven-hoodie` | **Storytime Hero (`Theo` / `Momo`)** | Chestnut-brown 3D swept hair clumps, sky-blue (`#3898F2`) hoodie with 3D white drawstrings & crescent moon patch, Bloxy Cola | [`avatar_theo.png`](../assets/library/avatars/avatar_theo.png) |

## 2. Classic Roblox 2D Face Decals (`classic_faces_atlas.en.png`)

![Classic Roblox Face Decal Atlas](../assets/showcase/classic_faces_atlas.en.png)

Classic Roblox eyes are close-set tall black pills near the bridge with wide clean cheeks (wide-spaced round dots read as Lego); mouths are filled crescents or a deep narrow U, never a thin uniform tube. The renderer animates them the Roblox way, by swapping decals: blinks swap in a closed lid, talking swaps in a half-open / open mouth per syllable.

| Face ID | Classic Decal Name | Authentic Visual Geometry on `SpecialMesh` Barrel Head | Individual Asset |
| --- | --- | --- | --- |
| `smile` | **Classic Smile `:)`** | Close-set narrow solid black vertical pill eyes sitting high near center (zero white anime dots, zero wide Lego spacing) + deep U-shaped smile | [`face_smile.png`](../assets/library/faces/face_smile.png) |
| `chill` | **Chill Face (2009)** | Tiny close-set flat-top drooping half-circle black eyes (no eyebrows) + thick filled tapered black crescent smile | [`face_chill.png`](../assets/library/faces/face_chill.png) |
| `man_face` | **Man Face (2012)** | Wide sculpted brows + eyelid creases + narrow almond-trapezoid white sclera eyes + smirk with left corner tick & long curved right cheek crease | [`face_man.png`](../assets/library/faces/face_man.png) |
| `smirk` | **Check It (2009)** | Close-set slanted teardrop black eyes + low left / high arched right brow + thick filled asymmetrical black crescent smile | [`face_smirk.png`](../assets/library/faces/face_smirk.png) |
| `grin` | **The Winning Smile** | Tall glossy white-rimmed black oval eyes + tight thin brows + razor-pointed shaded white-teeth crescent grin | [`face_grin.png`](../assets/library/faces/face_grin.png) |
| `shocked` | **Shocked** | Close-set vertical black ovals + thin brows & under-eye arcs + bell-shaped open black gasp mouth with white lower teeth strip | [`face_shocked.png`](../assets/library/faces/face_shocked.png) |
| `tears` | **Crybaby** | Close-set vertical black ovals + sad angled brows + cyan teardrop rivulets from outer corners + thick trembling black frown | [`face_tears.png`](../assets/library/faces/face_tears.png) |
| `angry` | **Meanie / Angry** | Bold center V-chevron brow + close black eyes + flat snarl mouth with sharp white triangular fang on right | [`face_angry.png`](../assets/library/faces/face_angry.png) |
| `deadpan` | **Stare / Deadpan** | Close-set vertical black ovals + slightly-flared straight horizontal bar mouth | [`face_deadpan.png`](../assets/library/faces/face_deadpan.png) |
| `sleepy` | **Sleepy** | Heavy-lidded white eyes with low pupils + small yawn curve | (in-scene) |
| `dizzy` | **Dizzy Face** | Two asymmetrical touching big solid black circle eyes in center (offset white glints) + wavy squiggle mouth | [`face_dizzy.png`](../assets/library/faces/face_dizzy.png) |

## 3. Classic Roblox Gear & Outfit Prompt Tokens

- **Speed Coil (`加速弹簧`)**: `glowing bright-red Roblox Neon spiral Speed Coil wrapped around the right 1x2x1 solid rectangular arm block`
- **Bloxy Cola (`可乐罐`)**: `classic cylindrical brown-and-red Bloxy Cola can held against the right flat rectangular block hand`
- **Classic Linked Sword (`经典十字剑`)**: `classic metallic grey Roblox Linked Sword with blue hilt and yellow crossguard`
- **Plain Red Baseball Cap (`纯色红棒球帽`)**: `plain bright-red unbranded sport baseball cap with curved front brim sitting cleanly on the 1:1 barrel head (zero trademark logos)`
- **Builder's Club Hard Hat (`建造者安全帽`)**: `classic bright-yellow ribbed Builder's Club construction hard hat`
- **Classic Hoodie Shirt (`经典卫衣贴图`)**: `classic Roblox Shirt texture printed flush on the 2x2x1 torso and 1x2x1 arm blocks: low hood collar behind the neck, two printed white drawstrings, printed kangaroo pocket and ribbed hem, painted wrist cuffs (no extra bricks on the chest)`
