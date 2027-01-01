import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { httpError } from "../jobs.mjs";
import { buildPlan, mock, menu } from "../creative/plan.mjs";
import { options, revision, dynamicRevision, revisions, nextBatch } from "./editorial.mjs";
import { search, settings } from "./search.mjs";
import { evaluate } from "./quality.mjs";
import { select } from "./service.mjs";
import { inspect, scoreV2 } from "./insights.mjs";
import { concepts, direct } from "./director.mjs";
import { gamesEN } from "../../src/core/outcome.js";
import { browserEnvironment } from "../browser.mjs";
import { effectMotion } from "./effect-motion.mjs";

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

export function discoveryService(data, store, otherBusy = () => false, environment = browserEnvironment) {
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
    if (row.engine !== data.engineVersion || !revisions.includes(row.revision)) throw httpError(409,"Version obsolète");
  }
  function diverse(row, policy, recent = vault.history().slice(0,2)) {
    return recent.length < 2 || !(
      (policy.requested === "auto" && recent.every(p => p.profile === row.profile)) ||
      (["auto","infection","infection-mobile"].includes(policy.requestedGame) && recent.every(p => p.game === row.game))
    );
  }
  return {
    busy: () => !!active,
    get,
    recent: () => vault.recent().map(r => r.status === "running" ? { ...r, status: get(r.id).status } : r),
    start(input) {
      check();
      const last = vault.recent()[0];
      const deferred = last?.decision === "DEFER" ? last : undefined;
      const policy = options(data, input, vault.history(), deferred);
      const run = { id: randomUUID(), options: policy, engine: data.engineVersion,
        revision: policy.effectBudgets ? dynamicRevision : revision, status: "running", elapsedMs: 0, completed: 0 };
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
    directionFamilies() {
      check();
      const recent = vault.history().slice(0, 2);
      const groups = new Map();
      const runs = new Map();
      for (const row of vault.families(data.engineVersion, environment())) {
        if (!data.games.some(g => g.id === row.game)) continue;
        if (!runs.has(row.run)) runs.set(row.run, get(row.run));
        const run = runs.get(row.run);
        if (run.status !== "completed" || !diverse(row, run.options.decision, recent)) continue;
        const physics = run.options.strata.find(s => s.id === row.family)?.config.physics;
        if (!physics) continue;
        const { game, family, profile, available } = row;
        const key = JSON.stringify([game, family, profile]);
        const option = groups.get(key);
        if (option) option.available += available;
        else groups.set(key, { game, family, profile, available, count: physics.count,
          speed: physics.speed, collisions: physics.collisions,
          effects: physics.schedule?.events.map(event => event.type) });
      }
      return [...groups.values()];
    },
    rank(input) {
      check();
      if (!input || Object.getPrototypeOf(input)!==Object.prototype ||
          Object.entries(input).some(([k,v])=>k!=="weights" && (!["game","profile","family","run"].includes(k) || typeof v!=="string"))) {
        throw httpError(422,"Filtres de classement invalides");
      }
      const items=[];
      const { weights, ...filters }=input;
      const rows = vault.list(new URLSearchParams({ ...filters, limit: "8" }),true,data.engineVersion,environment());
      const dynamic = rows.every(row => row.profile === "dynamic");
      for (const row of rows) {
        if (!diverse(row,get(row.run).options.decision)) continue;
        const { score, insights, motion }=this.rescore(row.id,{ weights });
        const bonus = dynamic && motion ? Math.min(2, Math.max(0,
          ...motion.flatMap(e => e.samples.map(s => s.meanPixels / 12)))) : 0;
        items.push({ id:row.id, family:row.family, game:row.game, seed:row.seed, score, clarity:insights.clarity.value,
          ...(dynamic && motion && { motion, effectBonus: Math.round(bonus * 10) / 10 }) });
      }
      items.sort((a,b)=>b.score.total+(b.effectBonus??0)-a.score.total-(a.effectBonus??0));
      return { items, ...(items.length ? {} : { error:"NO_VALID_CANDIDATE" }) };
    },
    rescore(id, input = {}) {
      check();
      if (!input || Object.getPrototypeOf(input)!==Object.prototype || Object.keys(input).some(k=>k!=="weights")) {
        throw httpError(422,"Options de score invalides");
      }
      const row = vault.candidate(id);
      compatible(row);
      const config = data.validate(JSON.stringify(row.config),true);
      const insights = inspect(data, config, row.telemetry);
      const score = scoreV2(row.telemetry,row.score,insights,input.weights);
      const report = { insights,score,
        ...(config.physics.schedule && { motion: effectMotion(data, config, row.telemetry.tick) }) };
      vault.saveScore(id,report);
      return { id, seed:row.seed, legacy:{ version:1, ...row.score }, ...report };
    },
    select(id, editorial) {
      check();
      const row = vault.candidate(id);
      compatible(row);
      if (row.status !== "ready") throw httpError(409,"Candidat indisponible");
      const run = get(row.run);
      if (!diverse(row,run.options.decision)) throw httpError(409, "Diversité requise après deux productions consécutives");
      const config = data.validate(JSON.stringify(row.config), true);
      if (vault.preflightFailed(config, row.telemetry, data.engineVersion, environment())) {
        throw httpError(409, "PREFLIGHT_MISMATCH");
      }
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
      if (best.telemetry.applied) plan.selection.applied=best.telemetry.applied;
      Object.assign(plan.selection, { vaultId: id, profile: row.profile, family: row.family,
        rarity: row.rarity, reference: row.reference, suspense: row.suspense, revision: row.revision });
      if (editorial !== undefined) {
        if (!editorial || Object.getPrototypeOf(editorial)!==Object.prototype ||
            Object.keys(editorial).some(k=>!["theme","weights","concept"].includes(k)) ||
            (editorial.concept !== undefined && (typeof editorial.concept !== "string" ||
              !Object.hasOwn(concepts, editorial.concept)))) throw httpError(422,"Options de présentation invalides");
        if (editorial.concept) {
          plan.name = concepts[editorial.concept] + " · " + gamesEN[plan.game];
          plan.tiktok.title = plan.name;
          plan.selection.editorialConcept = editorial.concept;
        }
        const { insights, score } = this.rescore(id,{ weights:editorial.weights });
        const presentation = direct(plan,insights,score,editorial.theme);
        Object.assign(plan.selection,{ presentation, scoreV2:score, scoreVersion:2 });
      }
      vault.reserve(id, plan, () => store.save(plan, "vault", data.engineVersion));
      return plan;
    },
  };
}
