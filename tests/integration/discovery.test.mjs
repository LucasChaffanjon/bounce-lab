import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { catalog, startFactory } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { discoveryService } from "../../scripts/intelligence/discovery.mjs";
import { chooseProfile, merit, mix, nextBatch, options, rarity } from "../../scripts/intelligence/editorial.mjs";
import { score, tension } from "../../scripts/intelligence/quality.mjs";
import { duelMetrics } from "../../src/core/telemetry.js";
import { family } from "../../src/core/outcome.js";

const data = await catalog();
const cases = { seed: "lab009a-deep", game: "color-infection-v2", count: 40, batchSize: 8 };

test("limites strictes et presets, aucun jeu sans fin ni paramètre arbitraire", () => {
  for (const [preset, count] of Object.entries({ quick:25, standard:100, deep:500, advanced:2000, extreme:5000, overnight:20000 })) {
    assert.equal(options(data, { preset }).count, count);
    assert.throws(() => options(data, { preset, count: count+1 }), { status: 422 });
  }
  for (const bad of [null, [], { seed: "../x" }, { game: "plinko" }, { preset: "constructor" }, { workers: 3 },
    { timeoutMs: 0 }, { batchSize: 129 }, { timeoutMs: 43200001 }, { profile: [] }, { count: 1 },
    { weights: { ...mix, classic: 41 } }, { output: "file" }, { maxIdle: 99 }]) {
    assert.throws(() => options(data, bad), { status: 422 });
  }
});

test("familles réelles des 13 jeux à conclusion, quatre strates Color Infection et plancher garanti", () => {
  const games = data.games.filter(g => family(g.id) !== "open");
  assert.equal(games.length, 13);
  for (const { id } of games) {
    for (const s of options(data, { game: id }).strata) {
      assert.equal(s.config.game, id);
      assert.equal(data.simulation(s.config).balls.length, s.config.physics.count);
    }
  }
  for (const profile of Object.keys(mix)) {
    const o = options(data, { profile, game: "infection", preset: "advanced" });
    assert.deepEqual(o.strata.map(s => [s.config.physics.count, s.config.physics.collisions]),
      [[4,true],[8,true],[8,true],[8,false]]);
    let left = o.count;
    while (left) {
      const b = nextBatch(o, left);
      const s = o.strata.find(a => a.id === b.family);
      assert.ok(b.size > 0 && b.size <= 64);
      s.n += b.size;
      if (s.id === "v2-on") { s.valid += b.size; s.points += b.size * 900; }
      left -= b.size;
    }
    assert.ok(o.strata.every(s => s.n >= 250));
    assert.ok(o.strata[0].n > 250);
  }
});

test("majorités durables, remontée, bascule tardive, invariance à l’échelle et aux impacts", () => {
  const samples = [[3,1],[3,1],[1,3],[2,2],[2,2],[2,2],[2,2],[2,2],[1,3],[1,3]];
  const d = duelMetrics(samples, 1);
  assert.deepEqual(d, { close: 0.5, uncertainty: 1, sustainedTurns: 1, lateTurns: 1, comeback: 0.5 });
  assert.deepEqual(d, duelMetrics(samples.map(a => a.map(n => n*8)), 1));
  const t = { kind:"infection", duel:d, participants:4, bins:Array(70).fill({ changes:1, impacts:0, distance:45 }) };
  assert.deepEqual(score(t), score({ ...t, bins:Array(70).fill({ changes:1, impacts:500, distance:45 }) }));
  assert.ok(score(t).total >= score({ ...t, participants:32 }).total);
  assert.ok(tension({ kind:"survival", bins:Array(10).fill({ active:2 }) }) >
    tension({ kind:"survival", bins:Array(10).fill({ active:3 }) }));
});

test("rareté prudente et qualité éliminatoire, même avec 100 de rareté", () => {
  assert.equal(rarity(0,99), null);
  assert.ok(rarity(0,100) < rarity(0,500));
  assert.ok(rarity(15,1000) > rarity(200,1000));
  for (const [total,suspense,r] of [[59,100,100],[95,20,100],[95,90,null],[95,90,89]]) {
    assert.equal(merit({}, "rare", total,suspense,r), null);
  }
  assert.ok(merit({}, "rare", 78,80,96) > 0);
});

