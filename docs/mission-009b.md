# Mission 009B — Bounce Lab V2.9

## Décision éditoriale

Les deux parties de référence de 009A ont été rejouées depuis leur configuration SQLite. Le classement change en faveur de la V1 à quatre balles. Elle devance désormais la V2 à huit balles de 2,4 points. L’écart de lisibilité lui rapporte 7,8 points et les retournements 4 points. La V2 garde l’avantage sur le suspense, la finale, l’accroche et le rythme. La meilleure des deux parties à quatre balles testées ici est une V2.

Il s’agit d’une préférence qualitative intégrée à une grille de lecture. Ces notes ne sont ni des probabilités de succès ni des observations de rétention. Comparer les classements à version, pondération et contexte de jeu identiques. Les totaux V1 et V2 n’ont pas la même échelle de calibration.

| Jeu et seed | Historique V1 | Lisibilité /100 | Éditorial V2 | Contacts alliés / adversaires | Contaminations |
|---|---:|---:|---:|---|---:|
| V1 · lab009a-extreme-v1-4-724 | 71,6 | 95,2 | 79,2 | 3 / 5 | 13 |
| V2 · lab009a-advanced-v2-on-182 | 89 | 56,2 | 76,8 | 13 / 28 | 122 |
| V1 · lab009a-extreme-v1-8-789 | 76,6 | 79,8 | 82,1 | 11 / 20 | 49 |
| V2 · lab009a-deep-v2-off-88 | 93,2 | 52,2 | 78,5 | 0 / 0 | 411 |
| V2 · mobile009-v2-3-92 | 80,3 | 93,3 | 87,2 | 1 / 3 | 21 |
| V2 · mobile009-v2-4-73 | 83,5 | 91,9 | 88,6 | 3 / 5 | 32 |
| V2 · mobile009-v2-5-27 | 80,3 | 87,5 | 85,1 | 7 / 8 | 42 |
| Triangle Breaker · smoke-triangles-triangles-light-0 | 97 | 95,9 | 96,7 | 108 sans équipe | — |

Ces huit exemples sont des cas de contrôle sélectionnés. Les deux parties originales et les autres références sont disponibles dans l’étude locale 009A. Pour V2, la nouvelle famille groupée `infection-mobile` utilise trois, quatre ou cinq balles avec collisions, gravité 10, vitesse 0,3, taille 9 et élasticité 1. Sur 200 essais par effectif, respectivement 2, 4 et 10 parties ont passé le filtre Suspense. La rotation automatique choisit ce groupe lorsque le jeu recommandé est infection et le profil Suspense. Les familles historiques restent accessibles. Le workflow Seed Discovery existant conserve ses réglages d’origine.

## Ce que les rebonds permettent de dire

Le cycle reste à 120 Hz. Les positions sont intégrées avant la logique propre au mode. Le jeu traite les contacts avec l’anneau puis détermine les contaminations par intersection de la trajectoire balayée avec une traînée, en tenant compte des épaisseurs. Grâce initiale de 0,7 s et délai de 0,18 s après changement. Les choix multiples utilisent le RNG existant. Les contaminations sont appliquées simultanément.

- V1 utilise la couleur de la balle source avant le lot de changements, pour le segment allant du dernier point de départ à sa position courante.
- V2 conserve les couleurs historiques des portions déjà tracées, jusqu’à 40 segments plus le segment courant. Le rebond contre l’anneau réinitialise ce tracé. Une trace peut réintroduire une couleur disparue des balles avant l’unanimité.
- Ensuite seulement, si les collisions sont actives, le moteur sépare les paires superposées et applique une impulsion si elles se rapprochent. Les contacts peuvent dévier une trajectoire et influencer les futures intersections. Les contacts entre balles ne transmettent pas directement une couleur. Les couleurs comparées sont celles au moment du choc. Les événements sonores bump sont filtrés et ne permettent pas de compter ces contacts fidèlement.

