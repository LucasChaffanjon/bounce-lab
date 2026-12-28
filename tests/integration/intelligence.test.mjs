import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { catalog, startFactory } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { verifyOutcome } from "../../scripts/production.mjs";
import { candidate, rank, search, settings } from "../../scripts/intelligence/search.mjs";
import { reject, similarity, evaluate } from "../../scripts/intelligence/quality.mjs";
import example from "../../examples/plinko-65s.json" with { type: "json" };

const data = await catalog();
const base = { ...example, game: "color-infection-v2", rhythmTrack: null };
const opts = settings({ preset: "quick", seed: "studio008" });
const valid = candidate(base, opts, 23);

test("fenêtres, budgets et paramètres de recherche stricts", async () => {
  for (const bad of [{ count: 0 }, { count: 101 }, { preset: "quick", count: 26 },
    { preset: "deep", count: 501 }, { minSeconds: 88 }, { maxSeconds: 89 }, { celebration: 0 },
    { maxVideoSeconds: 89 }, { timeoutMs: Infinity }, { seed: "../x" }, { vary: "yes" }, { command: "cmd" }]) {
    assert.throws(() => settings(bad, "seed"), { status: 422 });
  }
  await assert.rejects(search(data, { ...base, physics: { ...base.physics, count: 33 } }, {}));
  await assert.rejects(search(data, base, { parameters: ["rotation"] }), { status: 422 });
  const onlySpeed = candidate(base, { ...opts, parameters: ["speed"] }, 2);
  assert.deepEqual(onlySpeed.physics, { ...base.physics, speed: onlySpeed.physics.speed });
  assert.equal((await search(data, example, {})).best, null);
});

test("recherche reproductible, classement stable et variation bornée", async () => {
  const options = { ...opts, seed: "known", count: 4 };
  const progress = [];
  const first = await search(data, valid, options, { progress: n => progress.push(n) });
  const second = await search(data, valid, options);
  assert.deepEqual(first, second);
  assert.deepEqual(progress, [1, 2, 3, 4]);
  assert.equal(new Set(first.rows.map(r => r.config.seed)).size, 4);
  assert.deepEqual(first.rows[0].config.physics, valid.physics);
  assert.equal(rank([{ index: 3, score: { total: 70 } }, { index: 1, score: { total: 70 } }]).best.index, 1);
});

test("fin réelle, classement explicable, exclusion des doublons et fidélité au rendu", () => {
  const result = evaluate(data, valid, opts, []);
  assert.equal(result.telemetry.end.tick, 8876);
  assert.equal(result.config.duration, 77);
  assert.ok(result.score.total > 0 && result.score.total <= 100);
  assert.equal(evaluate(data, valid, opts, [valid]).reason, "DUPLICATE");
  assert.ok(similarity(valid, { ...valid, seed: "other" }) > 0.92);
  const end = result.telemetry.end;
  const manifest = { locale: "en", config: result.config, outcome: end, resultFrames: 91 };
  const selection = { end, celebration: 3 };
  verifyOutcome(manifest, selection);
  for (const patch of [{ locale: "fr" }, { outcome: null }, { outcome: { ...end, winner: 3 } },
    { resultFrames: 89 }, { outcome: { ...end, tick: 8875 } }]) {
    assert.throws(() => verifyOutcome({ ...manifest, ...patch }, selection), /MISMATCH/);
  }
});

test("élimination avant score, indépendamment du nombre d’impacts", () => {
  const t = { tick: 8100, end: {}, impacts: 100000, quietTicks: 10, stillTicks: 1 };
  for (const [patch, reason] of [[{ tick: 7799 }, "TOO_SHORT"], [{ tick: 10441 }, "TOO_LONG"],
    [{ end: null }, "NO_CONCLUSION"], [{ quietTicks: 2400 }, "INACTIVE"],
    [{ stillTicks: 800 }, "INACTIVE"], [{ invalid: true }, "INCONSISTENT_RESULT"]]) {
    assert.equal(reject({ ...t, ...patch }, opts), reason);
  }
  const drift = { simulation(c) { return data.simulation(this.used ? { ...c, seed: "other" } : (this.used = true, c)); } };
  assert.equal(evaluate(drift, valid, opts, []).reason, "NON_REPRODUCIBLE");
});

test("expiration et annulation terminent les workers", async () => {
  await assert.rejects(search(data, base, { ...opts, timeoutMs: 1 }), /SEARCH_TIMEOUT/);
  const controller = new AbortController();
  await assert.rejects(search(data, base, opts, {
    signal: controller.signal, progress: () => controller.abort(),
  }), /SEARCH_CANCELLED/);
});

