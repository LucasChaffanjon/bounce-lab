import "./style.css";
import {
  games, extras, profiles, storageKey, captureConfig, serializeConfig, loadConfig, settingsFrom,
  resolveTrack, validatePreset, sampleReference, matchesSample,
} from "./core/config.js";
import { generateSeed, resolveSeed } from "./core/random.js";
import { Engine } from "./core/engine.js";
import { AudioEngine } from "./core/audio.js";
import { renderConfiguration } from "./core/recorder.js";
import { swarmId, swarmDefaults, swarmRanges } from "./core/swarm-settings.js";

const icons = {
  grow: "◉",
  escape: "◌",
  plinko: "▦",
  triangles: "△",
  obstacle: "↘",
  hellyeah: "↘",
  cascade: "◎",
  spiral: "◍",
  "trail-duel": "⚔",
  knockout: "✦",
  magnet: "⊕",
  laser: "⟋",
  "rhythm-bounce": "♫",
  "wall-melody": "▣",
  [swarmId]: "◔",
};
const defaultNotes = "B4 C#5 D5 F#5 E5 F#5 A4 B4 C#5 D5 C#5 E5 F#5";
const settings = {
  ...swarmDefaults,
  count: 5,
  gravity: 220,
  speed: 1,
  elasticity: 0.96,
  ballSize: 12,
  growth: 12,
  rotation: 0.8,
  collisions: true,
  trails: true,
  audioMode: "bounce",
  volume: 0.24,
  instrument: "sine",
  notes: defaultNotes,
  duration: 20,
};
const app = document.querySelector("#app");
app.innerHTML = `<div class="layout"><aside class="sidebar"><div class="logo"><span>◉</span> BOUNCE LAB</div><div class="version">STUDIO V2 · MODES MODULAIRES</div><div class="eyebrow">Bibliothèque de jeux</div><div id="game-list"></div><div class="hint">✧ Nouveau jeu ? Ajoute simplement un fichier <code>src/games/mon-jeu.js</code> : il apparaît automatiquement ici.</div><div class="footnote">Projet local · 100 % client · sans serveur distant</div></aside><main class="stage"><div class="stage-header"><div><h1 id="current-title">Bounce Lab</h1><p id="current-description"></p></div><span class="pill">● 9:16 VERTICAL</span></div><div class="canvas-shell"><canvas id="canvas" width="540" height="960"></canvas></div><div class="stage-actions"><button class="btn primary" id="play">▶ Démarrer</button><button class="btn" id="reset">↻ Réinitialiser</button><button class="btn record" id="record">● Enregistrer vidéo</button></div><div class="status" id="status">Clique sur Démarrer pour lancer la simulation.</div></main><aside class="controls"><div class="control-top"><h2>Paramètres</h2><button id="defaults">Valeurs par défaut</button></div><div class="eyebrow">PHYSIQUE</div>
${range("count", "Nombre de balles", 1, 2560, 1)}${range(
  "gravity",
  "Gravité",
  0,
  1000,
  10
)}${range("speed", "Vitesse", 0.2, 3, 0.1)}${range(
  "elasticity",
  "Élasticité",
  0.2,
  1,
  0.01
)}${range("ballSize", "Taille des balles", 5, 28, 1)}${range(
  "growth",
  "Croissance / rebond (%)",
  1,
  45,
  1
)}${range("rotation", "Rotation", 0, 4, 0.1)}
<div id="swarm-settings" hidden>
${range("swarmArcDegrees", "Largeur de l’arc lumineux (°)", ...swarmRanges.swarmArcDegrees)}
${range("swarmTarget", "Population cible", ...swarmRanges.swarmTarget)}
</div>
<label class="switch">Collisions entre balles <input type="checkbox" id="collisions" checked></label><label class="switch">Traînées lumineuses <input type="checkbox" id="trails" checked></label><div class="eyebrow">SON & MUSIQUE</div><div class="field" id="rhythmTrackField"><div class="field-head">Partition rythmique (modes musicaux)</div><select id="rhythmTrack"></select><div class="notice">Ajoute tes morceaux dans <code>public/rhythm-tracks.json</code> : BPM, notes, voix et positions des impacts et option <code>wall</code> pour Wall Melody.</div></div><div class="field"><div class="field-head">Mode audio</div><select id="audioMode"><option value="bounce">Bruit de rebond</option><option value="melody">Mélodie (1 note / rebond)</option><option value="sample">Son personnalisé (.mp3/.wav)</option><option value="off">Silence</option></select></div><div class="field"><div class="field-head">Instrument</div><select id="instrument"><option value="sine">Doux</option><option value="triangle">Cloche</option><option value="square">Rétro</option><option value="sawtooth">Synthé</option></select></div><div class="field"><div class="field-head">Bibliothèque musicale</div><select id="musicPreset"><option value="custom">Personnalisée (saisie libre)</option></select><div class="notice">Choisis une mélodie enregistrée dans <code>public/musics.json</code>. Les notes restent modifiables.</div></div><div class="field"><div class="field-head">Notes anglo-saxonnes</div><textarea spellcheck="false" id="notes">${defaultNotes}</textarea><div class="notice">Exemple : C4 D4 E4 F#4 G4. Une note est jouée à chaque rebond ; les silences et durées ne sont pas interprétés.</div></div><div class="field"><div class="field-head">Importer un son</div><input type="file" id="sample" accept="audio/*"><div class="notice" id="sample-status">Aucun fichier chargé</div></div>${range(
  "volume",
  "Volume",
  0,
  1,
  0.01
)}<div class="eyebrow">EXPORT</div>${range(
  "duration",
  "Durée de la vidéo (s)",
  5,
  90,
  1
)}
<div class="field"><label for="profile">Profil vidéo WebM</label>
<select id="profile">${profiles.map(p =>
  `<option value="${p.profile}">${p.width} × ${p.height} · ${p.fps} images/s</option>`
).join("")}</select></div>
<div class="hint">VP8 et Opus. Le calcul utilise un moteur indépendant. Les profils Full HD nécessitent davantage de temps et de mémoire.</div></aside></div>`;
function range(key, label, min, max, step) {
  return `<div class="field"><div class="field-head"><label for="${key}">${label}</label><output id="${key}-value">${settings[key]}</output></div><input id="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}"></div>`;
}
const audio = new AudioEngine();
const canvas = document.querySelector("#canvas");
let current = games.find((g) => g.id === "trail-duel") || games[0];
const engine = new Engine(canvas, settings, (event) => {
  if (event.type === "bounce" && !current?.scriptedMotion) audio.play(settings);
  if (event.type === "music-note")
    audio.playNote(settings, event.note, event.duration);
  if (event.type === "winner") {
    document.querySelector("#status").textContent = `Victoire de la balle ${
      event.ball.id + 1
    } !`;
  }
});
let controller;
let sampleFile;
let sampleRef = null;
let loadedRef = null;
let recording = false;
const status = (t) => (document.querySelector("#status").textContent = t);
const controls = document.querySelector(".controls");
function swarmCelebrated() {
  return current.id === swarmId && engine.swarm.finishedAt !== null &&
    engine.elapsed - engine.swarm.finishedAt >= 3 - 1e-8;
}
engine.afterRender = () => {
  if (!engine.running || !swarmCelebrated()) return;
  engine.setRunning(false);
  document.querySelector("#play").textContent = "▶ Démarrer";
  status("Population cible atteinte !");
};
controls.querySelector(".control-top").insertAdjacentHTML("afterend", `
  <div class="field">
    <div class="field-head"><label for="seed">Seed</label></div>
    <input id="seed" type="text" autocomplete="off" spellcheck="false"
      placeholder="Automatique si vide">
    <button class="btn" id="copy-seed">Copier</button>
    <button class="btn" id="new-seed">Générer</button>
  </div>
  <div class="field">
    <button class="btn" id="export-config">Exporter la configuration JSON</button>
    <button class="btn" id="import-config">Importer une configuration JSON</button>
    <input hidden type="file" id="config-file" accept=".json,application/json">
    <div class="notice" id="config-status" role="status"></div>
  </div>`);
