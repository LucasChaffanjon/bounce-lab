import { readFile } from "node:fs/promises";
import example from "../../examples/plinko.json" with { type: "json" };
import { test, expect } from "@playwright/test";

test("le studio sélectionne les 19 jeux et anime le canvas", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  const games = page.locator(".game-item");
  await expect(games).toHaveCount(19);
  await expect(page.locator("#canvas")).toBeVisible();
  for (let i = 0; i < 19; i++) {
    const item = games.nth(i);
    const title = await item.locator(".game-title").innerText();
    await item.click();
    await expect(item).toHaveClass(/active/);
    await expect(page.locator("#current-title")).toHaveText(title.replace(/ · VS$/, ""));
  }

  await games.filter({ hasText: "Color Infection V1" }).click();
  const snapshot = () => page.locator("#canvas").evaluate(canvas => canvas.toDataURL());
  const before = await snapshot();
  await page.locator("#play").click();
  await expect(page.locator("#status")).toContainText("Simulation en cours");
  await expect.poll(async () => (await snapshot()) !== before).toBe(true);
  await page.locator("#play").click();
  await expect(page.locator("#status")).toContainText("En pause");
  expect(errors).toEqual([]);
});

test("seed saisie, copiée, générée et rejouée après reset", async ({ page }) => {
  // Ne pas écraser le presse-papiers de la personne qui lance la suite.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.copiedSeed = text; } },
    });
  });
  await page.goto("/");
  await page.locator(".game-item").filter({ hasText: "Plinko" }).click();
  const seed = page.locator("#seed");
  const image = () => page.locator("#canvas").evaluate(c => c.toDataURL());
  await expect(seed).toHaveValue(/^\d+$/);
  await seed.fill("  labo-42  ");
  await seed.press("Enter");
  await expect(seed).toHaveValue("labo-42");
  const start = await image();
  await page.locator("#copy-seed").click();
  await expect.poll(() => page.evaluate(() => window.copiedSeed)).toBe("labo-42");
  await page.locator("#play").click();
  await expect.poll(async () => (await image()) !== start).toBe(true);
  await page.locator("#play").click();
  await page.locator("#reset").click();
  expect((await image()) === start).toBe(true);
  await page.locator("#new-seed").click();
  await expect(seed).toHaveValue(/^\d+$/);
  expect((await image()) === start).toBe(false);
  await seed.fill("");
  await page.locator("#play").click();
  await expect(seed).toHaveValue(/^\d+$/);
  const generated = await seed.inputValue();
  await page.locator("#play").click();
  await page.locator("#reset").click();
  await expect(seed).toHaveValue(generated);
});

async function importConfig(page, config) {
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#import-config").click();
  await (await chooser).setFiles({
    name: "test.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(config)),
  });
}

test("import, persistance, refus atomique et téléchargement JSON", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".game-item")).toHaveCount(19);
  await importConfig(page, example);
  await expect(page.locator("#status")).toHaveText("Configuration importée.");
  await page.locator("#count").press("ArrowRight");
  await page.reload();
  await expect(page.locator("#seed")).toHaveValue(example.seed);
  await expect(page.locator("#count")).toHaveValue("7");
  await expect(page.locator("#current-title")).toHaveText("Plinko");
  await importConfig(page, { ...example, game: "absent" });
  await expect(page.locator("#config-status")).toContainText("Jeu inconnu");
  const download = page.waitForEvent("download");
  await page.locator("#export-config").click();
  const data = JSON.parse(await readFile(await (await download).path(), "utf8"));
  expect(data).toEqual({ ...example, physics: { ...example.physics, count: 7 } });
});

test("un sample manquant reste signalé au rechargement", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".game-item")).toHaveCount(19);
  const sample = { name: "absent.wav", sha256: "0".repeat(64) };
  await importConfig(page, { ...example, audio: { ...example.audio, audioMode: "sample", sample } });
  await expect(page.locator("#config-status")).toContainText("absent.wav");
  await page.reload();
  await expect(page.locator("#config-status")).toContainText("absent.wav");
  await page.locator("#record").click();
  await expect(page.locator("#status")).toContainText("absent.wav");
  await expect(page.locator("#play")).toBeEnabled();
});

