import { catalog } from "../factory-api.mjs";
import { openStore } from "./store.mjs";
import { createProvider } from "./provider.mjs";
import { critiqueJobId } from "./critique-evidence.mjs";
import { createCritic } from "./critique.mjs";

async function main() {
  const [jobId, ...extra] = process.argv.slice(2);
  if (!critiqueJobId.test(jobId) || extra.length) throw Error("Usage : npm run critique:video -- <jobId>");
  delete process.env.OPENAI_API_KEY;
  delete process.env.BOUNCE_LAB_API_TOKEN;
  const data = await catalog();
  const store = await openStore();
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    const critique = createCritic({ data, store, provider: createProvider() });
    const report = await critique(jobId, controller.signal);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    store.close();
  }
}

main().catch(error => {
  console.error(error.status || error.message.startsWith("Usage") ? error.message : "Critique vidéo impossible");
  process.exitCode = 1;
});
