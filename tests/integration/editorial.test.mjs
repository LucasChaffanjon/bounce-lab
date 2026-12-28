import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { catalog,startFactory } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { discoveryService } from "../../scripts/intelligence/discovery.mjs";
import { options } from "../../scripts/intelligence/editorial.mjs";
import { evaluate } from "../../scripts/intelligence/quality.mjs";
import { settings } from "../../scripts/intelligence/search.mjs";
import { clarity, contacts, inspect, scoreV2, weights } from "../../scripts/intelligence/insights.mjs";
import { direct } from "../../scripts/intelligence/director.mjs";

const data=await catalog();
function replay(game,family,seed) {
  const s=options(data,{ game }).strata.find(s=>s.id===family);
  const c={ ...s.config,seed };
  const { config,score,telemetry }=evaluate(data,c,settings({},seed),[]);
  assert.ok(score);
  const insights=inspect(data,config,telemetry);
  return { config,score,telemetry,insights,v2:scoreV2(telemetry,score,insights) };
}
const four=replay("infection","v1-4","lab009a-extreme-v1-4-724");

test("contacts dédoublonnés, séparation, alliés et adversaires",()=>{
  const c=contacts(),a={ id:1,colorId:0 },b={ id:2,colorId:0 };
  c.record(1,a,b,false);
  c.record(2,b,a,true);
  c.record(3,a,b,true);
  b.colorId=1;
  c.record(5,a,b,true);
  assert.deepEqual(c.stats,{ pairs:2,allies:1,rivals:1,deflections:2 });
});

test("rejeu identique et aucune causalité inventée",()=>{
  assert.equal(four.telemetry.tick,7946);
  assert.deepEqual(four.insights,inspect(data,four.config,four.telemetry));
  assert.equal(four.insights.contacts.pairs,8);
  assert.equal(four.insights.verifiedSaves,0);
  assert.throws(()=>inspect(data,four.config,{...four.telemetry,tick:1}),{status:409});
});

test("lisibilité mobile, normalisation et classements V1/V2 séparés",()=>{
  const eight=replay("infection","v2-on","lab009a-advanced-v2-on-182");
  assert.ok(eight.score.total>four.score.total);
  assert.ok(eight.v2.total<four.v2.total);
  assert.ok(eight.insights.clarity.value<four.insights.clarity.value);
  const objective={...four.insights.metrics,infection:false};
  assert.equal(clarity(objective).value,clarity({...objective,visible:15}).value);
  assert.deepEqual(options(data,{game:"infection-mobile"}).strata.map(s=>s.config.physics.count),[3,4,5]);
});

test("pondérations validées et versionnées",()=>{
  const score=w=>scoreV2(four.telemetry,four.score,four.insights,w);
  assert.equal(score().version,2);
  assert.equal(score({...weights,clarity:25,originality:0}).parts.originality,0);
  assert.throws(()=>score({...weights,turns:30}),{status:422});
});

test("sauvetage seulement potentiel, légendes anglaises vérifiables et espacées",()=>{
  const r=replay("infection-mobile","v2-3","mobile009-v2-3-92");
  assert.ok(r.insights.moments.some(e=>e.type==="possibleSave"));
  for (const x of [r,four]) {
    const plan={ config:x.config, selection:{end:x.telemetry.end,profile:"rare"} };
    const result=direct(plan,x.insights,x.v2);
    assert.deepEqual(result.conclusion.tick,x.telemetry.tick);
    assert.ok(result.annotations.length<=4);
    assert.ok(!result.highlights.some(e=>e.type==="possibleSave"));
    for (const [i,a] of result.annotations.entries()) {
      assert.ok(x.insights.moments.some(m=>m.tick===a.tick && m.type===a.type));
      assert.ok(["DOWN TO ONE!","WHAT A COMEBACK!","LEAD CHANGE!"].includes(a.text));
      if (i) assert.ok(a.tick-result.annotations[i-1].tick>=960);
    }
    assert.throws(()=>direct(plan,x.insights,x.v2,"custom"),{status:422});
  }
});

test("objectif collectif sans légende de contamination",()=>{
  const r=replay("triangles","triangles-light","smoke-triangles-triangles-light-0");
  assert.equal(r.telemetry.kind,"objective");
  assert.deepEqual(direct({config:r.config,selection:{end:r.telemetry.end}},r.insights,r.v2).annotations,[]);
});

test("Factory, recalcul sans écraser V1, réservation et état après panne",async t=>{
  const token=randomBytes(32).toString("hex");
  const store=createStore(":memory:");
  const d=discoveryService(data,store);
  const run=await d.wait(d.start({game:"triangles",seed:"smoke-triangles",count:2}).id);
  assert.equal(run.status,"completed");
  const app=await startFactory({token,store,port:0,worker:async()=>{ throw Error("failed"); }});
  t.after(async()=>{ await app.close(); store.close(); });
  async function send(path,body={},status=200,headers={}) {
    const response=await fetch("http://127.0.0.1:"+app.port+path,{method:"POST",
      body:JSON.stringify(body),headers:{authorization:"Bearer "+token,"content-type":"application/json",...headers}});
    const r=await response.json();
    assert.equal(response.status,status,r.error);
    return r;
  }
  await send("/vault/rank",{command:"x"},422);
  const {items}=await send("/vault/rank");
  const id=items[0].id, route="/vault/"+id;
  const before=store.vault.candidate(id);
  const report=await send(route+"/rescore");
  assert.equal(report.score.version,2);
  assert.deepEqual(store.vault.candidate(id).score,before.score);
  await send(route+"/direct",{text:"fake"},422);
  const p=await send(route+"/direct",{theme:"plum"});
  assert.equal(p.selection.presentation.theme,"plum");
  await send("/jobs",p.config,202,{"X-Bounce-Concept-Id":p.conceptId});
  await send(route+"/direct",{},409);
  assert.equal(store.vault.candidate(id).status,"failed");
});

test("workflow manuel et contrôle du résultat",async()=>{
  const text=await readFile("workflows/bounce-lab-editorial-production.json","utf8");
  const w=JSON.parse(text);
  assert.equal(w.active,false);
  assert.doesNotMatch(text,/scheduleTrigger|Bearer |executeCommand/);
  assert.match(text,/fullyDecoded/);
  assert.match(text,/\$runIndex < 959/);
  for (const n of w.nodes) {
    if (n.type.endsWith(".httpRequest")) assert.deepEqual(n.credentials,{httpHeaderAuth:{name:"Bounce Lab Factory"}});
    if (n.type.endsWith(".if")) assert.equal(w.connections[n.name].main.length,2);
    for(const edge of w.connections[n.name]?.main.flat()??[]) assert.ok(w.nodes.some(m=>m.name===edge.node));
  }
});
