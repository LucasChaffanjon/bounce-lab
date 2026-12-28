import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { httpError } from "../jobs.mjs";
import { buildPlan, mock, menu } from "../creative/plan.mjs";
import { options, revision, nextBatch } from "./editorial.mjs";
import { search, settings } from "./search.mjs";
import { evaluate } from "./quality.mjs";
import { select } from "./service.mjs";

async function execute(data, vault, run, signal) {
  const o = run.options;
  const start = performance.now(), elapsed = run.elapsedMs;
  const deadline = AbortSignal.timeout(o.timeoutMs);
  const stop = AbortSignal.any([signal, deadline]);
  const clock = () => { run.elapsedMs = elapsed + Math.round(performance.now() - start); };
  try {
    while (run.completed < o.count) {
      stop.throwIfAborted();
      run.batch ??= { ...nextBatch(o, o.count - run.completed), done: [] };
      const b = run.batch;
      const s = o.strata.find(a => a.id === b.family);
      const indices = Array.from({ length: b.size }, (_,i) => b.start + i).filter(i => !b.done.includes(i));
      const rows = [];
      try {
        await search(data, s.config, { preset: "deep", count: indices.length, vary: false,
          seed: o.seed + "-" + s.id, timeoutMs: 180000 }, {
          signal: stop, workerCount: o.workers, indices,
          progress(_n, _total, row) {
            rows.push({ ...row, index: indices[row.index] });
            run.completed++;
          },
        });
      } finally {
        for (const row of rows) {
          b.done.push(row.index);
          s.n++;
          if (row.score) { s.valid++; s.points += Math.round(row.score.total * 10); }
        }
        clock();
        vault.checkpoint(run, rows);
      }
      run.batch = null;
    }
    stop.throwIfAborted();
    clock();
    vault.finish(run);
  } catch (error) {
    // Reload only committed counters, including any interrupted partial batch.
    const committed = vault.get(run.id);
    clock();
    committed.elapsedMs = run.elapsedMs;
    committed.status = "interrupted";
    committed.error = signal.aborted ? "SEARCH_CANCELLED" :
      deadline.aborted || error.message === "SEARCH_TIMEOUT" ? "SEARCH_TIMEOUT" : "SEARCH_FAILED";
    vault.save(committed);
    if (committed.error === "SEARCH_FAILED") throw error;
  }
}

export function discoveryService(data, store, otherBusy = () => false) {
  const vault = store?.vault;
  let active;
  function check() {
    if (!vault) throw httpError(503, "Seed Vault indisponible");
    if (active || otherBusy()) throw httpError(429, "Recherche déjà en cours");
  }
  function launch(run) {
    const controller = new AbortController();
    const done = execute(data, vault, run, controller.signal).finally(() => { active = null; });
    done.catch(() => console.warn("Découverte interrompue " + run.id));
    active = { controller, run, done };
    return run;
  }
  function get(id) {
    if (!vault) throw httpError(503, "Seed Vault indisponible");
    if (active?.run.id === id) return active.run;
    const run = vault.get(id);
    if (!run) throw httpError(404, "Découverte inconnue");
    if (run.status === "running") Object.assign(run, { status: "interrupted", error: "PROCESS_STOPPED" });
    return run;
  }
  function compatible(row) {
    if (row.engine !== data.engineVersion || row.revision !== revision) throw httpError(409,"Version obsolète");
  }
  return {
    busy: () => !!active,
    get,
    recent: () => vault.recent().map(r => r.status === "running" ? { ...r, status: get(r.id).status } : r),
    start(input) {
      check();
      const last = vault.recent()[0];
      const deferred = last?.decision === "DEFER" ? last : undefined;
      const run = { id: randomUUID(), options: options(data, input, vault.history(), deferred), engine: data.engineVersion,
        revision, status: "running", elapsedMs: 0, completed: 0 };
      vault.start(run);
      return launch(run);
    },
    resume(id, input) {
      check();
      const run = get(id);
      compatible(run);
      if (run.status !== "interrupted") throw httpError(409,"Recherche non interrompue");
      if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
          Object.keys(input).some(k => k !== "timeoutMs") ||
          ("timeoutMs" in input && (!Number.isInteger(input.timeoutMs) || input.timeoutMs < 1 || input.timeoutMs > 43200000))) {
        throw httpError(422,"Délai invalide");
      }
      run.options.timeoutMs = input.timeoutMs ?? run.options.timeoutMs;
      run.status = "running";
      delete run.error;
      if (run.batch && run.batch.done.length === run.batch.size) run.batch = null;
      vault.save(run);
      return launch(run);
    },
    async cancel(id) {
      if (active?.run.id !== id) throw httpError(409,"Recherche non active");
      active.controller.abort();
      await active.done;
      return get(id);
    },
    async wait(id) {
      if (active?.run.id === id) await active.done;
      return get(id);
    },
    async close() {
      active?.controller.abort();
      await active?.done.catch(() => {});
    },
    select(id) {
      check();
      const row = vault.candidate(id);
      compatible(row);
      if (row.status !== "ready") throw httpError(409,"Candidat indisponible");
      const run = get(row.run);
      const recent = vault.history().slice(0, 2);
      const policy = run.options.decision;
      if (recent.length === 2 && (
        (policy.requested === "auto" && recent.every(p => p.profile === row.profile)) ||
        (["auto", "infection"].includes(policy.requestedGame) && recent.every(p => p.game === row.game))
      )) throw httpError(409, "Diversité requise après deux productions consécutives");
      const config = data.validate(JSON.stringify(row.config), true);
      const limits = settings({}, config.seed);
      const best = evaluate(data, config, limits, []);
      if (best.reason || !isDeepStrictEqual(best.telemetry, row.telemetry) ||
          !isDeepStrictEqual(best.score, row.score) || !isDeepStrictEqual(best.config, config)) {
        throw httpError(409,"Simulation non reproductible");
      }
      const m = menu(data, "production", store.context("production"), config.game);
      const option = m.options[Number(config.physics.count > 6)];
      const draft = buildPlan(data, m, { ...mock(m), seed: option.config.seed, color: option.colors[0],
        trails: config.visual.trails }, randomUUID());
      const plan = select(data, draft, run.id, limits, { best, explored: run.completed, valid: run.valid }, false);
      plan.preview = false;
      Object.assign(plan.selection, { vaultId: id, profile: row.profile, family: row.family,
        rarity: row.rarity, reference: row.reference, suspense: row.suspense, revision });
      vault.reserve(id, plan, () => store.save(plan, "vault", data.engineVersion));
      return plan;
    },
  };
}
