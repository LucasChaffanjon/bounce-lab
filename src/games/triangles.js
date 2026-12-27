import {
  W,
  H,
  TAU,
  rand,
  reflect,
  poly,
  segmentHit,
  glow,
} from "../core/utils.js";
export const id = "triangles",
  name = "Triangle Breaker",
  description =
    "Chaque triangle affiche ses PV : autant de coups avant de casser.",
  category = "Destruction";
function makeTriangle(cx, cy, r, health, angle = 0) {
  return {
    cx,
    cy,
    r,
    hp: health,
    max: health,
    angle,
    vertices: Array.from({ length: 3 }, (_, i) => ({
      x: cx + Math.cos(angle - Math.PI / 2 + (i * TAU) / 3) * r,
      y: cy + Math.sin(angle - Math.PI / 2 + (i * TAU) / 3) * r,
    })),
  };
}
export function create(e) {
  e.blocks = [];
  for (let row = 0; row < 7; row++)
    for (let col = 0; col < 5; col++) {
      let cx = 55 + col * 108 + (row % 2) * 18,
        cy = 190 + row * 80;
      if (cx > W - 35) continue;
      e.blocks.push(
        makeTriangle(
          cx,
          cy,
          32,
          20 + ((row * 30 + col * 70) % 6),
          row % 2 ? Math.PI : 0
        )
      );
    }
  e.populate((i) =>
    e.newBall(W / 2 + rand(-95, 95), H - 145 + rand(-35, 35), {
      vx: rand(-225, 225),
      vy: -rand(340, 440),
      r: Math.min(12, e.settings.ballSize),
    })
  );
}
export function step(e) {
  for (const b of e.balls) {
    if (!b.alive) continue;
    if (b.x < b.r + 13) {
      b.x = b.r + 13;
      b.vx = Math.abs(b.vx);
      e.bump(b);
    }
    if (b.x > W - b.r - 13) {
      b.x = W - b.r - 13;
      b.vx = -Math.abs(b.vx);
      e.bump(b);
    }
    if (b.y < b.r + 105) {
      b.y = b.r + 105;
      b.vy = Math.abs(b.vy);
      e.bump(b);
    }
    if (b.y > H - b.r - 30) {
      b.y = H - b.r - 30;
      b.vy = -Math.abs(b.vy);
      e.bump(b);
    }
    for (const t of e.blocks) {
      if (
        t.hp <= 0 ||
        Math.hypot(t.cx - b.x, t.cy - b.y) > t.r + b.r + 10 ||
        b.cooldown > 0
      )
        continue;
      let best = null;
      for (let j = 0; j < 3; j++) {
        let a = t.vertices[j],
          z = t.vertices[(j + 1) % 3],
          h = segmentHit(b.x, b.y, b.r, a.x, a.y, z.x, z.y);
        if (h.hit && (!best || h.dist < best.dist)) best = h;
      }
      if (!best) continue;
      let nx = best.nx / (best.dist || 1),
        ny = best.ny / (best.dist || 1);
      if (best.dist < 0.01) {
        nx = (b.x - t.cx) / (Math.hypot(b.x - t.cx, b.y - t.cy) || 1);
        ny = (b.y - t.cy) / (Math.hypot(b.x - t.cx, b.y - t.cy) || 1);
      }
      b.x += nx * (b.r - best.dist + 1);
      b.y += ny * (b.r - best.dist + 1);
      reflect(b, nx, ny, e.settings.elasticity);
      t.hp--;
      b.cooldown = 0.075;
      b.score++;
      e.bump(b, true);
      break;
    }
  }
  if (e.blocks.every((t) => t.hp <= 0))
    e.win([...e.balls].sort((a, b) => b.score - a.score)[0]);
}
export function draw(e, c) {
  for (const t of e.blocks) {
    if (t.hp <= 0) continue;
    c.save();
    let col = t.hp > 3 ? "#ff77ae" : "#7df5da";
    glow(c, col, 8);
    poly(c, t.vertices, "#13233e", col, 2.4);
    c.shadowBlur = 0;
    c.fillStyle = "#fff";
    c.font = "bold 23px system-ui";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(t.hp, t.cx, t.cy + 2);
    c.restore();
  }
}
