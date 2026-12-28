import { W, H, TAU, drawRing, line } from "../core/utils.js";

export const id = "color-infection-v2";
export const name = "Color Infection v2";
export const description =
  "Contamine les autres balles. La dernière couleur gagne !";
export const category = "Versus";
export const competitive = true;

const CX = W / 2;
const CY = H / 2;
const RADIUS = 228;
const RING_WIDTH = 7;
const TRAIL_WIDTH = 5;

const SPAWN_GRACE = 0.7;
const CHANGE_COOLDOWN = 0.18;
const MAX_FLASHES = 18;
const MAX_SEGMENTS = 40;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

// =============================================
// COULEURS
// =============================================

function generateColor(index, total) {
  const hue = (index * 360) / Math.max(1, total);
  return `hsl(${hue.toFixed(2)} 100% 62%)`;
}

function colorName(colorId, total) {
  const hue = (colorId * 360) / Math.max(1, total);

  if (hue < 15 || hue >= 345) return "ROUGE";
  if (hue < 45) return "ORANGE";
  if (hue < 75) return "JAUNE";
  if (hue < 165) return "VERT";
  if (hue < 195) return "TURQUOISE";
  if (hue < 255) return "BLEU";
  if (hue < 285) return "VIOLET";
  if (hue < 345) return "ROSE";

  return "ROUGE";
}

function applyColor(ball, colorId, palette) {
  ball.colorId = colorId;
  ball.color = palette[colorId];
}

// =============================================
// GÉOMÉTRIE
// =============================================

function pointSegmentDistanceSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  const t =
    lenSq > 1e-12 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;

  const x = ax + t * dx;
  const y = ay + t * dy;

  return (px - x) ** 2 + (py - y) ** 2;
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const abx = bx - ax;
  const aby = by - ay;
  const cdx = dx - cx;
  const cdy = dy - cy;

  const cross = (x, y, u, v) => x * v - y * u;
  const den = cross(abx, aby, cdx, cdy);

  if (Math.abs(den) < 1e-9) return false;

  const acx = cx - ax;
  const acy = cy - ay;

  const t = cross(acx, acy, cdx, cdy) / den;
  const u = cross(acx, acy, abx, aby) / den;

  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

function segmentDistanceSq(ax, ay, bx, by, cx, cy, dx, dy) {
  if (segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) {
    return 0;
  }

  return Math.min(
    pointSegmentDistanceSq(ax, ay, cx, cy, dx, dy),
    pointSegmentDistanceSq(bx, by, cx, cy, dx, dy),
    pointSegmentDistanceSq(cx, cy, ax, ay, bx, by),
    pointSegmentDistanceSq(dx, dy, ax, ay, bx, by)
  );
}

// =============================================
// TRAÎNÉES MULTICOLORES
// =============================================

function resetTrail(ball, x, y) {
  ball.trailSegments = [];
  ball.trailStart = { x, y };
}

function splitTrail(ball, newColorId, palette) {
  if (ball.colorId === newColorId) return;

  const start = ball.trailStart || {
    x: ball.x,
    y: ball.y,
  };

  const length = Math.hypot(ball.x - start.x, ball.y - start.y);

  // La partie déjà tracée garde
  // définitivement son ancienne couleur
  // jusqu'au prochain rebond.
  if (length > 0.1) {
    ball.trailSegments.push({
      x1: start.x,
      y1: start.y,
      x2: ball.x,
      y2: ball.y,
      colorId: ball.colorId,
      color: ball.color,
    });
  }

  if (ball.trailSegments.length > MAX_SEGMENTS) {
    ball.trailSegments.shift();
  }

  // Nouvelle portion à partir de la contamination
  ball.trailStart = {
    x: ball.x,
    y: ball.y,
  };

  applyColor(ball, newColorId, palette);
}

function getTrailSegments(ball) {
  const segments = ball.trailSegments ? [...ball.trailSegments] : [];

  if (ball.trailStart) {
    segments.push({
      x1: ball.trailStart.x,
      y1: ball.trailStart.y,
      x2: ball.x,
      y2: ball.y,
      colorId: ball.colorId,
      color: ball.color,
    });
  }

  return segments;
}

