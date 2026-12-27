import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { startFactory, checkToken } from "../../scripts/factory-api.mjs";
import { createQueue, limits } from "../../scripts/jobs.mjs";
import config from "../../examples/plinko-fullhd30.json" with { type: "json" };

const token = randomBytes(32).toString("hex");
const fakeResult = { mp4: { sha256: "test", format: { size: 1 } }, encoder: "libx264" };

async function setup(t, worker) {
  const app = await startFactory({ token, port: 0, worker });
  t.after(() => app.close());
  const base = "http://127.0.0.1:" + app.port;
  const request = (path, opts = {}) => fetch(base + path, {
    headers: { authorization: "Bearer " + token }, ...opts,
  });
  const post = (body, headers = {}) => request("/jobs", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...headers },
  });
  return { request, post };
}

test("démarrage refusé sans jeton et rejet des jetons faibles", async () => {
  for (const value of [undefined, "", "court", "x".repeat(64), token + " "]) {
    assert.throws(() => checkToken(value));
  }
  const env = { ...process.env };
  delete env.BOUNCE_LAB_API_TOKEN;
  const child = spawn(process.execPath, ["scripts/factory.mjs"], { env, windowsHide: true,
    stdio: "ignore", timeout: 10000 });
  assert.equal((await once(child, "close"))[0], 1);
});

test("santé publique, catalogue, profils et authentification", async t => {
  const { request, post } = await setup(t, async () => fakeResult);
  assert.equal((await request("/health", { headers: {} })).status, 200);
  for (const path of ["/games", "/profiles", "/jobs", "/jobs/123"]) {
    assert.equal((await request(path, { headers: {} })).status, 401);
  }
  assert.equal((await post(config, { authorization: "Bearer " + randomBytes(32).toString("hex") })).status, 401);
  assert.equal((await (await request("/games")).json()).length, 18);
  assert.equal((await (await request("/profiles")).json()).length, 4);
  assert.equal((await request("/jobs/" + "0".repeat(36))).status, 404);
});

test("rejet du JSON, des ressources, des commandes et des limites avant production", async t => {
  let calls = 0;
  const { post } = await setup(t, async () => { calls++; return fakeResult; });
  assert.equal((await post("{")).status, 400);
  assert.equal((await post(config, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post("x".repeat(limits.bodyBytes + 1))).status, 413);
  for (const patch of [
    { game: "absent" }, { duration: 66 }, { seed: "a".repeat(129) },
    { output: "../video.mp4" }, { command: "ffmpeg" }, { rhythmTrack: "https://example.invalid/test" },
    { physics: { ...config.physics, count: 33 } },
    { audio: { ...config.audio, musicPreset: "absent" } },
    { audio: { ...config.audio, audioMode: "sample", sample: { name: "test.wav", sha256: "0".repeat(64) } } },
  ]) assert.equal((await post({ ...config, ...patch })).status, 422);
  assert.equal(calls, 0);
});

test("FIFO bornée, un seul rendu, reprise après échec et absence de fuite", async t => {
  const starts = [];
  let active = 0;
  let peak = 0;
  const gate = Promise.withResolvers();
  const { post, request } = await setup(t, async ({ text, cpu }) => {
    starts.push(JSON.parse(text).seed);
    peak = Math.max(peak, ++active);
    await gate.promise;
    active--;
    if (starts.length === 1) throw Error(token);
    assert.equal(cpu, true);
    return fakeResult;
  });
  const jobs = [];
  for (let i = 0; i <= limits.waiting; i++) {
    const res = await post({ ...config, seed: String(i) });
    assert.equal(res.status, 202);
    jobs.push(await res.json());
  }
  assert.equal((await post(config)).status, 429);
  const poll = async job => (await request("/jobs/" + job.id)).json();
  assert.equal((await poll(jobs[0])).status, "running");
  assert.equal((await poll(jobs[1])).status, "queued");
  gate.resolve();
  const failed = await poll(jobs[0]);
  assert.equal(failed.status, "failed");
  assert.ok(!JSON.stringify(failed).includes(token));
  assert.equal((await poll(jobs.at(-1))).status, "completed");
  assert.deepEqual(starts, jobs.map((_, i) => String(i)));
  assert.equal(peak, 1);
});

test("arrêt et expiration interrompent le travail actif", async () => {
  const block = ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const queue = createQueue(block);
  const a = queue.add(config), b = queue.add(config);
  await queue.close();
  assert.equal(queue.get(a.id).status, "failed");
  assert.equal(queue.get(b.id).status, "failed");
  assert.throws(() => queue.add(config));
  const short = createQueue(block, 20);
  const job = short.add(config);
  await wait(100);
  assert.match(short.get(job.id).error, /Délai/);
  await short.close();
});

test("POST réel, suivi, MP4 décodé, empreinte et manifeste", { timeout: 120000 }, async t => {
  const { request, post } = await setup(t);
  const accepted = await post(config);
  assert.equal(accepted.status, 202);
  let job = await accepted.json();
  assert.equal(job.status, "queued");
  const phases = new Set();
  for (let i = 0; i < 1000 && ["queued", "running"].includes(job.status); i++) {
    job = await (await request("/jobs/" + job.id)).json();
    phases.add(job.progress.phase);
    await wait(100);
  }
  assert.equal(job.status, "completed", job.error);
  assert.ok(phases.has("webm"));
  assert.equal(job.result.video, "renders/factory/" + job.id + ".mp4");
  const data = await readFile(job.result.video);
  assert.equal(createHash("sha256").update(data).digest("hex"), job.result.sha256);
  const raw = await readFile(job.result.manifest, "utf8");
  assert.ok(!raw.includes(token));
  const report = JSON.parse(raw);
  assert.equal(report.encoder, "libx264");
  assert.equal(report.attempts.length, 1);
  assert.equal(report.mp4.fullyDecoded, true);
  assert.equal(report.mp4.video.nb_read_frames, "150");
  assert.equal(report.mp4.audio.codec_name, "aac");
});