test("SQLite compte les égalités, la censure et exclut la seed de sa référence", t => {
  const store = createStore(":memory:");
  t.after(() => store.close());
  const { vault } = store;
  const s = { id:"v1-4", n:103, valid:2 };
  const run = { id:"test", engine:"test", revision:"test", batch:{ family:s.id },
    options:{ seed:"cohort", strata:[s], profile:"rare" } };
  vault.start(run);
  const rows = Array.from({ length:s.n }, (_,index) => ({
    index, config:{ game:"color-infection", seed:"s" + index },
    reason: index < 100 ? "TOO_SHORT" : index === 102 ? "NO_CONCLUSION" : null,
    score: [100,101].includes(index) ? { total:75, suspense:15 } : null,
    telemetry:{ tick:index < 100 ? 2400 : index === 102 ? 10440 : 8100, end:index !== 102,
      quietTicks:index === 102 ? 2300 : 0, stillTicks:0 },
  }));
  vault.checkpoint(run,rows);
  vault.finish(run);
  assert.equal(run.eligible,2);
  assert.equal(run.summary[0].median,20);
  assert.equal(run.summary[0].blocked,1);
  assert.deepEqual(run.summary[0].durations,[0,100,0,0,2,1]);
  assert.deepEqual(vault.list(new URLSearchParams()).map(r => r.rarity),Array(2).fill(rarity(2,102)));
});

test("déficit de production, report et profil explicite", () => {
  const history = [];
  for (let i=0;i<20;i++) history.unshift({ profile: chooseProfile(mix,history), game:"color-infection" });
  assert.deepEqual(Object.keys(mix).map(k => history.filter(h => h.profile === k).length), [8,6,4,2]);
  assert.notEqual(options(data, {}, history).game, "infection");
  assert.equal(options(data, { profile: "rare" }, history).profile, "rare");
  const o = options(data, {}, [], { id:"x", profile:"classic", game:"infection" });
  assert.equal(o.profile, "suspense");
  assert.notEqual(o.game, "infection");
  assert.equal(o.decision.deferred,"x");
});

test("interruption en plein lot, réouverture SQLite et résultats identiques à un seul worker", async t => {
  const dir = await mkdtemp(join(tmpdir(),"bounce009-"));
  const file = join(dir,"db.sqlite");
  let store = createStore(file);
  let service = discoveryService(data,store);
  const control = createStore(":memory:");
  t.after(async () => { await service.close(); store.close(); control.close(); await unlink(file); await rmdir(dir); });
  const a = service.start(cases);
  while (a.completed === 0 && service.busy()) await wait(5);
  const interrupted = await service.cancel(a.id);
  assert.equal(interrupted.error, "SEARCH_CANCELLED");
  assert.ok(interrupted.completed > 0 && interrupted.completed < cases.count);
  store.close();
  store = createStore(file);
  service = discoveryService(data,store);
  assert.equal(service.get(a.id).completed,interrupted.completed);
  assert.throws(() => service.start(cases), { status:409 });
  assert.throws(() => service.resume(a.id,{ seed:"tamper" }), { status:422 });
  service.resume(a.id,{});
  const resumed = await service.wait(a.id);
  const baseline = discoveryService(data,control);
  const b = await baseline.wait(baseline.start({ ...cases, workers:1 }).id);
  assert.equal(resumed.status,"completed");
  assert.deepEqual(resumed.summary,b.summary);
  const read = db => db.vault.list(new URLSearchParams()).map(({ seed,total,suspense }) => ({ seed,total,suspense }));
  assert.ok(read(store).length > 0);
  assert.deepEqual(read(store),read(control));
  const item = store.vault.list(new URLSearchParams())[0];
  const stale = discoveryService({ ...data, engineVersion:"changed" },store);
  assert.throws(() => stale.select(item.id), { status:409 });
  const changed = discoveryService({ ...data, simulation:c => data.simulation({ ...c, seed:"drift" }) },store);
  assert.throws(() => changed.select(item.id), { status:409 });
  assert.equal(store.vault.candidate(item.id).status,"ready");
});

