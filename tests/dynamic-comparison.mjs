import { DatabaseSync } from "node:sqlite";
import { catalog } from "../scripts/factory-api.mjs";
import { localInput } from "../scripts/paths.mjs";
import { observe } from "../src/core/telemetry.js";
import { reject } from "../scripts/intelligence/quality.mjs";
import { settings } from "../scripts/intelligence/search.mjs";

// Re-run each trial with exactly the same seed and base values, without events.
// Count physical eligibility only. Do not rank, reserve or encode these controls.
const data = await catalog();
const file = await localInput("renders/mission-009c/dynamic-v1.sqlite",".sqlite");
const db = new DatabaseSync(file,{readOnly:true});
try {
  const run = JSON.parse(db.prepare("SELECT state FROM discoveries WHERE prefix='events'").get().state);
  if (run.status !== "completed" || run.engine !== data.engineVersion) throw Error("Étude incompatible");
  const results = [];
  for (const s of run.options.strata) {
    const trials = db.prepare("SELECT * FROM trials WHERE run=? AND family=?").all(run.id,s.id);
    const config = structuredClone(s.config);
    delete config.physics.schedule;
    const counts = { family:s.id, trials:trials.length, classic:0, dynamic:0, both:0, changedTick:0 };
    for (const row of trials) {
      config.seed = row.seed;
      const t = observe(data.simulation(config),87);
      const accepted = !reject(t,settings({},row.seed));
      if (accepted) counts.classic++;
      if (!row.reason) counts.dynamic++;
      if (accepted && !row.reason) counts.both++;
      if (t.tick !== row.tick) counts.changedTick++;
    }
    results.push(counts);
  }
  console.table(results);
} finally { db.close(); }
