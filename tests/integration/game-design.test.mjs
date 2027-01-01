import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog, startFactory } from "../../scripts/factory-api.mjs";
import { designGame } from "../../scripts/creative/game-design.mjs";
import { createProvider } from "../../scripts/creative/provider.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { options } from "../../scripts/intelligence/editorial.mjs";
import { evaluate } from "../../scripts/intelligence/quality.mjs";
import { settings } from "../../scripts/intelligence/search.mjs";

const data = await catalog();
const signal = new AbortController().signal;
const mock = createProvider({}, assert.fail);

test("livre un brouillon complet avec les preuves disponibles et le relit après réouverture SQLite", async t => {
  const dir = await mkdtemp(join(tmpdir(), "bounce-design-"));
  const file = join(dir, "design.sqlite");
  let store = createStore(file);
  t.after(async () => { store.close(); await unlink(file); await rmdir(dir); });

  const policy = options(data, { game: "triangles", profile: "classic", seed: "smoke-triangles" });
  const family = "triangles-light";
  const config = { ...policy.strata.find(s => s.id === family).config, seed: "smoke-triangles-triangles-light-0" };
  const best = evaluate(data, config, settings({}, config.seed), []);
  assert.ok(!best.reason, best.reason);
  const run = { id: randomUUID(), options: policy, batch: { family }, engine: data.engineVersion,
    revision: "009a-1", completed: 1 };
  store.vault.start(run);
  store.vault.checkpoint(run, [{ ...best, index: 0 }]);
  store.vault.finish(run);
  const [candidate] = store.vault.list(new URLSearchParams());
  store.vault.saveScore(candidate.id, { score: { version: 2, total: 76 } });
  const jobId = randomUUID();
  store.enqueue({ id: jobId, status: "completed" }, config);
  const critique = { jobId, version: 2, provider: "mock", sha256: "0".repeat(64), decision: "IMPROVE",
    score: { total: 71 }, technical: { outcomeVerified: true },
    reasons: [{ code: "SCORE", reason: "Ce texte est exclu du contexte." }] };
  store.saveCritique({ ...critique, version: 1 });
  store.saveCritique(critique);

  const proposal = await designGame({}, data, store, mock, signal);
  assert.equal(proposal.provider, "mock");
  assert.equal(proposal.status, "draft");
  assert.deepEqual(proposal.evidence.scores, [{ game: "triangles", revision: "009a-1", legacy: best.score.total, editorial: 76 }]);
  assert.deepEqual(proposal.evidence.critiques.map(({ jobId, version, game, score, reasons }) =>
    ({ jobId, version, game, score, reasons })), [{ jobId, version: 2, game: "triangles", score: 71, reasons: ["SCORE"] }]);
  assert.ok(!JSON.stringify(proposal).includes("Ce texte est exclu"));
  assert.equal(proposal.evidence.preferences.dynamicPhysics.weights.gravity, 70);
  assert.deepEqual(proposal.production.terminalSeconds, [65, 87]);
  assert.equal(proposal.production.ticksPerSecond, 120);
  assert.deepEqual(proposal.originality.gamesChecked, data.games.map(game => game.id));
  assert.ok(proposal.originality.humanReviewRequired);
  assert.equal(proposal.evidence.preferences.gameDesign.feedback[0].decision, "rejected");
  assert.equal(proposal.specification.mechanic, "multiply-on-hit");
  assert.equal(proposal.specification.objective, "population-threshold");
  assert.ok(proposal.specification.rules.length <= 3);
  assert.match(proposal.codexPrompt, /src\/games\/split-rim\.js/);
  assert.match(proposal.codexPrompt, /worktree Git dédié/);
  assert.match(proposal.codexPrompt, /sans secrets/);
  assert.ok(proposal.specification.annotations.includes("IT'S A TIE!"));
  store.close();
  store = createStore(file);
  assert.deepEqual(store.gameDesign(proposal.id), proposal);
  assert.equal(store.usage().calls, 0);
});

