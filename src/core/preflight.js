import { outcome } from "./outcome.js";
import { swarmId } from "./swarm-settings.js";

// Compare logical changes at 120 Hz, without drawing or synthesizing audio.
export function simulate(engine, config) {
  const deadline=performance.now()+30000;
  if(engine.seed!==config.seed || JSON.stringify(engine.timeline)!==JSON.stringify(config.physics.schedule?.events))
    throw Error("PREFLIGHT_MISMATCH");
  let hash=2166136261, end=null;
  const swarm = engine.mode.id === swarmId;
  const mix=n=>{ hash=Math.imul(hash ^ n,16777619)>>>0; };
  for(let tick=1;tick<=config.duration*120;tick++){
    if(tick%120===0 && performance.now()>deadline) throw Error("PREFLIGHT_TIMEOUT");
    engine.update(1/120);
    engine.pendingAudioEvents.length=0;
    for(const b of engine.balls){
      if (!Number.isFinite(b.x+b.y+b.vx+b.vy+b.r)) throw Error("PREFLIGHT_INVALID_STATE");
      mix(b.alive ? b.id+1 : 0);
      mix(b.colorId ?? -1);
      mix(b.score ?? 0);
      if (swarm) {
        mix(b.birth?.parent ?? -1);
        mix(Math.round(b.x * 1000));
        mix(Math.round(b.y * 1000));
      }
    }
    mix(engine.impactCount);
    end ??= outcome(engine,tick);
  }
  return {seed:engine.seed,schedule:config.physics.schedule??null,applied:engine.applied,end,signature:hash};
}
