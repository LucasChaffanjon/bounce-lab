import {produce} from "../scripts/production.mjs";
import {options} from "../scripts/intelligence/editorial.mjs";
import {catalog} from "../scripts/factory-api.mjs";
import {evaluate} from "../scripts/intelligence/quality.mjs";
import {settings} from "../scripts/intelligence/search.mjs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const data=await catalog();
for (const [game,profile,family,seed] of [
  ["infection-fast","classic","fast-3","pace-fast-3-1691"],
  ["infection-mobile","suspense","v2-4","mobile-v2-4-117"],
  ["infection-mobile","dynamic","v2-4-d0","events-v2-4-d0-39"]]){
  const base=options(data,{game,profile}).strata.find(s=>s.id===family).config;
  const r=evaluate(data,{...base,seed},settings({},seed),[]);
  assert.ok(!r.reason);
  const {end,applied}=r.telemetry;
  const output="renders/mission-010a/"+randomUUID()+".mp4";
  const m=await produce({text:JSON.stringify(r.config),selection:{end,applied,celebration:3},
    output,cpu:true,signal:AbortSignal.timeout(900000)});
  assert.ok(m.outcomeVerified && m.mp4.fullyDecoded);
  console.log(seed,output,m.preflight.ms,m.totalMs,m.outcome.tick);
}
