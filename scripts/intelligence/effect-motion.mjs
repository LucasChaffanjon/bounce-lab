import { HZ } from "../../src/core/telemetry.js";

// Compare the same seed with just this event removed. Distances are in logical
// canvas pixels and include downstream collisions. This is a replay estimate.
export function effectMotion(data, config, endTick) {
  const schedule = config.physics.schedule;
  return (schedule?.events ?? []).map(event => {
    const control = structuredClone(config);
    control.physics.schedule.events = schedule.events.filter(e => e.id !== event.id);
    if (!control.physics.schedule.events.length) delete control.physics.schedule;
    const a = data.simulation(config);
    const b = data.simulation(control);
    const samples = [];
    const stop = Math.min(endTick - 1, event.end - 1, event.start + 3 * HZ);
    for (let tick = 1; tick <= stop; tick++) {
      a.update(1 / HZ);
      b.update(1 / HZ);
      if (a.infectionFinished || b.infectionFinished) break;
      if (tick <= event.start || (tick-event.start) % HZ) continue;
      const distances = a.balls.map((ball, i) => Math.hypot(ball.x-b.balls[i].x, ball.y-b.balls[i].y));
      const mean = distances.reduce((n, d) => n + d, 0) / distances.length;
      if (Number.isFinite(mean)) samples.push({ tick, meanPixels: Math.round(mean * 10) / 10 });
    }
    return { id: event.id, type: event.type, samples };
  });
}
