import {
  Output,
  WebMOutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  Quality,
} from "mediabunny";

import { Engine } from "./engine.js";
import { games, normalizeConfig, settingsFrom, resolveTrack, validatePreset, createManifest,
  matchesSample, sampleReference, profile } from "./config.js";
import { parseNotes } from "./audio.js";

const FPS = profile.fps;
const SIM_FPS = 120;
const SAMPLE_RATE = profile.sampleRate;

// =============================================
// AUDIO HORS TEMPS RÉEL
// =============================================

// Reconstruit une piste audio complète à partir
// des instants exacts enregistrés par le moteur.
async function renderAudio(events, settings, audio, duration) {
  const offline = new OfflineAudioContext(
    2,
    Math.ceil(duration * SAMPLE_RATE),
    SAMPLE_RATE
  );

  const output = offline.createGain();
  output.connect(offline.destination);

  const notes = parseNotes(settings.notes);

  let noteIndex = 0;

  for (const ev of events) {
    const t = Math.max(0, Number(ev.time) || 0);

    if (t >= duration) continue;
    if (settings.audioMode === "off") continue;

    const volume = Math.max(0, Number(settings.volume) || 0);

    if (volume <= 0) continue;

    const explicitNote = ev.type === "music-note";

    if (explicitNote && !ev.note) continue;

    if (ev.type === "bounce" && ev.scriptedMotion) {
      continue;
    }

    let frequency;
    let length;

    // =========================================
    // NOTES DES MODES MUSICAUX
    // =========================================

    if (explicitNote) {
      frequency = parseNotes(ev.note)[0];

      length = Math.min(4, Math.max(0.07, Number(ev.duration) || 0.35));

      if (!frequency) continue;
    }

    // =========================================
    // MÉLODIE À CHAQUE REBOND
    // =========================================
    else if (settings.audioMode === "melody" && notes.length) {
      frequency = notes[noteIndex++ % notes.length];

      length = 0.2;
    }

    // =========================================
    // SON IMPORTÉ
    // =========================================
    else if (settings.audioMode === "sample" && audio.sampleBuffer) {
      const source = offline.createBufferSource();

      source.buffer = audio.sampleBuffer;

      const gain = offline.createGain();

      const len = Math.min(0.6, source.buffer.duration, duration - t);

      if (len <= 0) continue;

      gain.gain.setValueAtTime(0.0001, t);

      gain.gain.linearRampToValueAtTime(volume, Math.min(duration, t + 0.012));

      gain.gain.setTargetAtTime(0.0001, t + Math.max(0.02, len - 0.04), 0.012);

      source.connect(gain);
      gain.connect(output);

      source.start(t);
      source.stop(t + len);

      continue;
    }

    // =========================================
    // BRUIT DE REBOND CLASSIQUE
    // =========================================
    else {
      frequency = 145 + (ev.number % 8) * 19;

      length = 0.18;
    }

    // =========================================
    // CONSTRUCTION DU SON
    // =========================================

    const oscillator = offline.createOscillator();

    const gain = offline.createGain();

    const allowedInstruments = ["sine", "square", "sawtooth", "triangle"];

    oscillator.type = allowedInstruments.includes(settings.instrument)
      ? settings.instrument
      : "sine";

    oscillator.frequency.setValueAtTime(frequency, t);

    if (!explicitNote && settings.audioMode !== "melody") {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(45, frequency * 0.45),
        Math.min(duration, t + 0.11)
      );
    }

    const end = Math.min(duration, t + length);

    gain.gain.setValueAtTime(0.0001, t);

    gain.gain.linearRampToValueAtTime(
      volume * (explicitNote ? 0.65 : 1),
      Math.min(end, t + 0.009)
    );

    gain.gain.setTargetAtTime(0.0001, Math.max(t, end - 0.06), 0.018);

    oscillator.connect(gain);
    gain.connect(output);

    oscillator.start(t);
    oscillator.stop(Math.min(duration, end + 0.12));
  }

  // Le navigateur calcule tout l'audio
  // sans dépendre du temps réel.
  return offline.startRendering();
}

