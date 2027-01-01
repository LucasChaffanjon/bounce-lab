import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { startFactory } from "../../scripts/factory-api.mjs";
import { createCritic } from "../../scripts/creative/critique.mjs";
import { framePlan, localEvidence } from "../../scripts/creative/critique-evidence.mjs";
import { createProvider } from "../../scripts/creative/provider.mjs";
import { createStore } from "../../scripts/creative/store.mjs";
import { outputDirectory } from "../../scripts/paths.mjs";

test("les images ciblent une conclusion vérifiée et des moments réellement observés", () => {
  const config = { duration: 74, export: { fps: 30 }, physics: { schedule: { events: [
    { id: "speed", type: "speed", start: 2640, end: 3480, from: 0.3, to: 0.5 },
  ] } } };
  const frames = framePlan(config, {
    end: { tick: 8519 }, applied: [{ id: "speed", type: "speed", tick: 2640, value: 0.5 },
      { id: "speed", type: "speed", tick: 3480, value: 0.3 }],
    insights: { moments: [{ type: "comeback", tick: 5895, color: 3 }, { type: "possibleSave", tick: 6000 }] },
    events: [{ type: "infection", tick: 781 }], annotations: [],
  });
  assert.ok(frames.length >= 8 && frames.length <= 12);
  assert.equal(new Set(frames.map(f => f.frame)).size, frames.length);
  assert.deepEqual(frames.map(f => f.frame), frames.map(f => f.frame).toSorted((a, b) => a - b));
  assert.equal(frames.at(-1).frame, 2219);
  const moments = frames.flatMap(f => f.moments);
  assert.deepEqual(moments.find(m => m.type === "physicsChange"),
    { type: "physicsChange", tick: 2640, effectId: "speed", property: "speed", value: 0.5 });
  assert.deepEqual(moments.find(m => m.type === "effectHud"),
    { type: "effectHud", tick: 2760, effectId: "speed", property: "speed", label: "SPEED BOOST", secondsLeft: 6 });
  assert.equal(moments.find(m => m.type === "beforeEffect").tick, 2580);
  assert.equal(moments.find(m => m.type === "effectRestored").value, 0.3);
  assert.ok(!framePlan({ ...config, physics: {} }, { events: [], applied: [], annotations: [] })
    .some(f => f.moments.some(m => m.type === "effectHud")));
  assert.equal(frames.find(f => f.moments.some(m => m.type === "verifiedConclusion")).frame, 2130);
  assert.ok(moments.some(m => m.type === "comeback"));
  assert.ok(!moments.some(m => m.type === "possibleSave"));
});

test("les contraintes locales repèrent les aperçus et les fins non vérifiées", () => {
  const config = { game: "color-infection", duration: 65, export: { fps: 30 } };
  const end = { tick: 62 * 120, kind: "infection", label: "RED WINS!" };
  const manifest = { config, locale: "en", outcome: end, outcomeVerified: true, resultFrames: 90,
    selection: { end, celebration: 3, preview: true }, engineVersion: "other" };
  const result = { verified: true, outcome: end, resultFrames: 90 };
  const streams = { video: { width: 540, height: 960 } };
  assert.deepEqual(localEvidence({ config, manifest, result, streams }, { engineVersion: "test" }).problems,
    ["PREVIEW", "DURATION"]);
  const unverified = localEvidence({ config, manifest: { ...manifest, locale: "fr" }, result, streams }, {});
  assert.equal(unverified.end, null);
  assert.ok(unverified.problems.includes("NO_VERIFIED_CONCLUSION"));
  assert.ok(unverified.problems.includes("ENGLISH_UNVERIFIED"));
});

test("la Factory authentifie la critique et refuse les entrées autres que le jobId", async t => {
  const store = createStore(":memory:");
  const token = randomBytes(32).toString("hex");
  const service = await startFactory({ token, port: 0, store });
  t.after(async () => { await service.close(); store.close(); });
  const url = "http://127.0.0.1:" + service.port + "/jobs/" + randomUUID() + "/critique";
  const headers = { authorization: "Bearer " + token };
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  assert.equal((await fetch(url, { method: "POST", headers })).status, 404);
  assert.equal((await fetch(url, { method: "POST", headers, body: "{}" })).status, 422);
});

