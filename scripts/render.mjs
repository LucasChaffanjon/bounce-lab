import { parseArgs } from "node:util";
import { readFile, writeFile, link, unlink, rmdir, readdir } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { run, toolsInfo, convert, validateMP4 } from "./media.mjs";
import { assertJob, localInput, prepareOutput } from "./paths.mjs";
import { renderWebm } from "./browser.mjs";

const controller = new AbortController();
const { signal } = controller;
for (const name of ["SIGINT", "SIGTERM"]) process.on(name, () => controller.abort());

async function fingerprint(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk);
  return hash.digest("hex");
}

async function gitInfo() {
  try {
    const commit = await run("git", ["rev-parse", "HEAD"], { signal });
    const dirty = Boolean(await run("git", ["status", "--porcelain"], { signal }));
    return { commit, dirty };
  } catch { return null; }
}

let stage = 2;
let paths;
const start = performance.now();
const log = message => console.log("[" + ((performance.now() - start) / 1000).toFixed(1) + " s] " + message);
const metadata = { productionVersion: "2.4.0", startedAt: new Date().toISOString() };
const json = obj => JSON.stringify(obj, null, 2) + "\n";
try {
  const { values } = parseArgs({ options: {
    config: { type: "string" }, output: { type: "string" }, sample: { type: "string" },
    cpu: { type: "boolean" }, "keep-webm": { type: "boolean" },
  } });
  const input = await localInput(values.config, ".json");
  const sample = values.sample && await localInput(values.sample, "");
  const text = await readFile(input, "utf8");
  JSON.parse(text);
  paths = await prepareOutput(values.output);
  const { output, report, job } = paths;
  const webm = path.join(job, "source.webm");
  stage = 3;
  metadata.tools = await toolsInfo(signal);
  metadata.git = await gitInfo();
  log("Simulation et rendu WebM");
  const rendered = await renderWebm(text, sample, webm, signal, log);
  Object.assign(metadata, rendered.manifest, {
    browser: rendered.browser, renderMs: rendered.renderMs,
    webm: { bytes: rendered.bytes, sha256: await fingerprint(webm) },
  });
  const conversionStart = performance.now();
  const result = await convert(webm, job, metadata.config, {
    cpu: values.cpu, nvencListed: metadata.tools.nvencListed, signal, log,
  });
  metadata.conversionMs = performance.now() - conversionStart;
  metadata.encoder = result.encoder;
  metadata.encoderOptions = result.options;
  metadata.attempts = result.attempts;
  stage = 4;
  log("Validation FFprobe et décodage intégral H.264 + AAC");
  const validationStart = performance.now();
  metadata.mp4 = await validateMP4(result.path, metadata.config, signal);
  metadata.mp4.sha256 = await fingerprint(result.path);
  metadata.mp4.file = values.output;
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
  console.log("Manifeste — " + report);
  try {
    for (const name of await readdir(job)) {
      if (["libx264.mp4", "h264_nvenc.mp4", "manifest.json"].includes(name)) await unlink(path.join(job, name));
    }
    if (values["keep-webm"]) console.log("WebM — " + webm);
    else { await unlink(webm); await rmdir(job); }
  } catch (error) { console.warn("Nettoyage incomplet — " + error.message); }
} catch (error) {
  process.exitCode = signal.aborted ? 130 : error.exitCode ?? stage;
  const message = signal.aborted ? "Interrompu" : error.message;
  console.error(message);
  if (paths) {
    console.error("Diagnostic — " + paths.job);
    await assertJob(paths.job).then(() => writeFile(path.join(paths.job, "failure.json"),
      json({ ...metadata, error: message, exitCode: process.exitCode }), { flag: "wx" }))
      .catch(err => console.error(err.message));
  }
}
