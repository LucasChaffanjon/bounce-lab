import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog, startFactory } from "../../scripts/factory-api.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { menu, mock, validatePlan, buildPlan } from "../../scripts/creative/plan.mjs";
import { policyFrom, createProvider } from "../../scripts/creative/provider.mjs";

const data = await catalog();
const initial = menu(data, "test", { sequence: 0, recent: [] });
const choice = mock(initial);
const fakeKey = randomBytes(32).toString("hex");
const env = { BOUNCE_AI_PROVIDER: "openai", OPENAI_API_KEY: fakeKey };
const signal = new AbortController().signal;
const ok = (value = choice, extra = {}) => Response.json({
  object: "response", status: "completed", usage: { input_tokens: 2000, output_tokens: 100 },
  output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
  ...extra,
});

function ledger(t) {
  const store = createStore(":memory:");
  store.initialize();
  t.after(() => store.close());
  return store;
}

test("plafonds Luna de 10 appels par jour, 300 par mois et 5 USD", t => {
  const store = ledger(t);
  const policy = policyFrom({});
  assert.deepEqual([policy.model, policy.daily, policy.monthly, policy.budget],
    ["gpt-6-luna", 10, 300, 5]);
  const july = day => new Date(Date.UTC(2026, 6, day));
  assert.throws(() => store.reserve(policy, 5_000_000_001, july(1)), { status: 429 });
  for (let day = 1; day <= 30; day++) {
    for (let call = 0; call < 10; call++) store.reserve(policy, 1, july(day));
    assert.throws(() => store.reserve(policy, 1, july(day)), { status: 429 });
  }
  assert.equal(store.checkedUsage(july(31)).calls, 300);
  assert.throws(() => store.reserve(policy, 1, july(31)), { status: 429 });
  store.reserve(policy, 1, new Date("2026-08-01"));
  for (const [key, value] of [["DAILY", 11], ["MONTHLY", 301], ["BUDGET_USD", 5.01]]) {
    assert.throws(() => policyFrom({ ["BOUNCE_AI_" + key]: value }));
  }
});

test("mock déterministe, 18 jeux réels, séquences différentes et choix propres à chaque mode", t => {
  const store = ledger(t);
  const games = new Set();
  const provider = createProvider({ OPENAI_API_KEY: fakeKey }, assert.fail);
  for (let i = 0; i < 19; i++) {
    const m = menu(data, "test", store.context("test"));
    const d = provider.choose(m);
    assert.deepEqual(d, mock(m));
    const p = validatePlan(data, m, d, buildPlan(data, m, d, randomUUID()));
    assert.equal(p.schemaVersion, 1);
    assert.equal(p.config.duration, 5);
    assert.equal(p.config.export.profile, "fullhd30");
    assert.equal(p.config.seed, p.seed);
    assert.ok(p.expectedHighlight.second < 5);
    assert.ok(data.simulation(p.config).balls.some(ball => ball.color === p.focusColor));
    assert.equal("mergeGrowthPercent" in p.config.physics, p.game === "merge-arena");
    assert.equal("obstacleBarrierHP" in p.config.physics, p.game === "hellyeah");
    if (p.config.rhythmTrack) assert.ok(["walls-arpeggio", "neon-piano"].includes(p.config.rhythmTrack));
    if (i === 18) assert.notEqual(p.seed, choice.seed);
    games.add(p.game);
    store.save(p, "mock", data.engineVersion);
  }
  assert.deepEqual(games, new Set(data.games.map(g => g.id)));
  assert.equal(store.usage().calls, 0);
});

test("validation stricte du CreativePlan et du sous-ensemble autorisé", () => {
  const p = buildPlan(data, initial, choice, randomUUID());
  for (const change of [
    p => p.schemaVersion++, p => p.config.game = "absent", p => p.config.physics.count = 33,
    p => p.config.physics.gravity = -1, p => p.config.physics.rotation = 0.21,
    p => p.config.physics.obstacleRampCount = 1, p => p.config.duration = 65,
    p => p.config.export = data.profiles[3], p => p.config.audio.notes = "intrus",
    p => p.config.rhythmTrack = "ode-poly", p => p.config.audio.sample = {},
    p => p.config.seed = "../secret", p => p.tiktok.title = fakeKey,
    p => p.game = "magnet", p => p.extra = true, p => delete p.visualHook,
  ]) {
    const copy = structuredClone(p);
    change(copy);
    assert.throws(() => validatePlan(data, initial, choice, copy), { status: 422 });
  }
  for (const d of [null, {}, { ...choice, url: "file:///tmp/x" }, { ...choice, seed: "x" },
    { ...choice, title: fakeKey }, { ...choice, color: "#68eaff" }, { ...choice, trails: "true" }]) {
    assert.throws(() => buildPlan(data, initial, d, randomUUID()), { status: 422 });
  }
});

