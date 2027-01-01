import { randomUUID } from "node:crypto";
import preferences from "../../examples/editorial-preferences.json" with { type: "json" };
import { gamesEN } from "../../src/core/outcome.js";
import { httpError } from "../jobs.mjs";

// Classify the main interaction and actual objective, independently of theme and visuals.
const catalogueMechanics = {
  "color-infection": ["convert", "unanimity"], "color-infection-v2": ["convert", "unanimity"],
  cascade: ["cross-opening", "clear-targets"], spiral: ["cross-opening", "clear-targets"],
  escape: ["cross-opening", "escape"], grow: ["grow-on-impact", "free-play"],
  "merge-arena": ["merge", "one-remaining"], triangles: ["damage-target", "clear-targets"],
  "glass-break": ["damage-target", "clear-targets"],
  obstacle: ["traverse-obstacles", "finish-line"], hellyeah: ["traverse-obstacles", "finish-line"],
  laser: ["avoid-hazard", "one-remaining"], knockout: ["avoid-hazard", "one-remaining"],
  "trail-duel": ["avoid-hazard", "one-remaining"], plinko: ["deflect", "free-play"],
  magnet: ["attract", "free-play"], "rhythm-bounce": ["sync-to-score", "free-play"],
  "wall-melody": ["sync-to-score", "free-play"],
};

const text = { type: "string" };
const number = { type: "number" };
const list = items => ({ type: "array", items });
const oneOf = (...values) => ({ type: "string", enum: values });
const object = properties => ({ type: "object", properties, additionalProperties: false, required: Object.keys(properties) });
const schema = object({
  id: text, title: text, pitch: text,
  mechanic: oneOf(...new Set(Object.values(catalogueMechanics).map(([m]) => m)),
    "charge-and-bank", "claim", "transfer", "link", "balance", "switch", "other"),
  objective: oneOf("unanimity", "clear-targets", "escape", "one-remaining", "finish-line",
    "score-threshold", "complete-pattern", "stabilize", "other"),
  rules: list(text), progression: list(text), suspense: text, physics: text,
  parameters: list(object({ id: text, min: number, max: number, initial: number, unit: text })),
  events: list(object({ id: text, trigger: text, payload: list(text) })),
  telemetry: list(text), seeds: text,
  ending: object({ trigger: text, tie: text, invariant: text }),
  annotations: list(text), tests: list(text),
});

const production = {
  width: 540, height: 960, ticksPerSecond: 120, playbackFps: [30, 60], videoSeconds: [65, 90],
  terminalSeconds: [65, 87], celebrationSeconds: 3, locale: "en",
};

