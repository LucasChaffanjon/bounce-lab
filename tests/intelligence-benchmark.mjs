import { catalog } from "../scripts/factory-api.mjs";
import { search, budgets } from "../scripts/intelligence/search.mjs";
import { outputDirectory } from "../scripts/paths.mjs";
import { writeFile } from "node:fs/promises";
import base from "../examples/plinko-65s.json" with { type: "json" };

const data = await catalog();
const dir = await outputDirectory("renders/mission-008");
const stamp = Date.now();
for (const [preset, count] of Object.entries(budgets)) {
  const start = performance.now(), cpu = process.cpuUsage(), rss = process.memoryUsage.rss();
  let peak = rss;
  const sample = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 50);
  let result;
  try {
    result = await search(data, { ...base, game: "color-infection-v2", rhythmTrack: null },
      { seed: "studio008", preset }, { progress: n => { if (n % 50 === 0) console.log(n + "/" + count); } });
  } finally { clearInterval(sample); }
  const elapsedMs = performance.now() - start;
  const delta = process.cpuUsage(cpu);
  const { rows, best, ...summary } = result;
  const report = { preset, elapsedMs, cpuMs: (delta.user + delta.system) / 1000, rss, peak,
    ...summary, seed: best?.config.seed, end: best?.telemetry.end, score: best?.score };
  console.log(JSON.stringify(report));
  await writeFile(dir + "/" + stamp + "-" + preset + ".json", JSON.stringify({ report, rows }), { flag: "wx" });
}
