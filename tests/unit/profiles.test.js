import { expect, test } from "vitest";
import { profiles, normalizeConfig, loadConfig, serializeConfig } from "../../src/core/config.js";
import sd from "../../examples/plinko.json";
import hd from "../../examples/plinko-hd30.json";
import full from "../../examples/plinko-fullhd30.json";
import fast from "../../examples/plinko-fullhd60.json";

test.each([sd, hd, full, fast])("aller-retour $export.profile", config => {
  expect(loadConfig(serializeConfig(config))).toEqual(config);
  const { width, height, fps } = config.export;
  expect(width / height).toBe(9 / 16);
  expect(120 / fps).toBe(fps === 60 ? 2 : 4);
});

test("l'ancien schéma v1 désigne uniquement le profil historique", () => {
  const legacy = structuredClone(sd);
  delete legacy.export.profile;
  expect(normalizeConfig(legacy)).toEqual(sd);
  legacy.export.width = 1080;
  expect(() => normalizeConfig(legacy)).toThrow(/width/);
});

test.each([{profile: "inconnu"}, {profile: "hd30"}, {height: 1280}, {fps: 24},
  {videoCodec: "avc"}, {videoBitrate: 123}])("profil contradictoire %j", patch => {
  expect(profiles).toHaveLength(4);
  expect(() => normalizeConfig({ ...sd, export: { ...sd.export, ...patch } })).toThrow();
});
