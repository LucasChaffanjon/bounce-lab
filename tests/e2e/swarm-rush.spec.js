import { expect, test } from "@playwright/test";
import demo from "../../examples/swarm-rush.json" with { type: "json" };
import { catalog } from "../../scripts/factory-api.mjs";
import { preflight } from "../../scripts/preflight.mjs";
import { search, standardLimits } from "../../scripts/intelligence/search.mjs";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", route => route.abort());
  await page.goto("/");
});

test("démo importée et commandes de Swarm Rush disponibles uniquement dans le mode", async ({ page }) => {
  await page.getByRole("button", { name: /Swarm Rush/ }).click();
  await expect(page.locator("#swarmTarget")).toHaveValue("50");
  await expect(page.locator("#swarmArcDegrees")).toHaveValue("36");
  await expect(page.locator("#count")).toBeHidden();
  await page.locator("#config-file").setInputFiles({
    name: "swarm-rush.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(demo)),
  });
  await expect(page.locator("#status")).toHaveText("Configuration importée.");
  await expect(page.locator("#swarmArcDegrees")).toHaveValue("24");
  await expect(page.locator("#current-description")).toContainText("l’arc lumineux");
  await page.reload();
  await expect(page.locator("#current-title")).toHaveText("Swarm Rush");
  await expect(page.locator("#swarmArcDegrees")).toHaveValue("24");
  await page.locator("#collisions").uncheck();
  await page.locator("#trails").uncheck();
  await page.locator("#swarmTarget").focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#swarmTarget-value")).toHaveText("51");
  await page.keyboard.press("Home");
  await expect(page.locator("#swarmTarget-value")).toHaveText("2");
  await page.locator("#play").click();
  await expect(page.locator("#status")).toHaveText("Population cible atteinte !", { timeout: 8000 });
  await expect(page.locator("#play")).toHaveText("▶ Démarrer");
  await page.getByRole("button", { name: /Plinko/ }).click();
  await expect(page.locator("#swarmTarget")).toBeHidden();
  await expect(page.locator("#count")).toBeVisible();
});

test("le worker accepte la démo et le précontrôle Node/Edge rejoue deux seeds jusqu’à la fin", async ({ page }) => {
  const data = await catalog();
  const result = await search(data, demo, { seed: "swarm-studio", count: 1 },
    { workerCount: 1, indices: [10] });
  expect(result.best?.config).toEqual(demo);
  expect(result.best.telemetry.end).toMatchObject({ tick: 7998, population: 50 });
  const alternate = { ...demo, seed: "swarm-studio-1", duration: 87, visual: { trails: false },
    physics: { ...demo.physics, speed: 0.9, swarmArcDegrees: 28, collisions: false } };
  for (const [config, tick] of [[demo, 7998], [alternate, 10000]]) {
    const report = {};
    const end = { tick, kind: "objective", label: "TARGET REACHED!", population: 50, target: 50 };
    await preflight(page, JSON.stringify(config), { end }, report);
    expect(report.phase).toBe("verified");
    expect(report.edge).toEqual(report.node);
    expect(config.duration).toBe(Math.ceil(tick / 120) + standardLimits.celebration);
  }
});

test("un export court affiche le vrai résultat pendant au moins trois secondes", async ({ page }) => {
  const result = await page.evaluate(async config => {
    const { renderConfiguration } = await import("/src/core/recorder.js");
    const { profiles } = await import("/src/core/config.js");
    const { manifest } = await renderConfiguration({
      ...config, duration: 5, export: profiles[0], physics: { ...config.physics, swarmTarget: 2 },
    });
    return { outcome: manifest.outcome, frames: manifest.resultFrames, locale: manifest.locale };
  }, demo);
  expect(result.outcome).toMatchObject({ kind: "objective", label: "TARGET REACHED!", population: 2 });
  expect(result.frames).toBeGreaterThanOrEqual(90);
  expect(result.locale).toBe("en");
});