const seedInput = document.querySelector("#seed");
seedInput.value = engine.seed;

function applySeed() {
  const seed = resolveSeed(seedInput.value);
  seedInput.value = seed;
  if (seed !== engine.seed) engine.reset(seed);
  save();
}
seedInput.addEventListener("change", applySeed);
seedInput.addEventListener("keydown", event => {
  if (event.key === "Enter") seedInput.blur();
});
document.querySelector("#new-seed").addEventListener("click", () => {
  seedInput.value = generateSeed();
  applySeed();
});
document.querySelector("#copy-seed").addEventListener("click", async () => {
  applySeed();
  try {
    await navigator.clipboard.writeText(engine.seed);
    status("Seed copiée.");
  } catch {
    seedInput.select();
    status("Copie automatique indisponible. Copie la sélection au clavier.");
  }
});
function menu() {
  const container = document.querySelector("#game-list");
  container.replaceChildren();
  for (const g of games) {
    let item = document.createElement("button");
    item.className = `game-item${current === g ? " active" : ""}`;
    item.innerHTML = `<span class="game-emoji"></span><span><span class="game-title"></span><span class="game-sub"></span></span>`;
    item.querySelector(".game-emoji").textContent = icons[g.id] || "◈";
    item.querySelector(".game-title").textContent =
      g.name + (g.competitive ? " · VS" : "");
    item.querySelector(".game-sub").textContent = g.category;
    item.addEventListener("click", () => {
      if (recording) return;
      current = g;
      select();
      save();
    });
    container.append(item);
  }
}
function select() {
  const swarm = current.id === swarmId;
  document.querySelector("#swarm-settings").hidden = !swarm;
  for (const key of ["count", "gravity", "growth", "rotation"]) {
    document.getElementById(key).closest(".field").hidden = swarm;
  }
  if (swarm) {
    for (const [key, value] of Object.entries(swarmDefaults)) {
      settings[key] ??= value;
      document.getElementById(key).value = settings[key];
      document.getElementById(key + "-value").textContent = settings[key];
    }
  }
  if (current.competitive && settings.count < 2) {
    settings.count = 2;
    document.querySelector("#count").value = 2;
    document.querySelector("#count-value").textContent = "2";
  }
  engine.setMode(current);
  document.querySelector("#current-title").textContent = current.name;
  document.querySelector("#current-description").textContent =
    current.description;
  menu();
  status(
    current.competitive
      ? "Mode affrontement : une seule balle peut gagner."
      : "Réglages prêts."
  );
}
for (const el of document.querySelectorAll("input[type=range]")) {
  const key = el.id;
  el.addEventListener("input", () => {
    settings[key] = Number(el.value);
    document.getElementById(`${key}-value`).textContent = el.value;
    if (key === "count" && current.competitive && settings.count < 2) {
      settings.count = 2;
      el.value = 2;
      document.getElementById(`${key}-value`).textContent = "2";
    }
    if (!recording && (["count", "ballSize"].includes(key) ||
        current.id === swarmId && (["speed", "elasticity"].includes(key) || Object.hasOwn(swarmRanges, key)))) {
      engine.reset();
    }
  });
}
for (const key of ["collisions", "trails"])
  document
    .getElementById(key)
    .addEventListener("change", (e) => {
      settings[key] = e.target.checked;
      if (!recording && current.id === swarmId && key === "collisions") engine.reset();
    });
