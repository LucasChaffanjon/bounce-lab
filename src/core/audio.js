const NOTES = {
  C: 0,
  "C#": 1,
  D: 2,
  "D#": 3,
  E: 4,
  F: 5,
  "F#": 6,
  G: 7,
  "G#": 8,
  A: 9,
  "A#": 10,
  B: 11,
};

export function parseNotes(text) {
  return (
    String(text)
      .toUpperCase()
      .match(/[A-G](?:#|B)?[0-8]/g) || []
  )
    .map((token) => {
      const octave = Number(token.slice(-1));
      const name = token.slice(0, -1);

      const semitone =
        NOTES[name] ??
        (name.endsWith("B") && name !== "B" ? NOTES[name[0]] - 1 : undefined);

      if (semitone === undefined) return null;

      const midi = (octave + 1) * 12 + semitone;

      return 440 * 2 ** ((midi - 69) / 12);
    })
    .filter((f) => Number.isFinite(f) && f > 0);
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.dest = null;
    this.output = null;

    this.index = 0;

    this.sampleBuffer = null;
    this.sampleName = "";
  }

  // ==========================================
  // INITIALISATION AUDIO
  // ==========================================

  async unlock() {
    if (!this.ctx || this.ctx.state === "closed") {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error("Web Audio indisponible.");
      }

      this.ctx = new AudioContextClass();

      // Piste audio destinée à MediaRecorder
      this.dest = this.ctx.createMediaStreamDestination();

      // Sortie commune à tous les sons
      this.output = this.ctx.createGain();
      this.output.gain.value = 1;

      // Son entendu par l'utilisateur
      this.output.connect(this.ctx.destination);

      // Même son envoyé dans la vidéo
      this.output.connect(this.dest);
    }

    if (this.ctx.state !== "running") {
      await this.ctx.resume();
    }

    if (this.ctx.state !== "running") {
      throw new Error("Audio bloqué par le navigateur. Clique sur Démarrer.");
    }
  }

  get stream() {
    return this.dest?.stream || null;
  }

  // ==========================================
  // IMPORT D'UN SON PERSONNALISÉ
  // ==========================================

  async loadSample(file) {
    await this.unlock();

    const arrayBuffer = await file.arrayBuffer();

    this.sampleBuffer = await this.ctx.decodeAudioData(arrayBuffer);

    this.sampleName = file.name;
  }

  // ==========================================
  // NOTE MUSICALE INDIVIDUELLE
  // ==========================================

  playNote(settings, note, duration = 0.35) {
    if (settings.audioMode === "off") return;
    if (this.ctx?.state !== "running") return;

    const frequency = parseNotes(note)[0];
    if (!frequency) return;

    const now = this.ctx.currentTime;

    const hold = Math.max(0.07, Math.min(4, Number(duration) || 0.35));

    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    oscillator.type = settings.instrument || "sine";

    oscillator.frequency.setValueAtTime(frequency, now);

    const volume = Math.max(0.001, (Number(settings.volume) || 0) * 0.65);

    gain.gain.setValueAtTime(0.0001, now);

    gain.gain.linearRampToValueAtTime(volume, now + 0.009);

    gain.gain.setTargetAtTime(
      0.0001,
      now + Math.max(0.035, hold - 0.07),
      0.035
    );

    oscillator.connect(gain);
    gain.connect(this.output);

    oscillator.start(now);
    oscillator.stop(now + hold + 0.23);

    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }

  // ==========================================
  // SON DÉCLENCHÉ À CHAQUE REBOND
  // ==========================================

  play(settings) {
    if (settings.audioMode === "off") return;
    if (this.ctx?.state !== "running") return;

    const now = this.ctx.currentTime;

    const volume = Math.max(0.001, Number(settings.volume) || 0);

    const gain = this.ctx.createGain();

    // Toujours utiliser la sortie commune
    gain.connect(this.output);

    gain.gain.setValueAtTime(0.0001, now);

    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);

    // ========================================
    // SON IMPORTÉ
    // ========================================

    if (settings.audioMode === "sample" && this.sampleBuffer) {
      const source = this.ctx.createBufferSource();

      source.buffer = this.sampleBuffer;
      source.connect(gain);

      const duration = Math.min(0.6, source.buffer.duration);

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + Math.max(0.04, duration)
      );

      source.start(now);
      source.stop(now + duration);

      source.onended = () => {
        source.disconnect();
        gain.disconnect();
      };

      return;
    }

    // ========================================
    // MÉLODIE OU BRUIT DE REBOND
    // ========================================

    const notes = parseNotes(settings.notes);

    const melodic = settings.audioMode === "melody" && notes.length > 0;

    const frequency = melodic
      ? notes[this.index++ % notes.length]
      : 120 + Math.random() * 145;

    const oscillator = this.ctx.createOscillator();

    oscillator.type = settings.instrument || "sine";

    oscillator.frequency.setValueAtTime(frequency, now);

    if (!melodic) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(45, frequency * 0.45),
        now + 0.11
      );
    }

    oscillator.connect(gain);
    oscillator.start(now);

    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    oscillator.stop(now + 0.2);

    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  }
}