async function setup(t) {
  const store = createStore(":memory:");
  const token = randomBytes(32).toString("hex");
  let jobs = 0;
  const app = await startFactory({ store, token, port: 0, worker: async ({ selection }) => {
    jobs++;
    return { mp4: { format: { size: 123 }, fullyDecoded: true }, outcome: selection.end, outcomeVerified: true };
  } });
  t.after(async () => { await app.close(); store.close(); });
  async function send(path, body, method = body ? "POST" : "GET", headers) {
    const r = await fetch("http://127.0.0.1:" + app.port + path, { method,
      headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
      body: body && JSON.stringify(body) });
    return { code: r.status, ...await r.json() };
  }
  const draft = async () => {
    const r = await send("/creative/plan", { mode: "production", search: true, game: base.game });
    assert.equal(r.code, 200, r.error);
    return r;
  };
  const poll = async id => {
    for (let i = 0; i < 500; i++) {
      const r = await send("/searches/" + id);
      if (r.status !== "running") return r;
      await wait(50);
    }
    throw Error("poll timeout");
  };
  return { send, draft, poll, jobs: () => jobs, store };
}

test("Factory authentifiée, un seul lot actif, arrêt sans rendu, absence de candidat", async t => {
  const { send, draft, poll, jobs } = await setup(t);
  const { conceptId, config } = await draft();
  assert.equal((await send("/searches", {}, "POST", { authorization: "" })).code, 401);
  assert.equal((await send("/jobs", config, "POST", { "X-Bounce-Concept-Id": conceptId })).code, 409);
  assert.equal((await send("/searches", { conceptId, output: "file" })).code, 422);
  assert.equal((await send("/searches", { conceptId, parameters: ["mergeGrowthPercent"] })).code, 422);
  const start = await send("/searches", { conceptId, preset: "deep" });
  assert.equal(start.code, 202);
  assert.equal((await send("/searches", { conceptId })).code, 429);
  assert.equal((await send("/searches/" + start.id, undefined, "DELETE")).error, "SEARCH_CANCELLED");
  const task = await send("/searches", { conceptId, count: 1, minSeconds: 87 });
  assert.equal((await poll(task.id)).error, "NO_VALID_CANDIDATE");
  assert.equal(jobs(), 0);
});

test("Factory lie le meilleur plan et refuse de le reproduire", async t => {
  const { send, draft, poll, jobs, store } = await setup(t);
  async function run() {
    const { conceptId } = await draft();
    return poll((await send("/searches", { conceptId, seed: "studio008", preset: "quick" })).id);
  }
  const selected = await run();
  assert.equal(selected.status, "completed");
  const plan = selected.plan;
  assert.equal(plan.seed, valid.seed);
  assert.equal(plan.preview, false);
  assert.equal(plan.config.duration, 77);
  assert.ok(!/[àèéê]|#Physique|#Rythme/.test(JSON.stringify(plan.tiktok)));
  const headers = { "X-Bounce-Concept-Id": plan.conceptId };
  assert.equal((await send("/jobs", { ...plan.config, duration: 66 }, "POST", headers)).code, 409);
  const job = await send("/jobs", plan.config, "POST", headers);
  assert.equal(job.code, 202);
  assert.equal((await send("/jobs", plan.config, "POST", headers)).code, 409);
  assert.equal(store.history()[0].jobId, job.id);
  const duplicate = await run();
  assert.equal(duplicate.error, "NO_VALID_CANDIDATE");
  assert.equal(duplicate.summary.reasons.DUPLICATE, 1);
  assert.equal(jobs(), 1);
});

test("workflow inactif, chemins complets et boucles bornées, aucun secret", async () => {
  const flow = JSON.parse(await readFile("workflows/bounce-lab-intelligent-production.json", "utf8"));
  assert.equal(flow.active, false);
  const names = flow.nodes.map(n => n.name);
  assert.equal(new Set(names).size, 15);
  for (const node of flow.nodes) {
    const next = flow.connections[node.name]?.main ?? [];
    assert.equal(next.length, ["Résumé", "Interrompre"].includes(node.name) ? 0 : node.type.endsWith(".if") ? 2 : 1);
    for (const links of next) assert.ok(links.length === 1 && names.includes(links[0].node));
    if (node.type.endsWith(".httpRequest")) {
      assert.match(node.parameters.url, /^=?http:\/\/host\.docker\.internal:8787\//);
      assert.deepEqual(node.credentials, { httpHeaderAuth: { name: "Bounce Lab Factory" } });
    }
  }
  const route = ["Démarrage manuel", "Plan créatif", "Plan valide", "Explorer", "Attendre la recherche",
    "Recherche", "Simuler", "Conclusion vérifiée", "Créer le travail", "Attendre", "État", "Continuer", "MP4 validé", "Résumé"];
  for (const [i, name] of route.slice(0, -1).entries()) {
    const edges = flow.connections[name].main.map(([v]) => v.node);
    assert.ok(edges.includes(route[i + 1]));
    if (edges.length > 1 && !["Simuler", "Continuer"].includes(name)) assert.equal(edges[1], "Interrompre");
  }
  assert.equal(JSON.stringify(flow).match(/\$runIndex/g).length, 2);
  assert.doesNotMatch(JSON.stringify(flow), /Bearer|API_KEY|executeCommand|scheduleTrigger/i);
});
