import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { catalog } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { dynamicRevision, options, nextBatch } from "../../scripts/intelligence/editorial.mjs";
import { discoveryService } from "../../scripts/intelligence/discovery.mjs";
import { effectMotion } from "../../scripts/intelligence/effect-motion.mjs";
import { observe } from "../../src/core/telemetry.js";
import { winnerText } from "../../src/core/outcome.js";
import { drawEffect, indicator } from "../../src/core/dynamic.js";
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
const historical = validate({ ...config, seed: "events-v2-4-d1-87", physics: { ...config.physics,
  schedule: { version: 1, events: [
    { id:"speed", type:"speed", start:2640, end:3480, from:0.3, to:0.5, transition:"step" },
    { id:"elasticity", type:"elasticity", start:5640, end:6240, from:1, to:0.98, transition:"step" },
  ] } } });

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
    const c=structuredClone(historical);
    change(c.physics.schedule);
    assert.throws(()=>validate(c));
  }
  assert.throws(()=>validate({...config,game:"triangles"}));
  assert.throws(()=>options(data,{...input,game:"laser"}));
});
test("répartition dynamique persistable et recherche ciblée sans effet sur classic", () => {
  const policy = options(data, { ...input, count: 100, batchSize: 8 });
  let left = policy.count;
  while (left) {
    const b = nextBatch(policy, left);
    policy.strata.find(s => s.id === b.family).n += b.size;
    left -= b.size;
  }
  const totals = Object.fromEntries(Object.entries(Object.groupBy(policy.strata, s => s.effect))
    .map(([effect, group]) => [effect, group.reduce((n, s) => n+s.n, 0)]));
  assert.deepEqual(totals, { gravity: 70, speed: 20, elasticity: 10 });
  assert.ok(policy.strata.every(s => s.n > 0));
  assert.deepEqual(nextBatch(JSON.parse(JSON.stringify(o)), 100), nextBatch(o, 100));
  const gravity = options(data, { ...input, effect: "gravity", preset: "quick" });
  assert.deepEqual(gravity.effectBudgets, { gravity: 25 });
  assert.deepEqual([...new Set(gravity.strata.map(s => {
    const [e] = s.config.physics.schedule.events;
    assert.equal(e.type, "gravity");
    return (e.end-e.start)/120;
  }))], [6, 9, 12]);
  assert.throws(() => options(data, { ...input, profile: "classic", effect: "gravity" }), { status: 422 });
  assert.ok(options(data, { ...input, profile: "classic" }).strata.every(s => !s.config.physics.schedule));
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
  const e=data.simulation(historical);
  for(let i=1;i<=6240;i++){
    e.update(1/120);
    if(i===2640) assert.deepEqual(indicator(e.effect),{label:"SPEED BOOST",level:0.5/3,seconds:7});
    if(i===5640) assert.equal(indicator(e.effect).label,"SOFTER BOUNCE");
    if(i===3480 || i===6240) assert.equal(e.effect,null);
  }
  assert.deepEqual(e.applied.map(x=>x.value),[0.5,0.3,0.98,1]);
  assert.equal(e.settings.speed,0.3);
  assert.equal(observe(data.simulation(historical),87).tick,9297);
});
test("bandeau de gravité en anglais, compte à rebours et preuve par rejeu apparié", () => {
  const e = data.simulation(config);
  const labels = [];
  const noop = () => {};
  const ctx = { save: noop, restore: noop, fillRect: noop, fillText: text => labels.push(text) };
  for (let tick = 1; tick <= 2400; tick++) {
    e.update(1/120);
    if ([1679,1680,1800,2399,2400].includes(tick)) drawEffect(e, ctx);
  }
  assert.deepEqual(labels, ["STRONGER GRAVITY   /   6s LEFT", "STRONGER GRAVITY   /   5s LEFT",
    "STRONGER GRAVITY   /   1s LEFT"]);
  assert.equal(e.settings.gravity, 10);
  const original = digest(config);
  const motion = effectMotion(data, config, 9427);
  assert.equal(motion[0].type, "gravity");
  assert.deepEqual(motion[0].samples.map(s => s.tick), [1800,1920,2040]);
  assert.ok(motion[0].samples.some(s => s.meanPixels > 0));
  assert.deepEqual(effectMotion(data, config, 9427), motion);
  assert.equal(digest(config), original);
});
test("Vault, intégrité des valeurs et contrôle du rendu",t=>{
  const store=createStore(":memory:");
  t.after(()=>store.close());
  const v=store.vault;
  const best=evaluate(data,config,settings({},config.seed),[]);
  const run={id:"dyn",options:o,batch:{family:"v2-4-d0"},engine:data.engineVersion,revision:dynamicRevision,completed:1};
  v.start(run);
  v.checkpoint(run,[{...best,index:39}]);
  const row=v.candidate(v.list(new URLSearchParams({status:"excluded"}))[0].id);
  assert.equal(row.configSha256,digest(best.config));
  assert.deepEqual(row.telemetry.applied,best.telemetry.applied);
  const {end,applied}=row.telemetry;
  v.finish(run);
  const discovery = discoveryService(data, store, undefined, () => undefined);
  const { items } = discovery.rank({ run: run.id });
  assert.equal(items[0].id, row.id);
  assert.ok(items[0].effectBonus > 0);
  const plan = discovery.select(row.id, {});
  assert.equal(plan.selection.revision, dynamicRevision);
  assert.deepEqual(plan.config, best.config);
  assert.deepEqual(plan.selection.end, end);
  assert.deepEqual(plan.selection.applied, applied);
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
