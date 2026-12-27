import { W, H, rand } from "../core/utils.js";

export const id = "glass-break";
export const name = "Glass Break";
export const description =
  "Des balles détruisent des plateformes de verre et rebondissent sur un trampoline.";
export const category = "Satisfaisant";

const CX = W / 2;

const TOP = 155;
const LEVELS = 9;
const SPACING = 69;
const WIDTH = 270;
const HEIGHT = 10;
const MAX_HP = 3;

const WALL = 20;
const TRAMPOLINE_Y = H - 45;
const TRAMPOLINE_POWER = 850;

const COLORS = ["#4de8ff", "#9c8bff", "#ff7fc6", "#6fffb5", "#ffbf69"];

export function create(e) {
  e.glassFinished = false;
  e.glassTime = 0;
  e.glassBroken = 0;
  e.trampolineFlash = 0;

  e.glassPlatforms = Array.from({ length: LEVELS }, (_, i) => {
    const offset = i % 2 === 0 ? -55 : 55;

    return {
      x: CX + offset - WIDTH / 2,
      y: TOP + i * SPACING,
      w: WIDTH,
      h: HEIGHT,
      hp: MAX_HP,
      color: COLORS[i % COLORS.length],
      flash: 0,
      alive: true,
    };
  });

  e.populate((i) => {
    const count = Math.max(1, e.settings.count);

    const x = CX + (i - (count - 1) / 2) * 12;

    const b = e.newBall(x, TOP - 85 - (i % 5) * 9, {
      vx: rand(-110, 110),
      vy: rand(30, 100),
      r: Math.min(10, e.settings.ballSize),
    });

    b.glassCooldown = 0;

    return b;
  });
}

export function step(e, dt) {
  e.glassTime += dt;

  e.trampolineFlash = Math.max(0, e.trampolineFlash - dt);

  for (const p of e.glassPlatforms) {
    p.flash = Math.max(0, p.flash - dt);
  }

  for (const b of e.balls) {
    if (!b.alive) continue;

    b.glassCooldown = Math.max(0, (b.glassCooldown || 0) - dt);

    // =====================================
    // COLLISIONS AVEC LES PAROIS LATÉRALES
    // =====================================

    if (b.x - b.r < WALL) {
      b.x = WALL + b.r;
      b.vx = Math.abs(b.vx);
      e.bump(b);
    }

    if (b.x + b.r > W - WALL) {
      b.x = W - WALL - b.r;
      b.vx = -Math.abs(b.vx);
      e.bump(b);
    }

    // =====================================
    // TRAMPOLINE
    // =====================================

    if (b.y + b.r >= TRAMPOLINE_Y && b.vy > 0) {
      b.y = TRAMPOLINE_Y - b.r;

      // Forte impulsion vers le haut
      b.vy = -TRAMPOLINE_POWER;

      // Variation horizontale légère
      b.vx += rand(-65, 65);

      // Limiter la vitesse horizontale
      b.vx = Math.max(-280, Math.min(280, b.vx));

      e.trampolineFlash = 0.2;

      e.bump(b);
    }

    // Plafond de sécurité
    if (b.y - b.r < 105) {
      b.y = 105 + b.r;
      b.vy = Math.abs(b.vy);
      e.bump(b);
    }

    // =====================================
    // COLLISIONS AVEC LES PLATEFORMES
    // =====================================

    for (const p of e.glassPlatforms) {
      if (!p.alive) continue;
      if (b.glassCooldown > 0) break;

      const oldY = Number.isFinite(b.py) ? b.py : b.y - b.vy * dt;

      const oldX = Number.isFinite(b.px) ? b.px : b.x - b.vx * dt;

      const surface = p.y;

      // Contact descendant
      const crossed =
        oldY + b.r <= surface + 3 && b.y + b.r >= surface && b.vy > 0;

      if (!crossed) continue;

      const distanceY = b.y - oldY;

      const t =
        Math.abs(distanceY) > 0.0001
          ? Math.max(0, Math.min(1, (surface - b.r - oldY) / distanceY))
          : 1;

      const hitX = oldX + (b.x - oldX) * t;

      if (hitX + b.r < p.x || hitX - b.r > p.x + p.w) {
        continue;
      }

      // Replacer la balle sur la plateforme
      b.y = surface - b.r - 0.5;

      // Rebond vers le haut
      const bounceSpeed = Math.max(170, Math.abs(b.vy) * 0.68);

      b.vy = -bounceSpeed;

      const center = p.x + p.w / 2;
      const offset = (hitX - center) / (p.w / 2);

      b.vx += offset * 42;

      b.vx = Math.max(-280, Math.min(280, b.vx));

      b.glassCooldown = 0.045;

      // Enlever un point de résistance
      p.hp--;
      p.flash = 0.18;

      e.bump(b, p.hp <= 0);

      if (p.hp <= 0) {
        p.alive = false;
        e.glassBroken++;
      }

      break;
    }
  }

  // =====================================
  // VICTOIRE
  // =====================================

  if (!e.glassFinished && e.glassPlatforms.every((p) => !p.alive)) {
    e.glassFinished = true;

    const winner = e.balls.find((b) => b.alive);

    if (winner) {
      e.win(winner);
    }
  }
}

