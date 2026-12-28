import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { createStore } from "../scripts/creative/store.mjs";
import { startFactory } from "../scripts/factory-api.mjs";
import { localInput } from "../scripts/paths.mjs";

// Explicit opt-in, only the top Rare V1 quartet and Suspense V2 with collisions
// in the isolated benchmark database. Never silently pick another seed on retry.
const stamp = process.argv[2];
assert.match(stamp, /^\d{13}$/);
const base = "renders/mission-009a/" + stamp + "/";
const file = await localInput(base + "study.sqlite", ".sqlite");
for (const suffix of ["","-wal","-shm","-journal"]) {
  const stat = await lstat(file + suffix).catch(e => { if (e.code !== "ENOENT") throw e; });
  if (stat) assert.ok(stat.isFile() && stat.nlink === 1);
}
const store = createStore(file);
const token = randomBytes(32).toString("hex");
let app;
async function request(route, payload, headers) {
  const res = await fetch("http://127.0.0.1:" + app.port + route, {
    method: payload ? "POST" : "GET",
    headers: { authorization: "Bearer " + token, "content-type":"application/json", ...headers },
    body: JSON.stringify(payload),
  });
  const result = await res.json();
  assert.ok(res.ok, result.error);
  return result;
}
try {
  app = await startFactory({ store, token, port:0 });
  for (const [preset, family] of [["extreme","v1-4"], ["advanced","v2-on"]]) {
    const report = JSON.parse(await readFile(await localInput(base + preset + ".json", ".json"),"utf8"));
    const first = report.shortlist.flat().find(row => row.family === family);
    if (!first) { console.log(family, "NO_VALID_CANDIDATE"); continue; }
    assert.match(first.id, /^[a-f0-9-]{36}$/);
    const route = "/vault/" + first.id;
    const candidate = await request(route);
    assert.equal(candidate.seed,first.seed);
    assert.equal(candidate.family,family);
    if (candidate.status !== "ready") { console.log(first.seed,candidate.status); continue; }
    const plan = await request(route + "/select", {});
    let job = await request("/jobs", plan.config, { "X-Bounce-Concept-Id":plan.conceptId });
    console.log("Rendering", first.seed, job.id);
    while (["queued","running"].includes(job.status)) {
      await wait(1000);
      job = await request("/jobs/" + job.id);
    }
    assert.equal(job.status,"completed",job.error);
    assert.equal((await request(route)).status,"produced");
    const manifest = JSON.parse(await readFile(job.result.manifest,"utf8"));
    assert.deepEqual(manifest.config,candidate.config);
    assert.deepEqual(manifest.outcome,candidate.telemetry.end);
    assert.ok(job.result.verified && job.result.fullyDecoded && job.result.resultFrames >= 90);
    assert.equal(+manifest.mp4.video.nb_read_frames,candidate.config.duration*30);
    assert.equal(+manifest.mp4.format.duration,candidate.config.duration);
    console.log(JSON.stringify({ seed:first.seed, duration:candidate.config.duration, ...job.result }));
  }
} finally { await app?.close(); store.close(); }
