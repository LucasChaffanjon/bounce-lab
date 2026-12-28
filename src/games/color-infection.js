import { W, H, TAU, drawRing, line } from "../core/utils.js";

export const id = "color-infection";
export const name = "Color Infection V1";
export const description =
  "Les balles changent de couleur en traversant les traînées adverses.";
export const category = "Versus";
export const competitive = true;

// =============================================
// CONFIGURATION
// =============================================

const CX = W / 2;
const CY = H / 2;

const RADIUS = 228;
const RING_WIDTH = 7;
const TRAIL_WIDTH = 5;

const SPAWN_GRACE = 0.7;
const CHANGE_COOLDOWN = 0.18;
const MAX_FLASHES = 18;

// =============================================
// GÉOMÉTRIE
// =============================================

function distanceSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;

  const t =
    lengthSq > 1e-12
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq))
      : 0;

  const x = ax + t * dx;
  const y = ay + t * dy;

  return (px - x) ** 2 + (py - y) ** 2;
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const abx = bx - ax;
  const aby = by - ay;
  const cdx = dx - cx;
  const cdy = dy - cy;

  const cross = (x, y, xx, yy) => x * yy - y * xx;

  const den = cross(abx, aby, cdx, cdy);

  if (Math.abs(den) < 1e-9) {
    return false;
  }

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
    distanceSq(ax, ay, cx, cy, dx, dy),
    distanceSq(bx, by, cx, cy, dx, dy),
    distanceSq(cx, cy, ax, ay, bx, by),
    distanceSq(dx, dy, ax, ay, bx, by)
  );
}

function touchesTrail(ball, other) {
  if (!other.segment) return false;

  const px = Number.isFinite(ball.px) ? ball.px : ball.x;

  const py = Number.isFinite(ball.py) ? ball.py : ball.y;

  const thickness = ball.r + Math.max(TRAIL_WIDTH, other.r * 0.45) / 2;

  return (
    segmentDistanceSq(
      px,
      py,
      ball.x,
      ball.y,
      other.segment.x,
      other.segment.y,
      other.x,
      other.y
    ) <=
    thickness ** 2
  );
}

// =============================================
// COULEURS
// =============================================

function generateColor(index, total) {
  const hue = (index * 360) / Math.max(1, total);

  return `hsl(${hue.toFixed(2)} 100% 62%)`;
}

function applyColor(ball, colorId, palette) {
  ball.colorId = colorId;
  ball.color = palette[colorId];
}

function getColorName(colorId, total) {
  const hue = (colorId * 360) / Math.max(1, total);

  if (hue < 15 || hue >= 345) return "ROUGE";
  if (hue < 45) return "ORANGE";
  if (hue < 75) return "JAUNE";
  if (hue < 165) return "VERT";
  if (hue < 195) return "TURQUOISE";
  if (hue < 255) return "BLEU";
  if (hue < 285) return "VIOLET";
  return "ROSE";
}

// =============================================
// COLLISIONS AVEC L'ANNEAU
// =============================================

function bounceOnRing(e, ball) {
  const dx = ball.x - CX;
  const dy = ball.y - CY;
  const distance = Math.hypot(dx, dy) || 1;

  const maxDistance = Math.max(1, RADIUS - ball.r - RING_WIDTH / 2);

  if (distance < maxDistance) return false;

  const nx = dx / distance;
  const ny = dy / distance;

  // Maintenir la balle à l'intérieur,
  // même après la victoire.
  ball.x = CX + nx * (maxDistance - 0.5);
  ball.y = CY + ny * (maxDistance - 0.5);

  const outward = ball.vx * nx + ball.vy * ny;

  if (outward <= 0) return false;

  const elasticity = e.settings.elasticity ?? 1;

  ball.vx -= (1 + elasticity) * outward * nx;
  ball.vy -= (1 + elasticity) * outward * ny;

  // La traînée repart du bord à chaque rebond.
  ball.segment = {
    x: CX + nx * (RADIUS - RING_WIDTH / 2),
    y: CY + ny * (RADIUS - RING_WIDTH / 2),
  };

  e.bump(ball);
  return true;
}

