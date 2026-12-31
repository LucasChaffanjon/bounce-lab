import { writeFile, link, unlink, rmdir, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { run, toolsInfo, convert, validateMP4 } from "./media.mjs";
import { assertJob, prepareOutput } from "./paths.mjs";
import { renderWebm } from "./browser.mjs";
import { isDeepStrictEqual } from "node:util";

export function verifyOutcome(metadata, selection) {
  if (!selection?.end || metadata.locale !== "en" || !isDeepStrictEqual(metadata.outcome, selection.end) ||
      !isDeepStrictEqual(metadata.applied,selection.applied) ||
      metadata.resultFrames !== metadata.config.duration * 30 - Math.ceil(selection.end.tick / 4) ||
      metadata.resultFrames < selection.celebration * 30) {
    throw Object.assign(Error("RENDER_OUTCOME_MISMATCH"), { exitCode: 4 });
  }
}

export async function fingerprint(file, signal) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk);
  return hash.digest("hex");
}

async function gitInfo(signal) {
  try {
    const commit = await run("git", ["rev-parse", "HEAD"], { signal });
    const dirty = Boolean(await run("git", ["status", "--porcelain"], { signal }));
    return { commit, dirty };
  } catch { return null; }
}

export async function produce({ text, output: name, sample, signal, selection, cpu = false, keepWebm = false,
  log = () => {}, progress = () => {} }) {
  let stage = 2;
  let paths;
  const start = performance.now();

  const metadata = { productionVersion: "2.4.0", startedAt: new Date().toISOString() };
  const json = obj => JSON.stringify(obj, null, 2) + "\n";
  try {
    signal.throwIfAborted();
    paths = await prepareOutput(name);
    const { output, report, job } = paths;
    const webm = path.join(job, "source.webm");
    stage = 3;
    metadata.tools = await toolsInfo(signal);
    metadata.git = await gitInfo(signal);
    progress({ phase: "simulation" });
    log("Simulation et rendu WebM");
    metadata.preflight={};
    metadata.selection=selection;
    progress({ phase:"preflight" });
    const rendered = await renderWebm(text, sample, webm, signal, log, progress, selection, metadata.preflight);
    Object.assign(metadata, rendered.manifest, {
      browser: rendered.browser, renderMs: rendered.renderMs,
      webm: { bytes: rendered.bytes, sha256: await fingerprint(webm, signal) },
    });
    if (selection) verifyOutcome(metadata, selection);
    progress({ phase: "mp4" });
    const conversionStart = performance.now();
    const result = await convert(webm, job, metadata.config, {
      cpu, nvencListed: metadata.tools.nvencListed, signal, log,
    });
    metadata.conversionMs = performance.now() - conversionStart;
    metadata.encoder = result.encoder;
    metadata.encoderOptions = result.options;
    metadata.attempts = result.attempts;
    stage = 4;
    progress({ phase: "validation" });
    log("Validation FFprobe et décodage intégral H.264 + AAC");
    const validationStart = performance.now();
    metadata.mp4 = await validateMP4(result.path, metadata.config, signal);
    if (selection) {
      verifyOutcome(metadata, selection);
      metadata.selection = selection;
      if (selection.presentation) {
        if (!isDeepStrictEqual(metadata.presentation, selection.presentation)) throw Error("PRESENTATION_MISMATCH");
        metadata.jobId = path.basename(output, ".mp4");
        metadata.creativePlan = selection.creativePlan;
      }
      metadata.outcomeVerified = true;
    }
    metadata.mp4.sha256 = await fingerprint(result.path, signal);
    if (selection?.presentation) metadata.videoId = metadata.mp4.sha256;
    metadata.mp4.file = name;
    metadata.validationMs = performance.now() - validationStart;
    metadata.totalMs = performance.now() - start;
    const manifest = path.join(job, "manifest.json");
    await assertJob(job);
    await writeFile(manifest, json(metadata), { flag: "wx" });
    signal.throwIfAborted();
    // Exclusive hard links on the same volume. Never replace a concurrent output.
    await link(manifest, report);
    try { await link(result.path, output); }
    catch (error) { await unlink(report); throw error; }
    log("MP4 validé (" + result.encoder + ") — " + output);
    log("Manifeste — " + report);
    try {
      for (const name of await readdir(job)) {
        if (["libx264.mp4", "h264_nvenc.mp4", "manifest.json"].includes(name)) await unlink(path.join(job, name));
      }
      if (keepWebm) log("WebM — " + webm);
      else { await unlink(webm); await rmdir(job); }
    } catch (error) { log("Nettoyage incomplet — " + error.message); }
    return metadata;
  } catch (error) {
    const exitCode = signal.aborted ? 130 : error.exitCode ?? stage;
    const message = signal.aborted ? "Interrompu" : error.message;
    if (paths) {
      log("Diagnostic — " + paths.job);
      await assertJob(paths.job).then(() => writeFile(path.join(paths.job, "failure.json"),
        json({ ...metadata, error: message, exitCode }), { flag: "wx" }))
        .catch(err => log(err.message));
    }
    const mismatch = message === "PREFLIGHT_MISMATCH" ? metadata.preflight : undefined;
    throw Object.assign(new Error(message, { cause: error }), { exitCode, mismatch });
  }
}
