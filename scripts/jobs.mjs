import { randomUUID } from "node:crypto";
import { produce } from "./production.mjs";

export const limits = Object.freeze({
  waiting: 4, history: 100, bodyBytes: 32768, balls: 32, seconds: 65, productionSeconds: 90,
  seed: 128, notes: 2048, timeoutMs: 15 * 60 * 1000,
});

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export function createQueue(worker = produce, timeoutMs = limits.timeoutMs, history) {
  const jobs = new Map();
  const waiting = [];
  const finished = [];
  const shutdown = new AbortController();
  let active;

  function finish(job, state, error = null, mismatch) {
    job.status = state;
    job.error = error;
    job.finishedAt = new Date().toISOString();
    if (history) {
      try { history.finish(shutdown.signal.aborted && state==="failed" ? {...job,status:"interrupted"} : job, mismatch); }
      catch { console.warn("Historique créatif indisponible pour le travail " + job.id); }
    }
    finished.push(job.id);
    if (finished.length > limits.history) jobs.delete(finished.shift());
  }

  async function processOne({ job, text, selection }) {
    const signal = AbortSignal.any([shutdown.signal, AbortSignal.timeout(timeoutMs)]);
    job.status = "running";
    job.startedAt = new Date().toISOString();
    job.progress = { phase: "preparation" };
    const base = "renders/factory/" + job.id;
    try {
      history?.finish(job);
      const metadata = await worker({
        text, output: base + ".mp4", cpu: true, signal, selection,
        progress: value => { job.progress = value; },
      });
      job.result = {
        video: base + ".mp4", manifest: base + ".manifest.json",
        sha256: metadata.mp4.sha256, bytes: Number(metadata.mp4.format.size),
        encoder: metadata.encoder, totalMs: metadata.totalMs,
        fullyDecoded: metadata.mp4.fullyDecoded === true,
        ...(selection && { outcome: metadata.outcome, resultFrames: metadata.resultFrames,
          verified: metadata.outcomeVerified === true, searchId: selection.searchId }),
      };
      job.progress = { phase: "completed" };
      finish(job, "completed");
    } catch (error) {
      // Never return child-process stderr, credentials or absolute paths over HTTP.
      const reason = shutdown.signal.aborted ? "Arrêt du service"
        : signal.aborted ? "Délai de production dépassé"
        : error.message === "PREFLIGHT_MISMATCH" ? error.message
        : error.exitCode === 2 ? "Configuration ou destination refusée"
        : error.exitCode === 4 ? "Validation ou publication MP4 impossible"
        : "Échec de production pendant " + job.progress.phase;
      finish(job, "failed", reason, reason === "PREFLIGHT_MISMATCH" ? error.mismatch : undefined);
    }
  }

  function pump() {
    if (active || !waiting.length || shutdown.signal.aborted) return;
    active = processOne(waiting.shift()).finally(() => {
      active = undefined;
      pump();
    });
  }

  return {
    add(config, conceptId) {
      if (shutdown.signal.aborted) throw httpError(503, "Arrêt en cours");
      if (waiting.length >= limits.waiting) throw httpError(429, "File pleine");
      const job = {
        id: randomUUID(), status: "queued", createdAt: new Date().toISOString(),
        progress: { phase: "queued" }, error: null, result: null,
      };
      let selection;
      if (conceptId !== undefined) {
        if (!history) throw httpError(503, "Historique indisponible");
        job.conceptId = conceptId;
        const plan = history.attach(conceptId, config, job.id,job);
        config = plan.config;
        selection = plan.selection?.presentation ? { ...plan.selection, creativePlan:plan } : plan.selection;
      } else history?.enqueue(job,config);
      jobs.set(job.id, job);
      waiting.push({ job, text: JSON.stringify(config), selection });
      const accepted = { ...job };
      pump();
      return accepted;
    },
    count: () => Number(!!active)+waiting.length,
    get: id => jobs.get(id) ?? history?.job(id),
    async close() {
      shutdown.abort();
      for (const { job } of waiting.splice(0)) finish(job, "failed", "Arrêt du service");
      await active;
    },
  };
}
