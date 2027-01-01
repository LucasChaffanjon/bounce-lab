import preferences from "../../examples/editorial-preferences.json" with { type: "json" };
import { family } from "../../src/core/outcome.js";
import { concepts, themeNames } from "../intelligence/director.mjs";
import { httpError } from "../jobs.mjs";

export async function proposeDirection(input, discoveries, provider, store, signal) {
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Object.entries(input).some(([key, value]) => !["game", "family", "profile"].includes(key) ||
        typeof value !== "string" || value.length > 80)) {
    throw httpError(422, "Filtres de direction invalides");
  }
  if (provider.mode === "mock") return { provider: provider.name, filters: input, presentation: {} };
  const priority = option => preferences.priorities[family(option.game) === "infection" ? "infection" : option.game] ?? 0;
  const options = discoveries.directionFamilies()
    .filter(option => Object.entries(input).every(([key, value]) => option[key] === value))
    .sort((a, b) => priority(b) - priority(a) || b.available - a.available)
    .slice(0, 40).map((option, index) => ({ id: "option-" + (index + 1), ...option }));
  if (!options.length) throw httpError(409, "NO_VALID_CANDIDATE");
  const values = { option: options.map(o => o.id), concept: Object.keys(concepts), theme: themeNames };
  const spec = {
    name: "editorial_direction", values,
    instructions: "Propose une direction pour une vidéo verticale en choisissant une option, un concept et un thème. " +
      "Chaque option associe un jeu, une famille et un profil éditorial compatibles. Respecte les préférences locales. " +
      "Favorise la lisibilité et le suspense. N’anticipe ni gagnant ni résultat de diffusion.",
    input: { options, concepts, priorities: preferences.priorities,
      dynamicPhysics: preferences.dynamicPhysics,
      preferences: ["Color Infection V1: four balls, prefer speed 0.3 when available.",
        "Color Infection V2: three to five balls near speed 0.3.", "Triangle Breaker is secondary."] },
  };
  const decision = await provider.direction(spec, store, signal);
  signal.throwIfAborted();
  if (!decision || Object.getPrototypeOf(decision) !== Object.prototype ||
      Object.keys(decision).length !== Object.keys(values).length ||
      !Object.entries(values).every(([key, allowed]) => Object.hasOwn(decision, key) && allowed.includes(decision[key]))) {
    throw httpError(422, "Direction créative invalide");
  }
  const { game, family: selectedFamily, profile } = options.find(o => o.id === decision.option);
  return { provider: provider.name, filters: { game, family: selectedFamily, profile },
    presentation: { concept: decision.concept, theme: decision.theme } };
}