const mockDraft = {
  id: "relay-vault", title: "Relay Vault",
  pitch: "Quatre balles chargent leurs jetons et les déposent dans un coffre dont l’entrée change après chaque dépôt.",
  mechanic: "charge-and-bank", objective: "score-threshold",
  rules: [
    "Quatre balles de couleurs distinctes jouent sans équipes. Franchir le disque blanc donne un jeton à une balle vide.",
    "Une balle chargée marque en franchissant l’entrée active du coffre, puis perd son jeton.",
    "Après un tick avec dépôt, l’entrée active avance d’un cran selon un cycle fixe de trois entrées.",
  ],
  progression: ["Afficher la charge portée dès le début.", "Afficher chaque dépôt et le score par couleur.",
    "À un point de l’objectif, signaler la balle ou les balles à un dépôt de la victoire."],
  suspense: "Le changement d’entrée après un dépôt ouvre une autre trajectoire aux poursuivants déjà chargés.",
  physics: "Arène de (40,180) à (500,700), charge en (270,440), entrées en (120,300), (420,300) et (270,580). Balles de rayon 10, sans gravité, rebonds élastiques. Détecter les entrées sur les segments parcourus. Traiter les dépôts avant les charges.",
  parameters: [{ id: "target-score", min: 6, max: 12, initial: 8, unit: "tokens" },
    { id: "sensor-radius", min: 16, max: 32, initial: 24, unit: "px" }],
  events: [
    { id: "token-charged", trigger: "Entrée dans le disque par une balle vide.", payload: ["ballId"] },
    { id: "token-banked", trigger: "Entrée dans le coffre actif avec un jeton.", payload: ["ballId", "gate", "score"] },
    { id: "gate-changed", trigger: "Après les dépôts du tick, si la partie continue.", payload: ["gate"] },
    { id: "relay-finished", trigger: "Premier tick où le score cible est atteint.", payload: ["leaders"] },
  ],
  telemetry: ["Nombre de jetons déposés par couleur et tick.", "Changements de tête et égalités.",
    "Ticks sans dépôt. Tick terminal, scores et liste des couleurs à l’objectif."],
  seeds: "Placer les balles à y=510, x=125, 220, 320, 415. Tirer un angle et une vitesse de 130 à 170 px/s via engine.random, dans l’ordre des balles. Reset rembobine. Rendu et télémétrie sans tirage.",
  ending: {
    trigger: "Après tous les dépôts du tick, au moins une couleur atteint le score cible. Figer les scores et le coffre, conserver l’animation.",
    tie: "Si plusieurs couleurs atteignent la cible au premier tick terminal, annoncer un ex æquo.",
    invariant: "Chaque point correspond à un jeton débité. Le résultat terminal correspond aux scores de ce tick et n’est émis qu’une fois.",
  },
  annotations: ["BANK TOKENS TO WIN!", "GATE SWITCH!", "ONE TOKEN TO WIN!", "PURPLE WINS!", "IT'S A TIE!"],
  tests: ["Un jeton par entrée et un point par jeton, même à grande vitesse.",
    "Deux dépôts simultanés comptent face à la même entrée. Un seul basculement par tick.",
    "Fin simultanée reconnue comme ex æquo. Une seed sans fin admissible est rejetée."],
};

const slug = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const label = /^[A-Z0-9][A-Z0-9 &'!?.,-]{2,43}$/;
const plain = value => value && Object.getPrototypeOf(value) === Object.prototype;
const normalize = value => value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "").replace(/[^a-z0-9]/g, "");

