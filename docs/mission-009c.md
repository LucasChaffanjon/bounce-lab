# Bounce Lab V2.10 — mission 009C

## Ce que montre la référence

Le [MP4 favori renommé « cool »](../renders/factory/53eee369-9c93-4f05-9f1e-0cde87d4fa9b%20cool.mp4) correspond au [manifeste](../renders/factory/53eee369-9c93-4f05-9f1e-0cde87d4fa9b.manifest.json) par SHA-256. Le registre [editorial-preferences.json](../examples/editorial-preferences.json) reprend le CreativePlan retrouvé dans SQLite par jobId, avec la configuration complète, le commentaire qualitatif et l’empreinte.

Reflections at Midnight · Color Infection II, concept a5d4e189-bccc-4380-bc2d-0515c5d02915. Seed lab-production-16-color-infection-v2-a-46. Huit balles, taille 6, vitesse 0,4, gravité 10, restitution 1, collisions et traînées actives. Son de rebond sinus, volume 0,18. Fin rouge au tick 8 717 (72,64 s), vidéo 76 s, 100 images de résultat, score historique 81. Les images à [11 s](../renders/mission-009c/ref11.png) et [74 s](../renders/mission-009c/ref74.png) montrent le HUD anglais historique avec pourcentage central et traînées multicolores. Aucune trace d’un profil éditorial ni d’un plan de présentation distinct. Le titre ne permet pas de déduire le thème. Le motif exact de l’appréciation reste inconnu.

La référence V1 de 009B, lab009a-extreme-v1-4-724, utilisait 0,2. La V2 à quatre balles mobile009-v2-4-73 utilisait 0,3. Vérification dans la base éditoriale 009B. Le registre est modifiable localement avant redémarrage. Les priorités de recherche automatique initiales sont de 60 pour infection, 5 pour triangles, 12 pour hellyeah, 12 pour laser et 11 pour merge-arena. La sélection considère le déficit des dix dernières productions et les reports. Ces poids sont des choix éditoriaux modifiables, sans garantie de fréquence. La préférence enregistrée est disponible pour de futurs agents. Aucun apprentissage automatique.

## Physique versionnée

Le champ facultatif physics.schedule est réservé aux deux Color Infection. Exemple compatible avec une base V2 à gravité 10 et vitesse 0,3, durée 65 secondes ou plus.

```json
{
  "version": 1,
  "events": [
    {"id":"gravity","type":"gravity","start":1680,"end":2400,"from":10,"to":80,"transition":"linear"},
    {"id":"speed","type":"speed","start":3360,"end":3960,"from":0.3,"to":0.5,"transition":"step"}
  ]
}
```

Le premier pas porte le numéro 1. Début inclus, fin exclusive avec retour immédiat à la base. Une rampe linéaire rejoint la cible en 120 pas. Un à trois événements ordonnés de 2 à 12 s, séparés d’au moins 5 s, terminés au plus tard à 60 s et dans la durée configurée. Les identifiants sont uniques. Le calendrier est copié au reset. Aucune décision ne dépend des couleurs ou du gagnant.

- Gravity ajoute gravity × dt à vy, entre 0 et 1 000 par pas de 10 pour les cibles. La vitesse verticale accumulée est conservée au retour.
- Speed multiplie vx × dt et vy × dt lors du déplacement. Aucun plafond ou asservissement de vitesse. Aucun changement de lecture, de cadence, de délai d’infection ou de pas. Valeurs de base de 0,2 à 3 par pas de 0,1. Les variations programmées augmentent seulement le multiplicateur avant son retour.
- Elasticity est le coefficient de restitution des chocs contre l’anneau et entre balles, entre 0,2 et 1 par pas de 0,01. Le retour ne recrée pas l’énergie perdue.

Même code à 120 Hz dans les workers et le navigateur. Les valeurs d’entrée, de fin de rampe et de retour sont enregistrées dans applied. Le calendrier permet de reconstruire les étapes intermédiaires. Le SHA-256 de la configuration inclut le calendrier. La table dynamic_identity protège les nouvelles réservations dynamiques. Un calendrier ou un résultat divergent bloque le rendu intelligent. Les anciennes simulations sans calendrier gardent leurs identifiants de résultat. PURPLE WINS! remplace VIOLET WINS! à l’écran. Les victoires individuelles utilisent les couleurs de la palette ou WINNER! si la couleur est inconnue. Plusieurs participants peuvent partager une couleur dans les grands effectifs. Les niveaux de fusion et points de vie restent des informations de jeu.

