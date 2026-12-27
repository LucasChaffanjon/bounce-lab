import { W, H, TAU, hitLine, line, drawRing } from "../core/utils.js";
export const id = "obstacle",
  name = "Hell yeah",
  description = "Sauts, rampes et barrières vers l’arrivée.",
  category = "Course";
export const competitive = true;
export function create(e) {
  e.platforms = [
    [
      [0, 220],
      [390, 275],
    ],
    [
      [145, 390],
      [540, 440],
    ],
    [
      [0, 565],
      [390, 615],
    ],
    [
      [140, 745],
      [540, 785],
    ],
  ];
  e.populate((i) =>
    e.newBall(W / 2 + e.rand(-130, 130), 105 + e.rand(-30, 25), {
      vx: e.rand(-160, 160),
      vy: 0,
      r: Math.min(14, e.settings.ballSize),
    })
  );
}
export function step(e) {
  for (const b of e.balls) {
    if (!b.alive) continue;
    if (b.x < b.r) {
      b.x = b.r;
      b.vx = Math.abs(b.vx);
      e.bump(b);
    }
    if (b.x > W - b.r) {
      b.x = W - b.r;
      b.vx = -Math.abs(b.vx);
      e.bump(b);
    }
    for (const [a, z] of e.platforms)
      hitLine(
        b,
        { x: a[0], y: a[1] },
        { x: z[0], y: z[1] },
        e,
        e.settings.elasticity
      );
    if (b.y > H - 52 && !e.winner) {
      e.win(b);
    }
    if (b.y > H + 40) b.alive = false;
  }
}
export function draw(e, c) {
  for (let i = 0; i < e.platforms.length; i++) {
    let [a, b] = e.platforms[i];
    c.save();
    c.shadowColor = i % 2 ? "#ff73ac" : "#76eaff";
    c.shadowBlur = 14 * e.renderScale;
    line(c, ...a, ...b, i % 2 ? "#ff73ac" : "#76eaff", 10);
    c.restore();
  }
  line(c, 0, H - 50, W, H - 50, "#8cffaf", 6);
  c.fillStyle = "#a5ffb3";
  c.font = "bold 23px system-ui";
  c.fillText("End", W / 2 - 55, H - 16);
}
