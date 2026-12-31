import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { catalog } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { options } from "../../scripts/intelligence/editorial.mjs";
import { observe } from "../../src/core/telemetry.js";
import { winnerText } from "../../src/core/outcome.js";
import { indicator } from "../../src/core/dynamic.js";
import { verifyOutcome } from "../../scripts/production.mjs";
import { evaluate } from "../../scripts/intelligence/quality.mjs";
import { settings } from "../../scripts/intelligence/search.mjs";
import preferences from "../../examples/editorial-preferences.json" with {type:"json"};

const data=await catalog();
const input={game:"infection-mobile",profile:"dynamic",seed:"events"};
const o=options(data,input);
const base=o.strata.find(s=>s.id==="v2-4-d0").config;
const config={...base,seed:"events-v2-4-d0-39"};
const validate=c=>data.validate(JSON.stringify(c),true);
const digest=c=>createHash("sha256").update(JSON.stringify(c)).digest("hex");

test("référence qualitative et priorités",()=>{
  const ref=preferences.references[0];
  assert.equal(ref.videoId,"53eee369-9c93-4f05-9f1e-0cde87d4fa9b");
  assert.equal(validate(ref.creativePlan.config).physics.speed,0.4);
  assert.equal(ref.presentation,null);
  assert.ok(preferences.priorities.infection>preferences.priorities.triangles);
});
test("calendriers fermés, bornés et ordonnés",()=>{
  for(const s of o.strata) validate(s.config);
  for(const bad of [{to:1001},{to:21},{start:0},{from:40},{type:"velocity"},{transition:"random"},{id:"../a"},{extra:1}]) {
    const c=structuredClone(config);
    Object.assign(c.physics.schedule.events[0],bad);
    assert.throws(()=>validate(c));
  }
  for(const change of [s=>s.version++,s=>s.events.reverse(),s=>s.events[1].id=s.events[0].id,
    s=>s.events[1].start=s.events[0].end,s=>s.events.length=0]){
    const c=structuredClone(o.strata[1].config);
    change(c.physics.schedule);
    assert.throws(()=>validate(c));
  }
  assert.throws(()=>validate({...config,game:"triangles"}));
  assert.throws(()=>options(data,{...input,game:"laser"}));
});
test("rejeu, résultat et calendrier inclus dans l’identité",()=>{
  const c=validate(config),engine=data.simulation(c);
  const a=observe(engine,87);
  assert.equal(a.tick,9427);
  assert.deepEqual(a.applied.map(x=>[x.tick,x.value]),[[1680,10+70/120],[1799,80],[2400,10]]);
  engine.reset();
  assert.deepEqual(observe(engine,87),a);
  const classic=structuredClone(c);
  delete classic.physics.schedule;
  assert.notEqual(digest(c),digest(classic));
  const b=observe(data.simulation(classic),87);
  assert.equal(b.tick,3571);
  assert.ok(!("applied" in b));
});
test("vitesse, restitution, HUD et retour à la base",()=>{
  const c=o.strata.find(s=>s.id==="v2-4-d1").config;
  const e=data.simulation(c);
  for(let i=1;i<=6240;i++){
    e.update(1/120);
    if(i===2640) assert.deepEqual(indicator(e.effect),{label:"SPEED BOOST",level:0.5/3,seconds:7});
    if(i===5640) assert.equal(indicator(e.effect).label,"SOFTER BOUNCE");
    if(i===3480 || i===6240) assert.equal(e.effect,null);
  }
  assert.deepEqual(e.applied.map(x=>x.value),[0.5,0.3,0.98,1]);
  assert.equal(e.settings.speed,0.3);
});
test("Vault, intégrité des valeurs et contrôle du rendu",t=>{
  const store=createStore(":memory:");
  t.after(()=>store.close());
  const v=store.vault;
  const best=evaluate(data,config,settings({},config.seed),[]);
  const run={id:"dyn",options:o,batch:{family:"v2-4-d0"},engine:data.engineVersion,revision:"009a-1"};
  v.start(run);
  v.checkpoint(run,[{...best,index:39}]);
  const row=v.candidate(v.list(new URLSearchParams({status:"excluded"}))[0].id);
  assert.equal(row.configSha256,digest(best.config));
  assert.deepEqual(row.telemetry.applied,best.telemetry.applied);
  const {end,applied}=row.telemetry;
  const manifest={config:best.config,locale:"en",outcome:end,applied,resultFrames:best.config.duration*30-Math.ceil(end.tick/4)};
  verifyOutcome(manifest,{end,applied,celebration:3});
  assert.throws(()=>verifyOutcome({...manifest,applied:[]},{end,applied,celebration:3}));
});
test("conclusions anglaises et aucun numéro de participant dans la vidéo",()=>{
  assert.equal(winnerText({label:"VIOLET WINS!"}),"PURPLE WINS!");
  assert.equal(winnerText({label:"BALL 4 WINS!",color:"#a0ff91"}),"GREEN WINS!");
  const e=data.simulation(config);
  const messages=[];
  const noop=()=>{};
  const ctx=new Proxy({canvas:{width:540},fillText:text=>messages.push(String(text)),
    createRadialGradient:()=>({addColorStop:noop}),createLinearGradient:()=>({addColorStop:noop})},
    {get:(target,k)=>target[k]??noop});
  e.ctx=ctx;
  e.renderLocale="en";
  delete e.render;
  e.render();
  assert.ok(messages.some(x=>x.includes("COLOR")));
  assert.ok(!messages.some(x=>/^\d+$/.test(x)));
});
