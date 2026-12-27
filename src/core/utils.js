export const W = 540,
  H = 960,
  TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const palette = [
  "#58e4ff",
  "#fc65ad",
  "#ffe56b",
  "#a0ff91",
  "#b39aff",
  "#ff9c6e",
  "#f8f8ff",
  "#7de6c9",
];
export function color(i) {
  return palette[(i + palette.length) % palette.length];
}
export function glow(ctx, color, blur = 16) {
  ctx.shadowColor = color;
  // Canvas shadows use device pixels even when the transform is scaled.
  ctx.shadowBlur = blur * ((ctx.canvas?.width || W) / W);
}
export function line(ctx, x, y, xx, yy, color, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(xx, yy);
  ctx.stroke();
}
export function circle(ctx, x, y, r, stroke, width = 3) {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
}
export function segmentHit(x, y, r, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay,
    t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1),
    px = ax + t * dx,
    py = ay + t * dy;
  return {
    hit: (x - px) ** 2 + (y - py) ** 2 < r * r,
    nx: x - px,
    ny: y - py,
    px,
    py,
    dist: Math.hypot(x - px, y - py),
  };
}
export function reflect(b, nx, ny, e = 0.95) {
  const n = Math.hypot(nx, ny) || 1;
  nx /= n;
  ny /= n;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }
  return [nx, ny];
}
export function hitLine(b, a, c, engine, e = 0.95) {
  let h = segmentHit(b.x, b.y, b.r, a.x, a.y, c.x, c.y);
  if (!h.hit) return false;
  let nx = h.nx / (h.dist || 1),
    ny = h.ny / (h.dist || 1);
  if (h.dist < 0.01) {
    nx = -(c.y - a.y) / Math.hypot(c.x - a.x, c.y - a.y);
    ny = (c.x - a.x) / Math.hypot(c.x - a.x, c.y - a.y);
  }
  b.x += nx * (b.r - h.dist + 0.4);
  b.y += ny * (b.r - h.dist + 0.4);
  reflect(b, nx, ny, e);
  engine.bump(b);
  return true;
}
export function poly(ctx, vertices, fill, stroke, width = 2) {
  ctx.beginPath();
  ctx.moveTo(vertices[0].x, vertices[0].y);
  for (let i = 1; i < vertices.length; i++)
    ctx.lineTo(vertices[i].x, vertices[i].y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
export function ringBounce(b, cx, cy, r, engine) {
  let dx = b.x - cx,
    dy = b.y - cy,
    d = Math.hypot(dx, dy) || 1;
  if (d + b.r <= r) return false;
  let nx = -dx / d,
    ny = -dy / d;
  b.x = cx + (dx / d) * (r - b.r - 0.5);
  b.y = cy + (dy / d) * (r - b.r - 0.5);
  reflect(b, nx, ny, engine.settings.elasticity);
  engine.bump(b);
  return true;
}
export function drawRing(
  ctx,
  cx,
  cy,
  r,
  col = "#68e3ff",
  width = 7,
  start = 0,
  end = TAU
) {
  ctx.save();
  glow(ctx, col, 20);
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.stroke();
  ctx.restore();
}
export function bgGrid(ctx, time) {
  ctx.fillStyle = "#080d1d";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = "rgba(110,160,220,.055)";
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  let g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, 530);
  g.addColorStop(0, "rgba(54,62,130,.12)");
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}