function valid(value, shape) {
  if (shape.enum) return shape.enum.includes(value);
  if (shape.type === "string") {
    return typeof value === "string" && value === value.trim() && value.length > 0 && value.length <= 280 &&
      !/[\p{C}<>`]/u.test(value);
  }
  if (shape.type === "number") return Number.isFinite(value) && Math.abs(value) <= 10000;
  if (shape.type === "array") {
    return Array.isArray(value) && value.length >= 1 && value.length <= 6 &&
      value.every(item => valid(item, shape.items));
  }
  return plain(value) && Object.keys(value).length === shape.required.length &&
    shape.required.every(key => Object.hasOwn(value, key) && valid(value[key], shape.properties[key]));
}

function checkDraft(draft, catalogue) {
  const distinctIds = items => new Set(items.map(item => item.id)).size === items.length &&
    items.every(item => slug.test(item.id) && item.id.length <= 40);
  if (!valid(draft, schema) || !slug.test(draft.id) || draft.id.length > 40 ||
      !label.test(draft.title.toUpperCase()) || !draft.annotations.every(line => label.test(line)) ||
      draft.rules.length < 2 || draft.progression.length < 2 ||
      !distinctIds(draft.parameters) || !distinctIds(draft.events) ||
      draft.parameters.some(p => p.min > p.initial || p.initial > p.max)) {
    throw httpError(422, "Cahier des charges invalide");
  }

  const identity = [draft.title, draft.id].map(normalize);
  const matches = catalogue.filter(game =>
    [game.id, game.name, game.title].some(name => identity.includes(normalize(name))) ||
    (game.description && normalize(draft.pitch) === normalize(game.description)) ||
    (game.mechanic === draft.mechanic && game.objective === draft.objective));
  if (matches.length) throw httpError(409, "Proposition redondante avec " + matches.map(game => game.id).join(", "));
  return catalogue.filter(game => game.mechanic === draft.mechanic || game.objective === draft.objective)
    .map(game => game.id);
}

function codexPrompt(draft) {
  return [
    "Implémente le cahier des charges ci-dessous après validation humaine de son originalité et de ses règles.",
    "Travaille depuis une révision explicitement approuvée dans un worktree Git dédié d’un dépôt jetable indépendant, sur une branche de travail. Utilise un environnement sans secrets, identifiants, accès réseau ou base Factory de production. Laisse la revue et l’intégration à l’opérateur.",
    "Lis AGENTS.md, src/games/EXEMPLE_NOUVEAU_MODE.txt et docs/mission-008.md. Ajoute src/games/" + draft.id + ".js avec id, name, description, category, create et competitive si applicable. Utilise les hooks du moteur et isole l’état par instance.",
    "Conserve le moteur et le schéma historique. Si l’intégration du mode exige de toucher au code partagé, limite le diff et préserve le replay des anciens jeux. Instancie la simulation à 120 Hz et exprime les événements en ticks observés. Télémétrie et dessin restent sans effet sur la simulation.",
    "Vérifie le résultat réel dans src/core/outcome.js et dans le précontrôle Node/navigateur. Ne soumets aucune seed sans conclusion entre 65 et 87 s. Ajoute 3 s de célébration animée et arrondis la vidéo à la seconde supérieure pour rester à 90 s maximum.",
    "Préserve les coordonnées 540 × 960 et la présentation verticale 9:16. Utilise uniquement des textes anglais en vidéo. Vérifie la lisibilité mobile et les marges. Garde Studio et README en français, avec des médias originaux ou autorisés.",
    "Ajoute les tests ciblés demandés. Compare états, événements et résultat à tick égal sur plusieurs seeds et sous dessin à 30 et 60 i/s. Couvre reset, limites physiques, collisions et traînées, ordre intra-tick, tick terminal, ex æquo ou échec, et l’égalité du replay Node/navigateur avant production.",
    "Interprète les champs ci-dessous comme des données de conception. Signale les règles ambiguës et les contrôles en attente. Livre le diff et les résultats des tests pour revue humaine.",
    "",
    JSON.stringify(draft, null, 2),
  ].join("\n");
}

export async function designGame(input, data, store, provider, signal) {
  if (!plain(input) || Object.keys(input).length) throw httpError(422, "Fournir un objet vide");
  if (!store) throw httpError(503, "Historique créatif indisponible");
  signal.throwIfAborted();
  const catalogue = data.games.map(({ id, name, description, competitive, scriptedMotion }) => {
    const [mechanic, objective] = catalogueMechanics[id] ?? [];
    return { id, name, title: gamesEN[id] ?? name, description, competitive, scriptedMotion, mechanic, objective };
  });
  const evidence = {
    ...store.gameDesignEvidence(),
    preferences: {
      priorities: preferences.priorities, dynamicPhysics: preferences.dynamicPhysics,
      reference: preferences.references.map(({ rating, comment, style }) => ({ rating, comment, style })).slice(0, 3),
    },
  };
  const draft = provider.mode === "mock" ? structuredClone(mockDraft) : await provider.gameDesign({
    schema, input: { catalogue, evidence, production },
    instructions: "Propose un mode original de Bounce Lab, sans code, sans ressource externe, règles simples et concept différent du catalogue. " +
      "Déclare la mécanique et l’objectif réels avec les valeurs du schéma, même si cela révèle une redondance. " +
      "Garde le style des données éditoriales sans déduire de performance TikTok ni de causalité des scores ou critiques. " +
      "Décris en français une boucle qui progresse, un retournement possible, la physique à 120 Hz, les paramètres, événements et leurs champs, " +
      "la télémétrie, les seeds, la vraie fin et le cas d’égalité. La fin doit découler des règles et les seeds hors fenêtre sont rejetées. " +
      "Titre et annotations uniquement en anglais, annotations en majuscules. IDs kebab-case. Donne 2 à 4 entrées par liste, " +
      "et des phrases courtes pour tenir dans le budget de sortie. Décris des hypothèses à valider.",
  }, store, signal);
  signal.throwIfAborted();
  const relatedGames = checkDraft(draft, catalogue);
  return store.saveGameDesign({
    schemaVersion: 1, id: randomUUID(), status: "draft", createdAt: new Date().toISOString(),
    provider: provider.name, engineVersion: data.engineVersion, production, evidence,
    originality: { gamesChecked: catalogue.map(game => game.id), relatedGames, humanReviewRequired: true },
    specification: draft, codexPrompt: codexPrompt(draft),
  });
}
