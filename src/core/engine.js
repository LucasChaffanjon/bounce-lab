import { createRandom, resolveSeed } from "./random.js";
import { drawEnglishHud } from "./outcome.js";
import { backdrop, presentationHud } from "./presentation.js";
import { physicalStep, drawEffect, compatible } from "./dynamic.js";
import { W, H, TAU, color, glow, bgGrid } from "./utils.js";

export class Engine {
  constructor(canvas, settings, onEvent) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.settings = settings;
    this.initRandom(settings.seed);

    this.eventHandler = onEvent;

    // Événements audio à jouer après le rendu.
    this.pendingAudioEvents = [];

    this.onEvent = (event) => {
      if (event.type === "bounce" || event.type === "music-note") {
        // Timestamp at emission, independently of the next render.
        this.pendingAudioEvents.push({ time: this.elapsed, ...event });
      } else {
        this.eventHandler?.(event);
      }
    };

    this.balls = [];
    this.mode = null;

    this.elapsed = 0;
    this.running = false;

    this.last = 0;
    this.acc = 0;
    this.frameId = 0;

    this.impactCount = 0;
    this.winner = null;

    this.eventCooldown = new Map();

    // Utilisé par l'enregistreur pour capturer
    // une image immédiatement après son dessin.
    this.afterRender = null;

