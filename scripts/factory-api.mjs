import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer as createVite } from "vite";
import { root } from "./paths.mjs";
import { createQueue, httpError, limits } from "./jobs.mjs";

export function checkToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9._~+/-]{32,256}={0,2}$/.test(token)
      || new Set(token).size < 8) {
    throw Error("BOUNCE_LAB_API_TOKEN absent ou insuffisant. Générer 32 octets aléatoires en hexadécimal.");
  }
}

async function catalog() {
  // Resolve the same Vite glob as the studio once, without opening a listening port.
  const vite = await createVite({ root, configFile: false, envFile: false, logLevel: "error",
    server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const { games, profiles, loadConfig, resolveTrack, validatePreset } =
      await vite.ssrLoadModule("/src/core/config.js");
    const library = async name => JSON.parse(await readFile(new URL("../public/" + name, import.meta.url), "utf8"));
    const tracks = await library("rhythm-tracks.json");
    const presets = await library("musics.json");
    return {
      games: games.map(({ id, name, category, description, competitive, scriptedMotion }) =>
        ({ id, name, category, description, competitive: !!competitive, scriptedMotion: !!scriptedMotion })),
      profiles,
      validate(text) {
        let c;
        try {
          c = loadConfig(text);
          resolveTrack(c, tracks);
          validatePreset(c, presets);
        } catch (error) {
          if (error.message === "JSON illisible") throw httpError(400, "JSON illisible");
          throw httpError(422, "Configuration invalide ou ressource inconnue");
        }
        if (c.audio.sample !== null || c.audio.audioMode === "sample") {
          throw httpError(422, "Échantillons locaux réservés à la CLI");
        }
        if (c.duration > limits.seconds || c.physics.count > limits.balls ||
            c.seed.length > limits.seed || c.audio.notes.length > limits.notes) {
          throw httpError(422, "Limites Factory dépassées");
        }
        return c;
      },
    };
  } finally { await vite.close(); }
}

async function body(req) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "") ||
      req.headers["content-encoding"]) throw httpError(415, "application/json UTF-8 requis");
  if (Number(req.headers["content-length"]) > limits.bodyBytes) throw httpError(413, "Corps trop grand");
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > limits.bodyBytes) throw httpError(413, "Corps trop grand");
    chunks.push(chunk);
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)); }
  catch { throw httpError(400, "UTF-8 invalide"); }
}

export async function startFactory({ token, port = 8787, worker } = {}) {
  checkToken(token);
  const expected = Buffer.from("Bearer " + token);
  const data = await catalog();
  const queue = createQueue(worker);
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 5000,
    requestTimeout: 15000, connectionsCheckingInterval: 1000 }, async (req, res) => {
    const send = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(JSON.stringify(payload));
    };
    try {
      const { method, url } = req;
      if (method === "GET" && url === "/health") return send(200, { status: "ok" });
      const auth = Buffer.from(req.headers.authorization ?? "");
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
        res.setHeader("WWW-Authenticate", "Bearer");
        throw httpError(401, "Authentification requise");
      }
      if (method === "GET" && url === "/games") return send(200, data.games);
      if (method === "GET" && url === "/profiles") return send(200, data.profiles);
      if (method === "POST" && url === "/jobs") {
        const job = queue.add(data.validate(await body(req)));
        res.setHeader("Location", "/jobs/" + job.id);
        return send(202, job);
      }
      if (method === "GET" && /^\/jobs\/[a-f0-9-]{36}$/.test(url)) {
        const job = queue.get(url.slice(6));
        if (job) return send(200, job);
      }
      throw httpError(404, "Route ou travail inconnu");
    } catch (err) {
      if (!req.complete) res.setHeader("Connection", "close");
      if (err.status === 429) res.setHeader("Retry-After", "5");
      send(err.status ?? 500, { error: err.status ? err.message : "Erreur interne" });
    }
  });
  server.maxConnections = 32;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  return {
    port: server.address().port,
    async close() {
      const stopped = new Promise(resolve => server.close(resolve));
      server.closeAllConnections();
      await Promise.all([stopped, queue.close()]);
    },
  };
}
