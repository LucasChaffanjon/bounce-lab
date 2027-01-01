import { buildCatalog } from "../catalog.js";
import { normalizeSeed } from "./random.js";
import { validateSchedule } from "./dynamic.js";
import { swarmId, swarmRanges } from "./swarm-settings.js";

export const games = buildCatalog(import.meta.glob("../games/*.js", { eager: true }));
function webm(profile, width, height, fps, videoBitrate) {
  return Object.freeze({ profile, width, height, fps, videoBitrate,
    format: "webm", videoCodec: "vp8", audioCodec: "opus", sampleRate: 48000, audioBitrate: 128000 });
}

export const profiles = Object.freeze([
  webm("sd30", 540, 960, 30, 3_000_000),
  webm("hd30", 720, 1280, 30, 5_000_000),
  webm("fullhd30", 1080, 1920, 30, 9_000_000),
  webm("fullhd60", 1080, 1920, 60, 15_000_000),
]);
export const storageKey = "bounce-lab.config.v1";
export const engineVersion = "2.3.0";

const ranges = {
  count: [1, 2560, 1], gravity: [0, 1000, 10], speed: [0.2, 3, 0.1],
  elasticity: [0.2, 1, 0.01], ballSize: [5, 28, 1], growth: [1, 45, 1],
  rotation: [0, 4, 0.1],
};
export const extras = {
  mergeGrowthPercent: [1, 100], obstacleBarrierCount: [1, 12, 1],
  obstacleBarrierHP: [1, 100, 1], obstacleHpIncrease: [Number.MIN_VALUE, 20],
  obstacleRampCount: [1, 20, 1],
  ...swarmRanges,
};

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(obj, path, required, optional = []) {
  check(obj && Object.getPrototypeOf(obj) === Object.prototype, path + " doit être un objet");
  for (const key of Object.keys(obj)) {
    check(required.includes(key) || optional.includes(key), path + "." + key + " inconnu");
  }
  for (const key of required) check(Object.hasOwn(obj, key), path + "." + key + " manquant");
}

function number(value, key, [min, max, step]) {
  check(Number.isFinite(value) && value >= min && value <= max &&
    (!step || Math.abs(value / step - Math.round(value / step)) < 1e-9),
    key + " hors plage ou pas invalide (" + min + " à " + max + ")");
}

export function normalizeConfig(input) {
  const c = structuredClone(input);
  fields(c, "config", ["schemaVersion", "game", "seed", "duration", "physics",
    "visual", "audio", "rhythmTrack", "export"]);
  check(c.schemaVersion === 1, "schemaVersion non prise en charge");
  const mode = games.find(g => g.id === c.game);
  check(mode, "Jeu inconnu");
  check(typeof c.seed === "string" && normalizeSeed(c.seed), "Seed explicite requise");
  c.seed = normalizeSeed(c.seed);
  number(c.duration, "duration", [5, 90, 1]);
  const p = c.physics;
  fields(p, "physics", [...Object.keys(ranges), "collisions"], [...Object.keys(extras),"schedule"]);
  if ("schedule" in p) validateSchedule(c);
  for (const [k, limits] of Object.entries({ ...ranges, ...extras })) {
    if (Object.hasOwn(p, k)) number(p[k], k, limits);
  }
  check(c.game === swarmId || !Object.keys(swarmRanges).some(k => Object.hasOwn(p, k)),
    "Les réglages de population et d’arc sont réservés à Swarm Rush");
  check(!mode.competitive || p.count >= 2, "count minimum de 2 pour ce jeu");
  fields(c.visual, "visual", ["trails"]);
  check(typeof p.collisions === "boolean", "collisions doit être booléen");
  check(typeof c.visual.trails === "boolean", "trails doit être booléen");
  const a = c.audio;
  fields(a, "audio", ["audioMode", "volume", "instrument", "notes", "musicPreset", "sample"]);
  check(["off", "bounce", "melody", "sample"].includes(a.audioMode), "audioMode invalide");
  check(["sine", "triangle", "square", "sawtooth"].includes(a.instrument), "instrument invalide");
  number(a.volume, "volume", [0, 1, 0.01]);
  check(typeof a.notes === "string", "notes doit être du texte");
  check(typeof a.musicPreset === "string" && a.musicPreset.trim(), "musicPreset invalide");
  if (a.sample !== null) {
    fields(a.sample, "sample", ["name", "sha256"]);
    check(typeof a.sample.name === "string" && a.sample.name.trim() &&
      !/[\\/]/.test(a.sample.name), "Nom du sample invalide");
    check(typeof a.sample.sha256 === "string" && /^[a-f0-9]{64}$/.test(a.sample.sha256),
      "Empreinte SHA-256 du sample invalide");
  }
  check(a.audioMode !== "sample" || a.sample, "Référence de sample manquante");
  check(c.rhythmTrack === null || (typeof c.rhythmTrack === "string" && c.rhythmTrack.trim()),
    "rhythmTrack invalide");
  // V1 before 2.3 only allowed 540 × 960 at 30 fps.
  if (c.export && !Object.hasOwn(c.export, "profile") && typeof c.export === "object") {
    c.export.profile = profiles[0].profile;
  }
  const profile = profiles.find(p => p.profile === c.export?.profile);
  check(profile, "Profil d’export inconnu");
  fields(c.export, "export", Object.keys(profile));
  for (const key of Object.keys(profile)) check(c.export[key] === profile[key], "export." + key + " incompatible");
  return c;
}

