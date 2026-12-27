import { W, H, TAU, drawRing } from '../core/utils.js';
import { updateDestructibleRings } from '../core/destructibleRings.js';

export const id = 'spiral';
export const name = 'Spirale hypnotique';
export const description = 'Les arcs disparaissent dès qu’une balle entre dans leur ouverture.';
export const category = 'Évasion';

export function create(e) {
  e._ringsFinished = false;
  e.rings = Array.from({ length: 10 }, (_, i) => ({
    r: 42 + i * 24,
    angle: i * .63,
    alive: true,
    gap: .65
  }));
  e.populate(() => e.newBall(
    W / 2 + e.rand(-15, 15), H / 2 + e.rand(-15, 15),
    { vx: e.rand(-240, 240), vy: e.rand(-240, 240), r: Math.min(10, e.settings.ballSize) }
  ));
}

export function step(e, dt) {
  updateDestructibleRings(e, dt, i => e.settings.rotation * (1 + i * .06));
}

export function draw(e, c) {
  e.rings.forEach((ring, i) => {
    if (!ring.alive) return;
    drawRing(c, W / 2, H / 2, ring.r,
      `hsl(${180 + i * 22} 95% 70%)`, 5,
      ring.angle + ring.gap / 2, ring.angle + TAU - ring.gap / 2
    );
  });
}
