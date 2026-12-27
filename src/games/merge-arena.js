import { W, H, TAU, rand, drawRing } from "../core/utils.js";

// =============================================
// GAME INFORMATION
// =============================================

export const id = "merge-arena";
export const name = "Merge Arena";
export const description =
  "Same-level balls merge and grow. Different levels bounce!";
export const category = "Satisfying";

// =============================================
// CONFIGURATION
// =============================================

const CX = W / 2;
const CY = H / 2;

const ARENA_RADIUS = 228;
const RING_WIDTH = 7;

// Radius growth after each fusion.
// 25 = +25%, 50 = +50%, etc.
const GROWTH_PERCENT = 25;

const BASE_RADIUS = 11;
const MAX_RADIUS = 185;

const INITIAL_SPEED = 190;
const MIN_SPEED = 90;
const MAX_SPEED = 350;

const MERGE_FLASH_DURATION = 0.3;
const MAX_FLASHES = 12;

const COLORS = [
  "#61dafb",
  "#a78bfa",
  "#ff87c4",
  "#ffb86b",
  "#ffe66d",
  "#70f0b5",
  "#f87171",
  "#ffffff",
];

// =============================================
// UTILITIES
// =============================================

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function colorForLevel(level) {
  return COLORS[Math.min(level, COLORS.length - 1)];
}

function getGrowth(e) {
  // Optional future setting.
  // If absent, use GROWTH_PERCENT.
  const value = Number(e.settings.mergeGrowthPercent);

  return Number.isFinite(value) && value > 0
    ? clamp(value, 1, 100) / 100
    : GROWTH_PERCENT / 100;
}

// =============================================
// KEEP BALLS INSIDE THE ARENA
// =============================================

function containBall(e, ball) {
  const dx = ball.x - CX;
  const dy = ball.y - CY;
  const distance = Math.hypot(dx, dy) || 1;

  const limit = Math.max(1, ARENA_RADIUS - RING_WIDTH / 2 - ball.r);

  if (distance <= limit) return;

  const nx = dx / distance;
  const ny = dy / distance;

  ball.x = CX + nx * (limit - 0.1);
  ball.y = CY + ny * (limit - 0.1);

  const outward = ball.vx * nx + ball.vy * ny;

  if (outward <= 0) return;

  const elasticity = e.settings.elasticity ?? 1;

  ball.vx -= (1 + elasticity) * outward * nx;
  ball.vy -= (1 + elasticity) * outward * ny;

  e.bump(ball);
}

// =============================================
// NORMAL BALL COLLISION
// =============================================

function bounceBalls(e, a, b, nx, ny, distance) {
  const overlap = a.r + b.r - distance;

  const massA = a.r * a.r;
  const massB = b.r * b.r;
  const totalMass = massA + massB;

  // Resolve overlap.
  if (overlap > 0) {
    const correction = overlap + 0.05;

    a.x -= (nx * correction * massB) / totalMass;
    a.y -= (ny * correction * massB) / totalMass;

    b.x += (nx * correction * massA) / totalMass;
    b.y += (ny * correction * massA) / totalMass;
  }

  const relativeSpeed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;

  if (relativeSpeed >= 0) return;

  const elasticity = e.settings.elasticity ?? 1;

  const impulse = (-(1 + elasticity) * relativeSpeed) / (1 / massA + 1 / massB);

  a.vx -= (impulse * nx) / massA;
  a.vy -= (impulse * ny) / massA;

  b.vx += (impulse * nx) / massB;
  b.vy += (impulse * ny) / massB;

  // One sound for the pair.
  e.bump(a);
}

// =============================================
// MERGE TWO SAME-LEVEL BALLS
// =============================================

function mergeBalls(e, a, b) {
  if (!a.alive || !b.alive) return false;
  if (a.mergeLevel !== b.mergeLevel) return false;

  const growth = getGrowth(e);

  const newRadius = a.r * (1 + growth);

  // Prevent impossible large balls.
  if (newRadius > MAX_RADIUS) {
    return false;
  }

  const massA = a.r * a.r;
  const massB = b.r * b.r;
  const mass = massA + massB;

  // Merge at the combined center of mass.
  const x = (a.x * massA + b.x * massB) / mass;

  const y = (a.y * massA + b.y * massB) / mass;

  // Preserve combined momentum.
  let vx = (a.vx * massA + b.vx * massB) / mass;

  let vy = (a.vy * massA + b.vy * massB) / mass;

  // Prevent the merged ball from becoming
  // almost stationary.
  const speed = Math.hypot(vx, vy);

  if (speed < MIN_SPEED) {
    const angle = Math.atan2(vy, vx) || rand(0, TAU);

    vx = Math.cos(angle) * MIN_SPEED;
    vy = Math.sin(angle) * MIN_SPEED;
  }

  const finalSpeed = Math.hypot(vx, vy);

  if (finalSpeed > MAX_SPEED) {
    vx = (vx / finalSpeed) * MAX_SPEED;
    vy = (vy / finalSpeed) * MAX_SPEED;
  }

  // Reuse ball A.
  // Remove ball B from the simulation.
  a.x = x;
  a.y = y;
  a.px = x;
  a.py = y;

  a.vx = vx;
  a.vy = vy;

  a.r = newRadius;
  a.mergeLevel++;

  a.color = colorForLevel(a.mergeLevel);

  b.alive = false;

  // Avoid keeping visual trails from
  // the previous, smaller ball.
  a.trail = [];
  b.trail = [];

  e.mergeCount++;
  e.biggestLevel = Math.max(e.biggestLevel, a.mergeLevel);

  e.mergeFlashes.push({
    x: a.x,
    y: a.y,
    radius: a.r,
    color: a.color,
    age: 0,
  });

  if (e.mergeFlashes.length > MAX_FLASHES) {
    e.mergeFlashes.shift();
  }

  // Merge sound.
  e.bump(a, true);

  // Keep the larger ball inside the arena.
  containBall(e, a);

  return true;
}