export function draw(e, c) {
  c.save();

  // =====================================
  // PAROIS
  // =====================================

  c.strokeStyle = "#263e65";
  c.lineWidth = 4;

  c.beginPath();
  c.moveTo(WALL, 90);
  c.lineTo(WALL, TRAMPOLINE_Y + 15);

  c.moveTo(W - WALL, 90);
  c.lineTo(W - WALL, TRAMPOLINE_Y + 15);

  c.stroke();

  // =====================================
  // TRAMPOLINE NÉON
  // =====================================

  c.save();

  // Support
  c.fillStyle = "#17304d";
  c.fillRect(WALL, TRAMPOLINE_Y + 7, W - WALL * 2, 12);

  // Surface
  c.fillStyle = e.trampolineFlash > 0 ? "#ffffff" : "#38f5be";

  c.fillRect(WALL, TRAMPOLINE_Y, W - WALL * 2, 7);

  // Reflet
  c.fillStyle = "#adffeb";
  c.fillRect(WALL + 4, TRAMPOLINE_Y, W - WALL * 2 - 8, 2);

  // Ressorts décoratifs
  c.strokeStyle = "#77b9d4";
  c.lineWidth = 2;

  for (let x = WALL + 15; x < W - WALL - 15; x += 30) {
    c.beginPath();

    c.moveTo(x, TRAMPOLINE_Y + 8);
    c.lineTo(x + 7, TRAMPOLINE_Y + 12);
    c.lineTo(x + 14, TRAMPOLINE_Y + 8);

    c.stroke();
  }

  c.restore();

  // =====================================
  // PLATEFORMES DE VERRE
  // =====================================

  for (const p of e.glassPlatforms) {
    if (!p.alive) continue;

    c.save();

    const alpha = 0.55 + (p.hp / MAX_HP) * 0.45;

    c.globalAlpha = alpha;

    // Verre
    c.fillStyle = p.color;

    c.fillRect(p.x, p.y, p.w, p.h);

    // Reflet
    c.globalAlpha = 0.65;
    c.fillStyle = "#ffffff";

    c.fillRect(p.x + 7, p.y + 2, p.w - 14, 2);

    c.globalAlpha = 1;

    // =====================================
    // FISSURES
    // =====================================

    if (p.hp < MAX_HP) {
      c.strokeStyle = "#101b36";
      c.lineWidth = 2;

      const mx = p.x + p.w / 2;

      c.beginPath();
      c.moveTo(mx, p.y);
      c.lineTo(mx - 13, p.y + 5);
      c.lineTo(mx + 6, p.y + p.h);
      c.stroke();

      if (p.hp === 1) {
        c.beginPath();

        c.moveTo(mx - 13, p.y + 5);
        c.lineTo(mx - 32, p.y + p.h);

        c.moveTo(mx + 6, p.y + p.h);
        c.lineTo(mx + 23, p.y);

        c.stroke();
      }
    }

    // Flash de collision
    if (p.flash > 0) {
      c.globalAlpha = (p.flash / 0.18) * 0.7;

      c.fillStyle = "#ffffff";

      c.fillRect(p.x - 3, p.y - 3, p.w + 6, p.h + 6);
    }

    c.restore();
  }

  // =====================================
  // PROGRESSION
  // =====================================

  const percent = Math.round((e.glassBroken / LEVELS) * 100);

  c.textAlign = "center";

  c.font = "bold 30px system-ui";
  c.fillStyle = "#ffffff";

  c.fillText(`${percent}%`, CX, 70);

  c.font = "12px system-ui";
  c.fillStyle = "#8ea9c8";

  c.fillText("GLASS DESTROYED", CX, 92);

  c.font = "bold 18px system-ui";
  c.fillStyle = "#b9eaff";

  c.fillText(`${e.glassBroken} / ${LEVELS}`, CX, H - 62);

  c.restore();
}

export function drawOverlay(e, c) {
  c.save();

  c.textAlign = "center";
  c.fillStyle = "#b4c3e8";
  c.font = "13px system-ui";

  c.fillText(
    e.glassFinished ? "ALL GLASS DESTROYED!" : "BREAK EVERY PLATFORM",
    CX,
    H - 18
  );

  c.restore();
}