// Chargement de la bibliothèque depuis public/musics.json.
// Chaque ajout dans ce JSON apparaîtra automatiquement dans le menu.
const presets = [];
const musicPreset = document.querySelector("#musicPreset");
async function loadMusicLibrary() {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}musics.json`, {
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const musicList = await response.json();
    if (!Array.isArray(musicList))
      throw new Error("Le fichier doit contenir une liste JSON.");
    const usedIds = new Set(["custom"]);
    for (const music of musicList) {
      if (
        !music ||
        typeof music.id !== "string" ||
        typeof music.name !== "string" ||
        typeof music.notes !== "string"
      )
        continue;
      if (usedIds.has(music.id)) continue;
      usedIds.add(music.id);
      presets.push(music);
      const option = document.createElement("option");
      option.value = music.id;
      option.textContent = music.name;
      option.dataset.notes = music.notes;
      musicPreset.append(option);
    }
  } catch (err) {
    console.warn("Bibliothèque musicale indisponible :", err);
    status("Bibliothèque musicale indisponible : vérifie public/musics.json.");
  }
}
musicPreset.addEventListener("change", () => {
  if (musicPreset.value === "custom") return;
  const selected = musicPreset.selectedOptions[0];
  settings.notes = selected.dataset.notes || "";
  document.querySelector("#notes").value = settings.notes;
  settings.audioMode = "melody";
  document.querySelector("#audioMode").value = "melody";
  audio.index = 0;
  status(`Mélodie sélectionnée : ${selected.textContent}`);
});
for (const key of ["audioMode", "instrument", "notes"]) {
  document.getElementById(key).addEventListener("input", (event) => {
    settings[key] = event.target.value;
    if (key === "notes") {
      audio.index = 0;
      musicPreset.value = "custom";
    }
  });
}
const musicReady = loadMusicLibrary();
document.querySelector("#sample").addEventListener("change", async (e) => {
  let f = e.target.files?.[0];
  if (!f) return;
  try {
    const ref = await sampleReference(f);
    await audio.loadSample(f);
    sampleFile = f;
    sampleRef = loadedRef = ref;
    document.querySelector("#sample-status").textContent = `Chargé : ${f.name}`;
    settings.audioMode = "sample";
    document.querySelector("#audioMode").value = "sample";
    status("Son personnalisé chargé.");
    save();
  } catch (err) {
    status(`Erreur audio : ${err.message}`);
  }
});
async function play() {
  if (recording) return;
  applySeed();
  if (engine.running) {
    engine.setRunning(false);
    document.querySelector("#play").textContent = "▶ Reprendre";
    status("En pause.");
  } else {
    if (settings.audioMode === "sample" && !matchesSample(sampleRef, loadedRef)) {
      status("Fichier audio manquant. Importe le son demandé.");
      return;
    }
    try {
      await audio.unlock();
    } catch (err) {
      status("Audio non disponible : " + err.message);
    }
    if (recording) return;
    if (swarmCelebrated()) engine.reset();
    engine.setRunning(true);
    document.querySelector("#play").textContent = "Ⅱ Pause";
    status("Simulation en cours.");
  }
}
document.querySelector("#play").addEventListener("click", play);
document.querySelector("#reset").addEventListener("click", () => {
  if (recording) return;
  engine.reset();
  status("Simulation réinitialisée.");
});
document.querySelector("#defaults").addEventListener("click", () => {
  if (recording) return;
  for (const key of Object.keys(extras)) delete settings[key];
  Object.assign(settings, {
    count: 5,
    gravity: 220,
    speed: 1,
    elasticity: 0.96,
    ballSize: 12,
    growth: 12,
    rotation: 0.8,
    collisions: true,
    trails: true,
    audioMode: "bounce",
    volume: 0.24,
    instrument: "sine",
    notes: defaultNotes,
    duration: 20,
  });
  profileSelect.selectedIndex = 0;
  musicPreset.value = "custom";
  syncSettings();
  save();
  status("Valeurs par défaut restaurées.");
});

function syncSettings() {
  for (const k in settings) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = settings[k];
    else el.value = settings[k];
    let out = document.getElementById(`${k}-value`);
    if (out) out.textContent = settings[k];
  }
  audio.index = 0;
  select();
}
function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

const profileSelect = document.querySelector("#profile");
const record = document.querySelector("#record");
const progress = document.createElement("progress");
progress.hidden = true;
progress.setAttribute("aria-label", "Images calculées");
document.querySelector("#status").before(progress);
record.addEventListener("click", async () => {
  if (recording) {
    controller.abort();
    return;
  }
  const running = engine.running;
  const acc = engine.acc;
  const label = record.textContent;
  progress.hidden = false;
  progress.value = 0;
  controller = new AbortController();
  recording = true;
  if (running) engine.setRunning(false);
  controls.inert = true;
  document.querySelector("#game-list").inert = true;
  document.querySelector("#play").disabled = true;
  record.classList.add("recording");
  record.textContent = "Annuler l’export";
  try {
    status(`Export de ${settings.duration} s en cours…`);
    const { blob } = await renderConfiguration(snapshot(), {
      tracks: rhythmTracks, presets, sampleFile, signal: controller.signal,
      onProgress({ phase, completed, total, elapsedMs }) {
        progress.max = total;
        progress.value = completed;
        status(`${phase} · ${completed}/${total} images · ${(elapsedMs / 1000).toFixed(1)} s`);
      },
    });
    download(blob, `bounce-lab-sync-${Date.now()}.webm`);
    status("Export terminé, téléchargement démarré.");
  } catch (err) {
    status(controller.signal.aborted ? "Export annulé." : "Enregistrement impossible — " + err.message);
  } finally {
    progress.hidden = true;
    recording = false;
    controller = null;
    controls.inert = false;
    document.querySelector("#game-list").inert = false;
    document.querySelector("#play").disabled = false;
    record.classList.remove("recording");
    record.textContent = label;
    if (running) {
      engine.setRunning(true);
      engine.acc = acc;
    }
  }
});
// Partitions rythmiques : tempo, accords et trajectoires éditables dans un JSON.
const rhythmSelect = document.querySelector("#rhythmTrack");
const rhythmTracks = [];
async function loadRhythmTracks() {
  try {
    const response = await fetch(
      `${import.meta.env.BASE_URL}rhythm-tracks.json`,
      { cache: "no-store" }
    );
    if (!response.ok) throw Error("HTTP " + response.status);
    const tracks = await response.json();
    if (!Array.isArray(tracks)) throw Error("Une liste JSON est attendue.");
    rhythmTracks.splice(
      0,
      rhythmTracks.length,
      ...tracks.filter((t) => t && t.id && Array.isArray(t.events))
    );
    rhythmSelect.replaceChildren();
    for (const track of rhythmTracks) {
      const option = document.createElement("option");
      option.value = track.id;
      option.textContent = `${track.name} — ${track.bpm || 110} BPM`;
      rhythmSelect.append(option);
    }
    rhythmSelect.append(new Option("Partition interne", ""));
    if (rhythmTracks.length) {
      engine.rhythmTrack = rhythmTracks[0];
      if (current?.scriptedMotion) engine.reset();
    }
  } catch (err) {
    console.warn(err);
    status(
      "Partition rythmique indisponible : vérifie public/rhythm-tracks.json"
    );
  }
}
rhythmSelect.addEventListener("change", () => {
  engine.rhythmTrack = rhythmTracks.find((t) => t.id === rhythmSelect.value);
  if (current?.scriptedMotion) {
    engine.reset();
    status(`Partition chargée : ${engine.rhythmTrack?.name}`);
  }
});
const notice = document.querySelector("#config-status");
const snapshot = () => captureConfig(engine, musicPreset.value, sampleRef,
  profiles.find(p => p.profile === profileSelect.value));

function save() {
  try {
    const json = serializeConfig(snapshot());
    localStorage.setItem(storageKey, json);
    notice.textContent = sampleRef && !matchesSample(sampleRef, loadedRef)
      ? "Fichier audio manquant — " + sampleRef.name : "";
  } catch (error) {
    notice.textContent = "Configuration non sauvegardée — " + error.message;
  }
}

function restore(c) {
  const track = resolveTrack(c, rhythmTracks);
  validatePreset(c, presets);
  engine.setRunning(false);
  document.querySelector("#play").textContent = "▶ Démarrer";
  current = games.find(game => game.id === c.game);
  for (const key of Object.keys(extras)) delete settings[key];
  Object.assign(settings, settingsFrom(c));
  engine.seed = seedInput.value = c.seed;
  engine.rhythmTrack = track;
  rhythmSelect.value = c.rhythmTrack ?? "";
  profileSelect.value = c.export.profile;
  musicPreset.value = c.audio.musicPreset;
  sampleRef = c.audio.sample;
  if (!matchesSample(sampleRef, loadedRef)) {
    sampleFile = undefined;
    loadedRef = audio.sampleBuffer = null;
    audio.sampleName = "";
    document.querySelector("#sample").value = "";
  }
  document.querySelector("#sample-status").textContent = sampleRef
    ? (loadedRef ? "Chargé — " : "À sélectionner — ") + sampleRef.name
    : "Aucun fichier chargé";
  syncSettings();
  save();
}

document.querySelector("#export-config").addEventListener("click", () => {
  try {
    const json = serializeConfig(snapshot());
    download(new Blob([json], { type: "application/json" }), "bounce-lab.json");
  } catch (err) { notice.textContent = err.message; }
});
const fileInput = document.querySelector("#config-file");
document.querySelector("#import-config").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
  const file = fileInput.files[0];
  if (!file) return;
  try {
    const config = loadConfig(await file.text());
    if (recording) throw new Error("Export en cours");
    restore(config);
    status("Configuration importée.");
  } catch (err) {
    notice.textContent = "Import impossible — " + err.message;
  } finally {
    fileInput.value = "";
  }
});

controls.addEventListener("input", event => {
  if (event.target.type !== "file" && event.target !== seedInput) save();
});
controls.addEventListener("change", event => {
  if (event.target.type !== "file") save();
});

app.inert = true;
Promise.all([musicReady, loadRhythmTracks()]).then(() => {
  select();
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null) restore(loadConfig(saved));
    else save();
  } catch (err) {
    notice.textContent = "Restauration impossible — " + err.message;
  } finally {
    app.inert = false;
  }
});
