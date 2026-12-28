import { randomUUID } from "node:crypto";
import { httpError } from "../jobs.mjs";
import { search, settings, validateParameters } from "./search.mjs";

export function select(data, plan, id, options, report, preview) {
  const best = report.best;
  const { end, bins } = best.telemetry;
  if (preview) best.config.duration = 65;
  const config = data.validate(JSON.stringify(best.config), true);
  const index = bins.reduce((i, b, j) => b.changes > bins[i].changes ? j : i, 0);
  return { ...plan, requiresSearch: false, seed: config.seed, config, focusColor: data.simulation(config).balls[0].color,
    expectedHighlight: { second: index, events: bins[index].changes, type: "changes" },
    selection: { searchId: id, end, score: best.score, celebration: options.celebration,
      explored: report.explored, valid: report.valid, preview, locale: "en" } };
}

// Single admission slot per Factory. Worker scheduling never determines ranking.
export function createSearchService(data, store, otherBusy = () => false) {
  const tasks = new Map();
  let active;
  function submit(input, preview = false) {
    if (!store) throw httpError(503, "Historique indisponible");
    if (active || otherBusy()) throw httpError(429, "Recherche déjà en cours");
    if (!input || typeof input.conceptId !== "string") throw httpError(422, "Concept requis");
    const { conceptId, ...raw } = input;
    const draft = store.draft(conceptId);
    if (!draft.requiresSearch || draft.selection) throw httpError(409, "Concept non disponible");
    const options = settings(raw, draft.seed);
    validateParameters(draft.game, options.parameters);
    if (draft.preview && !preview) throw httpError(409, "Aperçu réservé au workflow historique");
    const history = store.previous(draft.game);
    const id = randomUUID();
    const controller = new AbortController();
    const task = { id, conceptId, status: "running", completed: 0, total: options.count };
    if (tasks.size >= 50) tasks.delete(tasks.keys().next().value);
    tasks.set(id, task);
    const start = performance.now();
    const done = (async () => {
      const report = await search(data, draft.config, options, {
        signal: controller.signal, history, progress: n => { task.completed = n; },
      });
      controller.signal.throwIfAborted();
      report.elapsedMs = Math.round(performance.now() - start);
      report.base = draft.config;
      task.summary = { explored: report.explored, valid: report.valid, reasons: report.reasons };
      if (report.best) {
        const plan = select(data, draft, id, options, report, preview);
        store.record(id, plan, options, report);
        task.plan = plan;
        task.status = "completed";
      } else {
        store.record(id, draft, options, report);
        task.status = "failed";
        task.error = "NO_VALID_CANDIDATE";
      }
    })().catch(error => {
      task.status = "failed";
      task.error = controller.signal.aborted ? "SEARCH_CANCELLED" :
        error.message === "SEARCH_TIMEOUT" ? error.message : "SEARCH_FAILED";
    }).finally(() => {
      task.elapsedMs = Math.round(performance.now() - start);
      active = undefined;
    });
    active = { controller, task, done };
    return active;
  }
  return {
    busy: () => !!active,
    add(text) {
      let input;
      try { input = JSON.parse(text); } catch { throw httpError(400, "JSON illisible"); }
      return submit(input).task;
    },
    // V2.6 clients require a fixed 65 s clip. Keep it a non-publishable
    // preview, with a genuine ending and at least three seconds of celebration.
    async preview(draft) {
      const { task, done } = submit({ conceptId: draft.conceptId, preset: "standard",
        minSeconds: 57, maxSeconds: 62, timeoutMs: 20000 }, true);
      await done;
      if (task.error) throw httpError(422, task.error);
      return task.plan;
    },
    get: id => tasks.get(id),
    async cancel(id) {
      if (!active || active.task.id !== id) throw httpError(409, "Recherche non active");
      const { task, done, controller } = active;
      controller.abort();
      await done;
      return task;
    },
    async close() {
      active?.controller.abort();
      await active?.done;
    },
  };
}