test("réservations persistantes et atomiques, limites jour, mois, budget et horloge UTC", async t => {
  const dir = await mkdtemp(join(tmpdir(), "bounce-creative-"));
  const file = join(dir, "test.sqlite");
  t.after(() => rm(dir, { recursive: true, force: true }));
  const db = createStore(file);
  const policy = { ...policyFrom({}), daily: 1, monthly: 2, budget: 0.01 };
  const jan = new Date("2026-01-30T23:59:00Z");
  const next = new Date("2026-01-31T00:01:00Z");
  assert.throws(() => db.reserve(policy, 1, jan), { status: 503 });
  db.initialize();
  assert.throws(() => db.initialize());
  db.reserve(policy, 6000000, jan);
  db.close();
  const reopened = createStore(file);
  try {
    assert.equal(reopened.usage(jan).reservedUsd, 0.006);
    assert.throws(() => reopened.reserve(policy, 1, jan), { status: 429 });
    assert.throws(() => reopened.reserve(policy, 5000000, next), { status: 429 });
    reopened.reserve(policy, 1, next);
    assert.throws(() => reopened.reserve({ ...policy, daily: 10 }, 1, next), { status: 429 });
    assert.throws(() => reopened.reserve(policy, 1, jan), { status: 503 });
    reopened.reserve(policy, 1, new Date("2026-02-01"));
  } finally { reopened.close(); }
});

test("SDK Responses simulé, schéma strict, reprise comptée, coût réel en tokens", async t => {
  const store = ledger(t);
  let attempts = 0;
  let request;
  const provider = createProvider(env, async (url, opts) => {
    attempts++;
    request = { url: String(url), redirect: opts.redirect, payload: JSON.parse(opts.body) };
    return attempts === 1 ? Response.json({ error: { message: fakeKey } }, { status: 500 }) : ok();
  });
  assert.deepEqual(await provider.choose(initial, store, signal), choice);
  assert.equal(request.url, "https://api.openai.com/v1/responses");
  assert.equal(request.redirect, "error");
  assert.equal(request.payload.store, false);
  assert.equal(request.payload.text.format.strict, true);
  assert.equal(request.payload.max_output_tokens, 1024);
  assert.ok(!JSON.stringify(request.payload).includes(fakeKey));
  assert.equal(attempts, 2);
  assert.equal(store.usage().calls, 2);
  assert.equal(store.usage().estimatedUsd, 0.00025);
  assert.ok(store.usage().reservedUsd > 0);
});

test("clé, fournisseur, plafond des entrées et tarification explicite des autres modèles", async t => {
  const store = ledger(t);
  assert.throws(() => createProvider({ BOUNCE_AI_PROVIDER: "external" }));
  assert.throws(() => policyFrom({ BOUNCE_AI_MODEL: "other" }));
  assert.throws(() => policyFrom({ BOUNCE_AI_DAILY: "-1" }));
  for (const [patch, status] of [[{ OPENAI_API_KEY: "" }, 503], [{ BOUNCE_AI_INPUT_BYTES: "1024" }, 413]]) {
    await assert.rejects(createProvider({ ...env, ...patch }, assert.fail).choose(initial, store, signal), { status });
  }
  assert.equal(store.usage().calls, 0);
});

test("refus, interruption, JSON cassé, erreur HTTP et timeout sans détail sensible", async t => {
  const store = ledger(t);
  for (const [transport, status] of [
    [() => ok(null, { output: [{ type: "message", content: [{ type: "refusal", refusal: fakeKey }] }] }), 422],
    [() => ok(null, { status: "incomplete" }), 502],
    [() => ok(null, { output: [{ type: "message", content: [{ type: "output_text", text: "{" }] }] }), 422],
    [() => Response.json({ error: { message: fakeKey } }, { status: 401 }), 502],
    [async (_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }), 504],
  ]) {
    const provider = createProvider({ ...env, BOUNCE_AI_RETRIES: "0", BOUNCE_AI_TIMEOUT_MS: "1000" }, transport);
    await assert.rejects(provider.choose(initial, store, signal), e => e.status === status && !e.message.includes(fakeKey));
  }
  assert.equal(store.usage().calls, 5);
});