for (const outcome of ["succès", "erreur", "annulation"]) {
  test("aperçu isolé pendant un export — " + outcome, async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".game-item")).toHaveCount(19);
    await page.evaluate(async outcome => {
      const { Engine } = await import("/src/core/engine.js");
      const reset = Engine.prototype.reset;
      const update = Engine.prototype.update;
      Engine.prototype.reset = function (...args) {
        reset.apply(this, args);
        if (this.canvas.id === "canvas") {
          window.preview = this;
        } else {
          window.session = this;
        }
      };
      Engine.prototype.update = function (dt) {
        if (this === window.session && outcome === "erreur") throw new Error("panne simulée");
        update.call(this, dt);
      };
      window.state = () => {
        const e = window.preview;
        return JSON.stringify([e.seed, e.settings, e.elapsed, e.impactCount, e.winner, e.balls,
          e.pendingAudioEvents, e.rhythmTrack, e.canvas.toDataURL()]);
      };
    }, outcome);
    await importConfig(page, example);
    await expect(page.locator("#status")).toHaveText("Configuration importée.");
    await page.evaluate(() => {
      for (let i = 0; i < 240; i++) window.preview.update(1 / 120);
      window.preview.render();
      window.before = window.state();
    });
    const download = outcome === "succès" ? page.waitForEvent("download") : null;
    await page.locator("#record").click();
    if (outcome === "annulation") {
      await page.waitForFunction(() => window.session?.elapsed > 0);
      await page.locator("#record").click();
      await expect(page.locator("#status")).toContainText("annulé");
    } else if (download) {
      const video = await download;
      expect(video.suggestedFilename()).toMatch(/\.webm$/);
      expect((await readFile(await video.path())).length).toBeGreaterThan(1000);
    } else {
      await expect(page.locator("#status")).toContainText("panne simulée");
    }
    await expect(page.locator("#play")).toBeEnabled();
    expect(await page.evaluate(() => {
      const e = window.session;
      return [window.state() === window.before, e !== window.preview,
        e.settings !== window.preview.settings, e.rhythmTrack !== window.preview.rhythmTrack,
        e.canvas !== window.preview.canvas, e.canvas.width, e.seed, e.balls.length];
    })).toEqual([true, true, true, true, true, 0, example.seed, 6]);
  });
}

test("rendu interne sans clic avec partition et sample local", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".game-item")).toHaveCount(19);
  const results = await page.evaluate(async config => {
    const { renderConfiguration } = await import("/src/core/recorder.js");
    const { sampleReference } = await import("/src/core/config.js");
    const tracks = await (await fetch("/rhythm-tracks.json")).json();
    // WAV PCM mono de test, impulsion courte à 8 kHz.
    const bytes = new Uint8Array(844);
    const view = new DataView(bytes.buffer);
    for (const [offset, tag] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]]) {
      bytes.set(new TextEncoder().encode(tag), offset);
    }
    for (const [offset, n] of [[4, 836], [16, 16], [24, 8000], [28, 8000], [40, 800]]) {
      view.setUint32(offset, n, true);
    }
    bytes[20] = bytes[22] = bytes[32] = 1;
    bytes[34] = 8;
    bytes.fill(128, 44);
    bytes.fill(224, 44, 60);
    const sampleFile = new File([bytes], "impact.wav");
    const sample = await sampleReference(sampleFile);
    const result = [];
    for (const game of ["wall-melody", "plinko"]) {
      const c = { ...config, game };
      if (game === "plinko") c.audio = { ...config.audio, audioMode: "sample", sample };
      const promise = renderConfiguration(c, { tracks, sampleFile });
      c.seed = "modification externe";
      const { blob, manifest } = await promise;
      const video = document.createElement("video");
      const url = URL.createObjectURL(blob);
      try {
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve;
          video.onerror = () => reject(new Error("WebM illisible"));
          video.src = url;
        });
        if (video.videoWidth !== 540 || video.videoHeight !== 960 ||
            !Number.isFinite(video.duration) || Math.abs(video.duration - config.duration) > 0.05) {
          throw new Error("Dimensions ou durée vidéo incorrectes");
        }
      } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
      }
      const decoder = new OfflineAudioContext(2, 1, 48000);
      const buffer = await decoder.decodeAudioData(await blob.arrayBuffer());
      result.push([blob.type, manifest.config.seed, manifest.config.game,
        manifest.trackSha256.length, manifest.sample?.name ?? null,
        buffer.getChannelData(0).some(x => Math.abs(x) > 0.001)]);
    }
    return result;
  }, example);
  expect(results).toEqual([
    ["video/webm", example.seed, "wall-melody", 64, null, true],
    ["video/webm", example.seed, "plinko", 64, "impact.wav", true],
  ]);
});
