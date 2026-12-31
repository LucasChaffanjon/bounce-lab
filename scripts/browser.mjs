import { chromium } from "@playwright/test";
import playwright from "@playwright/test/package.json" with { type: "json" };
import { preflight } from "./preflight.mjs";
import { createServer } from "vite";
import { existsSync, realpathSync, statSync } from "node:fs";
import { stat } from "node:fs/promises";
import { cpus, release, version } from "node:os";
import path from "node:path";
import { assertJob, root } from "./paths.mjs";

const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browserChannel = () => existsSync(edge) ? "msedge" : "chromium";

export function browserEnvironment(channel = browserChannel()) {
  try {
    const executable = realpathSync(channel === "msedge" ? edge : chromium.executablePath());
    const { size, mtimeMs, ctimeMs } = statSync(executable);
    return JSON.stringify({ platform: process.platform, arch: process.arch, os: release(), build: version(),
      cpu: cpus()[0]?.model, node: process.version, v8: process.versions.v8, playwright: playwright.version,
      channel, executable, size, mtimeMs, ctimeMs });
  } catch { return null; }
}

export async function withStudio(task, signal) {
  const server = await createServer({
    root, configFile: false, logLevel: "error",
    server: { host: "127.0.0.1", port: 5191, watch: null, hmr: false },
  });
  let browser;
  const close = () => browser?.close().catch(() => {});
  try {
    signal?.throwIfAborted();
    await server.listen();
    const channel = browserChannel();
    const environment = browserEnvironment(channel);
    browser = await chromium.launch({
      channel,
      args: ["--enable-precise-memory-info"],
      handleSIGINT: false, handleSIGTERM: false,
    });
    signal?.addEventListener("abort", close, { once: true });
    signal?.throwIfAborted();
    const page = await browser.newPage();
    await page.goto(server.resolvedUrls.local[0]);
    return await task(page, browser.version(), environment === browserEnvironment(channel) ? environment : null);
  } finally {
    signal?.removeEventListener("abort", close);
    try { await browser?.close(); }
    finally { await server.close(); }
  }
}

// Playwright transfers the browser download to disk without serializing video bytes.
export async function saveWebm(page, target, bytes) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.evaluate(() => {
      const a = document.createElement("a");
      a.download = "bounce-lab.webm";
      a.href = URL.createObjectURL(window.rendered);
      window.url = a.href;
      a.click();
    }),
  ]);
  await download.saveAs(target);
  if ((await stat(target)).size !== bytes) throw Error("Taille du WebM incorrecte");
  await page.evaluate(() => {
    URL.revokeObjectURL(window.url);
    window.rendered = null;
  });
}

export async function renderWebm(text, sample, target, signal, log, progress = () => {}, selection, report={}) {
  return withStudio(async (page, browser, environment) => {
    report.browser=browser;
    report.environment=environment;
    await preflight(page,text,selection,report);
    const presentation=selection?.presentation;
    page.on("console", msg => {
      const match = /^WebM (.+) (\d+)\/(\d+)$/.exec(msg.text());
      if (match) {
        log(msg.text());
        progress({ phase: "webm", detail: match[1], completed: +match[2], total: +match[3] });
      }
    });
    if (sample) {
      await page.evaluate(() => {
        const input = document.createElement("input");
        input.type = "file";
        input.id = "local-resource";
        document.body.append(input);
      });
      await page.locator("#local-resource").setInputFiles(sample);
    }
    const result = await page.evaluate(async ({ text, presentation }) => {
      const { loadConfig, validatePreset, resolveTrack } = await import("/src/core/config.js");
      const { renderConfiguration } = await import("/src/core/recorder.js");
      const tracks = await (await fetch("/rhythm-tracks.json")).json();
      const presets = await (await fetch("/musics.json")).json();
      const sampleFile = document.querySelector("#local-resource")?.files[0];
      let config;
      try {
        config = loadConfig(text);
        resolveTrack(config, tracks);
        validatePreset(config, presets);
        if (config.audio.audioMode === "sample" && !sampleFile) throw Error("Option --sample requise");
      } catch (error) { return { invalid: error.message }; }
      const start = performance.now();
      const { blob, manifest } = await renderConfiguration(config, {
        tracks, presets, sampleFile, presentation,
        onProgress({ phase, completed, total }) {
          if (phase !== "Vidéo" || completed % 30 === 0 || completed === total) {
            console.log("WebM " + phase + " " + completed + "/" + total);
          }
        },
      });
      window.rendered = blob;
      return { renderMs: performance.now() - start, bytes: blob.size, manifest };
    }, { text, presentation });
    if (result.invalid) throw Object.assign(Error(result.invalid), { exitCode: 2 });
    await assertJob(path.dirname(target));
    await saveWebm(page, target, result.bytes);
    return { ...result, browser };
  }, signal);
}
