import { checkToken, startFactory } from "./factory-api.mjs";
import { createProvider } from "./creative/provider.mjs";
import { credentials } from "./credentials.mjs";

export function configuredProvider(mode, apiKey) {
  if (mode === "openai" && !apiKey && process.platform === "win32") apiKey = credentials(undefined, "openai").read();
  if (mode === "openai" && !apiKey?.trim()) throw Error("Fournisseur IA — clé absente. Lancez npm run openai:key:save.");
  return createProvider({ ...process.env, BOUNCE_AI_PROVIDER: mode, OPENAI_API_KEY: apiKey });
}

async function main() {
  const { BOUNCE_LAB_API_TOKEN: token, OPENAI_API_KEY: apiKey, BOUNCE_AI_PROVIDER: mode = "mock" } = process.env;
  delete process.env.BOUNCE_LAB_API_TOKEN;
  delete process.env.OPENAI_API_KEY;
  checkToken(token);
  const provider = configuredProvider(mode, apiKey);
  const service = await startFactory({ token, provider });
  console.log("Agent créatif — " + provider.name);
  console.log("Bounce Lab Factory — http://127.0.0.1:" + service.port);
  let closing;
  const stop = () => { closing ??= service.close(); };
  for (const name of ["SIGINT", "SIGTERM", "disconnect"]) process.on(name, stop);
}

if (import.meta.main) main().catch(error => {
  const reason = error.code === "EADDRINUSE" ? "Port 8787 déjà occupé"
    : /^(BOUNCE_|Fournisseur IA|Modèle IA)/.test(error.message) ? error.message
    : "Vérifier le port et la configuration locale";
  console.error("Démarrage impossible — " + reason);
  process.exitCode = 1;
});
