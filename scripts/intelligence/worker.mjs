import { parentPort, workerData } from "node:worker_threads";
import { Engine } from "../../src/core/engine.js";
import { gamesEN } from "../../src/core/outcome.js";
import { evaluate } from "./quality.mjs";

// Only catalogued modules. The main thread validates every configuration before dispatch.
const { game, limits, history } = workerData;
if (!Object.hasOwn(gamesEN, game)) throw Error("Unknown mode");
const mode = await import("../../src/games/" + (game === "glass-break" ? "neon-web" : game) + ".js");
const data = {
  simulation(c) {
    const engine = new Engine({ getContext: () => null }, { ...c.physics, ...c.visual, seed: c.seed, duration: c.duration });
    engine.render = () => {};
    engine.setMode(mode);
    return engine;
  },
};
parentPort.on("message", ({ index, config }) => {
  const result = evaluate(data, config, limits, history);
  parentPort.postMessage({ index, ...result });
});
