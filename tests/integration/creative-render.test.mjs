import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { startFactory } from "../../scripts/factory-api.mjs";
import { openStore } from "../../scripts/creative/store.mjs";

// Intentionally exercise the persistent history, as a manual mock run would.
for (const [mode, seconds] of [["test", 5], ["production", 65]]) {
  test("mock → Factory → MP4 " + seconds + " s", { timeout: 950000 }, async t => {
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
    const plan = await request("/creative/plan", { mode });
    let job = await request("/jobs", plan.config, { "X-Bounce-Concept-Id": plan.conceptId });
    while (["queued", "running"].includes(job.status)) {
      await wait(500);
      job = await request("/jobs/" + job.id);
    }
    assert.equal(job.status, "completed", job.error);
    const report = JSON.parse(await readFile(job.result.manifest, "utf8"));
    const { video, audio, format, fullyDecoded } = report.mp4;
    assert.deepEqual(report.config, plan.config);
    assert.deepEqual([video.width, video.height, video.avg_frame_rate, video.codec_name, audio.codec_name,
      +video.nb_read_frames, +format.duration, fullyDecoded], [1080, 1920, "30/1", "h264", "aac", seconds * 30, seconds, true]);
    assert.equal(createHash("sha256").update(await readFile(job.result.video)).digest("hex"), job.result.sha256);
    const db = await openStore();
    try {
      const row = db.history().find(r => r.jobId === job.id);
      assert.equal(row.conceptId, plan.conceptId);
      assert.equal(row.configId, report.configSha256);
      assert.deepEqual(row.result, job.result);
    } finally { db.close(); }
    t.diagnostic(JSON.stringify({ concept: plan.name, seed: plan.seed, seconds, ...job.result }));
  });
}