test("une critique mock est persistée et un MP4 remplacé est refusé avant extraction", async t => {
  const store = createStore(":memory:");
  const id = randomUUID();
  const base = "renders/factory/" + id;
  const dir = await outputDirectory("renders/factory");
  const video = path.join(dir, id + ".mp4");
  const report = path.join(dir, id + ".manifest.json");
  const bytes = Buffer.from("échantillon technique simulé");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const config = { game: "triangles", seed: "test", duration: 5, physics: { count: 4 },
    export: { fps: 30, width: 540, height: 960 } };
  const result = { video: base + ".mp4", manifest: base + ".manifest.json", bytes: bytes.length, sha256, fullyDecoded: true };
  const timing = { duration: "5", start_time: "0" };
  const mp4 = {
    sha256, file: result.video, fullyDecoded: true, faststart: true,
    format: { ...timing, format_name: "mov,mp4", size: String(bytes.length) },
    video: { ...timing, codec_type: "video", codec_name: "h264", pix_fmt: "yuv420p", width: 540, height: 960,
      r_frame_rate: "30/1", avg_frame_rate: "30/1", nb_frames: "150" },
    audio: { ...timing, codec_type: "audio", codec_name: "aac", sample_rate: "48000", channels: 2 },
  };
  t.after(async () => {
    store.close();
    await Promise.all([video, report].map(file => unlink(file).catch(err => { if (err.code !== "ENOENT") throw err; })));
  });
  await writeFile(video, bytes, { flag: "wx" });
  await writeFile(report, JSON.stringify({ config, mp4, locale: "en" }), { flag: "wx" });
  store.enqueue({ id, status: "completed", result }, config);
  let extractions = 0;
  const critic = createCritic({ store, data: { validate: JSON.parse }, provider: createProvider(),
    async extract(_video, frames) { extractions++; return frames.map(() => Buffer.from("mock")); } });
  const signal = AbortSignal.timeout(10_000);
  const first = await critic(id, signal);
  assert.equal(first.decision, "REJECT");
  assert.equal(first.visual, null);
  assert.equal(first.jobId, id);
  assert.equal(first.version, 2);
  assert.ok(!Object.hasOwn(first, "effectMotion"));
  assert.ok(!first.reasons.some(r => r.code.startsWith("EFFECT_")));
  assert.equal(first.score.total, 0);
  assert.equal(Object.values(first.score.weights).reduce((a, b) => a + b), 100);
  assert.deepEqual(await critic(id, signal), first);
  assert.deepEqual(store.critique(id, first.version, "mock", sha256), first);
  await writeFile(video, Buffer.alloc(bytes.length));
  await assert.rejects(critic(id, signal), { status: 409 });
  assert.equal(extractions, 1);
  assert.equal(store.usage().calls, 0);
});

test("le transport simulé reçoit un seul appel multimodal et débite le registre partagé", async t => {
  const store = createStore(":memory:");
  t.after(() => store.close());
  store.initialize();
  const requests = [];
  const images = Array.from({ length: 10 }, () => Buffer.from("jpeg mock"));
  const provider = createProvider({ BOUNCE_AI_PROVIDER: "openai", OPENAI_API_KEY: "mock", BOUNCE_AI_RETRIES: "2",
    BOUNCE_AI_DAILY: "1" }, async (url, opts) => {
    requests.push({ url: String(url), body: JSON.parse(opts.body), redirect: opts.redirect });
    return new Response("{}", { status: 503, headers: { "content-type": "application/json" } });
  });
  const schema = { type: "object", properties: {}, additionalProperties: false, required: [] };
  const spec = { schema, images, input: { frames: [] }, instructions: "mock" };
  await assert.rejects(provider.critique(spec, store, AbortSignal.timeout(5000)), { status: 502 });
  await assert.rejects(provider.critique(spec, store, AbortSignal.timeout(5000)), { status: 429 });
  assert.equal(requests.length, 1);
  const [{ url, body, redirect }] = requests;
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(body.model, "gpt-6-luna");
  assert.equal(body.store, false);
  assert.equal(body.text.format.strict, true);
  assert.equal(body.input[0].content.filter(part => part.type === "input_image").length, 10);
  assert.equal(redirect, "error");
  assert.ok(store.checkedUsage().reservedUsd > 0.0035);
  assert.equal(store.checkedUsage().calls, 1);
});