L’observateur facultatif de paire distingue le contact de l’impulsion. Une même paire en contact pendant plusieurs ticks consécutifs compte une fois, même en cas d’inversion de l’ordre des balles. Une nouvelle séparation suivie d’un contact crée un autre épisode. Les déviations comptent les épisodes avec impulsion. Les observateurs ne tirent aucun nombre aléatoire. Le rejeu complet doit retrouver les mesures 009A à l’identique.

Un danger est observé quand une couleur n’a qu’une balle face à toutes les autres de même couleur. Une remontée exige qu’elle repasse au-dessus de la moitié de l’effectif après au moins une demi-seconde depuis ce constat. Les majorités strictes doivent persister une demi-seconde pour une bascule confirmée. Un contact avec impulsion subi par le dernier représentant pendant cet épisode, suivi d’une remontée dans les trois secondes, est seulement un sauvetage potentiel. Les exemples à trois et cinq balles du tableau en présentent chacun un.

**Aucun sauvetage causal vérifié.** Les règles ne contiennent aucun événement de sauvetage explicite. La déviation seule ne prouve pas une défaite inévitable sans contact. Aucun scénario modifiant la physique n’a été simulé pour l’affirmer. Les événements potentiels ne déclenchent ni annotation ni prime. Les remontées réellement observées peuvent être valorisées indépendamment.

## Score, persistance et présentation

Les métriques comprennent un échantillonnage à 4 Hz des objets visibles, couleurs, rayons, proximité spatiale et portions multicolores. La densité est approchée par la part des balles ayant une voisine à moins de deux sommes de rayons. Le contraste est une approximation de luminance sur fond sombre. La fréquence des changements et la part de ticks actifs avec plusieurs interactions traduisent la difficulté de suivi. Les facteurs d’effectif sont réservés aux infections et à la survie. La complexité supplémentaire des traces V2 intervient surtout au-delà de cinq participants. La lisibilité ne simule ni la vision humaine ni toutes les interfaces mobiles.

| Facteur | Poids | V1 quatre balles | V2 huit balles |
|---|---:|---:|---:|
| Lisibilité | 20 | 19 | 11,2 |
| Suspense | 20 | 17,1 | 19,4 |
| Retournements | 20 | 17 | 13 |
| Finale | 15 | 10,1 | 13,5 |
| Accroche | 10 | 4,9 | 6,4 |
| Régularité | 10 | 6,1 | 8,3 |
| Originalité | 5 | 5 | 5 |

Pour les infections, le facteur de retournement combine bascules de majorité (45 %, plafonnées à trois), remontée (35 %) et bascule tardive (20 %). Pour la survie, il mesure la durée du duel final. Pour les objectifs et courses, il récompense la couverture des étapes si la fin montre encore une progression. Les autres composantes sont ramenées aux nouveaux poids depuis la grille historique. En cohorte fixe, l’originalité reste constante. Les scores de Triangle Breaker peuvent saturer rapidement. Une calibration par type de jeu reste souhaitable.

La table SQLite `editorial_scores` garde le dernier recalcul V2 et ses pondérations. Les résultats V1 et les plans déjà réservés restent intacts. Le recalcul rejoue la simulation puisque les données 009A ne suffisent pas à reconstituer les contacts. La révision de simulation 009A reste compatible. Les nouveaux calculs sont isolés du schéma de télémétrie historique. La version 2 identifie le score et la version 1 le plan de présentation.

| Route POST authentifiée | Effet |
|---|---|
| /vault/rank | Rejoue au plus huit candidats ready, en alternant les familles par rang historique puis reclasse en V2. Filtres game, profile, family ou run |
| /vault/:id/rescore | Recalcule sans réservation, y compris pour un résultat déjà produit |
| /vault/:id/direct | Vérifie l’éligibilité, la diversité et le rejeu, construit le plan et réserve atomiquement le concept |
| /jobs | Reçoit la configuration exacte et X-Bounce-Concept-Id. Le rendu publie localement après décodage et vérification de la conclusion |

