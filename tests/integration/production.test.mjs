import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, writeFile, readdir, symlink, unlink, rmdir, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { withStudio } from "../../scripts/browser.mjs";
import { convert, run, validateMP4 } from "../../scripts/media.mjs";
import { prepareOutput } from "../../scripts/paths.mjs";
import config from "../../examples/plinko.json" with { type: "json" };

async function cli(...args) {
  const child = spawn(process.execPath, ["scripts/render.mjs", ...args], {
    shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  let text = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { text += chunk; });
  const [code] = await once(child, "close");
  return { code, text };
}

await mkdir("renders", { recursive: true });
const folder = await mkdtemp("renders/production-test-");
const output = folder + "/ma vidéo.mp4";

test("sortie CPU, empreinte, décodage et protection des fichiers existants", async () => {
  const args = ["--config", "examples/plinko.json", "--output", output];
  const result = await cli(...args, "--cpu", "--keep-webm");
  assert.equal(result.code, 0, result.text);
  const manifest = JSON.parse(await readFile(folder + "/ma vidéo.manifest.json", "utf8"));
  assert.equal(manifest.encoder, "libx264");
  assert.equal(manifest.mp4.fullyDecoded, true);
  assert.equal(manifest.mp4.faststart, true);
  const before = await readFile(output);
  assert.equal(createHash("sha256").update(before).digest("hex"), manifest.mp4.sha256);
  const second = await cli(...args);
  assert.equal(second.code, 2);
  assert.match(second.text, /déjà présent/);
  assert.deepEqual(await readFile(output), before);
  const jobDir = (await readdir(folder)).find(p => p.startsWith(".render-"));
  const source = path.resolve(folder, jobDir, "source.webm");
  const { job } = await prepareOutput(folder + "/repli.mp4");
  // Force a real refusal with -n, even on a working GPU.
  await writeFile(path.join(job, "h264_nvenc.mp4"), "sentinelle", { flag: "wx" });
  const fallback = await convert(source, job, config, { nvencListed: true, log() {} });
  assert.equal(fallback.encoder, "libx264");
  assert.deepEqual(fallback.attempts.map(a => a.success), [false, true]);
  assert.equal(await readFile(path.join(job, "h264_nvenc.mp4"), "utf8"), "sentinelle");
  await validateMP4(fallback.path, config);
});

test("erreurs FFmpeg et FFprobe propagées", async () => {
  const { job } = await prepareOutput(folder + "/invalide.mp4");
  const bad = path.join(job, "invalide.webm");
  await writeFile(bad, "invalide");
  await assert.rejects(convert(bad, job, config, { cpu: true, log() {} }), /ffmpeg/);
  await assert.rejects(validateMP4(bad, config), /ffprobe/);
  assert.equal(await readFile(bad, "utf8"), "invalide");
});

test("configuration rejetée, diagnostic conservé, aucun MP4 publié", async () => {
  const input = folder + "/invalid.json";
  await writeFile(input, JSON.stringify({ ...config, game: "absent" }));
  const result = await cli("--config", input, "--output", folder + "/refus.mp4");
  assert.equal(result.code, 2, result.text);
  assert.match(result.text, /Jeu inconnu/);
  assert.match(result.text, /Diagnostic/);
  assert.ok(!(await readdir(folder)).includes("refus.mp4"));
});

test("refus des jonctions sous renders", async () => {
  const target = await mkdtemp(folder + "/target-");
  const alias = folder + "/indirect";
  await symlink(await realpath(target), alias, process.platform === "win32" ? "junction" : "dir");
  try { await assert.rejects(prepareOutput(alias + "/out.mp4"), /indirect/); }
  finally { await unlink(alias); await rmdir(target); }
});

test("arrêt du processus FFmpeg en cours sur annulation", async () => {
  const controller = new AbortController();
  const processDone = run("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color", "-f", "null", "-"],
    { signal: controller.signal, timeout: 5000 });
  setTimeout(() => controller.abort(), 200);
  await assert.rejects(processDone, { name: "AbortError" });
});

test("fermeture du navigateur et du port Vite après panne", async () => {
  let browser, url;
  await assert.rejects(withStudio(async page => {
    browser = page.context().browser();
    url = page.url();
    throw Error("panne de session");
  }), /panne de session/);
  assert.equal(browser.isConnected(), false);
  await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }));
});
