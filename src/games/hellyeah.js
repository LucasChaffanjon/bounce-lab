import { W, H, hitLine, line } from "../core/utils.js";

export const id = "hellyeah";
export const name = "Hell Yeah v2";
export const description =
  "Race through ramps, platforms and breakable barriers.";
export const category = "Race";
export const competitive = true;

// =============================================
// CONFIGURATION
// =============================================

// Change these values to customize the game.

const CONFIG = {
  // Number of breakable barriers
  barrierCount: 6,

  // Number of hits needed to destroy each barrier
  barrierHP: 4,

  // Increase HP for each successive barrier
  hpIncreasePerBarrier: 1,

  // Number of ramps
  rampCount: 9,

  // Horizontal arena padding
  wallPadding: 12,

  // Bounce strength against barriers
  barrierBounce: 0.88,

  // Horizontal impulse when breaking a barrier
  breakImpulse: 65,

  // Minimum speed after a barrier bounce
  minBounceSpeed: 120,

  // Prevents repeated hits from one contact
  hitCooldown: 0.1,

  // Maximum impact flashes
  maxEffects: 25,

  // Width of breakable barriers
  barrierWidth: 185,

  // End of the race
  finishY: H - 55,
};

const COLORS = [
  "#68e7ff",
  "#ff74b8",
  "#aa8dff",
  "#ffcd67",
  "#74ffbe",
  "#ff8888",
];

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

// =============================================
// CONFIGURABLE SETTINGS
// =============================================

// Optional settings from the studio interface.
// Falls back to CONFIG if not provided.

function getSetting(e, key, fallback, min, max) {
  const value = Number(e.settings?.[key]);

  return Number.isFinite(value) && value > 0
    ? clamp(value, min, max)
    : fallback;
}

function getConfig(e) {
  return {
    barrierCount: Math.round(
      getSetting(e, "obstacleBarrierCount", CONFIG.barrierCount, 1, 12)
    ),

    barrierHP: Math.round(
      getSetting(e, "obstacleBarrierHP", CONFIG.barrierHP, 1, 100)
    ),

    hpIncrease: getSetting(
      e,
      "obstacleHpIncrease",
      CONFIG.hpIncreasePerBarrier,
      0,
      20
    ),

    rampCount: Math.round(
      getSetting(e, "obstacleRampCount", CONFIG.rampCount, 1, 20)
    ),
  };
}

// =============================================
// CREATE RAMPS
// =============================================

function createRamps(count) {
  const ramps = [];

  const top = 160;
  const bottom = H - 125;

  const spacing = (bottom - top) / Math.max(1, count);

  for (let i = 0; i < count; i++) {
    const y = top + i * spacing;

    const leftSide = i % 2 === 0;

    // Alternating ramps create a zigzag path.
    const x1 = leftSide ? 16 : W * 0.35;
    const x2 = leftSide ? W * 0.65 : W - 16;

    const slope = i % 3 === 0 ? 35 : 22;

    ramps.push({
      x1,
      y1: y,
      x2,
      y2: y + slope,
      color: COLORS[i % COLORS.length],
      width: 8,
    });
  }

  return ramps;
}

// =============================================
// CREATE BREAKABLE BARRIERS
// =============================================

function createBarriers(config) {
  const barriers = [];

  const top = 245;
  const bottom = H - 150;

  const spacing = (bottom - top) / Math.max(1, config.barrierCount - 1);

  const width = Math.min(CONFIG.barrierWidth, W * 0.52);

  for (let i = 0; i < config.barrierCount; i++) {
    // Alternate between left, center and right.
    const position = i % 3;

    let x;

    if (position === 0) {
      x = 28;
    } else if (position === 1) {
      x = W - width - 28;
    } else {
      x = W / 2 - width / 2;
    }

    const hp = Math.round(config.barrierHP + i * config.hpIncrease);

    barriers.push({
      id: i,
      x,
      y: top + i * spacing,
      w: width,
      h: 9,

      hp,
      maxHp: hp,

      alive: true,
      flash: 0,

      color: COLORS[(i + 2) % COLORS.length],
    });
  }

  return barriers;
}

// =============================================
// BARRIER COLLISION
// =============================================

// Continuous collision detection against
// horizontal barriers.
// Uses previous position to reduce tunneling.