async function setup(t, provider) {
  const store = createStore(":memory:");
  store.initialize();
  const token = randomBytes(32).toString("hex");
  let renders = 0;
  const app = await startFactory({ port: 0, token, provider, store, worker: async () => {
    renders++;
    return { mp4: { fullyDecoded: true, sha256: "a".repeat(64), format: { size: 20 } }, encoder: "libx264" };
  } });
  t.after(async () => { await app.close(); store.close(); });
  const post = (body, headers, route = "/creative/plan") => fetch("http://127.0.0.1:" + app.port + route, {
    method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { post, store, renders: () => renders };
}

test("route protégée, modes fermés, aucune production implicite, rattachement unique", async t => {
  const { post, store, renders } = await setup(t);
  assert.equal((await post({}, { authorization: "" })).status, 401);
  for (const body of ["{", {}, { mode: "batch" }, { mode: "test", provider: "openai" },
    { mode: "test", output: "../x" }, { mode: "production", duration: 90 }]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post("x".repeat(32769))).status, 413);
  const plans = await Promise.all(["test", "production", "test"].map(async mode => (await post({ mode })).json()));
  assert.deepEqual(plans.map(p => p.config.duration), [5, 65, 5]);
  assert.notEqual(plans[0].game, plans[2].game);
  assert.equal(renders(), 0);
  const plan = plans[0];
  const submit = c => post(c, { "X-Bounce-Concept-Id": plan.conceptId }, "/jobs");
  assert.equal((await submit({ ...plan.config, seed: "modified" })).status, 409);
  const job = await (await submit(plan.config)).json();
  assert.equal((await submit(plan.config)).status, 409);
  assert.equal(renders(), 1);
  const row = store.history().find(x => x.conceptId === plan.conceptId);
  assert.equal(row.jobId, job.id);
  assert.equal(row.status, "completed");
  assert.ok(row.result.fullyDecoded);
});

test("requêtes IA concurrentes et retries bloqués avant dépassement du quota", async t => {
  let n = 0;
  const provider = createProvider({ ...env, BOUNCE_AI_DAILY: "2" }, async () => {
    n++;
    await new Promise(resolve => setTimeout(resolve, 40));
    return Response.json({ error: { message: fakeKey } }, { status: 500 });
  });
  const { post, store, renders } = await setup(t, provider);
  const responses = await Promise.all(Array.from({ length: 6 }, () => post({ mode: "test" })));
  assert.ok(responses.every(r => r.status === 429));
  assert.equal(n, 2);
  assert.equal(store.usage().today, 2);
  assert.equal(renders(), 0);
});

test("décision IA non fiable rejetée avant historique et rendu", async t => {
  const { post, store } = await setup(t, createProvider(env, async () => ok({ ...choice, command: fakeKey })));
  const response = await post({ mode: "test" });
  assert.equal(response.status, 422);
  assert.ok(!(await response.text()).includes(fakeKey));
  assert.equal(store.history().length, 0);
});

test("deux réponses IA simultanées gardent des seeds et des compteurs distincts", async t => {
  const provider = createProvider(env, async (_, opts) => {
    const option = JSON.parse(JSON.parse(opts.body).input)[0];
    await new Promise(resolve => setTimeout(resolve, 50));
    return ok({ ...choice, seed: option.seed, color: option.colors[0] });
  });
  const { post, store } = await setup(t, provider);
  const [a, b] = await Promise.all([1, 2].map(async () => {
    const r = await post({ mode: "test" });
    assert.equal(r.status, 200);
    return r.json();
  }));
  assert.notEqual(a.seed, b.seed);
  assert.equal(store.usage().calls, 2);
  assert.equal(store.usage().reservedUsd, 0);
  assert.equal(store.usage().estimatedUsd, 0.0005);
  assert.ok(!JSON.stringify(store.history()).includes(fakeKey));
});

test("le mode payant ne contacte rien sans compteur ou après perte du stockage", async () => {
  const store = createStore(":memory:");
  let contacts = 0;
  const provider = createProvider(env, async () => { contacts++; return ok(); });
  await assert.rejects(provider.choose(initial, store, signal), { status: 503 });
  store.close();
  await assert.rejects(provider.choose(initial, store, signal), { status: 503 });
  assert.equal(contacts, 0);
});

test("workflow n8n inactif, credentials sans secrets, sorties et boucle bornée", async () => {
  const flow = JSON.parse(await readFile("workflows/bounce-lab-creative-agent.json", "utf8"));
  assert.equal(flow.active, false);
  const nodes = new Map(flow.nodes.map(n => [n.name, n]));
  const edges = {
    "Démarrage manuel": ["Plan créatif"], "Plan créatif": ["Plan valide"],
    "Plan valide": ["Créer le travail", "Interrompre"], "Créer le travail": ["Attendre"],
    Attendre: ["État"], État: ["Continuer"], Continuer: ["Attendre", "MP4 validé"],
    "MP4 validé": ["Résumé", "Interrompre"], Résumé: [], Interrompre: [],
  };
  assert.deepEqual([...nodes.keys()].sort(), Object.keys(edges).sort());
  for (const [name, next] of Object.entries(edges)) {
    assert.deepEqual(flow.connections[name]?.main ?? [], next.map(node => [{ node, type: "main", index: 0 }]));
  }
  const requests = flow.nodes.filter(n => n.type.endsWith(".httpRequest"));
  assert.equal(requests.length, 3);
  assert.equal(JSON.parse(requests[0].parameters.jsonBody).mode, "test");
  for (const n of requests) {
    assert.match(n.parameters.url, /^=?http:\/\/host\.docker\.internal:8787\//);
    assert.equal(n.parameters.genericAuthType, "httpHeaderAuth");
    assert.deepEqual(n.credentials, { httpHeaderAuth: { name: "Bounce Lab Factory" } });
  }
  assert.match(JSON.stringify(nodes.get("Continuer")), /\$runIndex < 959/);
  assert.match(JSON.stringify(nodes.get("MP4 validé")), /fullyDecoded/);
  assert.doesNotMatch(JSON.stringify(flow), /Bearer|API_KEY|executeCommand|scheduleTrigger/i);
});
