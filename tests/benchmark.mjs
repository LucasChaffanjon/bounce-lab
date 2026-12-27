import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { existsSync } from "node:fs";
import { mkdir, writeFile, stat } from "node:fs/promises";
import example from "../examples/plinko.json" with { type: "json" };

const dir = "renders/mission-004/" + Date.now();
await mkdir(dir, { recursive: true });
console.log(dir);
const server = await createServer({ server: { host: "127.0.0.1", port: 5191, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    channel: existsSync("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe") ? "msedge" : "chromium",
    args: ["--enable-precise-memory-info"],
  });
  console.log(browser.version());
  const page = await browser.newPage();
  page.on("response", r => { if (!r.ok()) console.log(r.status(), r.url()); });
  page.on("console", msg => console.log(msg.text()));
  await page.goto(server.resolvedUrls.local[0]);
  await page.evaluate(() => {
    const file = document.createElement("input");
    file.id = "verify";
    file.type = "file";
    document.body.append(file);
  });
  for (const [id, seconds] of [["sd30",5], ["hd30",5], ["fullhd30",5], ["fullhd60",5], ["fullhd30",65]]) {
    const name = dir + "/" + id + "-" + seconds;
    const result = await page.evaluate(async ({ id, seconds, example }) => {
      const { profiles } = await import("/src/core/config.js");
      const { renderConfiguration } = await import("/src/core/recorder.js");
      const tracks = await (await fetch("/rhythm-tracks.json")).json();
      const config = { ...example, duration: seconds, export: profiles.find(p => p.profile === id) };
      let maxHeap = 0;
      const start = performance.now();
      const { blob, manifest } = await renderConfiguration(config, { tracks, onProgress(p) {
        maxHeap = Math.max(maxHeap, performance.memory?.usedJSHeapSize ?? 0);
        if (p.completed && p.completed % 300 === 0 && p.phase === "Vidéo") console.log(id, p.completed, p.elapsedMs);
      } });
      const ms = performance.now() - start;
      window.rendered = blob;
      return { ms, bytes: blob.size, maxHeap, manifest };
    }, { id, seconds, example });
    console.log(name, result.ms, result.bytes, result.maxHeap);
    await writeFile(name + ".json", JSON.stringify(result, null, 2));
    const download = page.waitForEvent("download");
    await page.evaluate(() => {
      const a = document.createElement("a");
      a.download = "test.webm";
      a.href = URL.createObjectURL(window.rendered);
      a.click();
      window.url = a.href;
    });
    await (await download).saveAs(name + ".webm");
    if ((await stat(name + ".webm")).size !== result.bytes) throw Error("Taille différente");
    await page.evaluate(() => {
      URL.revokeObjectURL(window.url);
      window.rendered = null;
    });
    await page.locator("#verify").setInputFiles(name + ".webm");
    const { png, thumb, ...decoded } = await page.evaluate(async fps => {
      const { inspectVideo } = await import("/tests/decode.js");
      return inspectVideo(document.querySelector("#verify").files[0], fps);
    }, result.manifest.config.export.fps);
    console.log(decoded);
    await writeFile(name + ".json", JSON.stringify({ ...result, decoded }, null, 2));
    for (const [suffix, data] of [["", png], ["-thumb", thumb]]) {
      await writeFile(name + suffix + ".png", Buffer.from(data.split(",")[1], "base64"));
    }
    const p = result.manifest.config.export;
    if (decoded.frames !== seconds * p.fps || decoded.maxError > 0.0011 ||
        decoded.width !== p.width || decoded.height !== p.height || decoded.video !== "vp8" ||
        decoded.audio !== "opus" || !decoded.audioBlocks || Math.abs(decoded.audioEnd - seconds) > 0.05 ||
        Math.abs(decoded.duration - seconds) > 0.05) process.exitCode = 1;
  }
} finally {
  await browser?.close();
  await server.close();
}