Le bandeau inférieur affiche l’intensité rapportée à la borne supérieure du paramètre. Le nombre en secondes indique séparément le temps restant, arrondi au supérieur. Les légendes concurrentes sont écartées. La physique ne dépend ni de ce dessin ni des tirages du HUD. Les anciens lecteurs JSON stricts peuvent refuser la nouvelle propriété. L’édition graphique du calendrier n’est pas incluse.

## Mesures

Base isolée renders/mission-009c/dynamic-v1.sqlite, deux workers maximum par recherche. Temps observés pendant d’autres contrôles locaux. Les 6 800 essais comprennent trois recherches. Les 1 200 replays témoins utilisent les mêmes seeds que la troisième.

| Recherche | Temps | Familles et résultats |
|---|---:|---|
| Classic V1 quatre balles | 19,016 s | 0,2 → 9/1 537. 0,3 → 6/1 857. 0,4 → 0/1 606 |
| Suspense V2, vitesse 0,3 | 5,305 s | 3 balles → 0/200. 4 → 3/200. 5 → 5/200 dont 4 présélections |
| Dynamic V2, vitesse initiale 0,3 | 13,617 s | 3 balles → 1/368. 4 → 4/396. 5 → 17/436 |

La hausse minimale de vitesse V1 est de 50 % à cause du pas de 0,1. Les comparaisons entre vitesses utilisent des seeds distinctes. Les résultats à 0,4 ne démontrent pas une impossibilité. Conserver 0,3 pour les recherches V1 rapides et V2 mobiles. Pour cibler le rendu V1 rapide, filtrer la famille fast-3, car le groupe de comparaison conserve aussi la référence historique fast-2.

Trois calendriers prédéfinis sont croisés avec les effectifs. D0 augmente la gravité de 10 à 80 de 14 à 20 s avec rampe. D1 passe la vitesse à 0,5 de 22 à 29 s, puis la restitution à 0,98 de 47 à 52 s. D2 applique successivement 0,96 de restitution de 10 à 14 s, une gravité de 50 de 30 à 38 s et un multiplicateur de 0,6 de 53 à 58 s avec rampe. En V1 dynamique, les vitesses de départ sont 0,3 et 0,4, la gravité initiale est nulle. Aucune recherche V1 dynamique longue n’a été mesurée.

| Comparaison appariée | Essais | Sans événement | Avec événements |
|---|---:|---:|---:|
| D0 | 402 | 5 | 4 |
| D1 | 413 | 10 | 8 |
| D2 | 385 | 9 | 10 |
| Total | 1 200 | 24 | 22 |

Les témoins passent le filtre physique sans réservation ni production. Deux seeds seulement satisfont les filtres dans les deux conditions. Les ticks d’arrêt diffèrent dans 786 cas. Ces résultats ne montrent aucun avantage général des calendriers. Le rendu peut gagner en variété. Les mesures ne prédisent aucune statistique TikTok.

| Seed | Fin en ticks | Lisibilité | Suspense | Bascules durables | Contacts | Changements | Finale /15 | V2 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| pace-fast-3-1691 | 8607 | 96,4 | 89,5 | 5 | 8 | 23 | 12,2 | 88,8 |
| mobile-v2-4-117 | 7812 | 95,7 | 77,5 | 2 | 12 | 12 | 10,9 | 81,1 |
| events-v2-4-d0-39 | 9427 | 93,8 | 88 | 7 | 8 | 34 | 13,8 | 89,5 |
| Même seed sans calendrier | 3571 | 93,6 | 94,5 | 4 | 1 | 12 | 12,9 | trop courte |
| events-v2-4-d1-87 | 9297 | 93,5 | 90 | 5 | 8 | 30 | 12,7 | 88,4 |
| Même seed sans calendrier | 6260 | 94,6 | 65,5 | 1 | 4 | 17 | 11,4 | trop courte |

La gravité change ici le résultat de violet à vert. Le second exemple conserve le vert et présente davantage de bascules. Ces deux cas sont sélectionnés après recherche. Leurs témoins trop courts n’ont pas été transformés en vidéos de production.

## Médias et contrôles