// =============================================
// DÉTECTION DES CONTAMINATIONS
// =============================================

function findTouchedTrailColor(ball, other) {
  const px = Number.isFinite(ball.px) ? ball.px : ball.x;

  const py = Number.isFinite(ball.py) ? ball.py : ball.y;

  const thickness = ball.r + Math.max(TRAIL_WIDTH, other.r * 0.45) / 2;

  const threshold = thickness ** 2;

  for (const segment of getTrailSegments(other)) {
    if (segment.colorId === ball.colorId) continue;

    const distance = segmentDistanceSq(
      px,
      py,
      ball.x,
      ball.y,
      segment.x1,
      segment.y1,
      segment.x2,
      segment.y2
    );

    if (distance <= threshold) {
      return segment.colorId;
    }
  }

  return null;
}

// =============================================
// REBONDS
// =============================================

function bounceOnRing(e, ball) {
  const dx = ball.x - CX;
  const dy = ball.y - CY;

  const distance = Math.hypot(dx, dy) || 1;

  const maxDistance = Math.max(1, RADIUS - ball.r - RING_WIDTH / 2);

  if (distance < maxDistance) return;

  const nx = dx / distance;
  const ny = dy / distance;

  // Toujours garder la balle dans l'anneau
  ball.x = CX + nx * (maxDistance - 0.5);
  ball.y = CY + ny * (maxDistance - 0.5);

  const outward = ball.vx * nx + ball.vy * ny;

  if (outward <= 0) return;

  const elasticity = e.settings.elasticity ?? 1;

  ball.vx -= (1 + elasticity) * outward * nx;
  ball.vy -= (1 + elasticity) * outward * ny;

  resetTrail(
    ball,
    CX + nx * (RADIUS - RING_WIDTH / 2),
    CY + ny * (RADIUS - RING_WIDTH / 2)
  );

  e.bump(ball);
}

// =============================================
// CRÉATION
// =============================================

export function create(e) {
  e.arena = { x: CX, y: CY, r: RADIUS };

  e.infectionTime = 0;
  e.infectionCount = 0;
  e.infectionFinished = false;
  e.infectionFlashes = [];

  e.winningColorId = null;
  e.winningColor = null;
  e.winningColorName = "";

  const count = Math.max(1, e.settings.count);

  e.infectionPalette = Array.from({ length: count }, (_, i) =>
    generateColor(i, count)
  );

  e.populate((i) => {
    const angle = (TAU * i) / count;
    const direction = angle + e.rand(-1, 1);
    const speed = e.rand(150, 235);

    const ball = e.newBall(
      CX + Math.cos(angle) * 90,
      CY + Math.sin(angle) * 90,
      {
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed,
        r: Math.min(13, e.settings.ballSize),
      }
    );

    applyColor(ball, i, e.infectionPalette);
    resetTrail(ball, ball.x, ball.y);

    ball.infectionSafe = SPAWN_GRACE;
    ball.infectionCooldown = 0;

    return ball;
  });
}

// =============================================
// SIMULATION
// =============================================

