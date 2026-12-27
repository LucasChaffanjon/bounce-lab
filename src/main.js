import "./style.css";
import { Engine } from "./core/engine.js";
import { AudioEngine } from "./core/audio.js";
import { Recorder } from "./core/recorder.js";

// Vite importe automatiquement chaque fichier *.js dans games/.
// Un nouveau jeu s'ajoute donc en créant simplement src/games/mon-jeu.js.
const modules = import.meta.glob("./games/*.js", { eager: true });
const icons = {
  grow: "◉",
  escape: "◌",
  plinko: "▦",
  triangles: "△",
  obstacle: "↘",
  cascade: "◎",
  spiral: "◍",
  "trail-duel": "⚔",
  knockout: "✦",
  magnet: "⊕",
  laser: "⟋",
  "rhythm-bounce": "♫",
  "wall-melody": "▣",
};
const games = Object.values(modules)
  .filter((g) => g.id && g.name && typeof g.create === "function")
  .sort(
    (a, b) =>
      a.category.localeCompare(b.category, "fr") ||
      a.name.localeCompare(b.name, "fr")
  );
const defaultNotes = "B4 C#5 D5 F#5 E5 F#5 A4 B4 C#5 D5 C#5 E5 F#5";
const settings = {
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
${range("count", "Nombre de balles", 1, 256, 1)}${range(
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
)}<div class="hint">Le fichier exporté est un <b>WebM ou MP4</b> selon ton navigateur. L'audio est enregistré avec la vidéo. Pour TikTok, convertir en MP4 si nécessaire.</div><div class="notice">La vidéo est capturée en temps réel à 540 × 960. Certains navigateurs peuvent imposer des limites d'enregistrement ou de codec.</div></aside></div>`;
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
const recorder = new Recorder(engine, audio);
let recording = false;
const status = (t) => (document.querySelector("#status").textContent = t);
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
    });
    container.append(item);
  }
}
function select() {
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
    if (!recording && ["count", "ballSize"].includes(key)) engine.reset();
  });
}
for (const key of ["collisions", "trails"])
  document
    .getElementById(key)
    .addEventListener("change", (e) => (settings[key] = e.target.checked));
// Chargement de la bibliothèque depuis public/musics.json.
// Chaque ajout dans ce JSON apparaîtra automatiquement dans le menu.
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
loadMusicLibrary();
document.querySelector("#sample").addEventListener("change", async (e) => {
  let f = e.target.files?.[0];
  if (!f) return;
  try {
    await audio.loadSample(f);
    document.querySelector("#sample-status").textContent = `Chargé : ${f.name}`;
    settings.audioMode = "sample";
    document.querySelector("#audioMode").value = "sample";
    status("Son personnalisé chargé.");
  } catch (err) {
    status(`Erreur audio : ${err.message}`);
  }
});
async function play() {
  if (engine.running) {
    engine.setRunning(false);
    document.querySelector("#play").textContent = "▶ Reprendre";
    status("En pause.");
  } else {
    try {
      await audio.unlock();
    } catch (err) {
      status("Audio non disponible : " + err.message);
    }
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
  for (const k in settings) {
    const el = document.getElementById(k);
    if (!el) continue;
    if (el.type === "checkbox") el.checked = settings[k];
    else el.value = settings[k];
    let out = document.getElementById(`${k}-value`);
    if (out) out.textContent = settings[k];
  }
  musicPreset.value = "custom";
  audio.index = 0;
  select();
  status("Valeurs par défaut restaurées.");
});
document.querySelector("#record").addEventListener("click", async () => {
  if (recording) {
    recorder.stop();
    return;
  }
  try {
    await recorder.start(settings.duration, (value) => {
      recording = value;
      document.querySelector("#record").classList.toggle("recording", value);
      document.querySelector("#record").textContent = value
        ? "■ Arrêter l’enregistrement"
        : "● Enregistrer vidéo";
      document
        .querySelectorAll(".game-item")
        .forEach((x) => (x.disabled = value));
      if (value) {
        document.querySelector("#play").textContent = "Ⅱ Pause";
        status(`Enregistrement de ${settings.duration}s, vidéo + son…`);
      } else status("Enregistrement terminé : téléchargement démarré.");
    });
  } catch (err) {
    status("Enregistrement impossible : " + err.message);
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
loadRhythmTracks();
select();
