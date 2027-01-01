import OpenAI from "openai";
import { httpError } from "../jobs.mjs";
import { choices, mock } from "./plan.mjs";

export function policyFrom(env) {
  const model = env.BOUNCE_AI_MODEL ?? "gpt-6-luna";
  if (!/^[\w.-]{1,80}$/.test(model)) throw Error("Modèle IA invalide");
  const number = (key, fallback, min, max, integer = true) => {
    const value = env["BOUNCE_AI_" + key] ?? fallback;
    if (!/^\d+(\.\d+)?$/.test(value) || !(+value >= min && +value <= max) ||
        (integer && !Number.isInteger(+value))) throw Error("BOUNCE_AI_" + key + " invalide");
    return +value;
  };
  return {
    model,
    daily: number("DAILY", 10, 0, 10), monthly: number("MONTHLY", 300, 0, 300),
    budget: number("BUDGET_USD", 5, 0, 5, false),
    inputBytes: number("INPUT_BYTES", 24576, 1024, 32768),
    outputTokens: number("OUTPUT_TOKENS", 1024, 128, 4096),
    timeout: number("TIMEOUT_MS", 30000, 1000, 90000),
    retries: number("RETRIES", 1, 0, 2),
    inputRate: number("INPUT_USD", model === "gpt-6-luna" ? 0.1 : undefined, 0.001, 1000, false),
    outputRate: number("OUTPUT_USD", model === "gpt-6-luna" ? 0.5 : undefined, 0.001, 1000, false),
  };
}

function request({ values, input, instructions, name, schema, images }, policy) {
  if (!schema) {
    const properties = Object.fromEntries(Object.entries(values).map(([k, list]) =>
      [k, { type: typeof list[0], enum: list }]));
    schema = { type: "object", properties, additionalProperties: false, required: Object.keys(values) };
  }
  const payload = {
    model: policy.model, store: false, max_output_tokens: policy.outputTokens,
    instructions,
    input: JSON.stringify(input),
    text: { format: { type: "json_schema", name, strict: true, schema } },
  };
  if (Buffer.byteLength(JSON.stringify(payload)) > policy.inputBytes) throw httpError(413, "Entrée IA trop grande");
  if (images) {
    if (images.length < 8 || images.length > 12 ||
        images.some(image => !Buffer.isBuffer(image) || !image.length || image.length > 256 * 1024)) {
      throw httpError(422, "Images de critique invalides");
    }
    payload.reasoning = { effort: "none" };
    payload.input = [{ role: "user", content: [
      { type: "input_text", text: payload.input },
      ...images.map(image => ({ type: "input_image", detail: "high",
        image_url: "data:image/jpeg;base64," + image.toString("base64") })),
    ] }];
  }
  return payload;
}

function parse(response, invalid, maxBytes = 4096) {
  if (response?.output?.some(item => item.content?.some(part => part.type === "refusal"))) {
    throw httpError(422, "Proposition refusée par le fournisseur");
  }
  if (response?.status !== "completed") throw httpError(502, "Réponse IA incomplète");
  try {
    if (typeof response.output_text !== "string" || Buffer.byteLength(response.output_text) > maxBytes) throw Error();
    return JSON.parse(response.output_text);
  } catch { throw httpError(422, invalid); }
}

// All prices are USD per million tokens. Round up to integer nano-dollars.
function cost(policy, input, output) {
  return Math.ceil((input * policy.inputRate + output * policy.outputRate) * 1000);
}

// No process.env default here. Only the Factory entry point opts into real calls.
export function createProvider(env = {}, transport = globalThis.fetch) {
  const name = env.BOUNCE_AI_PROVIDER ?? "mock";
  if (name === "mock") return { name, mode: name, choose: mock };
  if (name !== "openai") throw Error("Fournisseur IA non autorisé");
  const policy = policyFrom(env);
  const apiKey = env.OPENAI_API_KEY?.trim();
  const client = apiKey && new OpenAI({
    apiKey, baseURL: "https://api.openai.com/v1", logLevel: "off", maxRetries: 0,
    timeout: policy.timeout, fetch: (url, opts) => {
      if (String(url) !== "https://api.openai.com/v1/responses") throw Error("Destination interdite");
      return transport(url, { ...opts, redirect: "error" });
    },
  });
  async function complete(spec, store, signal, retries) {
    if (!client) throw httpError(503, "OPENAI_API_KEY manquante");
    const payload = request(spec, policy);
    // Conservative token estimate including schema and envelope. Retain the
    // whole reservation after errors without usage, including interruptions.
    // Reserve 1,024 extra input tokens for each image, capped locally at 540 × 960.
    const maximum = cost(policy, policy.inputBytes + 1024 + (spec.images?.length ?? 0) * 1024, policy.outputTokens);
    for (let attempt = 0; attempt <= retries; attempt++) {
      signal.throwIfAborted();
      const id = store.reserve(policy, maximum);
      let response;
      const timer = AbortSignal.timeout(policy.timeout);
      try {
        response = await client.responses.create(payload, { signal: AbortSignal.any([timer, signal]) });
      } catch (e) {
        if (signal.aborted) throw httpError(503, "Arrêt du service");
        const timedOut = timer.aborted || e.name === "APIConnectionTimeoutError" || e.status === 408;
        if (attempt < retries && (timedOut || e.status === 429 || e.status >= 500 ||
            e.name === "APIConnectionError")) continue;
        throw timedOut ? httpError(504, "Délai IA dépassé") : httpError(502, "Fournisseur IA indisponible");
      }
      const { input_tokens: input, output_tokens: output } = response.usage ?? {};
      if ([input, output].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000) && input > 0) {
        store.settle(id, input, output, cost(policy, input, output));
      }
      return parse(response, spec.images ? "Analyse visuelle invalide" : "Plan créatif invalide", spec.maxResponseBytes);
    }
  }
  return {
    name: policy.model, mode: name,
    status(store) {
      const limits = { daily: policy.daily, monthly: policy.monthly, budgetUsd: policy.budget };
      try { return { limits, usage: store.checkedUsage() }; }
      catch { return { limits, usage: null }; }
    },
    choose(menu, store, signal) {
      return complete({ name: "creative_decision", values: choices(menu),
        instructions: "Compose un concept vidéo vertical original de " + menu.options[0].config.duration +
          " s en Full HD 30 FPS. Choisis une seule configuration par sa seed et une couleur de cette option. " +
          "Privilégie lisibilité et variété. Associe un titre et une ambiance, un défi visuel adapté, " +
          "les traînées et un timbre pour les impacts ou la partition. off coupe le son.",
        input: menu.options.map(({ config: c, scene, colors, difficulty }) => ({
          seed: c.seed, jeu: c.game, scene, difficulty, colors, physics: c.physics, partition: c.rhythmTrack,
        })),
      }, store, signal, policy.retries);
    },
    direction: (spec, store, signal) => complete(spec, store, signal, 0),
    gameDesign(spec, store, signal) {
      if (policy.model !== "gpt-6-luna") throw httpError(503, "La conception de jeux requiert gpt-6-luna");
      return complete({ ...spec, name: "game_design", maxResponseBytes: 8192 }, store, signal, 0);
    },
    critique(spec, store, signal) {
      if (policy.model !== "gpt-6-luna") throw httpError(503, "La critique visuelle requiert gpt-6-luna");
      return complete({ ...spec, name: "video_critique" }, store, signal, 0);
    },
  };
}
