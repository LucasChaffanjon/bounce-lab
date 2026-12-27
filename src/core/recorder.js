import {
  Output,
  WebMOutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  Quality,
} from "mediabunny";

import { parseNotes } from "./audio.js";

const FPS = 30;
const SIM_FPS = 120;
const SAMPLE_RATE = 48000;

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
// ENREGISTREUR SYNCHRONISÉ
// =============================================

export class Recorder {
  constructor(engine, audio) {
    this.engine = engine;
    this.audio = audio;

    this.isRecording = false;
    this.cancelled = false;
  }

  // ==========================================
  // ARRÊT MANUEL
  // ==========================================

  stop() {
    this.cancelled = true;
  }

  // ==========================================
  // DÉMARRAGE
  // ==========================================

  async start(seconds, buttonCallback) {
    if (this.isRecording) return;

    if (!window.VideoEncoder || !window.OfflineAudioContext) {
      throw new Error(
        "Export précis non disponible. Utilise Google Chrome récent."
      );
    }

    const engine = this.engine;

    const duration = Math.max(1, Math.min(90, Number(seconds) || 10));

    const frames = Math.ceil(duration * FPS);

    const originalHandler = engine.eventHandler;

    const originalAfterRender = engine.afterRender;

    const wasRunning = engine.running;

    const events = [];

    let output;

    this.cancelled = false;
    this.isRecording = true;

    buttonCallback?.(true);

    try {
      // ========================================
      // PRÉPARATION DE LA SIMULATION
      // ========================================

      engine.setRunning(false);

      // On intercepte les événements au lieu
      // de jouer immédiatement les sons.
      engine.eventHandler = (event) => {
        if (event.type === "bounce" || event.type === "music-note") {
          events.push({
            type: event.type,
            note: event.note,
            duration: event.duration,

            number: event.number ?? events.length,

            time: event.time ?? engine.elapsed,

            scriptedMotion: !!engine.mode?.scriptedMotion,
          });
        }
      };

      engine.afterRender = null;

      // Réinitialisation des balles.
      engine.reset();

      engine.pendingAudioEvents.length = 0;

      this.audio.index = 0;

      // ========================================
      // FORMAT VIDÉO WEBM
      // ========================================

      const target = new BufferTarget();

      output = new Output({
        format: new WebMOutputFormat(),
        target,
      });

      const video = new CanvasSource(engine.canvas, {
        codec: "vp8",

        quality: new Quality({
          bitrate: 3_000_000,
        }),
      });

      const sound = new AudioBufferSource({
        codec: "opus",

        quality: new Quality({
          bitrate: 128_000,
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
        if (this.cancelled) break;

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
      const audioBuffer = await renderAudio(
        events,
        engine.settings,
        this.audio,
        actualDuration
      );

      await sound.add(audioBuffer);

      sound.close();

      // ========================================
      // FINALISATION
      // ========================================

      await output.finalize();

      if (!target.buffer) {
        throw new Error("Le fichier vidéo est vide.");
      }

      const blob = new Blob([target.buffer], { type: "video/webm" });

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;

      link.download = `bounce-lab-sync-${Date.now()}.webm`;

      document.body.append(link);
      link.click();
      link.remove();

      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } finally {
      // ========================================
      // RESTAURATION DU MOTEUR
      // ========================================

      engine.setRunning(false);

      engine.eventHandler = originalHandler;

      engine.afterRender = originalAfterRender;

      engine.reset();

      if (wasRunning) {
        engine.setRunning(true);
      }

      this.isRecording = false;

      buttonCallback?.(false);
    }
  }
}
