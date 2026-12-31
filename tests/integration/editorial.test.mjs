import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { runInNewContext } from "node:vm";
import { catalog,startFactory } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { createProvider } from "../../scripts/creative/provider.mjs";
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
  assert.deepEqual(await send("/creative/direction", {game:"triangles"}), {
    provider:"mock", filters:{game:"triangles"}, presentation:{},
  });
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
  assert.doesNotMatch(text,/\$runIndex/);
  assert.match(text,/\$json.polls < 960/);
  for (const n of w.nodes) {
    if (n.type.endsWith(".httpRequest")) assert.deepEqual(n.credentials,{httpHeaderAuth:{name:"Bounce Lab Factory"}});
    if (n.type.endsWith(".if")) assert.equal(w.connections[n.name].main.length,2);
    for(const edge of w.connections[n.name]?.main.flat()??[]) assert.ok(w.nodes.some(m=>m.name===edge.node));
  }
});

test("les expressions n8n appliquent la décision Luna simulée à un candidat dynamique rejoué", async t => {
  const store = createStore(":memory:");
  const token = randomBytes(32).toString("hex");
  function add(game, profile, family, prefix, index) {
    const o = options(data, { game, profile, seed: prefix });
    const seed = prefix + "-" + family + "-" + index;
    const config = { ...o.strata.find(s => s.id === family).config, seed };
    const best = evaluate(data, config, settings({}, seed), []);
    assert.ok(!best.reason, best.reason);
    const run = { id: prefix, options: o, batch: { family }, engine: data.engineVersion,
      revision: "009a-1", completed: 1 };
    store.vault.start(run);
    store.vault.checkpoint(run, [{ ...best, index }]);
    store.vault.finish(run);
    assert.equal(run.eligible, 1);
    return best;
  }
  add("triangles", "classic", "triangles-light", "smoke-triangles", 0);
  const dynamic = add("infection-mobile", "dynamic", "v2-4-d0", "events", 39);
  let attempts = 0;
  let response = "ok";
  const provider = createProvider({ BOUNCE_AI_PROVIDER: "openai", OPENAI_API_KEY: "synthetic" }, async (_, request) => {
    attempts++;
    const payload = JSON.parse(request.body);
    assert.equal(payload.model, "gpt-6-luna");
    assert.equal(payload.text.format.strict, true);
    assert.equal(payload.text.format.schema.additionalProperties, false);
    const { options, priorities } = JSON.parse(payload.input);
    assert.ok(priorities.infection > priorities.triangles);
    assert.deepEqual(options.map(o => o.profile).sort(), ["classic", "dynamic"]);
    assert.ok(!payload.input.includes(dynamic.config.seed));
    const option = options.find(o => o.profile === "dynamic");
    assert.deepEqual(option.effects, ["gravity"]);
    if (response === "error") return Response.json({ error: { message: "simulated" } }, { status: 500 });
    const value = { option: response === "invalid" ? "outside-menu" : option.id, concept: "pressure", theme: "plum" };
    return Response.json({ object: "response", status: "completed", usage: { input_tokens: 500, output_tokens: 100 },
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }] });
  });
  const service = await startFactory({ token, port: 0, store, provider, worker: assert.fail });
  t.after(async () => { await service.close(); store.close(); });
  async function send(path, body, expected = 200) {
    const res = await fetch("http://127.0.0.1:" + service.port + path, {
      method: body === undefined ? "GET" : "POST", body,
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    });
    const result = await res.json();
    assert.equal(res.status, expected, result.error);
    return result;
  }
  const flow = JSON.parse(await readFile("workflows/bounce-lab-editorial-production.json", "utf8"));
  const node = name => flow.nodes.find(n => n.name === name).parameters;
  const route = name => new URL(node(name).url).pathname;
  const expression = (value, context) => runInNewContext(value.slice(3, -2).trim(), context);
  const proposalNode = "Proposition créative";
  assert.equal((await send("/status")).quota.usage, null);
  await send(route(proposalNode), node(proposalNode).jsonBody, 503);
  assert.equal(attempts, 0);
  store.initialize();
  response = "error";
  await send(route(proposalNode), node(proposalNode).jsonBody, 502);
  assert.equal(attempts, 1);
  response = "invalid";
  await send(route(proposalNode), node(proposalNode).jsonBody, 422);
  response = "ok";
  const proposal = await send(route(proposalNode), node(proposalNode).jsonBody);
  assert.equal(attempts, 3);
  assert.equal(store.checkedUsage().calls, 3);
  assert.equal(store.vault.available(), 2);
  const ranked = await send(route("Classement V2"), expression(node("Classement V2").jsonBody, { $json: proposal }));
  assert.equal(ranked.items.length, 1);
  assert.equal(ranked.items[0].seed, dynamic.config.seed);
  assert.equal(ranked.items[0].score.version, 2);
  const directionRoute = node("Direction").url.split(":8787")[1].replace(/{{(.+?)}}/, (_, code) =>
    runInNewContext(code.trim(), { $json: { candidates: ranked.items } }));
  const result = await send(directionRoute, expression(node("Direction").jsonBody, {
    $: name => ({ first: () => { assert.equal(name, proposalNode); return { json: proposal }; } }),
  }));
  assert.equal(result.tiktok.title, "Under Pressure · Color Infection II");
  assert.equal(result.selection.presentation.theme, "plum");
  assert.equal(result.selection.profile, "dynamic");
  assert.deepEqual(result.config, dynamic.config);
  assert.deepEqual(result.selection.applied, dynamic.telemetry.applied);
  assert.deepEqual(result.selection.end, dynamic.telemetry.end);
  assert.equal(expression(node("Créer le travail").jsonBody, { $json: result }), JSON.stringify(result.config));
});

