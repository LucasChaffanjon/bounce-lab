import { createServer } from "node:http";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer as createVite } from "vite";
import { root } from "./paths.mjs";
import { createQueue, httpError, limits } from "./jobs.mjs";
import { createProvider } from "./creative/provider.mjs";
import { openStore } from "./creative/store.mjs";
import { readRequest, menu, buildPlan, validatePlan } from "./creative/plan.mjs";
import { proposeDirection } from "./creative/direction.mjs";
import { createCritic } from "./creative/critique.mjs";
import { designGame } from "./creative/game-design.mjs";
import { createSearchService } from "./intelligence/service.mjs";
import { discoveryService } from "./intelligence/discovery.mjs";

export function checkToken(token) {
  if (typeof token !== "string" || !/^[A-Za-z0-9._~+/-]{32,256}={0,2}$/.test(token)
      || new Set(token).size < 8) {
    throw Error("BOUNCE_LAB_API_TOKEN absent ou insuffisant. Générer 32 octets aléatoires en hexadécimal.");
  }
}

export async function catalog() {
  // Resolve the same Vite glob as the studio once, without opening a listening port.
  const vite = await createVite({ root, configFile: false, envFile: false, logLevel: "error",
    server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const { games, profiles, loadConfig, resolveTrack, validatePreset, settingsFrom, engineVersion } =
      await vite.ssrLoadModule("/src/core/config.js");
    const { Engine } = await vite.ssrLoadModule("/src/core/engine.js");
    const library = async name => JSON.parse(await readFile(new URL("../public/" + name, import.meta.url), "utf8"));
    const tracks = await library("rhythm-tracks.json");
    const presets = await library("musics.json");
    return {
      games: games.map(({ id, name, category, description, competitive, scriptedMotion }) =>
        ({ id, name, category, description, competitive: !!competitive, scriptedMotion: !!scriptedMotion })),
      profiles,
      engineVersion,
      // Only the two original local scores are available to the planner.
      tracks: tracks.filter(t => ["walls-arpeggio", "neon-piano"].includes(t.id) && t.loop)
        .map(t => ({ id: t.id, voices: new Set(t.events.map(e => e.voice ?? 0)).size })),
      simulation(c) {
        const engine = new Engine({ getContext: () => null }, { ...settingsFrom(c), seed: c.seed });
        engine.render = () => {};
        engine.rhythmTrack = resolveTrack(c, tracks);
        engine.setMode(games.find(game => game.id === c.game));
        return engine;
      },
      validate(text, selected = false) {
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
        if (c.duration > (selected ? limits.productionSeconds : limits.seconds) || c.physics.count > limits.balls ||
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

export async function startFactory({ token, port = 8787, worker, provider = createProvider(), store, environment } = {}) {
  checkToken(token);
  const expected = Buffer.from("Bearer " + token);
  const data = await catalog();
  const history = store ?? await openStore();
  const queue = createQueue(worker, limits.timeoutMs, history);
  const searches = createSearchService(data, history, () => discoveries.busy());
  const discoveries = discoveryService(data, history, () => searches.busy(), environment);
  const shutdown = new AbortController();
  const pending = new Set();
  const critique = createCritic({ data, store: history, provider });
  const critiques = new Set();
  const activity=()=>({jobs:queue.count(),searches:Number(searches.busy())+Number(discoveries.busy()),
    plans:pending.size, critiques:critiques.size});
  async function plan({ mode, search, game }) {
    if (!history) throw httpError(503, "Historique créatif indisponible");
    const options = menu(data, mode, history.context(mode), search ? game : mode === "production" ? "color-infection-v2" : undefined);
    const decision = await provider.choose(options, history, shutdown.signal);
    shutdown.signal.throwIfAborted();
    const result = buildPlan(data, options, decision, randomUUID());
    validatePlan(data, options, decision, result);
    result.preview = !search;
    result.requiresSearch = mode === "production";
    history.save(result, provider.name, data.engineVersion);
    if (mode === "production" && !search) return searches.preview(result);
    return result;
  }
  const server = createServer({ maxHeaderSize: 8192, headersTimeout: 5000,
    requestTimeout: 15000, connectionsCheckingInterval: 1000 }, async (req, res) => {
    const send = (status, payload) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.end(JSON.stringify(payload));
    };
    try {
      const { method, url } = req;
      if (method === "GET" && url === "/health") {
        res.setHeader("X-Bounce-Service","factory");
        const nonce=req.headers["x-bounce-nonce"];
        if(/^[a-f0-9]{64}$/.test(nonce)) res.setHeader("X-Bounce-Proof",createHmac("sha256",token).update("status:"+nonce).digest("hex"));
        return send(200, { status: "ok" });
      }
      const auth = Buffer.from(req.headers.authorization ?? "");
      if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
        res.setHeader("WWW-Authenticate", "Bearer");
        throw httpError(401, "Authentification requise");
      }
      if (method === "GET" && url === "/status") return send(200, {
        ...activity(), provider: provider.name, providerMode: provider.mode ?? "mock",
        quota: provider.status?.(history), available: history?.vault.available() ?? null,
      });
      if (method === "GET" && url === "/games") return send(200, data.games);
      if (method === "GET" && url === "/profiles") return send(200, data.profiles);
      if (method === "POST" && url === "/creative/plan") {
        const mode = readRequest(await body(req));
        shutdown.signal.throwIfAborted();
        const task = plan(mode);
        pending.add(task);
        try { return send(200, await task); }
        finally { pending.delete(task); }
      }
      if (method === "POST" && url === "/creative/direction") {
        const text = await body(req);
        let filters;
        try { filters = JSON.parse(text); } catch { throw httpError(400, "JSON illisible"); }
        shutdown.signal.throwIfAborted();
        const task = proposeDirection(filters, discoveries, provider, history, shutdown.signal);
        pending.add(task);
        try { return send(200, await task); }
        finally { pending.delete(task); }
      }
      if (method === "POST" && url === "/creative/game-designs") {
        const text = await body(req);
        let input;
        try { input = JSON.parse(text); } catch { throw httpError(400, "JSON illisible"); }
        const task = designGame(input, data, history, provider, shutdown.signal);
        pending.add(task);
        try {
          const proposal = await task;
          res.setHeader("Location", "/creative/game-designs/" + proposal.id);
          return send(201, proposal);
        } finally { pending.delete(task); }
      }
      const design = /^\/creative\/game-designs\/([a-f0-9-]{36})$/.exec(url);
      if (method === "GET" && design) {
        if (!history) throw httpError(503, "Historique créatif indisponible");
        const proposal = history.gameDesign(design[1]);
        if (proposal) return send(200, proposal);
      }
      if (url.startsWith("/discoveries") || url.startsWith("/vault")) {
        if (!history?.vault) throw httpError(503, "Seed Vault indisponible");
        const input = async () => {
          const text = await body(req);
          shutdown.signal.throwIfAborted();
          try { return JSON.parse(text); } catch { throw httpError(400, "JSON illisible"); }
        };
        if (method === "GET" && url === "/discoveries") return send(200, { items: discoveries.recent() });
        if (method === "POST" && url === "/discoveries") {
          const run = discoveries.start(await input());
          res.setHeader("Location", "/discoveries/" + run.id);
          return send(202, run);
        }
        const task = /^\/discoveries\/([a-f0-9-]{36})(\/resume)?$/.exec(url);
        if (task?.[2]) {
          if (method === "POST") return send(202, discoveries.resume(task[1], await input()));
        } else if (task) {
          if (method === "DELETE") return send(200, await discoveries.cancel(task[1]));
          if (method === "GET") return send(200, discoveries.get(task[1]));
        }
        if (method === "GET" && (url === "/vault" || url.startsWith("/vault?"))) {
          return send(200, { items: history.vault.list(new URLSearchParams(url.slice(7))) });
        }
        if (url === "/vault/rank" && method === "POST") return send(200, discoveries.rank(await input()));
        const editorial = /^\/vault\/([a-f0-9-]{36})\/(rescore|direct)$/.exec(url);
        if (editorial && method === "POST") {
          const value = await input();
          return send(200, editorial[2] === "direct" ? discoveries.select(editorial[1],value)
            : discoveries.rescore(editorial[1],value));
        }
        const item = /^\/vault\/([a-f0-9-]{36})(\/select)?$/.exec(url);
        if (item?.[2] && method === "POST") {
          const value = await input();
          if (!value || Object.getPrototypeOf(value) !== Object.prototype || Object.keys(value).length) {
            throw httpError(422, "Fournir un objet vide");
          }
          return send(200, discoveries.select(item[1]));
        }
        if (item && !item[2] && method === "GET") return send(200, history.vault.candidate(item[1]));
      }
      if (method === "POST" && url === "/searches") {
        const text = await body(req);
        shutdown.signal.throwIfAborted();
        const task = searches.add(text);
        res.setHeader("Location", "/searches/" + task.id);
        return send(202, task);
      }
      if (/^\/searches\/[a-f0-9-]{36}$/.test(url)) {
        const id = url.slice(10);
        if (method === "DELETE") return send(200, await searches.cancel(id));
        const task = searches.get(id);
        if (method === "GET" && task) return send(200, task);
      }
      if (method === "POST" && url === "/jobs") {
        const concept = req.headers["x-bounce-concept-id"];
        const config = data.validate(await body(req), concept !== undefined);
        history?.vault?.guard(config, concept, data.engineVersion);
        const job = queue.add(config, concept);
        res.setHeader("Location", "/jobs/" + job.id);
        return send(202, job);
      }
      if (method === "GET" && /^\/jobs\/[a-f0-9-]{36}$/.test(url)) {
        const job = queue.get(url.slice(6));
        if (job) return send(200, job);
      }
      const review = /^\/jobs\/([a-f0-9-]{36})\/critique$/.exec(url);
      if (method === "POST" && review) {
        if (req.headers["transfer-encoding"] || Number(req.headers["content-length"]) > 0) {
          throw httpError(422, "La critique attend uniquement le jobId dans la route");
        }
        shutdown.signal.throwIfAborted();
        const task = critique(review[1], shutdown.signal);
        critiques.add(task);
        try { return send(200, await task); }
        finally { critiques.delete(task); }
      }
      throw httpError(404, "Route ou travail inconnu");
    } catch (err) {
      if (!req.complete) res.setHeader("Connection", "close");
      if (err.status === 429 && req.url === "/jobs") res.setHeader("Retry-After", "5");
      send(err.status ?? 500, { error: err.status ? err.message : "Erreur interne" });
    }
  });
  server.maxConnections = 32;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", ()=>{
      try {
        if(port===8787) history.recover();
        resolve();
      } catch(error){ server.close(); reject(error); }
    });
  }).catch(error => { if (!store) history?.close(); throw error; });
  return {
    port: server.address().port,
    busy:()=>Object.values(activity()).some(Boolean),
    async close() {
      shutdown.abort();
      const stopped = new Promise(resolve => server.close(resolve));
      server.closeAllConnections();
      await Promise.all([stopped, queue.close(), searches.close(), discoveries.close(),
        Promise.allSettled(pending), Promise.allSettled(critiques)]);
      if (!store) history?.close();
    },
  };
}
