import { httpError } from "../jobs.mjs";
import { gamesEN, winnerText } from "../../src/core/outcome.js";

// A future provider can choose only a key from this list, never a caption or timestamp.
const themes = {
  midnight:{ background:"#070c20", highlight:"#172854", accent:"#78f5df", font:"Arial", glow:12, trails:0.35 },
  plum:{ background:"#140c20", highlight:"#412048", accent:"#ffc987", font:"Georgia", glow:6, trails:0.12 },
  cobalt:{ background:"#041422", highlight:"#113b56", accent:"#9feaff", font:"Arial", glow:9, trails:0.55 },
};
export const themeNames = Object.freeze(Object.keys(themes));
export const concepts = Object.freeze({
  pursuit: "Neon Pursuit",
  pressure: "Under Pressure",
  uncertainty: "Until the Last Bounce",
});
export const annotationLabels = Object.freeze({ comeback:"WHAT A COMEBACK!", majority:"LEAD CHANGE!", danger:"DOWN TO ONE!" });

export function direct(plan, insights, score, theme) {
  const { config, selection:{ end, profile } }=plan;
  const infection=end.kind==="infection";
  theme ??= !infection ? "cobalt" : profile==="rare" ? "plum" : "midnight";
  if (typeof theme!=="string" || !Object.hasOwn(themes,theme)) throw httpError(422,"Thème inconnu");
  const annotations=[];
  const highlights=insights.moments.filter(e=>e.type!=="possibleSave");
  if (infection) {
    for (const type of ["comeback","majority","danger"]) {
      for (const e of highlights) {
        if (annotations.filter(a=>a.type===type).length>=2) break;
        if (config.physics.schedule?.events.some(x=>e.tick>x.start-420 && e.tick<x.end+240)) continue;
        if (e.type!==type || e.tick<600 || e.tick>end.tick-600 ||
            annotations.some(a=>Math.abs(a.tick-e.tick)<960)) continue;
        annotations.push({ ...e, text:annotationLabels[type], seconds:e.tick/120, durationTicks:192 });
        if (annotations.length===4) break;
      }
      if (annotations.length===4) break;
    }
  }
  return { version:1, theme, style:themes[theme], conceptId:plan.conceptId, game:config.game, profile,
    scoreVersion:score.version, title:gamesEN[config.game].toUpperCase(),
    hook:infection ? "WHO WILL WIN?" : gamesEN[config.game].toUpperCase(),
    highlights, annotations:annotations.sort((a,b)=>a.tick-b.tick), finalPhaseTick:end.tick-600,
    conclusion:{ ...end, display:winnerText(end), seconds:end.tick/120, duration:config.duration-end.tick/120 } };
}
