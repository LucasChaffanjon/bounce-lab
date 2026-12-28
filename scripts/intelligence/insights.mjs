import { observe, HZ } from "../../src/core/telemetry.js";
import { isDeepStrictEqual } from "node:util";
import { httpError } from "../jobs.mjs";

const unit = x => Math.max(0, Math.min(1, x));
const round = x => Math.round(x * 10) / 10;
export const weights = Object.freeze({ clarity:20, suspense:20, turns:20, finale:15, opening:10, rhythm:10, originality:5 });

export function contacts() {
  const previous = new Map();
  const stats = { pairs:0, allies:0, rivals:0, deflections:0 };
  return { stats, record(tick,a,b,impulse) {
    const key = [a.id,b.id].sort().join("/");
    const last = previous.get(key);
    const fresh = !last || tick > last.tick + 1;
    const deflected = !fresh && last.impulse;
    previous.set(key,{ tick, impulse:impulse || deflected });
    if (fresh) {
      stats.pairs++;
      if (a.colorId != null) stats[a.colorId === b.colorId ? "allies" : "rivals"]++;
    }
    if (impulse && !deflected) stats.deflections++;
    return impulse && !deflected;
  } };
}

// Estimate contrast against the dark arena, not the contrast of a decoded frame.
function contrast(color) {
  const h = /^hsl\(([\d.]+)\s+100%\s+([\d.]+)%/.exec(color);
  let rgb;
  if (h) {
    const l = +h[2]/100;
    rgb = [0,8,4].map(n => {
      const k = (n + +h[1]/30) % 12;
      return l - Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1));
    });
  } else if (/^#[0-9a-f]{6}$/i.test(color)) rgb = color.slice(1).match(/../g).map(v => parseInt(v,16)/255);
  else return 0.5;
  return unit(rgb.reduce((y,c,i) => y + [0.2126,0.7152,0.0722][i]*c**2.2,0)/0.28);
}

export function clarity(m) {
  const tracking = m.infection || m.survival;
  const crowd = tracking ? unit((m.visible - (m.infection ? 4 : 7))/6) : 0;
  const factors = {
    participants: 1-crowd, colors: 1-unit((m.colors-4)/6),
    size: unit(m.radius/10), contrast:m.contrast, spacing:1-m.crowded,
    pace: 1-unit(m.changesPerSecond/2), simultaneous:1-unit(m.overlap),
    rules: m.multicolor ? 1-unit(Math.max(0,m.visible-5)/4 + m.segments/15) : 1,
  };
  const keys = [ "size","contrast","spacing","simultaneous" ];
  if (tracking) keys.push("participants","participants");
  if (m.infection) keys.push("colors","pace","rules","rules");
  return { factors, value:round(100*keys.reduce((a,k)=>a+factors[k],0)/keys.length) };
}

export function inspect(data, config, expected) {
  const e = data.simulation(config);
  const infection = expected.kind === "infection";
  const c = contacts(), moments = [], danger = new Map(), potential = new Map();
  let tick=1, actions=0, busy=0, interactions=0, samples=0, lastLeader, candidate, since;
  const m = { infection, survival:expected.kind==="survival", multicolor:config.game==="color-infection-v2",
    visible:0, colors:0, radius:0, contrast:0, crowded:0, segments:0 };
  const add = (type,color) => moments.push({ type,tick, ...(color != null && { color }) });
  e.onPairContact = (a,b,impulse) => {
    const now = Math.round(e.elapsed * HZ);
    if (!c.record(now,a,b,impulse)) return;
    actions++;
    if (!infection) return;
    for (const ball of [a,b]) {
      const id = ball.colorId;
      if (danger.has(id) && e.balls.filter(x=>x.colorId===id).length===1) potential.set(id,now);
    }
  };
  let first = false;
  const t = observe(e,87,ev => {
    if (ev.type === "infection" || (!infection && ["progress","checkpoint"].includes(ev.type))) {
      actions++;
      if (!first) { moments.push({type:"first",tick:ev.tick}); first=true; }
    }
  }, (step,engine) => {
    if (actions) { interactions++; if (actions>1) busy++; }
    actions=0;
    tick=step;
    const balls=engine.balls.filter(b=>b.alive);
    if (infection) {
      const counts=Array(balls.length).fill(0);
      for (const b of balls) counts[b.colorId]++;
      const top=Math.max(...counts);
      const lead=top>balls.length/2 ? counts.indexOf(top) : null;
      if (candidate!==lead) { candidate=lead; since=tick; }
      if (lead!=null && lastLeader!==lead && tick-since>=60 && top<balls.length) {
        add(lastLeader==null ? "firstMajority" : "majority",lead);
        lastLeader=lead;
      }
      for (const [id,n] of counts.entries()) {
        if (!n) { danger.delete(id); potential.delete(id); continue; }
        if (n===1 && top===balls.length-1 && !danger.has(id)) { danger.set(id,tick); add("danger",id); }
        if (n>balls.length/2 && danger.has(id)) {
          if (tick-danger.get(id)>=60) {
            add("comeback",id);
            if (tick-potential.get(id)<=3*HZ) add("possibleSave",id);
          }
          danger.delete(id);
          potential.delete(id);
        }
      }
    }
    if (tick % 30===0 && balls.length) {
      samples++;
      const visible=balls.filter(b=>b.x+b.r>=0 && b.x-b.r<=540 && b.y+b.r>=0 && b.y-b.r<=960);
      m.visible+=visible.length;
      m.colors+=new Set(visible.map(b=>b.color)).size;
      for (const b of visible) {
        m.radius+=b.r/visible.length;
        m.contrast+=contrast(b.color)/visible.length;
        m.segments+=b.trailSegments?.length ?? 0;
        m.crowded+=Number(visible.some(o=>o!==b && Math.hypot(o.x-b.x,o.y-b.y)<2*(b.r+o.r)))/visible.length;
      }
    }
  });
  if (!isDeepStrictEqual(t,expected)) throw httpError(409,"Rejeu éditorial divergent");
  for (const key of ["visible","colors","radius","contrast","segments","crowded"]) m[key]/=samples;
  m.changesPerSecond=t.infections*HZ/t.tick;
  m.overlap=busy/Math.max(1,interactions);
  return { metrics:m, clarity:clarity(m), contacts:c.stats, changes:t.changes, infections:t.infections,
    moments, verifiedSaves:0 };
}

export function scoreV2(t, old, insights, w=weights) {
  const keys=Object.keys(weights);
  if (!w || Object.keys(w).length!==keys.length || keys.some(k=>!Number.isInteger(w[k]) || w[k]<0) ||
      keys.reduce((n,k)=>n+w[k],0)!==100) throw httpError(422,"Pondérations invalides");
  const count=type=>insights.moments.filter(e=>e.type===type).length;
  const turns=t.duel ? 0.45*unit(count("majority")/3)+0.35*unit(count("comeback"))+0.2*unit(t.duel.lateTurns)
    : t.kind==="survival" ? unit(t.bins.filter(b=>b.active===2).length/12)
    : t.bins.slice(-12).some(b=>b.changes) ? unit(t.bins.filter(b=>b.changes).length/10) : 0;
  const values={ clarity:insights.clarity.value/100, suspense:old.suspense/20, turns,
    finale:old.finale/15, opening:old.opening/15, rhythm:old.regularity/20, originality:old.originality/10 };
  const parts=Object.fromEntries(keys.map(k=>[k,round(values[k]*w[k])]));
  return { version:2, weights:w, parts, total:round(Object.values(parts).reduce((a,b)=>a+b,0)) };
}