| Version | Fichiers locaux | Durée s | Images | Production s |
|---|---|---:|---:|---:|
| A · V1 | [MP4](../renders/factory/42110fc9-a73d-4a95-94cc-cbcad6b70bb9.mp4) · [manifeste](../renders/factory/42110fc9-a73d-4a95-94cc-cbcad6b70bb9.manifest.json) | 75 | 2250 | 54,95 |
| B · V2 | [MP4](../renders/factory/925d6e84-a1db-4cfa-bb89-cca3ec7ed388.mp4) · [manifeste](../renders/factory/925d6e84-a1db-4cfa-bb89-cca3ec7ed388.manifest.json) | 69 | 2070 | 58,97 |
| C · gravité | [MP4](../renders/factory/e66354bc-499d-4a62-8d49-bc6205a7b513.mp4) · [manifeste](../renders/factory/e66354bc-499d-4a62-8d49-bc6205a7b513.manifest.json) | 82 | 2460 | 71,80 |
| A2 · V1 | [MP4](../renders/factory/abb9d1f5-1186-4115-9ba8-332513a9ffe5.mp4) · [manifeste](../renders/factory/abb9d1f5-1186-4115-9ba8-332513a9ffe5.manifest.json) | 86 | 2580 | 55,26 |
| D · vitesse et restitution | [MP4](../renders/factory/5a4ac527-4478-4a64-90e5-7a27d5c1f82b.mp4) · [manifeste](../renders/factory/5a4ac527-4478-4a64-90e5-7a27d5c1f82b.manifest.json) | 81 | 2430 | 52,23 |

A2 correspond à pace-fast-3-417, à 0,3, victoire verte au tick 9 891. Le premier lancement s’est arrêté avant D à cause de la protection après deux V2. La reprise a intercalé A2 et conservé les réservations. Les 22 empreintes de l’étude dynamique ont été inscrites après comparaison exacte aux configurations initiales de chaque famille, la recherche ayant démarré avant l’ajout de la table. Les nouvelles recherches les enregistrent directement.

Les cinq MP4 ont été vérifiés en 1 080 × 1 920 à 30 images/s, décodage complet, correspondance des conclusions et empreintes des configurations. D0 retrouve les ticks 1 680, 1 799 et 2 400. D1 retrouve 2 640, 3 480, 5 640 et 6 240. Contrôles ponctuels sur [gravité](../renders/mission-009c/video-2-16.png), [vitesse](../renders/mission-009c/video-4-24.png), [restitution](../renders/mission-009c/video-4-49.png) et [conclusion](../renders/mission-009c/video-4-79.png). Pas de contrôle sur téléphone physique.

Voir [README](../README.md) pour PowerShell, les filtres et les deux workflows n8n à réutiliser. Exécuter node tests/dynamic-comparison.mjs après npm run test:dynamic:render pour les témoins. Les cinq workflows sont inchangés. Aucun lancement n8n réel pour cette mission.

## Vérification et limites

Les appels npm ont utilisé npm.cmd. Résultats distincts des suites exécutées au fil du développement, 253 tests réussis au dernier passage de chaque suite.

| Suite npm | Réussis |
|---|---:|
| test:all | 179 Vitest et 13 Playwright |
| test:production et test:factory | 6 et 6 |
| test:creative et test:creative:render | 12 et 2 |
| test:intelligence et test:intelligence:render | 8 et 3 après reprise |
| test:discovery et test:editorial | 10 et 8 |
| test:dynamic | 6 |

Build Vite réussi. benchmark:search exécuté. node tests/benchmark.mjs a validé quatre WebM de cinq secondes et un de 65 secondes, miniatures inspectées. [Contrôle du libellé violet en vidéo](../renders/mission-009c/video-5-73.png).

La première exécution de test:intelligence:render a réussi deux cas sur trois. Pour lab-production-21-color-infection-v2-b-25, neuf balles, Node voit ORANGE WINS! au tick 8 664. Edge ne termine pas en 9 120 ticks. Le rejeu de diagnostic sans encodage retrouve un premier écart de position au tick 254 et un écart supérieur à une unité au tick 6 591. Le garde-fou RENDER_OUTCOME_MISMATCH a conservé le WebM et le diagnostic dans renders/factory/.render-VNmhMV sans publier ce MP4. La relance réussie utilise trois autres seeds. La divergence inter-environnements demeure. Vérifier la présimulation dans le navigateur cible avant l’encodage serait une amélioration utile. La concordance des résultats et des points de changement ne garantit pas une identité binaire entre plateformes.

Fichiers créés — examples/editorial-preferences.json, src/core/dynamic.js, tests/integration/dynamic.test.mjs, tests/dynamic-render.mjs, tests/dynamic-comparison.mjs et ce rapport.

Fichiers modifiés — AGENTS.md, README.md, package.json, scripts/intelligence/director.mjs, discovery.mjs, editorial.mjs et vault.mjs dans le même dossier, scripts/production.mjs et les modules config.js, engine.js, outcome.js, presentation.js, recorder.js et telemetry.js sous src/core. Aucun changement dans les règles des jeux, les bibliothèques musicales, les workflows ou src/main.js.