function collideBarrier(e, ball, barrier) {
  if (!barrier.alive) return false;

  const oldX = Number.isFinite(ball.px) ? ball.px : ball.x;

  const oldY = Number.isFinite(ball.py) ? ball.py : ball.y;

  const newX = ball.x;
  const newY = ball.y;

  const halfH = barrier.h / 2;

  const top = barrier.y - halfH;
  const bottom = barrier.y + halfH;

  const movingDown = ball.vy > 0;
  const movingUp = ball.vy < 0;

  if (!movingDown && !movingUp) {
    return false;
  }

  let crossed = false;
  let contactY;
  let t = 1;

  if (movingDown) {
    contactY = top - ball.r;

    crossed = oldY <= contactY && newY >= contactY;
  } else {
    contactY = bottom + ball.r;

    crossed = oldY >= contactY && newY <= contactY;
  }

  if (crossed) {
    const dy = newY - oldY;

    t = Math.abs(dy) > 1e-9 ? clamp((contactY - oldY) / dy, 0, 1) : 1;
  } else {
    // Fallback for an existing overlap.
    const insideX =
      newX + ball.r >= barrier.x && newX - ball.r <= barrier.x + barrier.w;

    const insideY = newY + ball.r >= top && newY - ball.r <= bottom;

    if (!insideX || !insideY) {
      return false;
    }

    contactY = movingDown ? top - ball.r : bottom + ball.r;
  }

  const hitX = oldX + (newX - oldX) * t;

  // Horizontal overlap at the impact point.
  if (hitX + ball.r < barrier.x || hitX - ball.r > barrier.x + barrier.w) {
    return false;
  }

  // Prevent multiple damage events from
  // one continuous contact.
  if (ball.barrierCooldown > 0) {
    ball.y = contactY;
    return true;
  }

  ball.barrierCooldown = CONFIG.hitCooldown;

  // ==========================================
  // DAMAGE THE BARRIER
  // ==========================================

  barrier.hp--;
  barrier.flash = 0.18;

  e.totalBarrierHits++;

  const destroyed = barrier.hp <= 0;

  e.bump(ball, destroyed);

  if (destroyed) {
    barrier.alive = false;
    e.brokenBarriers++;

    // The ball continues through
    // the barrier after breaking it.
    ball.vx += e.rand(-CONFIG.breakImpulse, CONFIG.breakImpulse);

    e.effects.push({
      x: hitX,
      y: barrier.y,
      color: barrier.color,
      age: 0,
      type: "break",
    });

    if (e.effects.length > CONFIG.maxEffects) {
      e.effects.shift();
    }

    return true;
  }

  // ==========================================
  // BOUNCE
  // ==========================================

  ball.y = contactY;

  const elasticity = CONFIG.barrierBounce;

  const speed = Math.max(CONFIG.minBounceSpeed, Math.abs(ball.vy) * elasticity);

  ball.vy = movingDown ? -speed : speed;

  // Small horizontal variation.
  const offset = (hitX - (barrier.x + barrier.w / 2)) / (barrier.w / 2);

  ball.vx += offset * 35;

  ball.vx = clamp(ball.vx, -310, 310);

  e.effects.push({
    x: hitX,
    y: barrier.y,
    color: barrier.color,
    age: 0,
    type: "hit",
  });

  if (e.effects.length > CONFIG.maxEffects) {
    e.effects.shift();
  }

  return true;
}

// =============================================
// INITIALIZATION
// =============================================

export function create(e) {
  const config = getConfig(e);

  e.platforms = createRamps(config.rampCount);

  e.barriers = createBarriers(config);

  e.brokenBarriers = 0;
  e.totalBarrierHits = 0;
  e.effects = [];

  e.raceFinished = false;

  e.populate((i) => {
    const ball = e.newBall(W / 2 + e.rand(-130, 130), 95 + e.rand(-25, 25), {
      vx: e.rand(-175, 175),
      vy: e.rand(-20, 30),
      r: Math.min(12, e.settings.ballSize),
    });

    ball.barrierCooldown = 0;

    return ball;
  });
}

// =============================================
// GAME UPDATE
// =============================================

