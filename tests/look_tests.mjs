// Free looks: look_kit parsing, generated outfits, keeping a cast apart, the director's LOOK
// lines and the renderer's cast looks. Shared with the Roblox, LEGO and Minecraft skills.
import test from "node:test";
import assert from "node:assert/strict";
import { autoLook, colorDistance, completeLook, describeLook, parseLook, resolveCastLooks, splitVariant } from "../scripts/look_kit.mjs";
import { buildDeclarativeEpisodeBuilder, describeEpisodeLooks, resolveEpisodeLooks } from "../scripts/render_preview.mjs";
import { directStory, parseScreenplay } from "../scripts/director.mjs";

const PLATFORM = "roblox";
const PRESET = "noob";

test("look text in English and Chinese reads as the same outfit", () => {
  const en = parseLook("red hoodie, blue jeans, black ponytail, glasses");
  const zh = parseLook("红色卫衣、牛仔裤、黑色马尾、戴眼镜");
  for (const L of [en, zh]) {
    assert.equal(L.topStyle, "hoodie");
    assert.equal(L.hairStyle, "ponytail");
    assert.equal(L.pantsStyle, "jeans");
    assert.ok(L.features.includes("glasses"));
    assert.ok(L.top[0] > L.top[1] + 80 && L.top[0] > L.top[2] + 80, "red");
    assert.ok(L.hair[0] + L.hair[1] + L.hair[2] < 160, "black hair");
  }
  const layered = parseLook("black jacket, red tee, headphones");
  assert.equal(layered.topStyle, "jacket");
  assert.ok(layered.accent && layered.accent[0] > layered.accent[1] + 80, "the tee under the jacket is the accent");
  assert.equal(layered.hat, "headphones");
  assert.equal(parseLook("denim overalls").pantsStyle, "overalls");
  const cap = parseLook("yellow cap, navy tank top, dark skin, beard");
  assert.equal(cap.hat, "cap");
  assert.equal(cap.topStyle, "tank");
  assert.ok(cap.features.includes("beard"));
  assert.ok(cap.hatColor[0] > 180 && cap.hatColor[2] < 120, "yellow cap");
  assert.match(describeLook(cap, "en"), /cap/);
  assert.match(describeLook(zh, "zh"), /马尾/);
  assert.deepEqual(splitVariant(`${PRESET}~2`), { theme: PRESET, variant: 2 });
});

test("generated looks are stable per seed and vary across seeds", () => {
  assert.deepEqual(autoLook("ep1:ava", { platform: PLATFORM }), autoLook("ep1:ava", { platform: PLATFORM }));
  const tops = new Set(Array.from({ length: 12 }, (_, i) => autoLook(`s${i}`, { platform: PLATFORM }).top.join(",")));
  assert.ok(tops.size >= 8, `${tops.size} tops`);
  const hair = new Set(Array.from({ length: 24 }, (_, i) => autoLook(`h${i}`, { platform: PLATFORM }).hairStyle));
  assert.ok(hair.size >= 5, `${hair.size} hairstyles`);
  const kept = completeLook(parseLook("green hoodie"), 5, { platform: PLATFORM });
  assert.equal(kept.topStyle, "hoodie");
  assert.ok(kept.top[1] > kept.top[0] && kept.top[1] > kept.top[2], "the named colour is kept");
  assert.ok(kept.pants && kept.hair && kept.skin, "the rest is filled in");
});

test("a generated cast is kept apart", () => {
  const cast = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, theme3d: "auto" }));
  const looks = resolveCastLooks(cast, { platform: PLATFORM, seed: "same-episode" });
  assert.ok(looks.every((e) => e && e.mode === "auto"));
  for (let i = 0; i < looks.length; i++) {
    for (let j = 0; j < i; j++) assert.ok(colorDistance(looks[i].look.top, looks[j].look.top) > 12, `p${i} and p${j} wear different tops`);
  }
  const again = resolveCastLooks(cast, { platform: PLATFORM, seed: "same-episode" });
  assert.deepEqual(again.map((e) => e.look.top), looks.map((e) => e.look.top), "the same episode dresses the same way");
  const other = resolveCastLooks(cast, { platform: PLATFORM, seed: "another-episode" });
  assert.notDeepEqual(other.map((e) => e.look.top), looks.map((e) => e.look.top), "another episode dresses differently");
});

test("the renderer resolves the cast's looks and the builder accepts them", () => {
  const spec = {
    title: "Look test",
    cast: [
      { id: "a", name: "Ava", theme3d: "auto" },
      { id: "b", name: "Ben", theme3d: PRESET, look: "curly hair, freckles, yellow beanie" },
      { id: "c", name: "Cy", theme3d: `${PRESET}~2` },
      { id: "d", name: "Dot", theme3d: PRESET }
    ],
    shots: [{ duration: 1 }]
  };
  const looks = resolveEpisodeLooks(spec);
  assert.equal(looks[0].mode, "auto");
  assert.equal(looks[1].mode, "partial");
  assert.equal(looks[2].mode, "variant");
  assert.equal(looks[2].variant, 2);
  assert.equal(looks[3], null, "a plain preset stays as it was");
  const zh = describeEpisodeLooks(spec, "zh");
  assert.equal(zh.length, 3);
  assert.match(zh[1], /^Ben: .*卷发/);
  assert.match(zh[2], /配色变体 2/);
  assert.match(describeEpisodeLooks(spec, "en")[1], /curly/);
  assert.notDeepEqual(resolveEpisodeLooks({ ...spec, lookSeed: "pilot-9" })[0].look, looks[0].look, "LOOKSEED re-rolls the generated looks");
  assert.doesNotThrow(() => buildDeclarativeEpisodeBuilder(spec));
});

const SCRIPT = [
  "TITLE: 造型测试 / Look test",
  "TONE: comedy   TARGET: 20   HOOK: cold_open",
  "CAST: mo=commuter:Mo:sleepy:look=red hoodie+black ponytail, noob=noob:Noob:deadpan",
  "LOOK noob: 黄色毛线帽、戴眼镜、格子衬衫",
  "LOOKSEED: pilot-2",
  "## SCENE subway_car | 8:02 / 8:02 AM | mo:left noob:right",
  "[establish]",
  "mo: 有座位！ / A seat! (excited)",
  "[reaction noob deadpan]",
  "[button noob smirk]"
].join("\n");

test("the director reads look= segments, LOOK lines and LOOKSEED", () => {
  const { spec, notes } = directStory(parseScreenplay(SCRIPT));
  assert.equal(spec.lookSeed, "pilot-2");
  const byId = Object.fromEntries(spec.cast.map((c) => [c.id, c]));
  assert.equal(byId["mo"].look, "red hoodie, black ponytail");
  assert.match(byId["noob"].look, /格子衬衫/);
  assert.match(notes, /角色造型: .*红色卫衣/);
  assert.match(notes, /毛线帽/);
});
