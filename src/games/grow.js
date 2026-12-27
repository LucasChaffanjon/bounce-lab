import { W, H, TAU, ringBounce, drawRing } from "../core/utils.js";
export const id = "grow",
  name = "Cercle grandissant",
  description = "Chaque rebond fait grossir la balle.",
  category = "Classiques";
export function create(e) {
  e.arena = { x: W / 2, y: H / 2, r: 213 };
  e.populate((i) =>
    e.newBall(W / 2 + e.rand(-60, 60), H / 2 + e.rand(-60, 60), {
      vx: e.rand(-210, 210),
      vy: e.rand(-160, 160),
    })
  );
}
export function step(e) {
  let a = e.arena;
  for (const b of e.balls) {
    if (!b.alive) continue;
    let before = e.impactCount;
    ringBounce(b, a.x, a.y, a.r, e);
    if (e.impactCount > before)
      b.r = Math.min(a.r * 0.74, b.r * (1 + e.settings.growth / 100));
  }
}
export function draw(e, c) {
  drawRing(c, e.arena.x, e.arena.y, e.arena.r, "#68e9ff", 8);
}