export function loadConfig(text) {
  let obj;
  try { obj = JSON.parse(text); }
  catch { throw new Error("JSON illisible"); }
  return normalizeConfig(obj);
}

export const serializeConfig = c => JSON.stringify(normalizeConfig(c), null, 2);

export function settingsFrom(c) {
  const { audioMode, volume, instrument, notes } = c.audio;
  return { schedule:undefined, ...c.physics, ...c.visual, duration: c.duration, audioMode, volume, instrument, notes };
}

export function captureConfig(engine, musicPreset, sample, profile = profiles[0]) {
  const s = engine.settings;
  const physics = { collisions: s.collisions };
  if (s.schedule) physics.schedule=s.schedule;
  for (const k of [...Object.keys(ranges), ...Object.keys(extras)]) {
    if (Object.hasOwn(swarmRanges, k) && engine.mode.id !== swarmId) continue;
    if (Object.hasOwn(s, k)) physics[k] = s[k];
  }
  return normalizeConfig({
    schemaVersion: 1, game: engine.mode.id, seed: engine.seed, duration: s.duration,
    physics, visual: { trails: s.trails }, rhythmTrack: engine.rhythmTrack?.id ?? null,
    audio: { audioMode: s.audioMode, volume: s.volume, instrument: s.instrument,
      notes: s.notes, musicPreset, sample }, export: profile,
  });
}

export function validatePreset(config, presets) {
  const { musicPreset, notes } = config.audio;
  if (musicPreset === "custom") return;
  const preset = presets.find(p => p.id === musicPreset);
  check(preset, "Préréglage musical inconnu — " + musicPreset);
  check(preset.notes === notes, "Les notes diffèrent du préréglage. Utilise custom.");
}

export function resolveTrack(config, tracks) {
  if (config.rhythmTrack === null) return undefined;
  const track = tracks.find(t => t.id === config.rhythmTrack);
  check(track, "Partition manquante — " + config.rhythmTrack);
  return structuredClone(track);
}

export async function sha256(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
}

export async function sampleReference(file) {
  return { name: file.name, sha256: await sha256(await file.arrayBuffer()) };
}

export function matchesSample(ref, actual) {
  return !!ref && ref.name === actual?.name && ref.sha256 === actual.sha256;
}

export async function createManifest(config, track) {
  const hash = data => sha256(new TextEncoder().encode(JSON.stringify(data)));
  return { engineVersion, simulationHz: 120, profile: config.export.profile, config, configSha256: await hash(config),
    trackSha256: track ? await hash(track) : null, sample: config.audio.sample };
}
