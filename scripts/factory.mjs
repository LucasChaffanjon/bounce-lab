import { checkToken, startFactory } from "./factory-api.mjs";
import { createProvider } from "./creative/provider.mjs";

const token = process.env.BOUNCE_LAB_API_TOKEN;
// Do not propagate the credential to Vite, Playwright, Git or FFmpeg.
delete process.env.BOUNCE_LAB_API_TOKEN;
try {
  checkToken(token);
  const provider = createProvider(process.env);
  delete process.env.OPENAI_API_KEY;
  const service = await startFactory({ token, provider });
  console.log("Agent créatif — " + (process.env.BOUNCE_AI_PROVIDER ?? "mock"));
  console.log("Bounce Lab Factory — http://127.0.0.1:" + service.port);
  let closing;
  const stop = () => { closing ??= service.close(); };
  for (const name of ["SIGINT", "SIGTERM", "disconnect"]) process.on(name, stop);
} catch (error) {
  const reason = error.code === "EADDRINUSE" ? "Port 8787 déjà occupé"
    : /^(BOUNCE_|Fournisseur IA|Modèle IA)/.test(error.message) ? error.message
    : "Vérifier le port et la configuration locale";
  console.error("Démarrage impossible — " + reason);
  process.exitCode = 1;
}
