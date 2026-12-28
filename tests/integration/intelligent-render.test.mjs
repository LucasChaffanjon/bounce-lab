import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { startFactory } from "../../scripts/factory-api.mjs";
import { openStore } from "../../scripts/creative/store.mjs";

for (const [game, count] of [["color-infection-v2", 100], ["color-infection", 300], ["color-infection-v2", 100]]) {
  test("production intelligente " + game + " " + count, { timeout: 1100000 }, async t => {
    const token = randomBytes(32).toString("hex");
    const app = await startFactory({ token, port: 0 });
    t.after(() => app.close());
    async function request(route, payload, headers) {
      const response = await fetch("http://127.0.0.1:" + app.port + route, {
        method: payload ? "POST" : "GET", headers: {
          authorization: "Bearer " + token, "content-type": "application/json", ...headers,
        }, body: JSON.stringify(payload),
      });
      const value = await response.json();
      assert.ok(response.ok, value.error);
      return value;
    }
    async function poll(route, job) {
      while (["queued", "running"].includes(job.status)) {
        await wait(500);
        job = await request(route + "/" + job.id);
      }
      return job;
    }
    const draft = await request("/creative/plan", { mode: "production", search: true, game });
    const conceptId = draft.conceptId;
    const search = await poll("/searches", await request("/searches", { conceptId, preset: count > 100 ? "deep" : "standard", count }));
    t.diagnostic(JSON.stringify({ search: search.id, seed: draft.seed, ms: search.elapsedMs, ...search.summary }));
    assert.equal(search.status, "completed", search.error);
    const { config, selection } = search.plan;
    assert.ok(config.duration >= 68 && config.duration <= 90);
    const job = await poll("/jobs", await request("/jobs", config, { "X-Bounce-Concept-Id": conceptId }));
    assert.equal(job.status, "completed", job.error);
    const report = JSON.parse(await readFile(job.result.manifest, "utf8"));
    assert.deepEqual(report.config, config);
    assert.deepEqual(report.outcome, selection.end);
    assert.ok(job.result.verified && report.outcomeVerified && report.resultFrames >= 90);
    assert.equal(report.mp4.fullyDecoded, true);
    assert.equal(+report.mp4.video.nb_read_frames, config.duration * 30);
    assert.equal(+report.mp4.format.duration, config.duration);
    const db = await openStore();
    try {
      const row = db.history().find(r => r.jobId === job.id);
      assert.equal(row.configId, report.configSha256);
      assert.equal(row.plan.selection.searchId, search.id);
    } finally { db.close(); }
    t.diagnostic(JSON.stringify({ seed: config.seed, duration: config.duration, score: selection.score, ...job.result }));
  });
}