// =============================================
/** Browser API. Returns a WebM Blob and its manifest, without touching the UI. */
export async function renderConfiguration(input, { tracks = [], presets = [], sampleFile, signal } = {}) {
  signal?.throwIfAborted();
  const config = normalizeConfig(input);
  const track = resolveTrack(config, tracks);
  validatePreset(config, presets);
  const ref = config.audio.sample;
  let sampleBuffer;
  if (config.audio.audioMode === "sample") {
    if (!sampleFile || !matchesSample(ref, await sampleReference(sampleFile))) {
      throw new Error("Fichier audio manquant ou différent — " + ref.name);
    }
    const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE);
    sampleBuffer = await decoder.decodeAudioData(await sampleFile.arrayBuffer());
  }
  if (!window.VideoEncoder || !window.OfflineAudioContext) {
    throw new Error("Encodage vidéo ou audio indisponible.");
  }
  signal?.throwIfAborted();
  const manifest = await createManifest(config, track);
  signal?.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = profile.width;
  canvas.height = profile.height;
  const events = [];
  let output;
  try {
    const engine = new Engine(canvas, { ...settingsFrom(config), seed: config.seed }, event => {
      if (event.type === "bounce" || event.type === "music-note") {
        events.push({
          type: event.type, note: event.note, duration: event.duration,
          number: event.number ?? events.length, time: event.time ?? engine.elapsed,
          scriptedMotion: !!engine.mode.scriptedMotion,
        });
      }
    });
    engine.rhythmTrack = track;
    engine.setMode(games.find(game => game.id === config.game));
    const frames = config.duration * FPS;
    const target = new BufferTarget();

    output = new Output({
      format: new WebMOutputFormat(),
      target,
    });

    const video = new CanvasSource(engine.canvas, {
      codec: profile.videoCodec,

      quality: new Quality({
        bitrate: profile.videoBitrate,
      }),
    });

    const sound = new AudioBufferSource({
      codec: profile.audioCodec,

      quality: new Quality({
        bitrate: profile.audioBitrate,
      }),
    });

    output.addVideoTrack(video, { frameRate: FPS });

    output.addAudioTrack(sound);

    await output.start();

    // ========================================
    // GÉNÉRATION DES IMAGES
    // ========================================

    let exportedFrames = 0;

    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted();

      // 4 pas physiques à 120 Hz
      // pour une image à 30 FPS.
      if (i > 0) {
        for (let j = 0; j < SIM_FPS / FPS; j++) {
          engine.update(1 / SIM_FPS);
        }
      }

      // Dessine la situation à cet instant.
      engine.render();

      // L'instant vidéo ne dépend plus
      // de performance.now() ni de Chrome.
      await video.add(i / FPS, 1 / FPS);

      exportedFrames++;

      // Maintient l'interface réactive.
      if (i % 15 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    video.close();

    if (!exportedFrames) {
      throw new Error("Aucune image exportée.");
    }

    // ========================================
    // RECONSTRUCTION AUDIO
    // ========================================

    const actualDuration = exportedFrames / FPS;

    // Les sons sont reconstruits à partir
    // des mêmes temps de simulation
    // que ceux de la vidéo.
    signal?.throwIfAborted();
    const audioBuffer = await renderAudio(
      events,
      engine.settings,
      { sampleBuffer },
      actualDuration
    );

    signal?.throwIfAborted();
    await sound.add(audioBuffer);

    sound.close();

    // ========================================
    // FINALISATION
    // ========================================

    signal?.throwIfAborted();
    await output.finalize();
    signal?.throwIfAborted();

    if (!target.buffer) {
      throw new Error("Le fichier vidéo est vide.");
    }

    return { blob: new Blob([target.buffer], { type: "video/webm" }), manifest };
  } finally {
    try {
      if (output && output.state !== "finalized") await output.cancel();
    } finally {
      canvas.width = canvas.height = 0;
      events.length = 0;
    }
  }
}
