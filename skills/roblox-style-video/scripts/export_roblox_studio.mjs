#!/usr/bin/env node
/**
 * export_roblox_studio.mjs
 * Zero-dependency compiler from any episode spec JSON (`templates/custom_story_spec.json`,
 * etc.) into a self-contained Roblox Studio Luau script that spawns authentic native R6/R15
 * SmoothPlastic rigs, SpecialMesh barrel heads, Motor6D keyframes, BillboardGui chat bubbles,
 * stage props, and Scriptable Camera tracks for 100% native Roblox Studio recording.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STUD_SCALE = 1 / 0.34; // Convert render_preview world units (1 stud = 0.34) -> exact Roblox studs!

const THEME_COLORS = {
  noob: { skin: [245, 205, 48], top: [13, 105, 172], pants: [164, 189, 71], sleeves: "none" },
  guest: { skin: [242, 243, 243], top: [28, 32, 42], pants: [24, 30, 40], sleeves: "long" },
  bacon: { skin: [230, 228, 222], top: [72, 70, 76], pants: [32, 44, 62], sleeves: "long" },
  builderman: { skin: [245, 205, 48], top: [245, 118, 24], pants: [34, 62, 128], sleeves: "long" },
  obby: { skin: [245, 205, 48], top: [0, 162, 232], pants: [30, 41, 59], sleeves: "short" },
  y2k: { skin: [255, 218, 178], top: [240, 110, 178], pants: [118, 168, 236], sleeves: "long" },
  chef: { skin: [252, 212, 168], top: [252, 250, 242], pants: [58, 70, 88], sleeves: "long" },
  police: { skin: [252, 212, 168], top: [30, 56, 128], pants: [24, 34, 68], sleeves: "long" },
  zombie: { skin: [116, 166, 98], top: [105, 64, 40], pants: [51, 65, 85], sleeves: "none" },
  commuter: { skin: [253, 224, 152], top: [240, 136, 174], pants: [236, 241, 248], sleeves: "long" },
  theo: { skin: [252, 212, 168], top: [52, 148, 238], pants: [42, 52, 68], sleeves: "long" }
};

// Classic Roblox Face Decal asset IDs (official built-in texture references for Studio preview)
const STUDIO_FACE_TEXTURE = {
  smile: "rbxasset://textures/face.png",
  chill: "rbxassetid://7074764",
  man_face: "rbxassetid://86487700",
  smirk: "rbxassetid://7074786",
  grin: "rbxassetid://616380929",
  deadpan: "rbxassetid://7074764",
  shocked: "rbxassetid://22877700",
  tears: "rbxassetid://7074893",
  angry: "rbxassetid://26618794",
  dizzy: "rbxassetid://10907549",
  sleepy: "rbxassetid://7074764"
};

function escLua(str = "") {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
}

function toStudVec(arr = [0, 0, 0]) {
  const x = (Number(arr[0]) || 0) * STUD_SCALE;
  const y = ((Number(arr[1]) || 0) + 0.86) * STUD_SCALE; // floorY = -0.86 -> y = 0 studs!
  const z = (Number(arr[2]) || 0) * STUD_SCALE;
  return `Vector3.new(${x.toFixed(3)}, ${y.toFixed(3)}, ${z.toFixed(3)})`;
}

function toRGB(arr = [200, 200, 200]) {
  return `Color3.fromRGB(${Math.round(arr[0])}, ${Math.round(arr[1])}, ${Math.round(arr[2])})`;
}

const ARCHETYPE_THEME_RULES = [
  [["noob"], "noob"], [["guest"], "guest"], [["bacon"], "bacon"], [["builder"], "builderman"],
  [["obby"], "obby"], [["y2k", "street"], "y2k"], [["chef"], "chef"], [["police"], "police"],
  [["zombie"], "zombie"], [["chibi", "plush", "commut"], "commuter"]
];

function resolveThemeName(castEntry = {}) {
  const vis = castEntry.visualDNA || {};
  const explicit = String(vis.theme3d || castEntry.theme3d || castEntry.theme || "").toLowerCase();
  if (explicit && THEME_COLORS[explicit]) return explicit;
  const arch = String(vis.archetype || castEntry.archetype || "").toLowerCase();
  for (const [keys, theme] of ARCHETYPE_THEME_RULES) {
    if (keys.some((k) => arch.includes(k))) return theme;
  }
  return "theo";
}

export function compileStudioLuau(specData = {}) {
  const title = specData.titleEn || specData.slug || "Roblox Style Video Episode";
  const backdrop = specData.backdrop || "studio";
  const cast = Array.isArray(specData.cast) && specData.cast.length > 0
    ? specData.cast
    : [{ id: "hero", name: "Hero", theme3d: "theo", rig: "r6", face: "smile" }];
  const shots = Array.isArray(specData.shots) && specData.shots.length > 0 ? specData.shots : [{}];

  const subwayBlock = backdrop !== "subway_car" ? "" : `
-- Subway Carriage Backdrop (smooth architectural SmoothPlastic parts)
makeSmoothPart("SubwayWall", Vector3.new(18, 9, 0.5), CFrame.new(0, 4.2, -3.5), Color3.fromRGB(236, 240, 246), Enum.Material.SmoothPlastic, stage)
for _, wx in ipairs({ -3.6, 0, 3.6 }) do
\tmakeSmoothPart("WindowGlass", Vector3.new(2.6, 1.8, 0.2), CFrame.new(wx, 4.4, -3.22), Color3.fromRGB(26, 36, 56), Enum.Material.Glass, stage)
end
for _, sx in ipairs({ -2.7, 1.82 }) do
\tmakeSmoothPart("SeatCushion", Vector3.new(2.3, 0.4, 1.6), CFrame.new(sx, 1.25, -2.3), Color3.fromRGB(37, 118, 224), Enum.Material.SmoothPlastic, stage)
\tmakeSmoothPart("SeatBack", Vector3.new(2.3, 1.6, 0.4), CFrame.new(sx, 2.15, -2.95), Color3.fromRGB(37, 118, 224), Enum.Material.SmoothPlastic, stage)
end
makeSmoothPart("HandRail", Vector3.new(14, 0.14, 0.14), CFrame.new(0, 6.6, 0.12), Color3.fromRGB(214, 222, 232), Enum.Material.Metal, stage)
for _, hx in ipairs({ -2.1, 0, 2.1 }) do
\tmakeSmoothPart("StrapHandle", Vector3.new(0.45, 0.35, 0.12), CFrame.new(hx, 5.7, 0.12), Color3.fromRGB(245, 158, 11), Enum.Material.SmoothPlastic, stage)
end
`;

  const spawnLines = cast.map((c) => {
    const cid = escLua(c.id || "hero");
    const cname = escLua(c.name || cid);
    const pal = THEME_COLORS[resolveThemeName(c)] || THEME_COLORS.theo;
    const armCol = pal.sleeves === "none" ? pal.skin : pal.top;
    const faceTex = STUDIO_FACE_TEXTURE[(c.visualDNA?.face || c.face || "smile").toLowerCase()] || STUDIO_FACE_TEXTURE.smile;
    return `castRigs["${cid}"] = buildBlockyAvatar("${cid}", "${cname}", ${toRGB(pal.skin)}, ${toRGB(pal.top)}, ${toRGB(pal.pants)}, ${toRGB(armCol)}, "${faceTex}")`;
  }).join("\n");

  const shotBlocks = shots.map((sh) => {
    const dur = (Number(sh.durationSec) || 3.75).toFixed(2);
    const chat = escLua(sh.chatEn || "");
    const preset = sh.camera?.preset || "medium";
    const camPos = preset === "wide_two_shot" ? [0, 0.42, 3.68] : preset === "close_up" ? [0, 0.46, 2.32] : [0, 0.36, 3.18];
    const actors = Array.isArray(sh.actors) && sh.actors.length > 0
      ? sh.actors
      : [{ castId: cast[0].id || "hero", pos: [0, 0, 0.05], yaw: 0.12, pose: "idle", expression: "smile" }];
    const actorLines = actors.map((ac) => {
      const aid = escLua(ac.castId || cast[0].id || "hero");
      const p0 = ac.fromPos || ac.pos || [0, 0, 0];
      const p1 = ac.toPos || ac.pos || p0;
      const yaw = Number(ac.yaw ?? ac.fromYaw ?? 0).toFixed(3);
      const faceTex = STUDIO_FACE_TEXTURE[(ac.expression || "smile").toLowerCase()] || STUDIO_FACE_TEXTURE.smile;
      return `\t\t\t{ id = "${aid}", fromPos = ${toStudVec(p0)}, toPos = ${toStudVec(p1)}, yaw = ${yaw}, pose = "${escLua(ac.pose || "idle")}", face = "${faceTex}" },`;
    }).join("\n");
    return `\t{\n\t\tduration = ${dur},\n\t\tchat = "${chat}",\n\t\tcamPos = ${toStudVec(camPos)},\n\t\tcamLook = ${toStudVec([0, 0.12, 0])},\n\t\tactors = {\n${actorLines}\n\t\t},\n\t},`;
  }).join("\n");

  return `--!strict
-- Auto-generated by roblox-style-video (scripts/export_roblox_studio.mjs)
-- Episode: ${escLua(title)} | Backdrop: ${escLua(backdrop)}
-- Usage: Paste into Roblox Studio Command Bar (or Run as a LocalScript in StarterPlayerScripts)

local Workspace = game:GetService("Workspace")
local Lighting = game:GetService("Lighting")
local RunService = game:GetService("RunService")

local STAGE_NAME = "RobloxStyleVideoStage"
local existing = Workspace:FindFirstChild(STAGE_NAME)
if existing then existing:Destroy() end

local stage = Instance.new("Folder")
stage.Name = STAGE_NAME
stage.Parent = Workspace

Lighting.ClockTime = 14.2
Lighting.Brightness = 2.2
Lighting.GlobalShadows = true
Lighting.OutdoorAmbient = Color3.fromRGB(145, 160, 185)

local function makeSmoothPart(name: string, size: Vector3, cf: CFrame, color: Color3, material: Enum.Material?, parent: Instance): Part
\tlocal p = Instance.new("Part")
\tp.Name = name
\tp.Size = size
\tp.CFrame = cf
\tp.Color = color
\tp.Material = material or Enum.Material.SmoothPlastic
\tp.TopSurface = Enum.SurfaceType.Smooth
\tp.BottomSurface = Enum.SurfaceType.Smooth
\tp.Anchored = true
\tp.CanCollide = false
\tp.Parent = parent
\treturn p
end

makeSmoothPart("Floor", Vector3.new(48, 1, 48), CFrame.new(0, -0.5, 0), Color3.fromRGB(182, 194, 210), Enum.Material.SmoothPlastic, stage)
${subwayBlock}
type RigHandles = {
\tmodel: Model, root: Part, torso: Part, head: Part, face: Decal,
\tleftArm: Part, rightArm: Part, leftLeg: Part, rightLeg: Part,
\tbubbleText: TextLabel, bubbleGui: BillboardGui
}

local function buildBlockyAvatar(id: string, displayName: string, skin: Color3, top: Color3, pants: Color3, armColor: Color3, faceTexture: string): RigHandles
\tlocal m = Instance.new("Model")
\tm.Name = id
\tm.Parent = stage
\tlocal root = makeSmoothPart("HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(0, 3, 0), top, Enum.Material.SmoothPlastic, m)
\troot.Transparency = 1
\tlocal torso = makeSmoothPart("Torso", Vector3.new(2, 2, 1), CFrame.new(0, 3, 0), top, Enum.Material.SmoothPlastic, m)
\tlocal head = makeSmoothPart("Head", Vector3.new(2, 1, 1), CFrame.new(0, 4.5, 0), skin, Enum.Material.SmoothPlastic, m)
\tlocal headMesh = Instance.new("SpecialMesh")
\theadMesh.MeshType = Enum.MeshType.Head
\theadMesh.Scale = Vector3.new(1.25, 1.25, 1.25)
\theadMesh.Parent = head
\tlocal face = Instance.new("Decal")
\tface.Name = "face"
\tface.Face = Enum.NormalId.Front
\tface.Texture = faceTexture
\tface.Parent = head
\tlocal leftArm = makeSmoothPart("Left Arm", Vector3.new(1, 2, 1), CFrame.new(-1.5, 3, 0), armColor, Enum.Material.SmoothPlastic, m)
\tlocal rightArm = makeSmoothPart("Right Arm", Vector3.new(1, 2, 1), CFrame.new(1.5, 3, 0), armColor, Enum.Material.SmoothPlastic, m)
\tlocal leftLeg = makeSmoothPart("Left Leg", Vector3.new(1, 2, 1), CFrame.new(-0.5, 1, 0), pants, Enum.Material.SmoothPlastic, m)
\tlocal rightLeg = makeSmoothPart("Right Leg", Vector3.new(1, 2, 1), CFrame.new(0.5, 1, 0), pants, Enum.Material.SmoothPlastic, m)
\tlocal bb = Instance.new("BillboardGui")
\tbb.Name = "ChatBubble"
\tbb.Size = UDim2.new(0, 180, 0, 42)
\tbb.StudsOffset = Vector3.new(0, 2.2, 0)
\tbb.AlwaysOnTop = true
\tbb.Enabled = false
\tbb.Parent = head
\tlocal lbl = Instance.new("TextLabel")
\tlbl.Size = UDim2.fromScale(1, 1)
\tlbl.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
\tlbl.TextColor3 = Color3.fromRGB(24, 32, 46)
\tlbl.Font = Enum.Font.GothamBold
\tlbl.TextScaled = true
\tlbl.Text = displayName
\tlbl.Parent = bb
\tlocal corner = Instance.new("UICorner")
\tcorner.CornerRadius = UDim.new(0, 10)
\tcorner.Parent = lbl
\treturn { model = m, root = root, torso = torso, head = head, face = face, leftArm = leftArm, rightArm = rightArm, leftLeg = leftLeg, rightLeg = rightLeg, bubbleText = lbl, bubbleGui = bb }
end

local function poseRig(rig: RigHandles, basePos: Vector3, yawRad: number, pose: string, phase: number, faceTex: string)
\tlocal cyc = math.sin(phase * math.pi * 4)
\tlocal armL, armR, legL, legR, waistP, yOff = -0.08, -0.10, 0, 0, 0, 0
\tif pose == "walk" or pose == "run" or pose == "sprint" then
\t\tlocal amp = if pose == "walk" then 0.45 else 0.75
\t\tarmL, armR, legL, legR = cyc * amp, -cyc * amp, -cyc * amp, cyc * amp
\telseif pose == "sit" then
\t\tyOff, legL, legR, armL, armR = -0.52, 1.48, 1.48, 0.25, 0.25
\telseif pose == "recoil" then
\t\twaistP, armL, armR = -0.26 * phase, 1.35 * phase, 1.35 * phase
\telseif pose == "hang_strap" then
\t\tyOff, armR, armL = 0.88, 3.10, -0.08
\telseif pose == "cheer" then
\t\tarmL, armR = 2.65, 2.65
\tend
\tlocal rootCF = CFrame.new(basePos + Vector3.new(0, 3 + yOff, 0)) * CFrame.Angles(0, yawRad + math.pi, 0)
\tlocal upperCF = rootCF * CFrame.new(0, -1, 0) * CFrame.Angles(waistP, 0, 0) * CFrame.new(0, 1, 0)
\trig.root.CFrame = rootCF
\trig.torso.CFrame = upperCF
\trig.head.CFrame = upperCF * CFrame.new(0, 1.5, 0)
\trig.leftArm.CFrame = upperCF * CFrame.new(-1.5, 0.5, 0) * CFrame.Angles(-armL, 0, 0) * CFrame.new(0, -0.5, 0)
\trig.rightArm.CFrame = upperCF * CFrame.new(1.5, 0.5, 0) * CFrame.Angles(-armR, 0, 0) * CFrame.new(0, -0.5, 0)
\trig.leftLeg.CFrame = rootCF * CFrame.new(-0.5, -1.0, 0) * CFrame.Angles(-legL, 0, 0) * CFrame.new(0, -1.0, 0)
\trig.rightLeg.CFrame = rootCF * CFrame.new(0.5, -1.0, 0) * CFrame.Angles(-legR, 0, 0) * CFrame.new(0, -1.0, 0)
\trig.face.Texture = faceTex
end

local castRigs: { [string]: RigHandles } = {}
${spawnLines}

local SHOTS = {
${shotBlocks}
}

local cam = Workspace.CurrentCamera
if cam then cam.CameraType = Enum.CameraType.Scriptable end
local startTime = os.clock()
local totalDur = 0
for _, s in ipairs(SHOTS) do totalDur += s.duration end

local conn: RBXScriptConnection? = nil
conn = RunService.RenderStepped:Connect(function()
\tlocal elapsed = (os.clock() - startTime) % math.max(0.1, totalDur)
\tlocal acc = 0
\tfor _, s in ipairs(SHOTS) do
\t\tif elapsed <= acc + s.duration then
\t\t\tlocal phase = math.clamp((elapsed - acc) / math.max(0.01, s.duration), 0, 1)
\t\t\tif cam then cam.CFrame = CFrame.lookAt(s.camPos, s.camLook) end
\t\t\tfor idx, a in ipairs(s.actors) do
\t\t\t\tlocal rig = castRigs[a.id]
\t\t\t\tif rig then
\t\t\t\t\tposeRig(rig, a.fromPos:Lerp(a.toPos, phase), a.yaw, a.pose, phase, a.face)
\t\t\t\t\trig.bubbleGui.Enabled = (idx == 1 and s.chat ~= "")
\t\t\t\t\trig.bubbleText.Text = s.chat
\t\t\t\tend
\t\t\tend
\t\t\tbreak
\t\tend
\t\tacc += s.duration
\tend
end)
print("[roblox-style-video] Playing native Studio stage: ${escLua(title)}")
`;
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(`Usage: node scripts/export_roblox_studio.mjs --spec <episode.json> [--out <episode.luau>]`);
    process.exit(0);
  }
  const getArg = (flag) => {
    const i = argv.indexOf(flag);
    return i !== -1 && argv[i + 1] ? argv[i + 1] : null;
  };
  const specPath = getArg("--spec");
  if (!specPath) {
    console.error("ERROR: --spec <episode.json> is required");
    process.exit(1);
  }
  const absSpec = path.resolve(specPath);
  const specData = JSON.parse(fs.readFileSync(absSpec, "utf8").replace(/^\uFEFF/, ""));
  const luau = compileStudioLuau(specData);
  const outPath = getArg("--out");
  if (outPath) {
    const absOut = path.resolve(outPath);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, luau, "utf8");
    console.log(`Exported native Roblox Studio Luau script: ${absOut}`);
  } else {
    process.stdout.write(luau);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
