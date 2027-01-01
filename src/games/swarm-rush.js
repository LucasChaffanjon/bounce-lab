import { W, TAU, glow } from "../core/utils.js";
import { swarmId, swarmDefaults } from "../core/swarm-settings.js";

export const id = swarmId;
export const name = "Swarm Rush";
export const category = "Expérimental";
export const description = "Une balle au départ. Chaque impact sur l’arc lumineux ajoute une balle. Atteignez la population cible.";

const X = W / 2, Y = 474, RADIUS = 214, SPEED = 265;
const ARC_SPEED = 0.46;
const LIGHT = "#fdf291";
const COLORS = ["#55e8ff", "#6ea7ff", "#ad8aff", "#72f6d2"];

function addBall(e, x, y, dx, dy) {
  const scale = SPEED / Math.sqrt(dx * dx + dy * dy);
  return e.newBall(x, y, {
    vx: dx * scale, vy: dy * scale, r: e.swarm.radius,
    color: COLORS[e.balls.length % COLORS.length], rimArmed: true,
  });
}

export function create(e) {
  const radius = e.settings.ballSize * 0.4;
  const dx = e.rand(-0.65, 0.65);
  const firstContact = (RADIUS - radius) / (SPEED * e.settings.speed);
  e.swarm = {
    radius,
    target: e.settings.swarmTarget ?? swarmDefaults.swarmTarget,
    halfArc: (e.settings.swarmArcDegrees ?? swarmDefaults.swarmArcDegrees) * TAU / 720,
    phase: Math.atan2(-1, dx) - ARC_SPEED * firstContact,
    lastSpawn: -Infinity,
    finishedAt: null,
  };
  addBall(e, X, Y, dx, -1);
}

export function preStep(e, dt) {
  // Keep the shared movement and pair collisions in a gravity-free arena.
  for (const ball of e.balls) ball.vy -= e.settings.gravity * dt;
}

function spawn(e, parent, nx, ny) {
  const r = parent.r;
  const spacing = 2 * r + 0.5;
  const free = (x, y) => (x - X) ** 2 + (y - Y) ** 2 <= (RADIUS - r - 2) ** 2 &&
    e.balls.every(b => (b.x - x) ** 2 + (b.y - y) ** 2 >= spacing ** 2);
  let x = parent.x - nx * spacing, y = parent.y - ny * spacing;
  // Prefer a birth next to the impact. Check every existing ball, even with collisions off.
  for (let depth = 1; depth <= 4; depth++) {
    for (const offset of [0, -1, 1, -2, 2]) {
      x = parent.x - nx * spacing * depth - ny * offset * spacing;
      y = parent.y - ny * spacing * depth + nx * offset * spacing;
      if (free(x, y)) return launch(x, y);
    }
  }
  // The dense fallback covers the arena even at the largest supported radius
  // and target. The union of the inflated exclusion disks cannot cover its interior.
  for (y = Y - RADIUS; y <= Y + RADIUS; y += 2) {
    for (x = X - RADIUS; x <= X + RADIUS; x += 2) {
      if (free(x, y)) return launch(x, y);
    }
  }
  function launch(x, y) {
    const side = e.rand(-1.25, 1.25);
    return addBall(e, x, y, -nx - ny * side, -ny + nx * side);
  }
}

export function postStep(e) {
  const s = e.swarm;
  const arc = s.phase + ARC_SPEED * e.elapsed;
  const contacts = [];
  const arcX = Math.cos(arc), arcY = Math.sin(arc), arcEdge = Math.cos(s.halfArc);
  for (const ball of e.balls) {
    const dx = ball.x - X, dy = ball.y - Y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const limit = RADIUS - ball.r;
    if (distance < limit) {
      if (distance <= limit - 0.75) ball.rimArmed = true;
      continue;
    }
    const nx = dx / distance, ny = dy / distance;
    ball.x = X + nx * limit;
    ball.y = Y + ny * limit;
    const outward = ball.vx * nx + ball.vy * ny;
    if (outward <= 0) continue;
    ball.vx -= 2 * outward * nx;
    ball.vy -= 2 * outward * ny;
    e.bump(ball);
    if (ball.rimArmed && s.finishedAt === null &&
        nx * arcX + ny * arcY >= arcEdge) {
      contacts.push({ ball, nx, ny });
    }
    ball.rimArmed = false;
  }
  // The whole contact pass precedes insertion. New balls first move on the next tick.
  for (const { ball, nx, ny } of contacts) {
    const child = spawn(e, ball, nx, ny);
    if (!child) continue;
    s.lastSpawn = e.elapsed;
    child.birth = { x: child.x, y: child.y, time: e.elapsed, parent: ball.id };
    e.onEvent({ type: "spawn", parent: ball.id, ball: child.id, population: e.balls.length, time: e.elapsed });
    if (e.balls.length === s.target) {
      s.finishedAt = e.elapsed;
      break;
    }
  }
}

export function drawBackground(e, c) {
  const s = e.swarm;
  const arc = s.phase + ARC_SPEED * e.elapsed;
  const flash = Math.max(0, 1 - (e.elapsed - s.lastSpawn) * 4);
  c.save();
  c.beginPath();
  c.arc(X, Y, RADIUS, 0, TAU);
  c.fillStyle = "#0a192c";
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = "#506791";
  c.stroke();
  c.beginPath();
  c.arc(X, Y, RADIUS, arc - s.halfArc, arc + s.halfArc);
  c.lineWidth = 9 + flash * 5;
  c.lineCap = "round";
  c.strokeStyle = LIGHT;
  glow(c, LIGHT, 22 + flash * 16);
  c.stroke();
  c.restore();
}

export function draw(e, c) {
  c.save();
  for (const ball of e.balls) {
    if (!ball.birth) continue;
    const age = (e.elapsed - ball.birth.time) / 0.4;
    if (age >= 1) continue;
    c.globalAlpha = 1 - age;
    c.strokeStyle = LIGHT;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(ball.birth.x, ball.birth.y, ball.r + 4 + age * 26, 0, TAU);
    c.stroke();
  }
  c.restore();
}

export function drawOverlay(e, c) {
  const s = e.swarm;
  c.save();
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "800 42px system-ui";
  c.fillStyle = "#f2fbff";
  c.fillText(e.balls.length + " / " + s.target, X, 158);
  c.fillStyle = LIGHT;
  c.font = "700 20px system-ui";
  c.fillText("HIT THE LIGHT. MAKE A BALL!", X, 204, 390);
  if (s.finishedAt !== null && !e.videoOutcome) {
    const age = e.elapsed - s.finishedAt;
    glow(c, LIGHT, 12 + 6 * Math.sin(age * 5));
    c.font = "900 35px system-ui";
    c.fillText("TARGET REACHED!", X, 754);
  } else if (e.elapsed - s.lastSpawn < 0.65 && s.finishedAt === null) {
    const age = e.elapsed - s.lastSpawn;
    c.globalAlpha = 1 - age / 0.65;
    c.font = "800 30px system-ui";
    c.fillText("+1 BALL", X, 748 - age * 22);
  }
  c.restore();
}
