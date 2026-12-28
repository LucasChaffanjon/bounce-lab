import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import { catalog } from "../scripts/factory-api.mjs";
import { createStore } from "../scripts/creative/store.mjs";
import { outputDirectory } from "../scripts/paths.mjs";
import { discoveryService } from "../scripts/intelligence/discovery.mjs";

const data = await catalog();
const dir = path.join(await outputDirectory("renders/mission-009a"), String(Date.now()));
await mkdir(dir);
console.log(dir);
const store = createStore(path.join(dir, "study.sqlite"));
const service = discoveryService(data, store);
const report = [];
try {
  for (const [preset,profile] of [["deep","classic"],["advanced","suspense"],["extreme","rare"]]) {
    const start = performance.now(), cpu = process.cpuUsage();
    const before = process.memoryUsage.rss();
    let peak = before;
    const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 50);
    try {
      const job = service.start({ seed: "lab009a-" + preset, game: "infection", preset, profile });
      const run = await service.wait(job.id);
      if (run.status !== "completed") throw Error(run.error);
      const usage = process.cpuUsage(cpu);
      const metrics = { wallMs: Math.round(performance.now()-start), before, peak, cpuMs: (usage.user+usage.system)/1000 };
      console.log(preset, metrics, run.summary.map(s => [s.family, s.tested, s.valid, s.eligible]));
      const shortlist = run.summary.map(s => store.vault.list(new URLSearchParams({ run: run.id, family: s.family, limit: 3 })));
      report.push({ run, metrics, shortlist });
      await writeFile(path.join(dir, preset + ".json"), JSON.stringify(report.at(-1),null,2), { flag: "wx" });
    } finally { clearInterval(timer); }
  }
} finally { await service.close(); store.close(); }