export function step(e, dt) {
  // Effects.
  for (const effect of e.effects) {
    effect.age += dt;
  }

  e.effects = e.effects.filter((effect) => effect.age < 0.35);

  // Barrier flashes.
  for (const barrier of e.barriers) {
    barrier.flash = Math.max(0, barrier.flash - dt);
  }

  // ==========================================
  // BALL PHYSICS
  // ==========================================

  for (const ball of e.balls) {
    if (!ball.alive) continue;

    ball.barrierCooldown = Math.max(0, ball.barrierCooldown - dt);

    // Left wall.
    if (ball.x - ball.r < CONFIG.wallPadding) {
      ball.x = CONFIG.wallPadding + ball.r;

      ball.vx = Math.abs(ball.vx);

      e.bump(ball);
    }

    // Right wall.
    if (ball.x + ball.r > W - CONFIG.wallPadding) {
      ball.x = W - CONFIG.wallPadding - ball.r;

      ball.vx = -Math.abs(ball.vx);

      e.bump(ball);
    }

    // ========================================
    // RAMPS
    // ========================================

    for (const ramp of e.platforms) {
      hitLine(
        ball,
        {
          x: ramp.x1,
          y: ramp.y1,
        },
        {
          x: ramp.x2,
          y: ramp.y2,
        },
        e,
        e.settings.elasticity
      );
    }

    // ========================================
    // BREAKABLE BARRIERS
    // ========================================

    for (const barrier of e.barriers) {
      if (!barrier.alive) continue;

      if (collideBarrier(e, ball, barrier)) {
        break;
      }
    }

    // ========================================
    // FINISH LINE
    // ========================================

    if (!e.raceFinished && ball.y >= CONFIG.finishY - ball.r) {
      e.raceFinished = true;

      // First ball to reach the finish wins.
      e.win(ball);
    }

    if (ball.y > H + 50) {
      ball.alive = false;
    }
  }
}

// =============================================
// DRAW GAME
// =============================================

export function draw(e, c) {
  // ==========================================
  // ARENA WALLS
  // ==========================================

  line(c, CONFIG.wallPadding, 75, CONFIG.wallPadding, H - 20, "#344c78", 4);

  line(
    c,
    W - CONFIG.wallPadding,
    75,
    W - CONFIG.wallPadding,
    H - 20,
    "#344c78",
    4
  );

  // ==========================================
  // RAMPS
  // ==========================================

  for (const ramp of e.platforms) {
    c.save();

    c.shadowColor = ramp.color;
    c.shadowBlur = 6 * e.renderScale;

    line(c, ramp.x1, ramp.y1, ramp.x2, ramp.y2, ramp.color, ramp.width);

    c.restore();
  }

  // ==========================================
  // BREAKABLE BARRIERS
  // ==========================================

  for (const barrier of e.barriers) {
    if (!barrier.alive) continue;

    c.save();

    const health = barrier.hp / barrier.maxHp;

    // Dark background.
    c.fillStyle = "#152339";

    c.fillRect(barrier.x, barrier.y - 7, barrier.w, 14);

    // Damage color.
    c.fillStyle = barrier.flash > 0 ? "#ffffff" : barrier.color;

    c.globalAlpha = 0.45 + health * 0.55;

    c.fillRect(barrier.x, barrier.y - 5, barrier.w, 10);

    c.globalAlpha = 1;

    // HP number.
    c.fillStyle = "#ffffff";
    c.font = "bold 17px system-ui";
    c.textAlign = "center";
    c.textBaseline = "middle";

    // Dark backing for readability.
    c.fillStyle = "#142039";

    c.fillRect(barrier.x + barrier.w / 2 - 20, barrier.y - 14, 40, 28);

    c.fillStyle = "#ffffff";

    c.fillText(String(barrier.hp), barrier.x + barrier.w / 2, barrier.y);

    c.restore();
  }

  // ==========================================
  // IMPACT EFFECTS
  // ==========================================

  for (const effect of e.effects) {
    const t = effect.age / 0.35;

    c.save();

    c.globalAlpha = 1 - t;

    c.strokeStyle = effect.color;

    c.lineWidth = effect.type === "break" ? 3 : 2;

    c.beginPath();

    c.arc(
      effect.x,
      effect.y,
      5 + t * (effect.type === "break" ? 33 : 17),
      0,
      Math.PI * 2
    );

    c.stroke();

    c.restore();
  }

  // ==========================================
  // FINISH LINE
  // ==========================================

  const finishY = CONFIG.finishY;

  const tileSize = 22;

  for (let x = 0; x < W; x += tileSize) {
    const index = Math.floor(x / tileSize);

    c.fillStyle = index % 2 === 0 ? "#ffffff" : "#1b2943";

    c.fillRect(x, finishY, tileSize, 9);
  }

  c.fillStyle = "#a5ffb3";
  c.font = "bold 19px system-ui";
  c.textAlign = "center";

  c.fillText("FINISH", W / 2, H - 19);
}

// =============================================
// OVERLAY
// =============================================

export function drawOverlay(e, c) {
  c.save();

  c.textAlign = "center";

  c.font = "bold 15px system-ui";
  c.fillStyle = "#d4e7ff";

  c.fillText("BREAK THE BARRIERS!", W / 2, 103);

  c.font = "12px system-ui";
  c.fillStyle = "#91a9ce";

  c.fillText(
    `${e.brokenBarriers}/${e.barriers.length} BARRIERS BROKEN`,
    W / 2,
    122
  );

  c.restore();
}
