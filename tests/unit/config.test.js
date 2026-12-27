import { expect, test } from "vitest";
import example from "../../examples/plinko.json";
import tracks from "../../public/rhythm-tracks.json";
import { games, captureConfig, serializeConfig, loadConfig, normalizeConfig,
  settingsFrom, resolveTrack, createManifest, sampleReference } from "../../src/core/config.js";
import { renderConfiguration } from "../../src/core/recorder.js";

test.each(games)("$id — configuration, JSON, réglages et nouvelle capture", mode => {
  const c = { ...example, game: mode.id };
  const parsed = loadConfig(serializeConfig(c));
  const engine = { mode, seed: parsed.seed, settings: settingsFrom(parsed),
    rhythmTrack: resolveTrack(parsed, tracks) };
  expect(captureConfig(engine, "custom", null)).toEqual(c);
  expect(engine.rhythmTrack).not.toBe(tracks[0]);
});

test.each([
  ["game", "inconnu"], ["schemaVersion", 2], ["seed", "  "], ["duration", 91],
  ["physics.gravity", 225], ["physics.count", 2561], ["physics.speed", "1"],
  ["physics.ballSize", Infinity], ["physics.collisions", 1], ["visual.trails", null],
  ["audio.volume", -1], ["audio.audioMode", "sample"], ["audio.instrument", "x"],
  ["audio.sample", { name: "../a" }], ["export.fps", 60], ["export.width", 1080],
  ["physics.obstacleHpIncrease", 0], ["physics.mergeGrowthPercent", 101],
  ["code", "globalThis.injected = true"],
])("rejette %s invalide", (path, value) => {
  const c = structuredClone(example);
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((obj, k) => obj[k], c)[last] = value;
  expect(() => normalizeConfig(c)).toThrow();
});

test("JSON malformé, clé parasite, paramètre absent et partition inconnue", () => {
  expect(() => loadConfig("{")).toThrow(/JSON/);
  expect(() => loadConfig('{"__proto__":{},' + serializeConfig(example).slice(1))).toThrow(/inconnu/);
  const c = structuredClone(example);
  delete c.physics.count;
  expect(() => normalizeConfig(c)).toThrow(/count/);
  expect(() => resolveTrack(example, [])).toThrow(/Partition/);
});

test("ressource audio manquante ou homonyme différente", async () => {
  const c = structuredClone(example);
  c.audio.audioMode = "sample";
  c.audio.sample = await sampleReference(new File(["a"], "clip.wav"));
  await expect(renderConfiguration(c, { tracks })).rejects.toThrow(/clip.wav/);
  await expect(renderConfiguration(c, { tracks, sampleFile: new File(["b"], "clip.wav") }))
    .rejects.toThrow(/clip.wav/);
});

test("manifeste lié au contenu de la configuration et de la partition", async () => {
  const a = await createManifest(example, tracks[0]);
  const b = await createManifest({ ...example, seed: "different" }, tracks[1]);
  expect(a.configSha256).not.toBe(b.configSha256);
  expect(a.trackSha256).not.toBe(b.trackSha256);
  expect(a.engineVersion).toBe("2.2.1");
});

test("refus d’un préréglage absent ou incompatible avant encodage", async () => {
  const c = structuredClone(example);
  c.audio.musicPreset = "absent";
  await expect(renderConfiguration(c, { tracks })).rejects.toThrow(/inconnu/);
  const presets = [{ id: "absent", notes: "différent" }];
  await expect(renderConfiguration(c, { tracks, presets })).rejects.toThrow(/notes/);
});
