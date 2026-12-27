import { W, H, reflect } from './utils.js';

const CX = W / 2;
const CY = H / 2;
const EPS = 0.06;
const MAX_EVENTS = 24;

function angleDifference(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

// Returns the first intersection of a directed segment with a circle.
// direction = +1: moving outwards; -1: moving inwards.
function crossing(x0, y0, x1, y1, radius, direction) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const ox = x0 - CX;
  const oy = y0 - CY;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return null;
  const b = 2 * (ox * dx + oy * dy);
  const c = ox * ox + oy * oy - radius * radius;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  const ts = [(-b - root) / (2 * a), (-b + root) / (2 * a)];
  for (const t of ts) {
    if (t < -1e-8 || t > 1 + 1e-8) continue;
    const x = x0 + dx * t;
    const y = y0 + dy * t;
    const derivative = (x - CX) * dx + (y - CY) * dy;
    if (direction * derivative <= 1e-8) continue;
    return { t: Math.max(0, Math.min(1, t)), x, y };
  }
  return null;
}

function isOpen(ring, x, y, timeFraction) {
  // Use the opening's interpolated rotation at the actual collision time.
  const orientation = ring.previousAngle +
    (ring.angle - ring.previousAngle) * timeFraction;
  const angle = Math.atan2(y - CY, x - CX);
  return Math.abs(angleDifference(angle, orientation)) <= ring.gap / 2;
}

function earliestEvent(rings, ball, start, end, fractionStart, fractionRemaining) {
  let best = null;
  for (const ring of rings) {
    if (!ring.alive) continue;
    const cx = start.x - CX;
    const cy = start.y - CY;
    const d = Math.hypot(cx, cy);
    const inner = Math.max(1, ring.r - ball.r - 2.5);
    const outer = ring.r + ball.r + 2.5;

    // The ball is completely inside this ring: detect the moment its
    // surface first enters the opening, not when its back has exited.
    // Once in the gap, the ring is destroyed without requiring another
    // later test (which previously missed some escapes).
    let contact;
    let direction;
    if (d < ring.r) {
      contact = crossing(start.x, start.y, end.x, end.y, inner, 1);
      direction = 1;
    } else {
      contact = crossing(start.x, start.y, end.x, end.y, outer, -1);
      direction = -1;
    }
    if (!contact) continue;
    const timeFraction = fractionStart + contact.t * fractionRemaining;
    const kind = direction === 1 && isOpen(ring, contact.x, contact.y, timeFraction)
      ? 'break'
      : isOpen(ring, contact.x, contact.y, timeFraction)
        ? 'pass'
        : 'bounce';
    if (!best || contact.t < best.t) {
      best = { ...contact, ring, kind, direction };
    }
  }
  return best;
}

export function updateDestructibleRings(e, dt, rotationFor) {
  for (let i = 0; i < e.rings.length; i++) {
    const ring = e.rings[i];
    if (!ring.alive) continue;
    ring.previousAngle = ring.angle;
    ring.angle += rotationFor(i) * dt;
  }

  for (const ball of e.balls) {
    if (!ball.alive) continue;
    // Engine.update() stores these before advancing balls. Never cache
    // ball.x at the end of step: doing so loses information on some frames.
    let start = { x: ball.px, y: ball.py };
    let end = { x: ball.x, y: ball.y };
    let fractionStart = 0;
    let fractionRemaining = 1;

    for (let n = 0; n < MAX_EVENTS; n++) {
      const event = earliestEvent(
        e.rings, ball, start, end, fractionStart, fractionRemaining
      );
      if (!event) break;
      const rem = fractionRemaining * (1 - event.t);
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      fractionStart += fractionRemaining * event.t;
      fractionRemaining = rem;
      const magnitude = Math.hypot(event.x - CX, event.y - CY) || 1;
      const ux = (event.x - CX) / magnitude;
      const uy = (event.y - CY) / magnitude;

      if (event.kind === 'break') {
        event.ring.alive = false;
        e.bump(ball, true);
        start = { x: event.x + ux * EPS, y: event.y + uy * EPS };
        end = { x: start.x + dx * (1 - event.t), y: start.y + dy * (1 - event.t) };
        continue;
      }

      if (event.kind === 'pass') {
        // Entering a gap from outside; allow inward motion without a bounce.
        start = { x: event.x - ux * (ball.r * 2 + 3), y: event.y - uy * (ball.r * 2 + 3) };
        end = { x: start.x + dx * (1 - event.t), y: start.y + dy * (1 - event.t) };
        continue;
      }

      // Reflected trajectory for the rest of this frame.
      const nx = event.direction === 1 ? -ux : ux;
      const ny = event.direction === 1 ? -uy : uy;
      const vn = dx * nx + dy * ny;
      const elasticity = e.settings.elasticity ?? 0.95;
      const reflectedX = vn < 0 ? dx - (1 + elasticity) * vn * nx : dx;
      const reflectedY = vn < 0 ? dy - (1 + elasticity) * vn * ny : dy;
      reflect(ball, nx, ny, elasticity);
      e.bump(ball);
      start = { x: event.x + nx * EPS, y: event.y + ny * EPS };
      end = {
        x: start.x + reflectedX * (1 - event.t),
        y: start.y + reflectedY * (1 - event.t)
      };
    }
    ball.x = end.x;
    ball.y = end.y;
  }

  if (!e._ringsFinished && e.rings.every(r => !r.alive)) {
    e._ringsFinished = true;
    const survivor = e.balls.find(b => b.alive);
    if (survivor) e.win(survivor);
  }
}
