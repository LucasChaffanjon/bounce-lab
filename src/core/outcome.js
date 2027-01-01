import { swarmId } from "./swarm-settings.js";

// Read-only interpretation shared by the search workers and the encoder.
// A legacy winner pointer can be a placeholder in collective objectives.
export const gamesEN = {
  "color-infection": "Color Infection", "color-infection-v2": "Color Infection II",
  cascade: "Rings", spiral: "Spiral", escape: "Escape the Ring", grow: "Growing Balls",
  "merge-arena": "Merge Arena", triangles: "Triangle Breaker", "glass-break": "Glass Break",
  obstacle: "Obstacle Race", hellyeah: "Barrier Race", laser: "Laser Survivor",
  knockout: "Last Ball Standing", "trail-duel": "Trail Duel", plinko: "Plinko",
  magnet: "Magnetic Bowl", "rhythm-bounce": "Rhythm Bounce", "wall-melody": "Wall Melody",
  [swarmId]: "Swarm Rush",
};

export function family(id) {
  if (["color-infection", "color-infection-v2"].includes(id)) return "infection";
  if (["laser", "knockout", "trail-duel"].includes(id)) return "survival";
  if (["hellyeah", "obstacle"].includes(id)) return "race";
  if (["spiral", "cascade", "glass-break", "merge-arena", "triangles", "escape", swarmId].includes(id)) return "objective";
  return "open";
}

const colors = { ROUGE: "RED", ORANGE: "ORANGE", JAUNE: "YELLOW", VERT: "GREEN",
  TURQUOISE: "TURQUOISE", BLEU: "BLUE", VIOLET: "VIOLET", ROSE: "PINK" };

export function outcome(e, tick) {
  const id = e.mode.id;
  const kind = family(id);
  const ball = e.winner;
  const goal = label => ({ tick, kind, label });
  if (id === swarmId) {
    const target = e.swarm.target;
    return e.swarm.finishedAt !== null && !ball && e.balls.length === target && e.balls.every(b => b.alive)
      ? { ...goal("TARGET REACHED!"), population: e.balls.length, target } : null;
  }
  if (kind === "infection") {
    if (!e.infectionFinished) return null;
    const winner = e.winningColorId;
    const name = colors[e.winningColorName];
    if (!name || e.balls.length < 2 || !e.balls.every(b => b.alive && b.colorId === winner &&
        b.color === e.winningColor) || e.infectionPalette[winner] !== e.winningColor) return null;
    return { ...goal(name + " WINS!"), winner, color: e.winningColor };
  }
  if (id === "merge-arena") return e.mergeFinished && e.balls.filter(b => b.alive).length === 1
    ? goal("FINAL BALL!") : null;
  if (id === "glass-break") return e.glassFinished && e.glassPlatforms.every(p => !p.alive)
    ? goal("ALL GLASS BROKEN!") : null;
  if (id === "cascade" || id === "spiral") return e._ringsFinished && e.rings.every(r => !r.alive)
    ? goal("ALL RINGS CLEARED!") : null;
  if (!ball || !e.balls.includes(ball)) return null;
  if (id === "escape") return e.balls.every(b => !b.alive) ? goal("RING CLEARED!") : null;
  if (id === "triangles") {
    if (!e.blocks.every(b => b.hp <= 0)) return null;
    if (e.balls.some(b => b !== ball && b.score >= ball.score)) return goal("ALL BLOCKS CLEARED!");
  } else if (kind === "survival") {
    if (!ball.alive || e.balls.filter(b => b.alive).length !== 1) return null;
  } else if (kind !== "race" || (id === "hellyeah" && !e.raceFinished)) return null;
  return { ...goal("BALL " + (ball.id + 1) + " WINS!"), winner: ball.id, color: ball.color };
}

export function winnerText(end) {
  const names={"#58e4ff":"CYAN","#fc65ad":"PINK","#ffe56b":"YELLOW","#a0ff91":"GREEN",
    "#b39aff":"PURPLE","#ff9c6e":"ORANGE","#f8f8ff":"WHITE","#7de6c9":"MINT"};
  if (/^BALL \d+ WINS!$/.test(end.label)) return names[end.color] ? names[end.color]+" WINS!" : "WINNER!";
  return end.label.replace("VIOLET","PURPLE");
}

export function drawEnglishHud(e, c) {
  const id = e.mode.id;
  const active = e.balls.filter(b => b.alive);
  const infection = family(id) === "infection";
  const end = e.videoOutcome;
  const seconds = e.elapsed.toFixed(1) + "s";
  const arena = infection || family(id) === "survival" || id === "merge-arena" || id === swarmId;
  const top = arena ? 121 : 42;
  c.save();
  c.textAlign = arena ? "center" : "left";
  c.textBaseline = "middle";
  c.fillStyle = "#f4f8ff";
  c.font = arena ? "800 26px system-ui" : "700 20px system-ui";
  const title = infection ? "WHICH COLOR WILL TAKE OVER?" : gamesEN[id].toUpperCase();
  c.fillText(title, arena ? 260 : 24, id === swarmId ? 91 : top, 406);
  c.font = arena ? "bold 18px system-ui" : "bold 14px system-ui";
  c.fillStyle = "#a9c5e9";
  const status = infection ? (end ? "100% INFECTED" : new Set(active.map(b => b.colorId)).size + " COLORS LEFT")
    : active.length + " BALLS";
  c.fillText(id === swarmId ? seconds : status + "   /   " + seconds,
    arena ? 260 : 24, id === swarmId ? 118 : top + (arena ? 33 : 24), 394);
  if (end) {
    c.textAlign = "center";
    const age = Math.max(0, e.elapsed - end.tick / 120);
    const y = arena ? 754 : 160;
    const accent = end.color ?? "#78f7c7";
    c.translate(258, y);
    const pop = 1 - 0.2 * Math.exp(-6 * age) * Math.cos(12 * age);
    c.scale(pop, pop);
    c.fillStyle = "#071022f5";
    c.fillRect(-194, -29, 388, 58);
    c.fillStyle = accent;
    c.fillRect(-194, 27, 388, 2);
    c.shadowColor = accent;
    c.shadowBlur = (8 + 4 * Math.sin(age * 5)) * e.renderScale;
    c.font = "900 32px system-ui";
    c.fillText(winnerText(end), 0, 0, 365);
    for (let i = 0; i < 16; i++) {
      const t = (age + i * 0.37) % 1;
      c.globalAlpha = 1 - t;
      c.fillRect((i % 2 ? 1 : -1) * (174 + 24 * t), 18 - 50 * t, 3, 5);
    }
  }
  c.restore();
}
