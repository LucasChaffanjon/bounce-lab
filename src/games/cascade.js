import { W, H, TAU, drawRing } from "../core/utils.js";

import { updateDestructibleRings } from "../core/destructibleRings.js";

// =============================================
// GAME INFORMATION
// =============================================

export const id = "cascade";
export const name = "Rings";
export const description =
  "Rings disappear when a ball escapes through their rotating openings.";
export const category = "Escape";

// =============================================
// GAME INITIALIZATION
// =============================================

export function create(e) {
  e._ringsFinished = false;

  e.rings = Array.from({ length: 7 }, (_, i) => ({
    r: 65 + i * 34,
    angle: -Math.PI / 2 + i * 0.55,
    alive: true,
    gap: 0.47,
  }));

  e.populate(() =>
    e.newBall(W / 2 + e.rand(-12, 12), H / 2 + e.rand(-12, 12), {
      vx: e.rand(-210, 210),
      vy: e.rand(-210, 210),
      r: Math.min(11, e.settings.ballSize),
    })
  );
}

// =============================================
// GAME UPDATE
// =============================================

export function step(e, dt) {
  updateDestructibleRings(
    e,
    dt,
    (i) => e.settings.rotation * (i % 2 ? -0.85 : 1)
  );
}

// =============================================
// GAME RENDERING
// =============================================

export function draw(e, c) {
  e.rings.forEach((ring, i) => {
    if (!ring.alive) return;

    drawRing(
      c,
      W / 2,
      H / 2,
      ring.r,
      i % 2 ? "#9e8fff" : "#65e7fa",
      5,
      ring.angle + ring.gap / 2,
      ring.angle + TAU - ring.gap / 2
    );
  });
}