Le corps JSON peut être vide sous la forme `{}`. Pour changer les poids, transmettre le même champ `weights` à chaque étape, par exemple `{"weights":{"clarity":25,"suspense":20,"turns":20,"finale":15,"opening":10,"rhythm":10,"originality":0}}`. Sept entiers non négatifs de somme 100 sont nécessaires. Le classement est une présélection bornée et synchrone. Il ne garantit pas de trouver le meilleur candidat de toute la base. Les critères éliminatoires historiques et les filtres de profil précèdent ce classement.

Seul le Director local produit la chronologie. Il reçoit le CreativePlan, sa configuration, son profil et sa conclusion vérifiée ainsi que les mesures et la note. Un futur fournisseur pourra proposer un thème parmi trois clés fermées. Aucun texte, tick, résultat ou code externe n’est accepté. Les thèmes plum, midnight et cobalt pilotent les couleurs décoratives, le dégradé, la typographie, les traînées décoratives et le halo. Les couleurs fonctionnelles et les traces infectieuses restent celles de la simulation. Les annonces anglaises durent au plus 1,6 s, espacées de 8 s, au plus quatre par vidéo et deux par type, hors des cinq premières et dernières secondes de jeu. Le danger est masqué dès que l’effectif concerné quitte la valeur un. L’affichage de victoire dépend directement du résultat du moteur et reste animé trois à quatre secondes avec l’arrondi. Le son original du moteur est conservé sans superposition ni téléchargement.

Le manifeste contient creativePlan, selection.vaultId, selection.scoreV2, presentation, jobId et videoId (SHA-256 du MP4). Le travail est relié au manifeste par job.result.manifest. Un refus avant admission permet de soumettre le plan déjà réservé. Une panne après admission laisse le statut failed et maintient la protection contre les doublons. Il n’existe pas de nouvelle tentative automatique. Une intervention manuelle reste nécessaire après un échec. Conserver le plan renvoyé par direct.

## Exploitation et fichiers

Voir [README et exemples PowerShell](../README.md) et [workflow n8n](../workflows/bounce-lab-editorial-production.json). L’import est manuel avec le credential Header Auth Bounce Lab Factory. Le workflow récupère le premier candidat du classement, demande sa direction, contrôle le plan, crée le travail et borne les consultations. Il vérifie le résultat et renvoie les métadonnées. Aucune activation ni publication. Le nouveau graphe a été vérifié statiquement. Son exécution dans n8n et la liaison Docker de cette version n’ont pas été testées.

- Nouveaux modules dans scripts/intelligence/insights.mjs, scripts/intelligence/director.mjs et src/core/presentation.js.
- Télémétrie et dessin dans src/core/engine.js, src/core/telemetry.js, src/core/recorder.js, src/games/color-infection.js et src/games/color-infection-v2.js. Les deux jeux masquent uniquement le pourcentage central en mode éditorial.
- Services dans scripts/intelligence/editorial.mjs, scripts/intelligence/discovery.mjs, scripts/intelligence/vault.mjs, scripts/factory-api.mjs, scripts/jobs.mjs, scripts/browser.mjs et scripts/production.mjs.
- Tests et exploitation dans tests/integration/editorial.test.mjs, tests/editorial-render.mjs, package.json, vite.config.js et workflows/bounce-lab-editorial-production.json. Documentation dans README.md, AGENTS.md et le présent rapport.

## Productions locales et vérifications

| Thème | Vidéo sous renders/factory | Durée | Images dont conclusion | Octets | Temps de production |
|---|---|---:|---:|---:|---:|
| Plum · V1 | [3259217a-ac64-4520-a122-017018adef8b.mp4](../renders/factory/3259217a-ac64-4520-a122-017018adef8b.mp4) | 70 s | 2 100 dont 113 | 4 902 807 | 44,84 s |
| Midnight · V2 | [f7a42988-dd18-4749-883f-585b57165bf6.mp4](../renders/factory/f7a42988-dd18-4749-883f-585b57165bf6.mp4) | 78 s | 2 340 dont 100 | 6 085 658 | 55,50 s |
| Cobalt · Triangle Breaker | [e34571ec-16f0-415f-b8d2-fe5d77d5b788.mp4](../renders/factory/e34571ec-16f0-415f-b8d2-fe5d77d5b788.mp4) | 73 s | 2 190 dont 111 | 9 809 379 | 78,96 s |