// =============================================
// INITIALISATION
// =============================================

export function create(e) {
  e.arena = {
    x: CX,
    y: CY,
    r: RADIUS,
  };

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

    ball.segment = {
      x: ball.x,
      y: ball.y,
    };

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

  const active = e.balls.filter((ball) => ball.alive);

  // Les collisions restent actives,
  // y compris après la victoire.
  for (const ball of active) {
    ball.infectionSafe = Math.max(0, ball.infectionSafe - dt);

    ball.infectionCooldown = Math.max(0, ball.infectionCooldown - dt);

    bounceOnRing(e, ball);
  }

  // Après la victoire, on arrête uniquement
  // les changements de couleur.
  if (e.infectionFinished) return;

  // Mémoriser les couleurs avant les changements.
  const previousColors = new Map(active.map((ball) => [ball, ball.colorId]));

  const changes = new Map();

  for (const ball of active) {
    if (ball.infectionSafe > 0) continue;
    if (ball.infectionCooldown > 0) continue;

    const candidates = [];

    for (const other of active) {
      if (other === ball || !other.segment) continue;

      const sourceColor = previousColors.get(other);

      if (sourceColor === previousColors.get(ball)) {
        continue;
      }

      if (touchesTrail(ball, other)) {
        candidates.push(sourceColor);
      }
    }

    if (!candidates.length) continue;

    const selected = candidates[Math.floor(e.random() * candidates.length)];

    changes.set(ball, selected);
  }

  // Appliquer simultanément les contaminations.
  for (const [ball, newColorId] of changes) {
    if (ball.colorId === newColorId) continue;

    applyColor(ball, newColorId, e.infectionPalette);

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

    // Déclenche le son de contamination.
    e.bump(ball, true);
  }

  // =========================================
  // VICTOIRE : UNE COULEUR, PAS UNE BALLE
  // =========================================

  const remainingColors = new Set(active.map((ball) => ball.colorId));

  if (active.length > 1 && remainingColors.size === 1) {
    const winningId = active[0].colorId;

    e.infectionFinished = true;
    e.winningColorId = winningId;
    e.winningColor = e.infectionPalette[winningId];
    e.winningColorName = getColorName(winningId, e.infectionPalette.length);

    // Pas d'appel à e.win(active[0]).
    // Le résultat est affiché directement
    // par le mode pour éviter "BALLE 1 GAGNE".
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

  // Traînées V1 : une seule couleur chacune.
  for (const ball of e.balls) {
    if (!ball.alive || !ball.segment) continue;

    c.save();

    c.shadowColor = ball.color;
    c.shadowBlur = 6 * e.renderScale;

    line(
      c,
      ball.segment.x,
      ball.segment.y,
      ball.x,
      ball.y,
      ball.color,
      Math.max(TRAIL_WIDTH, ball.r * 0.45)
    );

    c.restore();
  }

  // Flashs de contamination.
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
  const active = e.balls.filter((b) => b.alive);
  const counts = new Map();

  for (const ball of active) {
    counts.set(ball.colorId, (counts.get(ball.colorId) || 0) + 1);
  }

  let dominantId = 0;
  let dominantCount = 0;

  for (const [id, count] of counts) {
    if (count > dominantCount) {
      dominantId = id;
      dominantCount = count;
    }
  }

  const percent = active.length
    ? Math.round((dominantCount / active.length) * 100)
    : 0;

  c.save();
  c.textAlign = "center";

  if (e.infectionFinished) {
    c.font = "bold 29px system-ui";
    c.fillStyle = e.winningColor;

    c.font = "bold 19px system-ui";
    c.fillText("100 %", CX, CY + 25);
  } else {
    c.font = "bold 32px system-ui";
    c.fillStyle = e.infectionPalette[dominantId] || "#ffffff";

    c.fillText(`${percent}%`, CX, CY + 9);

    c.font = "12px system-ui";
    c.fillStyle = "#aab9d6";
  }

  c.restore();
}

// =============================================
// OVERLAY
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
