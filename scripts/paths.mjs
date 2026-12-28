import path from "node:path";
import { fileURLToPath } from "node:url";
import { lstat, realpath, mkdir, mkdtemp } from "node:fs/promises";

export const root = fileURLToPath(new URL("../", import.meta.url));

export async function assertJob(dir) {
  const resolved = await realpath(dir);
  const relative = path.relative(path.join(await realpath(root), "renders"), resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative) ||
      path.relative(dir, resolved) || !/^\.render-[a-zA-Z0-9]+$/.test(path.basename(resolved))) {
    throw Error("Répertoire de travail interdit");
  }
}

export async function localInput(name, suffix) {
  if (!name || !name.toLowerCase().endsWith(suffix)) throw Error("Fichier local attendu " + suffix);
  const target = await realpath(path.resolve(root, name));
  const relative = path.relative(await realpath(root), target);
  if (relative.startsWith("..") || path.isAbsolute(relative) || !(await lstat(target)).isFile()) {
    throw Error("Entrée hors projet ou fichier invalide");
  }
  return target;
}

// Validate components on all platforms, including Windows device names and streams.
function checkedParts(name) {
  const parts = (name ?? "").replaceAll("\\", "/").split("/");
  if (parts[0] !== "renders" ||
      parts.some(p => !/^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u.test(p) || /[ .]$/.test(p) ||
        /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p))) {
    throw Error("Sortie attendue sous renders/ avec extension .mp4 et sans traversée");
  }
  return parts;
}

export function outputParts(name) {
  const parts = checkedParts(name);
  if (parts.length < 2 || !/^.+\.mp4$/i.test(parts.at(-1))) {
    throw Error("Sortie attendue sous renders/ avec extension .mp4 et sans traversée");
  }
  return parts;
}

export async function outputDirectory(name) {
  const parts = checkedParts(name);
  let dir = await realpath(root);
  for (const part of parts) {
    dir = path.join(dir, part);
    try { await mkdir(dir); }
    catch (err) { if (err.code !== "EEXIST") throw err; }
    const meta = await lstat(dir);
    if (!meta.isDirectory() || meta.isSymbolicLink() || path.relative(dir, await realpath(dir))) {
      throw Error("Répertoire de sortie indirect interdit — " + dir);
    }
  }
  return dir;
}

export async function prepareOutput(name) {
  const parts = outputParts(name);
  const filename = parts.pop();
  const dir = await outputDirectory(parts.join("/"));
  const output = path.join(dir, filename);
  const report = output.slice(0, -4) + ".manifest.json";
  for (const file of [output, report]) {
    try { await lstat(file); }
    catch (err) { if (err.code === "ENOENT") continue; throw err; }
    throw Error("Fichier déjà présent — " + file);
  }
  const job = await mkdtemp(path.join(dir, ".render-"));
  await assertJob(job);
  return { output, report, job };
}
