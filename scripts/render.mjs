import { parseArgs } from "node:util";
import { readFile } from "node:fs/promises";
import { localInput } from "./paths.mjs";
import { produce } from "./production.mjs";

const controller = new AbortController();
for (const name of ["SIGINT", "SIGTERM"]) process.on(name, () => controller.abort());
const start = performance.now();
try {
  const { values } = parseArgs({ options: {
    config: { type: "string" }, output: { type: "string" }, sample: { type: "string" },
    cpu: { type: "boolean" }, "keep-webm": { type: "boolean" },
  } });
  const input = await localInput(values.config, ".json");
  const sample = values.sample && await localInput(values.sample, "");
  const text = await readFile(input, "utf8");
  JSON.parse(text);
  await produce({
    text, sample, output: values.output, cpu: values.cpu, keepWebm: values["keep-webm"],
    signal: controller.signal,
    log: message => console.log("[" + ((performance.now() - start) / 1000).toFixed(1) + " s] " + message),
  });
} catch (error) {
  process.exitCode = controller.signal.aborted ? 130 : error.exitCode ?? 2;
  console.error(error.message);
}
