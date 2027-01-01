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
  "swarm-rush": ["multiply-on-hit", "collective-population-threshold"],
};

const text = { type: "string" };
const number = { type: "number" };
const list = items => ({ type: "array", items });
const oneOf = (...values) => ({ type: "string", enum: values });
const object = properties => ({ type: "object", properties, additionalProperties: false, required: Object.keys(properties) });
const schema = object({
  id: text, title: text, pitch: text,
  mechanic: oneOf(...new Set(Object.values(catalogueMechanics).map(([m]) => m)),
    "multiply-on-hit", "claim", "transfer", "link", "balance", "switch", "other"),
  objective: oneOf("unanimity", "clear-targets", "escape", "one-remaining", "finish-line",
    "population-threshold", "collective-population-threshold", "score-threshold", "complete-pattern", "stabilize", "other"),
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
  id: "split-rim", title: "Split Rim",
  pitch: "Deux couleurs rebondissent dans un cercle. Toucher la zone lumineuse du rebord ajoute une balle de sa couleur. La première couleur à huit balles gagne.",
  mechanic: "multiply-on-hit", objective: "population-threshold",
  rules: [
    "Chaque couleur commence avec une balle. Toucher la zone du rebord quand elle brille ajoute une balle de la même couleur.",
    "Après un contact réussi, la zone s’éteint brièvement, puis se rallume à mesure qu’elle tourne autour du rebord.",
    "La première couleur à atteindre l’effectif cible gagne.",
  ],
  progression: ["Montrer les deux balles, la zone allumée et l’effectif cible réglé dès la première image.",
    "Faire naître chaque balle près de l’impact dans un éclair de sa couleur. Montrer les effectifs par silhouettes.",
    "À une balle de la victoire, souligner la silhouette manquante de l’équipe concernée."],
  suspense: "La zone tourne et reste accessible aux deux couleurs. Une équipe moins nombreuse peut enchaîner des contacts au retour de la lumière et reprendre l’avantage.",
  physics: "Cercle centré en (270,440), rayon 205. Balles de rayon 10, sans gravité, rebonds élastiques. L’arc de 45 degrés tourne à 0,7 rad/s. Garder le plus petit id par couleur si plusieurs impacts admissibles au même tick. Insérer les balles après les contacts.",
  parameters: [{ id: "target-population", min: 6, max: 10, initial: 8, unit: "balls" },
    { id: "rim-cooldown", min: 4, max: 6, initial: 5, unit: "seconds" }],
  events: [
    { id: "ball-spawned", trigger: "Impact entrant sur l’arc allumé au début du tick.", payload: ["color", "parentId", "ballId"] },
    { id: "rim-ready", trigger: "Fin du délai de recharge de l’arc.", payload: ["tick"] },
    { id: "population-reached", trigger: "Premier tick où l’effectif cible est atteint.", payload: ["leaders", "counts"] },
  ],
  telemetry: ["Effectifs par couleur aux ticks de naissance.", "Changements de tête et égalités.",
    "Durées sans naissance et tick de la première multiplication.", "Tick terminal et effectifs finaux."],
  seeds: "Placer les balles à x=190 et 350, y=440. Tirer leur angle initial à 155 px/s et la phase de l’arc via engine.random. Chaque nouvelle balle repart vers le centre sans tirage. Reset rembobine.",
  ending: {
    trigger: "Après les naissances du tick, une couleur atteint l’effectif cible. Les balles continuent de rebondir pendant la célébration.",
    tie: "Si les deux couleurs atteignent la cible au même tick, annoncer un ex æquo.",
    invariant: "Chaque balle ajoutée correspond à un impact admissible. Le résultat est émis une fois et les effectifs restent fixes ensuite.",
  },
  annotations: ["HIT THE LIGHT. MAKE A BALL!", "FIRST TO 8 BALLS!", "ONE BALL TO WIN!", "PURPLE WINS!", "IT'S A TIE!"],
  tests: ["Vérifier sur les premières images que le contact et la naissance se lisent sans compteur.",
    "Un impact lance une seule naissance, même à grande vitesse. Un arc éteint ne déclenche rien.",
    "Deux impacts de couleurs opposées sur le même tick peuvent conclure à égalité.",
    "Écarter les seeds sans conclusion dans la fenêtre ou avec de longues périodes sans action."],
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
      draft.rules.length < 2 || draft.rules.length > 3 || draft.progression.length < 2 ||
      !distinctIds(draft.parameters) || !distinctIds(draft.events) ||
      draft.parameters.some(p => p.min > p.initial || p.initial > p.max)) {
    throw httpError(422, "Cahier des charges invalide");
  }

  const identity = [draft.title, draft.id].map(normalize);
  const rejected = preferences.gameDesign.feedback.find(feedback => feedback.decision === "rejected" &&
    [feedback.title, feedback.id].some(name => identity.includes(normalize(name))));
  if (rejected) throw httpError(409, "Concept écarté par la préférence éditoriale — " + rejected.title);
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
      gameDesign: preferences.gameDesign,
      reference: preferences.references.map(({ rating, comment, style }) => ({ rating, comment, style })).slice(0, 3),
    },
  };
  const draft = provider.mode === "mock" ? structuredClone(mockDraft) : await provider.gameDesign({
    schema, input: { catalogue, evidence, production },
    instructions: "Propose un mode original de Bounce Lab, sans code, sans ressource externe, règles simples et concept différent du catalogue. " +
      "Déclare la mécanique et l’objectif réels avec les valeurs du schéma, même si cela révèle une redondance. " +
      "Applique evidence.preferences.gameDesign. Écarte les concepts rejetés et leurs variantes de collecte et de dépôt. " +
      "Compare une piste de multiplication par impact et une piste physique d’une autre famille. Retiens une seule piste selon la lisibilité des premières secondes, le suspense et la qualité de la fin. " +
      "Donne au plus trois règles. Décris dans la progression le premier geste visible qui explique l’enjeu, puis la montée de tension. " +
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
