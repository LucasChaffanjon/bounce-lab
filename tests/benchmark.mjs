import { withStudio, saveWebm } from "../scripts/browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import example from "../examples/plinko.json" with { type: "json" };

const dir = "renders/mission-004/" + Date.now();
await mkdir(dir, { recursive: true });
console.log(dir);
await withStudio(async (page, version) => {
  console.log(version);
  page.on("response", r => { if (!r.ok()) console.log(r.status(), r.url()); });
  page.on("console", msg => console.log(msg.text()));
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
    await saveWebm(page, name + ".webm", result.bytes);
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
});
