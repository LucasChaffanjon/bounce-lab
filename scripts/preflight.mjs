import { isDeepStrictEqual as equal } from "node:util";
import { simulate } from "../src/core/preflight.js";

export function compare(node,edge,selection){
  if (!equal(node,edge) || selection && (!selection.end || !equal(edge.end,selection.end) ||
      !equal(edge.applied,selection.applied??[]))) {
    throw Object.assign(Error("PREFLIGHT_MISMATCH"),{exitCode:4});
  }
}

export async function preflight(page,text,selection,report) {
  const started=performance.now();
  report.phase="preflight";
  const config=await page.evaluate(async text=>{
    const {loadConfig}=await import("/src/core/config.js");
    try { return loadConfig(text); } catch(error){ return {invalid:error.message}; }
  },text);
  if(config.invalid) throw Object.assign(Error(config.invalid),{exitCode:2});
  report.config=config;
  const {catalog}=await import("./factory-api.mjs");
  const data=await catalog();
  report.node=simulate(data.simulation(config),config);
  report.edge=await page.evaluate(async c=>{
    const {games,settingsFrom,resolveTrack}=await import("/src/core/config.js");
    const {Engine}=await import("/src/core/engine.js");
    const {simulate}=await import("/src/core/preflight.js");
    const engine=new Engine({getContext:()=>null},{...settingsFrom(c),seed:c.seed});
    engine.render=()=>{};
    engine.renderLocale="en";
    engine.rhythmTrack=resolveTrack(c,await (await fetch("/rhythm-tracks.json")).json());
    engine.setMode(games.find(g=>g.id===c.game));
    return simulate(engine,c);
  },config);
  report.ms=performance.now()-started;
  compare(report.node,report.edge,selection);
  report.phase="verified";
}