test("Luna simulé utilise le registre commun et refuse les redondances et les champs inconnus", async t => {
  const store = createStore(":memory:");
  t.after(() => store.close());
  const fixture = (await designGame({}, data, store, mock, signal)).specification;
  let reply = fixture;
  let calls = 0;
  const provider = createProvider({
    BOUNCE_AI_PROVIDER: "openai", OPENAI_API_KEY: "synthetic", BOUNCE_AI_DAILY: "8",
  }, async (url, opts) => {
    calls++;
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    const body = JSON.parse(opts.body);
    assert.equal(body.model, "gpt-6-luna");
    assert.equal(body.store, false);
    assert.equal(body.text.format.name, "game_design");
    assert.equal(body.text.format.strict, true);
    assert.equal(body.tools, undefined);
    const { catalogue, evidence } = JSON.parse(body.input);
    assert.equal(catalogue.length, data.games.length);
    const { gameDesign } = evidence.preferences;
    assert.deepEqual(gameDesign.feedback[0], {
      id: "relay-vault", title: "Relay Vault", decision: "rejected", positive: "Conclusion satisfaisante.",
      reasons: ["Règles difficiles à comprendre.", "Jeu difficile à suivre.", "Suspense insuffisant."],
    });
    assert.ok(gameDesign.priorities.some(priority => priority.includes("Color Infection V1")));
    assert.match(body.instructions, /une piste physique d’une autre famille/);
    const mechanics = body.text.format.schema.properties.mechanic.enum;
    assert.ok(mechanics.includes("multiply-on-hit") && mechanics.includes("claim"));
    assert.ok(!mechanics.includes("charge-and-bank"));
    assert.equal(store.checkedUsage().calls, calls);
    return Response.json({ object: "response", status: "completed", usage: { input_tokens: 1500, output_tokens: 750 },
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(reply) }] }] });
  });
  const design = () => designGame({}, data, store, provider, signal);
  await assert.rejects(design(), { status: 503 });
  assert.equal(calls, 0);
  store.initialize();
  const proposal = await design();
  assert.equal(proposal.provider, "gpt-6-luna");
  const count = () => JSON.stringify(store.gameDesign(proposal.id));
  const accepted = count();
  reply = { ...fixture, title: "Trail-Duel" };
  await assert.rejects(design(), { status: 409, message: /trail-duel/ });
  reply = { ...fixture, mechanic: "convert", objective: "unanimity" };
  await assert.rejects(design(), { status: 409, message: /color-infection.*color-infection-v2/ });
  reply = { ...fixture, title: "Relay-Vault" };
  await assert.rejects(design(), { status: 409, message: /Relay Vault/ });
  reply = { ...fixture, mechanic: "charge-and-bank" };
  await assert.rejects(design(), { status: 422 });
  reply = { ...fixture, rules: [...fixture.rules, "Règle supplémentaire."] };
  await assert.rejects(design(), { status: 422 });
  reply = { ...fixture, command: "untrusted" };
  await assert.rejects(design(), { status: 422 });
  reply = { ...fixture, parameters: [{ id: "target", min: 6, max: 12, initial: 13, unit: "tokens" }] };
  await assert.rejects(design(), { status: 422 });
  await assert.rejects(design(), { status: 429 });
  assert.equal(calls, 8);
  assert.equal(count(), accepted);
  assert.equal(store.checkedUsage().reservedUsd, 0);
});

test("Factory authentifie la création et la relecture, sans admission de travail", async t => {
  const store = createStore(":memory:");
  const token = randomBytes(32).toString("hex");
  const factory = await startFactory({ token, port: 0, store, provider: mock, worker: assert.fail });
  t.after(async () => { await factory.close(); store.close(); });
  const base = "http://127.0.0.1:" + factory.port;
  const route = "/creative/game-designs";
  const headers = { authorization: "Bearer " + token, "content-type": "application/json" };
  const post = (body, auth = headers) => fetch(base + route, { method: "POST", headers: auth, body });
  assert.equal((await post("{}", { "content-type": "application/json" })).status, 401);
  assert.equal((await post("{")).status, 400);
  assert.equal((await post('{"execute":true}')).status, 422);
  const created = await post("{}");
  assert.equal(created.status, 201);
  const proposal = await created.json();
  assert.equal(created.headers.get("location"), route + "/" + proposal.id);
  assert.equal((await fetch(base + route + "/" + proposal.id)).status, 401);
  const saved = await fetch(base + route + "/" + proposal.id, { headers });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), proposal);
  assert.equal((await fetch(base + route + "/" + randomUUID(), { headers })).status, 404);
  assert.equal((await (await fetch(base + "/status", { headers })).json()).jobs, 0);
  assert.equal(store.usage().calls, 0);
});
