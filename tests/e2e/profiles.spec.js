import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import example from "../../examples/plinko.json" with { type: "json" };

test("migration v1, persistance du profil, refus de codec et reprise", async ({ page }) => {
  const legacy = structuredClone(example);
  delete legacy.export.profile;
  await page.goto("/");
  await expect(page.locator(".game-item")).toHaveCount(18);
  await page.evaluate(c => localStorage.setItem("bounce-lab.config.v1", JSON.stringify(c)), legacy);
  await page.reload();
  await expect(page.locator("#seed")).toHaveValue(example.seed);
  await expect(page.locator("#profile")).toHaveValue("sd30");
  await page.locator("#profile").selectOption("fullhd60");
  await page.reload();
  await expect(page.locator("#profile")).toHaveValue("fullhd60");
  const download = page.waitForEvent("download");
  await page.locator("#export-config").click();
  const c = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(c.export).toMatchObject({ profile: "fullhd60", width: 1080, height: 1920, fps: 60 });
  await page.evaluate(() => {
    window.support = VideoEncoder.isConfigSupported;
    VideoEncoder.isConfigSupported = async () => ({ supported: false });
  });
  await page.locator("#record").click();
  await expect(page.locator("#status")).toContainText("1080 × 1920 à 60 images/s non pris en charge");
  await expect(page.locator("#profile")).toBeEnabled();
  await page.evaluate(() => { VideoEncoder.isConfigSupported = window.support; });
  const video = page.waitForEvent("download");
  await page.locator("#record").click();
  await expect(page.locator("progress")).toBeVisible();
  await expect(page.locator("progress")).toHaveAttribute("max", "300");
  await expect(page.locator("#status")).toContainText("/300 images");
  expect((await video).suggestedFilename()).toMatch(/\.webm$/);
  await expect(page.locator("progress")).toBeHidden();
  await expect(page.locator("#canvas")).toHaveAttribute("width", "540");
  await expect(page.locator("#canvas")).toHaveAttribute("height", "960");
});

for (const id of ["sd30", "hd30", "fullhd30", "fullhd60"]) {
  test("décodage, cadence, cadrage et progression " + id, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".game-item")).toHaveCount(18);
    const result = await page.evaluate(async ({ id, example }) => {
      const { inspectVideo } = await import("/tests/decode.js");
      const { renderConfiguration } = await import("/src/core/recorder.js");
      const { profiles } = await import("/src/core/config.js");
      const tracks = await (await fetch("/rhythm-tracks.json")).json();
      const p = profiles.find(p => p.profile === id);
      const canvas = document.querySelector("#canvas");
      const before = canvas.toDataURL();
      const progress = [];
      const { blob, manifest } = await renderConfiguration({ ...example, export: p }, {
        tracks, onProgress: event => progress.push(event),
      });
      const { png, thumb, ...data } = await inspectVideo(blob, p.fps);
      const img = new Image();
      img.src = png;
      await img.decode();
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.canvas.width = 540;
      ctx.canvas.height = 960;
      ctx.drawImage(img, 0, 0, 540, 960);
      // Logical coordinates of two opposite pegs, two dividers and the heading.
      const marks = [[70, 225], [478, 745], [25, 870], [515, 870]];
      const framing = marks.every(([x,y]) => ctx.getImageData(x,y,1,1).data[2] > 120)
        && ctx.getImageData(24, 24, 75, 20).data.some((v,i) => i % 4 === 1 && v > 150);
      const steps = progress.filter(x => x.phase === "Vidéo");
      return { ...data, framing, unchanged: before === canvas.toDataURL(),
        profile: manifest.profile, phases: [...new Set(progress.map(x => x.phase))],
        complete: steps.length === data.frames && steps.every((x,i) =>
          x.total === data.frames && x.completed === i + 1 && x.elapsedMs >= (steps[i-1]?.elapsedMs ?? 0)) };
    }, { id, example });
    const [width, height] = id === "sd30" ? [540,960] : id === "hd30" ? [720,1280] : [1080,1920];
    expect(result).toMatchObject({ width, height, profile: id, video: "vp8", audio: "opus",
      frames: id === "fullhd60" ? 300 : 150, framing: true, unchanged: true, complete: true,
      phases: ["Préparation", "Vidéo", "Audio", "Finalisation", "Terminé"] });
    expect(result.maxError).toBeLessThan(0.0011);
    expect(result.duration).toBeCloseTo(5, 1);
    expect(result.audioEnd).toBeCloseTo(5, 1);
  });
}
