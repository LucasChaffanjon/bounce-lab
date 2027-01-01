import { family, outcome } from "./outcome.js";
import { swarmId } from "./swarm-settings.js";

export const HZ = 120;

// Two observations per second. A brief touch need not be a visible reversal.
export function duelMetrics(samples, winner) {
  let last, stable, close = 0, behind = 0, worst = 0, uncertain = 0;
  const turns = [];
  for (const [i, counts] of samples.entries()) {
    const n = counts.reduce((a, b) => a + b, 0);
    const [first, second = 0] = counts.toSorted((a, b) => b - a);
    const lead = first > second ? counts.indexOf(first) : null;
    if ((first - second) / n <= 0.25) close++;
    if (first / n <= 0.75) uncertain++;
    if (lead != null && lead === last && lead !== stable) {
      if (stable != null) turns.push(i);
      stable = lead;
    }
    last = lead;
    if (winner != null && first - counts[winner] >= n / 4) {
      if (++behind >= 2) worst = Math.max(worst, (first - counts[winner]) / n);
    } else behind = 0;
  }
  const length = Math.max(1, samples.length);
  return { close: close / length, uncertainty: uncertain / length, sustainedTurns: turns.length,
    lateTurns: turns.filter(i => i >= length * 0.8).length, comeback: worst };
}

function objective(e, active) {
  switch (e.mode.id) {
    case "triangles": return e.blocks.reduce((n, b) => n + b.hp, 0);
    case "glass-break": return e.glassPlatforms.reduce((n, p) => n + Math.max(0, p.hp), 0);
    case "cascade": case "spiral": return e.rings.filter(r => r.alive).length;
    case "grow": return Math.floor(Math.max(...e.balls.map(b => b.r)));
    case "hellyeah": return e.brokenBarriers;
    default: return active;
  }
}

// Supply a fresh headless instance. Observe the existing state at step boundaries,
// including simultaneous infections, without changing settings or drawing.
export function observe(e, seconds, emit = () => {}, sample) {
  const kind = family(e.mode.id);
  const infection = kind === "infection";
  const balls = e.balls;
  const bins = [];
  const samples = [];
  let tick = 0, leader, previousLeader, switches = 0, infections = 0, eliminated = 0;
  let active = balls.length, colors = infection ? active : null;
  let lastAction = 0, quiet = 0, lastMotion = 0, still = 0, changes = 0;
  let previous = objective(e, active), furthest = 0;
  const states = balls.map(b => ({ alive: b.alive, color: b.colorId, x: b.x, y: b.y }));
  const cells = new Set();
  const event = (type, fields) => emit({ type, tick, ...fields });
  event("start", { active, colors });
  let bin;
  e.onEvent = ev => {
    if (ev.type === "bounce" || ev.type === "music-note") {
      bin.impacts++;
      event(ev.type, { ball: ev.ball?.id });
    }
    if (ev.type === "spawn") {
      event("spawn", { ball: ev.ball, parent: ev.parent, active: ev.population });
    }
  };
  let end = null, invalid = false;
  while (tick < seconds * HZ) {
    if (tick % HZ === 0) {
      bin = { impacts: 0, changes: 0, distance: 0 };
      bins.push(bin);
    }
    tick++;
    e.update(1 / HZ);
    const before = changes;
    for (let i = states.length; i < balls.length; i++) {
      const b = balls[i];
      states.push({ alive: b.alive, color: b.colorId, x: b.x, y: b.y });
      if (b.alive) active++;
    }
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i], s = states[i];
      if (!Number.isFinite(b.x + b.y + b.vx + b.vy + b.r) || b.r <= 0) invalid = true;
      if (s.alive && !b.alive) {
        s.alive = false;
        active--;
        eliminated++;
        event("deactivated", { ball: b.id, active });
      }
      if (infection && s.color !== b.colorId) {
        event("infection", { ball: b.id, from: s.color, to: b.colorId });
        infections++;
        changes++;
        s.color = b.colorId;
      }
      if (tick % 30 === 0 && b.alive) {
        if (b.x >= 0 && b.x <= 540 && b.y >= 0 && b.y <= 960) {
          bin.distance += Math.min(120, Math.hypot(s.x - b.x, s.y - b.y)) / Math.max(1, active);
          cells.add(Math.floor(b.x / 60) + 10 * Math.floor(b.y / 60));
        }
        s.x = b.x;
        s.y = b.y;
      }
    }
    if (invalid) break;
    if (infection && tick % (HZ / 2) === 0) {
      const counts = Array(balls.length).fill(0);
      for (const b of balls) counts[b.colorId]++;
      samples.push(counts);
    }
    if (infection && changes > before) {
      const counts = new Map();
      for (const b of balls) counts.set(b.colorId, (counts.get(b.colorId) ?? 0) + 1);
      const max = Math.max(...counts.values());
      const leaders = [...counts].filter(([, n]) => n === max);
      const next = leaders.length === 1 ? leaders[0][0] : null;
      if (next !== leader) {
        if (next != null && previousLeader != null && previousLeader !== next) switches++;
        if (next != null) previousLeader = next;
        leader = next;
        event("leader", { leader });
      }
      colors = counts.size;
      event("progress", { colors, dominant: max });
    } else if (!infection) {
      const next = objective(e, active);
      if (previous !== next) {
        changes += e.mode.id === swarmId ? Math.abs(next - previous) : 1;
        previous = next;
        event("progress", { value: next });
      }
      if (kind === "race") {
        const height = Math.floor(Math.max(...balls.map(b => b.y)) / 40);
        if (height > furthest) {
          changes++;
          furthest = height;
          event("checkpoint", { height });
        }
      }
    }
    sample?.(tick, e);
    if (changes !== before) {
      bin.changes += changes - before;
      lastAction = tick;
    }
    if (bin.distance >= 6) lastMotion = tick;
    still = Math.max(still, tick - lastMotion);
    quiet = Math.max(quiet, tick - lastAction);
    Object.assign(bin, { active, colors, leader: leader ?? null });
    end = outcome(e, tick);
    if (end) {
      event("end", end);
      break;
    }
    if (e.infectionFinished || e.winner || e.mergeFinished || e._ringsFinished || e.glassFinished) {
      invalid = true;
      break;
    }
    if (e.mode.id === swarmId && (e.swarm.finishedAt !== null || active >= e.swarm.target)) {
      invalid = true;
      break;
    }
  }
  for (const b of bins) b.distance = Math.round(b.distance);
  return { kind, tick, end, invalid, active, colors, infections, eliminated, switches, changes,
    participants: balls.length, duel: infection ? duelMetrics(samples, end?.winner) : null,
    ...(e.mode.id === swarmId && { spawned: balls.length - 1, target: e.swarm.target }),
    ...(e.timeline && { applied:e.applied }), impacts: e.impactCount, cells: cells.size, stillTicks: still, quietTicks: quiet, bins };
}
