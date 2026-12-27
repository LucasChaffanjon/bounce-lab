import { W, H, TAU, ringBounce, drawRing, line } from "../core/utils.js";

export const id = "trail-duel";
export const name = "Trail Duel";
export const description =
  "Cross an enemy trail and you are eliminated. Last ball standing wins.";
export const category = "Versus";
export const competitive = true;

// =============================================
// CONFIGURATION
// =============================================

const RING_WIDTH = 7;
const TRAIL_WIDTH = 5;
const SPAWN_GRACE = 0.35;

// =============================================
// COLLISION UTILITIES
// =============================================

function closestPointDistanceSq(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;

  const lenSq = dx * dx + dy * dy;

  const t =
    lenSq > 1e-12
      ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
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

// =============================================
// CONTINUOUS TRAIL COLLISION
// =============================================

function sweptBallHitsTrail(ball, other) {
  const a = other.segment;

  if (!a) return false;

  const thickness = ball.r + Math.max(TRAIL_WIDTH, other.r * 0.45) / 2;

  const radiusSq = thickness ** 2;

  const x0 = Number.isFinite(ball.px) ? ball.px : ball.x;

  const y0 = Number.isFinite(ball.py) ? ball.py : ball.y;

  const x1 = ball.x;
  const y1 = ball.y;

  const tx0 = a.x;
  const ty0 = a.y;

  const tx1 = other.x;
  const ty1 = other.y;

  // Detect a crossing between simulation frames.
  if (segmentsIntersect(x0, y0, x1, y1, tx0, ty0, tx1, ty1)) {
    return true;
  }

  // Account for the ball radius and trail width.
  return (
    closestPointDistanceSq(x0, y0, tx0, ty0, tx1, ty1) <= radiusSq ||
    closestPointDistanceSq(x1, y1, tx0, ty0, tx1, ty1) <= radiusSq ||
    closestPointDistanceSq(tx0, ty0, x0, y0, x1, y1) <= radiusSq ||
    closestPointDistanceSq(tx1, ty1, x0, y0, x1, y1) <= radiusSq
  );
}

// =============================================
// RING CONTACT POINT
// =============================================

function pointOnRing(e, ball) {
  const dx = ball.x - e.arena.x;
  const dy = ball.y - e.arena.y;

  const dist = Math.hypot(dx, dy) || 1;

  const targetRadius = e.arena.r - RING_WIDTH / 2;

  return {
    x: e.arena.x + (dx / dist) * targetRadius,
    y: e.arena.y + (dy / dist) * targetRadius,
  };
}

// =============================================
// GAME INITIALIZATION
// =============================================

export function create(e) {
  e.arena = {
    x: W / 2,
    y: H / 2,
    r: 228,
  };

  e.populate((i) => {
    const angle = (TAU * i) / Math.max(1, e.settings.count);

    const ball = e.newBall(
      W / 2 + Math.cos(angle) * 105,
      H / 2 + Math.sin(angle) * 105,
      {
        vx: e.rand(-160, 160),
        vy: e.rand(-160, 160),
        r: Math.min(14, e.settings.ballSize),
      }
    );

    ball.segment = {
      x: ball.x,
      y: ball.y,
    };

    ball.safe = SPAWN_GRACE;

    return ball;
  });
}

// =============================================
// BOUNCE EVENT
// =============================================

export function onBounce(e, ball) {
  const distance = Math.hypot(ball.x - e.arena.x, ball.y - e.arena.y);

  const atWall = distance >= e.arena.r - ball.r - 2;

  // The new trail begins at the ring boundary.
  ball.segment = atWall
    ? pointOnRing(e, ball)
    : {
        x: ball.x,
        y: ball.y,
      };
}

// =============================================
// GAME UPDATE
// =============================================

export function step(e, dt) {
  let active = e.balls.filter((ball) => ball.alive);

  // Bounce against the circular arena.
  for (const ball of active) {
    ringBounce(ball, e.arena.x, e.arena.y, e.arena.r, e);

    ball.safe = Math.max(0, ball.safe - dt);
  }

  // Detect eliminations simultaneously.
  const eliminated = new Set();
  const killers = [];

  for (const ball of active) {
    if (ball.safe > 0) continue;

    for (const other of active) {
      if (other === ball) continue;
      if (!other.segment) continue;

      if (sweptBallHitsTrail(ball, other)) {
        eliminated.add(ball);

        killers.push({
          victim: ball,
          killer: other,
        });

        break;
      }
    }
  }

  // Apply eliminations.
  for (const ball of eliminated) {
    ball.alive = false;
  }

  // Update scores.
  for (const { killer } of killers) {
    killer.score = (killer.score || 0) + 1;
  }

  // Check victory condition.
  active = e.balls.filter((ball) => ball.alive);

  if (active.length === 1 && e.balls.length > 1 && !e.winner) {
    e.win(active[0]);
  }
}

// =============================================
// DRAW GAME
// =============================================

export function draw(e, c) {
  drawRing(c, e.arena.x, e.arena.y, e.arena.r, "#7edaff", RING_WIDTH);

  for (const ball of e.balls) {
    if (!ball.alive || !ball.segment) {
      continue;
    }

    c.save();

    c.shadowColor = ball.color;
    c.shadowBlur = 15 * e.renderScale;
    c.lineCap = "round";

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
}

// =============================================
// TIKTOK OVERLAY
// =============================================

export function drawOverlay(e, c) {
  const remaining = e.balls.filter((ball) => ball.alive).length;

  c.save();

  c.textAlign = "center";

  c.font = "bold 15px system-ui";
  c.fillStyle = "#d6e5ff";

  c.fillText("CROSS AN ENEMY TRAIL = ELIMINATED", W / 2, 790);

  c.font = "bold 13px system-ui";
  c.fillStyle = "#8fa8d0";

  c.fillText(`${remaining} BALLS REMAINING`, W / 2, 815);

  c.restore();
}