// =============================================
// INITIALIZATION
// =============================================

export function create(e) {
  e.arena = {
    x: CX,
    y: CY,
    r: ARENA_RADIUS,
  };

  e.mergeCount = 0;
  e.biggestLevel = 0;
  e.mergeFlashes = [];
  e.mergeFinished = false;

  const count = Math.max(1, e.settings.count);

  const radius = Math.min(BASE_RADIUS, e.settings.ballSize);

  e.populate((i) => {
    // Distribute balls across concentric rings
    // to avoid excessive overlap at spawn.
    const ringIndex = Math.floor(i / 12);
    const indexOnRing = i % 12;

    const positionsOnRing = Math.min(12, count - ringIndex * 12);

    const angle = (TAU * indexOnRing) / positionsOnRing + ringIndex * 0.3;

    const distance = 48 + ringIndex * 43;

    const x = CX + Math.cos(angle) * distance;

    const y = CY + Math.sin(angle) * distance;

    const direction = rand(0, TAU);
    const speed = rand(INITIAL_SPEED * 0.75, INITIAL_SPEED * 1.25);

    const ball = e.newBall(x, y, {
      vx: Math.cos(direction) * speed,
      vy: Math.sin(direction) * speed,
      r: radius,
    });

    ball.mergeLevel = 0;
    ball.color = colorForLevel(0);

    return ball;
  });
}

// =============================================
// SIMULATION
// =============================================

export function step(e, dt) {
  // Update merge effects.
  for (const flash of e.mergeFlashes) {
    flash.age += dt;
  }

  e.mergeFlashes = e.mergeFlashes.filter(
    (flash) => flash.age < MERGE_FLASH_DURATION
  );

  const active = e.balls.filter((ball) => ball.alive);

  // Arena boundaries.
  for (const ball of active) {
    containBall(e, ball);
  }

  // Pairwise collision detection.
  for (let i = 0; i < active.length; i++) {
    const a = active[i];

    if (!a.alive) continue;

    for (let j = i + 1; j < active.length; j++) {
      const b = active[j];

      if (!b.alive) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;

      const distance = Math.hypot(dx, dy);
      const minimum = a.r + b.r;

      if (distance >= minimum) continue;

      const nx = distance > 0.00001 ? dx / distance : 1;

      const ny = distance > 0.00001 ? dy / distance : 0;

      // Same level: merge.
      if (a.mergeLevel === b.mergeLevel) {
        const merged = mergeBalls(e, a, b);

        if (merged) {
          // A can merge again later,
          // but not multiple times in this pair.
          continue;
        }
      }

      // Different levels: bounce normally.
      bounceBalls(e, a, b, nx, ny, distance);
    }
  }

  // A merge may change a ball radius or position.
  // Make sure every survivor remains inside.
  for (const ball of active) {
    if (ball.alive) {
      containBall(e, ball);
    }
  }

  // ==========================================
  // COMPLETION
  // ==========================================

  const survivors = e.balls.filter((ball) => ball.alive);

  if (survivors.length === 1 && e.balls.length > 1) {
    e.mergeFinished = true;
  }

  // No e.win() here:
  // The goal is to create one final giant ball,
  // not display an arbitrary player winner.
}

// =============================================
// DRAW
// =============================================

export function draw(e, c) {
  drawRing(
    c,
    CX,
    CY,
    ARENA_RADIUS,
    e.mergeFinished ? "#ffd166" : "#70e5ff",
    RING_WIDTH
  );

  // Lightweight merge flashes.
  for (const flash of e.mergeFlashes) {
    const t = flash.age / MERGE_FLASH_DURATION;

    c.save();

    c.globalAlpha = 1 - t;
    c.strokeStyle = flash.color;
    c.lineWidth = 3 * (1 - t);

    c.beginPath();
    c.arc(flash.x, flash.y, flash.radius + t * 25, 0, TAU);

    c.stroke();

    c.restore();
  }
}

// =============================================
// OVERLAY
// =============================================

export function drawOverlay(e, c) {
  const survivors = e.balls.filter((ball) => ball.alive);

  c.save();
  c.textAlign = "center";

  // Level labels, drawn after the balls.
  for (const ball of survivors) {
    c.fillStyle = "#06121f";

    c.font = `bold ${Math.max(10, Math.min(20, ball.r * 0.72))}px system-ui`;

    c.textBaseline = "middle";

    c.fillText(`L${ball.mergeLevel + 1}`, ball.x, ball.y);
  }

  c.textBaseline = "alphabetic";

  c.fillStyle = "#ffffff";
  c.font = "bold 25px system-ui";

  c.fillText(
    e.mergeFinished ? "FINAL BALL!" : `${survivors.length} BALLS LEFT`,
    CX,
    775
  );

  c.fillStyle = "#a4b9d9";
  c.font = "13px system-ui";

  c.fillText(`${e.mergeCount} MERGES  •  LEVEL ${e.biggestLevel + 1}`, CX, 800);

  c.restore();
}