test("expiration, reprise et report sans candidat admissible", async t => {
  const store = createStore(":memory:");
  const service = discoveryService(data,store);
  t.after(async () => { await service.close(); store.close(); });
  const run = service.start({ ...cases, count: 8, timeoutMs:1, profile:"rare" });
  assert.equal((await service.wait(run.id)).error,"SEARCH_TIMEOUT");
  service.resume(run.id,{ timeoutMs:30000 });
  const result = await service.wait(run.id);
  assert.equal(result.completed,8);
  assert.equal(result.error,"NO_VALID_CANDIDATE");
  assert.equal(result.decision,"DEFER");
  assert.equal(store.vault.list(new URLSearchParams()).length,0);
  assert.throws(() => service.resume(run.id,{}), { status:409 });
});

test("Factory authentifiée, admission partagée, liste, sélection exclusive puis production simulée", async t => {
  const store = createStore(":memory:");
  const token = randomBytes(32).toString("hex");
  let jobs = 0;
  const app = await startFactory({ store, token, port:0, worker:async ({ selection }) => {
    jobs++;
    return { mp4:{ format:{ size:"123" } }, outcome:selection.end, outcomeVerified:true };
  } });
  t.after(async () => { await app.close(); store.close(); });
  async function send(path, payload, headers={}, method=payload ? "POST":"GET", expected=200) {
    const response = await fetch("http://127.0.0.1:" + app.port + path, { method,
      body:JSON.stringify(payload), headers:{ authorization:"Bearer "+token, "content-type":"application/json", ...headers } });
    const body = await response.json();
    assert.equal(response.status,expected,body.error);
    return body;
  }
  await send("/vault",undefined,{ authorization:"wrong" },"GET",401);
  await send("/vault?limit=101",undefined,{},"GET",422);
  await send("/vault?game=x&game=y",undefined,{},"GET",422);
  await send("/discoveries",{ command:"cmd" },{},"POST",422);
  const task = await send("/discoveries",cases,{},"POST",202);
  const url = "/discoveries/" + task.id;
  await send("/searches",{},{},"POST",429);
  await send("/discoveries",{},{},"POST",429);
  await send(url,undefined,{},"DELETE");
  await send(url+"/resume",{},{},"POST",202);
  for (let i=0; i<600 && (await send(url)).status==="running"; i++) await wait(50);
  assert.equal((await send("/discoveries")).items[0].status,"completed");
  const items = (await send("/vault?run="+task.id+"&profile=classic&limit=1")).items;
  const path = "/vault/"+items[0].id;
  const candidate = await send(path);
  assert.equal(candidate.rarity,null);
  assert.equal(candidate.config.seed,items[0].seed);
  assert.equal(jobs,0);
  await send(path+"/select",{ game:"x" },{},"POST",422);
  const plan = await send(path+"/select",{});
  assert.equal(plan.selection.locale,"en");
  assert.deepEqual(plan.selection.end,candidate.telemetry.end);
  assert.deepEqual(plan.config,candidate.config);
  assert.equal((await send(path)).status,"selected");
  const h = { "X-Bounce-Concept-Id":plan.conceptId };
  await send("/jobs",{ ...plan.config,duration:65 },{},"POST",409);
  await send("/jobs",plan.config,h,"POST",202);
  await send("/jobs",plan.config,h,"POST",409);
  await send(path+"/select",{},{},"POST",409);
  assert.equal((await send(path)).status,"produced");
  assert.equal(store.vault.history()[0].profile,"classic");
  assert.equal(jobs,1);
});

test("workflow manuel borné, sans rendu, avec credential historique", async () => {
  const w = JSON.parse(await readFile("workflows/bounce-lab-seed-discovery.json","utf8"));
  assert.equal(w.active,false);
  assert.equal(w.nodes.filter(n => n.type.endsWith(".manualTrigger")).length,1);
  assert.doesNotMatch(JSON.stringify(w), /\/jobs|\/select|executeCommand|scheduleTrigger|Bearer /);
  for (const n of w.nodes) {
    if (n.type.endsWith(".httpRequest")) {
      assert.deepEqual(n.credentials,{ httpHeaderAuth:{ name:"Bounce Lab Factory" } });
      assert.match(n.parameters.url,/host\.docker\.internal:8787\/(vault|discoveries)/);
    }
    if (n.type.endsWith(".if")) assert.equal(w.connections[n.name].main.length,2);
    for (const edge of w.connections[n.name]?.main.flat() ?? []) assert.ok(w.nodes.some(m => m.name === edge.node));
  }
  assert.match(JSON.stringify(w),/\$runIndex < 371/);
});