Chaque manifeste porte le même nom de base suivi de .manifest.json. Les trois MP4 ont été produits par Factory avec libx264, AAC et 1 080 × 1 920 à 30 images/s. Vérification du décodage intégral, des identifiants, des empreintes SHA-256 recalculées, du nombre d’images et des résultats. Les conclusions sont VIOLET WINS! aux ticks 7 946 et 8 958 puis BALL 4 WINS! au tick 8 313.

La [V1 d’origine](../renders/factory/568f477e-4abd-4371-b80b-57c22060c813.mp4) a été retrouvée et son empreinte coïncide avec 009A. La configuration et le résultat de la nouvelle vidéo sont identiques à ceux conservés dans la base 009A. Le manifeste d’origine et le MP4 V2 à huit balles ne sont plus présents à leur emplacement historique. Leurs données de simulation proviennent de renders/mission-009a/1798482173513/study.sqlite. Aucun nouveau décodage du MP4 V2 historique n’est revendiqué.

Les contrôles visuels de la première série ont motivé le déplacement du pourcentage central dans le bandeau, la numérotation des participants de Triangle Breaker et la limitation des répétitions. La seconde série utilise une base d’étude indépendante, sans modifier les réservations de production. Les fichiers restent hors Git dans renders/mission-009b et renders/factory. Les contrôles portent sur des images extraites, sans essai physique sur téléphone.

- À 36,4 s, comparer [la V1 historique](../renders/mission-009b/frame-3-0.png) et [la nouvelle V1](../renders/mission-009b/final-0-2.png). Voir aussi [la dernière balle turquoise](../renders/mission-009b/final-0-1.png) et [la conclusion](../renders/mission-009b/final-0-3.png).
- V2 avec quatre balles, [remontée](../renders/mission-009b/final-1-1.png), [bascule de majorité](../renders/mission-009b/final-1-2.png) et [conclusion](../renders/mission-009b/final-1-3.png).
- Triangle Breaker, [début](../renders/mission-009b/final-2-0.png) et [résultat](../renders/mission-009b/final-2-1.png).

### Tests réellement exécutés

| Commande | Résultats |
|---|---|
| npm run test:all | 179 Vitest et 13 Playwright réussis lors du contrôle final |
| npm run build | 103 modules, compilation réussie |
| npm run test:production et npm run test:factory | 6 et 6 réussis |
| npm run test:creative et npm run test:creative:render | 12 et 2 réussis |
| npm run test:intelligence et npm run test:intelligence:render | 8 et 3 réussis |
| npm run test:discovery et npm run test:editorial | 10 et 8 réussis |
| npm run test:editorial:render | Trois MP4 validés, en complément des tests automatisés |
| npm run benchmark:search | 1, 15 et 69 valides sur 25, 100 et 500 |
| npm run benchmark:discovery | 62, 194 et 485 valides sur 500, 2 000 et 5 000. Durées de 30,99 s, 81,05 s et 224,92 s avec d’autres activités sur la machine |
| node tests/benchmark.mjs | Quatre WebM de 5 s et un de 65 s validés, PNG à deux secondes examinés |

Les 247 tests distincts comprennent les 239 historiques. Les suites ont été exécutées au fil du développement. Deux essais Playwright ont subi des pertes de serveur pendant les rendus, dont une erreur EBUSY de surveillance du WebM temporaire. Vite ignore désormais renders. Les 13 scénarios sont passés après correction. Les commandes PowerShell du README ont été contrôlées syntaxiquement. Les échanges HTTP réels des rendus ont utilisé Node. Les workflows n8n ont été contrôlés sans activation. Aucun appel IA payant ni publication.