export function step(e, dt) {
  e.infectionTime += dt;

  for (const flash of e.infectionFlashes) {
    flash.age += dt;
  }

  e.infectionFlashes = e.infectionFlashes.filter((flash) => flash.age < 0.4);

  const active = e.balls.filter((b) => b.alive);

  // Les rebonds continuent après la victoire
  for (const ball of active) {
    ball.infectionSafe = Math.max(0, ball.infectionSafe - dt);

    ball.infectionCooldown = Math.max(0, ball.infectionCooldown - dt);

    bounceOnRing(e, ball);
  }

  // Une fois la couleur gagnante connue,
  // les contaminations s'arrêtent seulement.
  if (e.infectionFinished) return;

  // Détections avant d'appliquer les changements
  const changes = new Map();

  for (const ball of active) {
    if (ball.infectionSafe > 0) continue;
    if (ball.infectionCooldown > 0) continue;

    const candidates = [];

    for (const other of active) {
      if (other === ball) continue;

      const colorId = findTouchedTrailColor(ball, other);

      if (colorId !== null) {
        candidates.push(colorId);
      }
    }

    if (!candidates.length) continue;

    const selected = candidates[Math.floor(e.random() * candidates.length)];

    changes.set(ball, selected);
  }

  // Application simultanée
  for (const [ball, newColorId] of changes) {
    if (ball.colorId === newColorId) continue;

    splitTrail(ball, newColorId, e.infectionPalette);

    ball.infectionCooldown = CHANGE_COOLDOWN;
    e.infectionCount++;

    e.infectionFlashes.push({
      x: ball.x,
      y: ball.y,
      color: ball.color,
      age: 0,
    });

    if (e.infectionFlashes.length > MAX_FLASHES) {
      e.infectionFlashes.shift();
    }

    e.bump(ball, true);
  }

  // =========================================
  // VICTOIRE : C'EST LA COULEUR QUI GAGNE
  // =========================================

  const remainingColors = new Set(active.map((b) => b.colorId));

  if (active.length > 1 && remainingColors.size === 1) {
    const winningId = active[0].colorId;

    e.infectionFinished = true;
    e.winningColorId = winningId;
    e.winningColor = e.infectionPalette[winningId];
    e.winningColorName = colorName(winningId, e.infectionPalette.length);

    // IMPORTANT :
    // Ne pas appeler e.win(active[0]).
    // Cela afficherait "BALLE 1 GAGNE".
    // On gère le résultat dans draw().
  }
}

// =============================================
// DESSIN
// =============================================

export function draw(e, c) {
  drawRing(
    c,
    CX,
    CY,
    RADIUS,
    e.infectionFinished ? e.winningColor : "#7edaff",
    RING_WIDTH
  );

  // Traînées multicolores
  for (const ball of e.balls) {
    if (!ball.alive) continue;

    for (const segment of getTrailSegments(ball)) {
      c.save();

      c.shadowColor = segment.color;
      c.shadowBlur = 6 * e.renderScale;

      line(
        c,
        segment.x1,
        segment.y1,
        segment.x2,
        segment.y2,
        segment.color,
        Math.max(TRAIL_WIDTH, ball.r * 0.45)
      );

      c.restore();
    }
  }

  // Petits flashs de contamination
  for (const flash of e.infectionFlashes) {
    const t = flash.age / 0.4;

    c.save();
    c.globalAlpha = 1 - t;

    c.beginPath();
    c.arc(flash.x, flash.y, 12 + t * 28, 0, TAU);

    c.strokeStyle = flash.color;
    c.lineWidth = 3 * (1 - t);
    c.stroke();

    c.restore();
  }

  if (e.presentation) return; // Percentage moves to the editorial scoreboard.
  // Calcul de la couleur dominante
  const active = e.balls.filter((b) => b.alive);
  const counts = new Map();

  for (const ball of active) {
    counts.set(ball.colorId, (counts.get(ball.colorId) || 0) + 1);
  }

  let dominantId = 0;
  let dominantCount = 0;

  for (const [colorId, count] of counts) {
    if (count > dominantCount) {
      dominantId = colorId;
      dominantCount = count;
    }
  }

  const percent = active.length
    ? Math.round((dominantCount / active.length) * 100)
    : 0;

  c.save();
  c.textAlign = "center";

  if (e.infectionFinished) {
    // Nom de la couleur gagnante
    c.font = "bold 29px system-ui";
    c.fillStyle = e.winningColor;

    c.font = "bold 19px system-ui";
    c.fillText("100 %", CX, CY + 25);
  } else {
    c.font = "bold 32px system-ui";
    c.fillStyle = e.infectionPalette[dominantId];

    c.fillText(`${percent}%`, CX, CY + 9);

    c.font = "12px system-ui";
    c.fillStyle = "#aab9d6";
  }

  c.restore();
}

// =============================================
// STATISTIQUES
// =============================================

export function drawOverlay(e, c) {
  const active = e.balls.filter((b) => b.alive);

  const colors = new Set(active.map((b) => b.colorId));

  c.save();
  c.textAlign = "center";

  c.font = "14px system-ui";
  c.fillStyle = "#b4c3e8";

  c.font = "12px system-ui";
  c.fillStyle = "#8398bb";

  c.restore();
}