    this.frame = this.frame.bind(this);
  }

  // ==========================================
  // MODES ET RÉINITIALISATION
  // ==========================================

  setMode(module) {
    this.mode = module;
    this.reset();
  }

  initRandom(seed) {
    this.seed = resolveSeed(seed);
    this.random = createRandom(this.seed);
    this.visualRandom = createRandom(this.seed, "visual");
  }

  rand(min, max) {
    return min + this.random() * (max - min);
  }

  reset(seed = this.seed) {
    if (this.settings.schedule && (!compatible(this.mode?.id) ||
        this.settings.schedule.events.some(e=>this.settings[e.type]!==e.from))) delete this.settings.schedule;
    this.timeline=structuredClone(this.settings.schedule?.events);
    this.physicsTick=0;
    this.effect=null;
    this.applied=[];
    this.videoOutcome = null;
    this.initRandom(seed);
    this.elapsed = 0;
    this.acc = 0;
    this.impactCount = 0;
    this.winner = null;

    this.eventCooldown.clear();
    this.pendingAudioEvents.length = 0;

    this.balls = [];

    this.mode?.create?.(this);

    this.render();
  }

  newBall(x = W / 2, y = 160, options = {}) {
    const i = this.balls.length;

    const ball = {
      id: i,
      x,
      y,
      px: x,
      py: y,

      vx: options.vx ?? (this.random() - 0.5) * 130,
      vy: options.vy ?? 0,

      r: options.r ?? this.settings.ballSize,
      color: options.color ?? color(i),

      alive: true,
      trail: [],
      score: 0,
      cooldown: 0,

      ...options,
    };

    this.balls.push(ball);

    return ball;
  }

  populate(make) {
    for (let i = 0; i < this.settings.count; i++) {
      make(i);
    }
  }

  // ==========================================
  // REBONDS ET VICTOIRES
  // ==========================================

  bump(ball, force = false) {
    if (!ball?.alive) return;

    const now = this.elapsed;
    const last = this.eventCooldown.get(ball) ?? -100;

    if (!force && now - last < 0.055) {
      return;
    }

    this.eventCooldown.set(ball, now);

    this.impactCount++;

    this.mode?.onBounce?.(this, ball);

    // Le son n'est PAS encore joué.
    // Il sera joué après le rendu Canvas.
    this.onEvent({
      type: "bounce",
      ball,
      number: this.impactCount,
      time: now,
    });
  }

  win(ball) {
    if (this.winner || !ball) return;

    this.winner = ball;

    this.onEvent({
      type: "winner",
      ball,
    });
  }

  // ==========================================
  // DÉMARRAGE / PAUSE
  // ==========================================

  setRunning(value) {
    this.running = value;

    cancelAnimationFrame(this.frameId);

    if (value) {
      this.last = performance.now();
      this.acc = 0;

      this.frameId = requestAnimationFrame(this.frame);
    }
  }

  // ==========================================
  // BOUCLE PRINCIPALE
  // ==========================================

  frame(time) {
    if (!this.running) return;

    const delta = Math.min(Math.max(0, (time - this.last) / 1000), 0.05);

    this.last = time;
    this.acc += delta;

    let steps = 0;

    // Simulation fixe à 120 Hz.
    while (this.acc >= 1 / 120 && steps < 8) {
      this.update(1 / 120);

      this.acc -= 1 / 120;
      steps++;
    }

    // Une image par cycle d'affichage.
    this.render();

    if (this.running) {
      this.frameId = requestAnimationFrame(this.frame);
    }
  }

  // ==========================================
  // PHYSIQUE
  // ==========================================

  update(dt) {
    if (this.timeline) {
      const base=this.settings;
      this.settings={...base};
      try {
        physicalStep(this);
        this.integrate(dt);
      } finally { this.settings=base; }
    } else this.integrate(dt);
  }

  integrate(dt) {
    this.elapsed += dt;

    this.mode?.preStep?.(this, dt);

    for (const b of this.balls) {
      if (!b.alive) continue;
      if (this.mode?.scriptedMotion) continue;

      b.px = b.x;
      b.py = b.y;

      b.vy += this.settings.gravity * dt;

      b.x += b.vx * this.settings.speed * dt;
      b.y += b.vy * this.settings.speed * dt;

      b.cooldown = Math.max(0, b.cooldown - dt);

      if (this.settings.trails) {
        b.trail.push({
          x: b.x,
          y: b.y,
        });

        if (b.trail.length > 28) {
          b.trail.shift();
        }
      } else {
        b.trail = [];
      }
    }

    this.mode?.step?.(this, dt);

    if (this.settings.collisions && !this.mode?.scriptedMotion) {
      this.collideBalls();
    }

    this.mode?.postStep?.(this, dt);
  }

  // ==========================================
  // COLLISIONS ENTRE BALLES
  // ==========================================

  collideBalls() {
    const balls = this.balls.filter((b) => b.alive);

    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];

        const dx = b.x - a.x;
        const dy = b.y - a.y;

        const d = Math.hypot(dx, dy);
        const min = a.r + b.r;

        if (d >= min) continue;

        const nx = d ? dx / d : 1;
        const ny = d ? dy / d : 0;

        const overlap = min - d;

        const am = a.r * a.r;
        const bm = b.r * b.r;
        const total = am + bm;

        a.x -= (nx * overlap * bm) / total;
        a.y -= (ny * overlap * bm) / total;

        b.x += (nx * overlap * am) / total;
        b.y += (ny * overlap * am) / total;

        const relativeVelocity = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;

        this.onPairContact?.(a, b, relativeVelocity < 0);
        if (relativeVelocity >= 0) continue;

        const impulse =
          (-(1 + this.settings.elasticity) * relativeVelocity) /
          (1 / am + 1 / bm);

        a.vx -= (impulse * nx) / am;
        a.vy -= (impulse * ny) / am;

        b.vx += (impulse * nx) / bm;
        b.vy += (impulse * ny) / bm;

        this.bump(a);
        this.bump(b);
      }
    }
  }

  // ==========================================
  // RENDU CANVAS
  // ==========================================

  get renderScale() {
    return (this.canvas.width || W) / W;
  }

  render() {
    const c = this.ctx;

    if (this.presentation) backdrop(this,c);
    else bgGrid(c, this.elapsed);

    this.mode?.drawBackground?.(this, c);

    // Traînées classiques
    for (const b of this.balls) {
      if (!b.alive || b.trail.length < 2) {
        continue;
      }

      c.save();

      for (let j = 1; j < b.trail.length; j++) {
        c.globalAlpha = (0.04 + (0.38 * j) / b.trail.length) * (this.presentation?.style.trails ?? 1);

        c.strokeStyle = b.color;
        c.lineWidth = Math.max(1, b.r * 0.32);

        c.beginPath();
        c.moveTo(b.trail[j - 1].x, b.trail[j - 1].y);
        c.lineTo(b.trail[j].x, b.trail[j].y);
        c.stroke();
      }

      c.restore();
    }

    this.mode?.draw?.(this, c);

    // Dessin des balles
    for (const b of this.balls) {
      if (!b.alive) continue;

      c.save();

      glow(c, b.color, this.presentation?.style.glow ?? 18);

      const gr = c.createRadialGradient(
        b.x - b.r * 0.34,
        b.y - b.r * 0.38,
        1,
        b.x,
        b.y,
        b.r
      );

      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.3, b.color);
      gr.addColorStop(1, b.color);

      c.fillStyle = gr;

      c.beginPath();
      c.arc(b.x, b.y, b.r, 0, TAU);
      c.fill();

      c.restore();

      if (this.renderLocale !== "en" && this.mode?.competitive) {
        c.fillStyle = "#06101c";

        c.font = `bold ${Math.max(this.presentation ? 12 : 10, b.r * 0.8)}px system-ui`;

        c.textAlign = "center";
        c.textBaseline = "middle";

        c.fillText(b.id + 1, b.x, b.y);
      }
    }

    this.mode?.drawOverlay?.(this, c);

    if (this.presentation) presentationHud(this,c);
    else if (this.renderLocale === "en") drawEnglishHud(this, c);
    else this.drawStudioHud(c);

    if (this.renderLocale==="en") drawEffect(this,c);
    this.afterRender?.();
    if (this.pendingAudioEvents.length) {
      const events = this.pendingAudioEvents.splice(0);
      for (const event of events) this.eventHandler?.(event);
    }
  }

  drawStudioHud(c) {
    c.save();

    c.fillStyle = "rgba(255,255,255,.85)";
    c.font = "600 18px system-ui";
    c.textAlign = "left";

    c.fillText(this.mode?.name?.toUpperCase() ?? "", 24, 43);

    c.font = "13px system-ui";
    c.fillStyle = "#9fb0d6";

    c.fillText(
      `${this.balls.filter((b) => b.alive).length} balls · ` +
        `${this.impactCount} Bounce(s) · ` +
        `${this.elapsed.toFixed(1)}s`,
      24,
      67
    );

    if (this.winner) {
      c.fillStyle = "#ffffff";
      c.textAlign = "center";
      c.font = "bold 37px system-ui";

      c.shadowColor = this.winner.color;
      c.shadowBlur = 22 * this.renderScale;

      c.fillText(`BALL ${this.winner.id + 1} WINS!`, W / 2, H / 2);
    }

    c.restore();
  }
}