test("repli du workflow sur le deuxième candidat et mémoire du précontrôle", async t => {
  const dir = await mkdtemp(join(tmpdir(), "bounce-preflight-"));
  const file = join(dir, "factory.sqlite");
  const store = createStore(file);
  const token = randomBytes(32).toString("hex");
  const environment = "fixture/node-26/edge-159";
  const { vault } = store;
  let service;
  t.after(async () => {
    await service?.close();
    store.close();
    await unlink(file);
    await rmdir(dir);
  });
  for (const [game, family, seed, index] of [
    ["infection", "v1-4", "lab009a-extreme-v1-4-724", 724],
    ["triangles", "triangles-light", "smoke-triangles-triangles-light-0", 0],
  ]) {
    const o = options(data, { game, profile: "classic", seed: game });
    const best = replay(game, family, seed);
    const run = { id: game, options: o, batch: { family }, engine: data.engineVersion,
      revision: "009a-1", completed: 1 };
    vault.start(run);
    vault.checkpoint(run, [{ ...best, index }]);
    vault.finish(run);
    assert.equal(run.eligible, 1);
  }
  const ready = vault.list(new URLSearchParams());
  const known = vault.candidate(ready[0].id);
  vault.rememberPreflight({ config: known.config, selection: known.telemetry }, data.engineVersion,
    "fixture", { environment: "scope-check", browser: "158.0.0.0" });
  assert.deepEqual(vault.list(new URLSearchParams(), true, data.engineVersion, "scope-check").map(r => r.id),
    [ready[1].id]);
  assert.equal(vault.families(data.engineVersion, "scope-check").length, 1);
  assert.equal(vault.families(data.engineVersion, environment).length, 2);
  const attempts = [];
  service = await startFactory({ token, port: 0, store, environment: () => environment,
    worker: async ({ text, selection }) => {
      attempts.push(JSON.parse(text));
      if (attempts.length === 1) {
        throw Object.assign(Error("PREFLIGHT_MISMATCH"), { mismatch: { environment, browser: "159.0.0.0" } });
      }
      return { mp4: { fullyDecoded: true, sha256: "a".repeat(64), format: { size: 1024 } },
        outcome: selection.end, outcomeVerified: true, resultFrames: 90 };
    },
  });
  const flow = JSON.parse(await readFile("workflows/bounce-lab-editorial-production.json", "utf8"));
  const node = name => flow.nodes.find(n => n.name === name).parameters;
  const condition = name => node(name).conditions.conditions[0].leftValue;
  const evaluateExpression = (value, context) => runInNewContext(value.slice(3, -2).trim(), context);
  const runCode = (name, context) => runInNewContext("(() => {\n" + node(name).jsCode + "\n})()", context).json;
  function pathFor(name, context) {
    const url = node(name).url.replace(/^=/, "").replace(/{{(.+?)}}/g,
      (_, code) => runInNewContext(code.trim(), context));
    return new URL(url).pathname;
  }
  async function send(path, body, expected = 200, conceptId) {
    const res = await fetch("http://127.0.0.1:" + service.port + path, {
      method: body === undefined ? "GET" : "POST", body,
      headers: { authorization: "Bearer " + token, "content-type": "application/json",
        ...(conceptId && { "X-Bounce-Concept-Id": conceptId }) },
    });
    const result = await res.json();
    assert.equal(res.status, expected, result.error);
    return result;
  }
  const proposal = await send(pathFor("Proposition créative"), "{}");
  assert.equal(proposal.provider, "mock");
  const ranked = await send(pathFor("Classement V2"), JSON.stringify(proposal.filters));
  assert.equal(ranked.items.length, 2);
  const plans = [];
  let state = runCode("Initialiser le parcours", { $json: ranked });
  for (let index = 0; index < ranked.items.length; index++) {
    const candidateState = state;
    const context = { $json: state, $: name => {
      if (name === "Proposition créative") return { first: () => ({ json: proposal }) };
      return { item: { json: candidateState } };
    } };
    assert.equal(evaluateExpression(condition("Candidat disponible"), context), true);
    const plan = await send(pathFor("Direction", context), evaluateExpression(node("Direction").jsonBody, context));
    plans.push(plan);
    context.$json = plan;
    assert.equal(evaluateExpression(condition("Plan vérifié"), context), true);
    const job = await send(pathFor("Créer le travail"),
      evaluateExpression(node("Créer le travail").jsonBody, context), 202, plan.conceptId);
    context.$json = runCode("Travail soumis", { $json: job,
      $: name => ({ item: { json: name === "Plan vérifié" ? plan : candidateState } }) });
    for (let poll = 0; poll < 20; poll++) {
      const previous = context.$json;
      const jobStatus = await send(pathFor("État", context));
      context.$json = runCode("Conserver le suivi", { $json: jobStatus, $: () => ({ item: { json: previous } }) });
      if (!evaluateExpression(condition("Continuer"), context)) break;
    }
    state = context.$json;
    assert.equal(state.conceptId, plan.conceptId);
    assert.equal(state.attempts, index + 1);
    assert.equal(evaluateExpression(condition("MP4 validé"), context), index === 1);
    assert.equal(evaluateExpression(condition("Divergence précontrôle"), context), index === 0);
    assert.equal(evaluateExpression(condition("Divergence précontrôle"), {
      ...context, $json: { ...state, error: "RENDER_OUTCOME_MISMATCH" },
    }), false);
  }
  assert.deepEqual(attempts.map(c => c.seed), ranked.items.map(item => item.seed));
  assert.equal(evaluateExpression(condition("Candidat disponible"), {
    $json: state,
  }), false);
  assert.equal(evaluateExpression(condition("Candidat disponible"), {
    $json: { attempts: 5, candidates: [ranked.items[0]] },
  }), false);
  assert.equal(flow.connections["Divergence précontrôle"].main[0][0].node, "Candidat disponible");
  assert.equal(flow.connections["Divergence précontrôle"].main[1][0].node, "Interrompre");
  assert.equal(flow.connections["Candidat disponible"].main[1][0].node, "Aucun candidat compatible");
  const reopened = createStore(file);
  try {
    const [failed, success] = plans;
    const cached = (plan, config = plan.config, engine = data.engineVersion, runtime = environment) =>
      reopened.vault.preflightFailed(config, plan.selection, engine, runtime);
    assert.ok(cached(failed));
    assert.ok(!cached(failed, failed.config, data.engineVersion, "updated-browser"));
    assert.ok(!cached(failed, failed.config, "updated-engine"));
    assert.ok(!cached(failed, { ...failed.config, duration: failed.config.duration - 1 }));
    assert.ok(!cached({ ...failed, selection: { ...failed.selection, end: null } }));
    assert.ok(!cached(success));
    assert.equal(reopened.vault.candidate(failed.selection.vaultId).status, "failed");
  } finally { reopened.close(); }
});
