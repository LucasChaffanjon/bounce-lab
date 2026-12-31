import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { createStore } from "../scripts/creative/store.mjs";
import { startFactory } from "../scripts/factory-api.mjs";
import { localInput } from "../scripts/paths.mjs";

import { catalog } from "../scripts/factory-api.mjs";
import { discoveryService } from "../scripts/intelligence/discovery.mjs";
import { outputDirectory } from "../scripts/paths.mjs";
import { existsSync } from "node:fs";

const dir=await outputDirectory("renders/mission-009c");
const filename=dir+"/dynamic-v1.sqlite";
if (!existsSync(filename)) {
  const db=createStore(filename);
  try {
    const service=discoveryService(await catalog(),db);
    for (const [seed,game,count,profile] of [["pace","infection-fast",5000,"classic"],
      ["mobile","infection-mobile",600,"suspense"],["events","infection-mobile",1200,"dynamic"]]) {
      const r=await service.wait(service.start({seed,game,count,preset:"extreme",profile}).id);
      console.log(r.elapsedMs,r.summary.map(x=>[x.family,x.tested,x.valid,x.eligible]));
    }
  } finally { db.close(); }
}
const file = await localInput("renders/mission-009c/dynamic-v1.sqlite",".sqlite");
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
  for (const seed of ["pace-fast-3-1691","mobile-v2-4-117","events-v2-4-d0-39","pace-fast-3-417","events-v2-4-d1-87"]) {
    const first = store.vault.list(new URLSearchParams({limit:100})).find(r=>r.seed===seed);
    if (!first) { console.log(seed,"unavailable"); continue; }
    const route = "/vault/" + first.id;
    const candidate = await request(route);
    const plan = await request(route + "/direct", {});
    console.log(JSON.stringify(plan.selection.presentation.annotations));
    let job = await request("/jobs", plan.config, { "X-Bounce-Concept-Id":plan.conceptId });
    console.log("Rendering", first.seed, job.id);
    while (["queued","running"].includes(job.status)) {
      await wait(1000);
      job = await request("/jobs/" + job.id);
    }
    assert.equal(job.status,"completed",job.error);
    assert.equal((await request(route)).status,"produced");
    const manifest = JSON.parse(await readFile(job.result.manifest,"utf8"));
    assert.deepEqual(manifest.applied,candidate.telemetry.applied);
    assert.equal(manifest.videoId,job.result.sha256);
    assert.equal(manifest.jobId,job.id);
    assert.equal(manifest.creativePlan.conceptId,plan.conceptId);
    assert.deepEqual(manifest.presentation,plan.selection.presentation);
    assert.deepEqual(manifest.config,candidate.config);
    assert.deepEqual(manifest.outcome,candidate.telemetry.end);
    assert.ok(job.result.verified && job.result.fullyDecoded && job.result.resultFrames >= 90);
    assert.equal(+manifest.mp4.video.nb_read_frames,candidate.config.duration*30);
    assert.equal(+manifest.mp4.format.duration,candidate.config.duration);
    console.log(JSON.stringify({ seed:first.seed, duration:candidate.config.duration, ...job.result }));
  }
} finally { await app?.close(); store.close(); }
