export const bounds = { gravity:[0,1000,10], speed:[0.2,3,0.1], elasticity:[0.2,1,0.01] };
export const compatible = game => ["color-infection","color-infection-v2"].includes(game);

export function validateSchedule(c) {
  const s=c.physics.schedule;
  const fail=()=>{ throw Error("Calendrier physique invalide"); };
  if (!compatible(c.game) || s?.version!==1 || Object.keys(s).length!==2 ||
      !Array.isArray(s.events) || !s.events.length || s.events.length>3) fail();
  let next=1;
  const ids=new Set();
  for (const e of s.events) {
    if (!e || Object.keys(e).sort().join()!=="end,from,id,start,to,transition,type" ||
      typeof e.id!=="string" || !/^[a-z0-9-]{1,32}$/.test(e.id) || ids.has(e.id) ||
      typeof e.type!=="string" || !Object.hasOwn(bounds,e.type) || e.from!==c.physics[e.type] ||
      !Number.isInteger(e.start) || !Number.isInteger(e.end) || e.start<next ||
      e.end-e.start<240 || e.end-e.start>1440 || e.end>Math.min(7200,c.duration*120) ||
      !["step","linear"].includes(e.transition)) fail();
    const [min,max,step]=bounds[e.type];
    if (!Number.isFinite(e.to) || e.to<min || e.to>max || e.to===e.from ||
        Math.abs(e.to/step-Math.round(e.to/step))>1e-8 || e.type==="speed" && e.to<e.from) fail();
    ids.add(e.id);
    next=e.end+600;
  }
}

export function physicalStep(engine) {
  const tick=++engine.physicsTick;
  const e=engine.timeline.find(x=>tick>=x.start && tick<=x.end);
  if (!e) return;
  const active=tick<e.end;
  const progress=e.transition==="step" ? 1 : Math.min(1,(tick-e.start+1)/120);
  const value=!active ? e.from : progress===1 ? e.to : e.from+(e.to-e.from)*progress;
  engine.settings[e.type]=value;
  engine.effect=active ? {event:e,value,tick} : null;
  if (tick===e.start || tick===e.end || (e.transition==="linear" && tick===e.start+119)) {
    engine.applied.push({id:e.id,type:e.type,tick,value});
  }
}

export function indicator(effect) {
  const {event:e,value,tick}=effect;
  const label=e.type==="gravity" ? (value===0 ? "GRAVITY OFF" : e.from===0 ? "GRAVITY ON" :
    value>e.from ? "STRONGER GRAVITY" : "LOW GRAVITY") :
    e.type==="speed" ? "SPEED BOOST" : value>e.from ? "HIGHER BOUNCE" : "SOFTER BOUNCE";
  return {label,level:value/bounds[e.type][1],seconds:Math.ceil((e.end-tick)/120)};
}

export function drawEffect(engine,c) {
  if (!engine.effect || engine.videoOutcome) return;
  const {label,level,seconds}=indicator(engine.effect);
  c.save();
  c.fillStyle="#fff"; c.textAlign="center"; c.font="bold 23px Arial";
  c.fillText(label+"   /   "+seconds+"s LEFT",254,763);
  c.fillStyle="#445069"; c.fillRect(112,777,284,7);
  c.fillStyle="#72f5da"; c.fillRect(112,777,284*level,7);
  c.restore();
}
