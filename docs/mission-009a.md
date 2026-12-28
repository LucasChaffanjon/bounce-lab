# Bounce Lab V2.8 — découverte de seeds et diversité éditoriale

## Conclusion de l’étude

**La V1 à quatre balles mérite une place dans la sélection.** Sur 1 877 essais, 49 parties se terminent dans la fenêtre et 17 passent aussi les contrôles d’activité et de reproductibilité. Leur suspense moyen atteint 73,38/100 contre 67,10 pour la V1 à huit balles et 77,75 pour la V2 avec collisions. La meilleure note de suspense observée à quatre balles atteint 87,5. Le candidat retenu pour la vidéo Rare atteint 85,5 avec trois renversements durables, dont un dans le dernier cinquième.

Sept des 17 parties valides à quatre balles dépassent la médiane de suspense des 373 V2 avec collisions (77/100). Le quartet filmé dépasse 249 de ces 373 parties en suspense. Sur les 6 341 comparaisons possibles entre une V1 à quatre balles et une V2 avec collisions, la V1 obtient strictement plus de points de suspense dans 2 402 cas, mais un total supérieur dans seulement trois cas. Les comparaisons réutilisent les mêmes parties et ne sont donc pas des essais indépendants. Ce décalage justifie un examen du poids du rythme et de la progression avant d’utiliser le total seul pour piloter la production.

Ces mesures confirment l’existence de parties à quatre balles longues et à suspense selon nos critères. Elles ne démontrent aucune supériorité générale de la V1. La V2 sans collisions obtient les meilleures moyennes dans cet échantillon. Les paramètres diffèrent aussi par vitesse et gravité entre V1 et V2. Le petit nombre de parties V1 valides et le choix adaptatif des effectifs limitent l’interprétation. Aucune mesure d’audience n’a été utilisée.

## Protocole et résultats locaux

Exécution Windows avec Node.js 26, moteur 2.3.0, monde 540 × 960 à 120 Hz, deux workers, lots de 64 maximum, configuration fixe par famille. Les seeds suivent le format `lab009a-<preset>-<famille>-<index>` avec un index à partir de zéro. Paramètres communs issus de `examples/plinko-65s.json` avec partition nulle, élasticité 1, taille 9 et traînées actives. Les deux V1 utilisent vitesse 0,2, gravité 0 et collisions actives. Les deux V2 utilisent huit balles, vitesse 0,3 et gravité 10. Les collisions entre balles sont bien commandées par le moteur. Aucune intervention sur les règles ou la trajectoire.

Les rapports deep.json, advanced.json et extreme.json et leur base study.sqlite se trouvent sous `renders/mission-009a/1798482173513/`. Chaque benchmark crée un nouveau répertoire privé de résultats. L’étude reste indépendante de la bibliothèque de production. Les 7 500 essais utilisent des préfixes disjoints et ne comprennent ni les pilotes exploratoires ni les tests de compatibilité.

| Budget et profil | Temps réel | CPU du processus | RSS départ → pic en Mio | Valides | Présélections |
|---|---:|---:|---:|---:|---:|
| Deep 500 · Classic | 21,295 s | 50,234 s | 143,1 → 279,1 | 62 | 61 |
| Advanced 2 000 · Suspense | 78,447 s | 173,000 s | 204,2 → 305,0 | 194 | 189 |
| Extreme 5 000 · Rare | 235,884 s | 502,781 s | 243,6 → 288,3 | 485 | 34 |
| Total | 335,626 s | 726,015 s | maximum 305,0 | 741 | 284 |

Temps muraux de bout en bout par recherche, écriture SQLite et classement inclus, hors initialisation du catalogue et encodage. Le CPU cumule plusieurs threads. RSS du processus Node avec workers, échantillonnée toutes les 50 ms, hors autres processus. Les recherches se succèdent dans le même processus. Des suites de tests ou des rendus tournaient aussi pendant une partie des mesures Advanced et Extreme. Les temps ne constituent donc pas une mesure isolée du débit maximal. Aucune panne mémoire constatée. La base d’étude mesurait environ 8 Mo après classement. Le profil Overnight est borné et testé en validation de paramètres, aucune exécution à 20 000 seeds.

### Statistiques par famille

Dans chaque cellule de budget figurent les essais / valides / présélections. Les autres colonnes regroupent les trois recherches. La fenêtre inclut les deux bornes. Le blocage mesure plus de 6 s sans mouvement suffisant ou plus de 18 s sans progression, même si la partie se termine trop tôt ou reste inachevée. Il recoupe les autres catégories.

| Famille | 500 | 2 000 | 5 000 | Médiane | Fins 65–87 s | Valides | Blocages |
|---|---:|---:|---:|---:|---:|---:|---:|
| v1-4 | 110 / 2 / 2 | 502 / 5 / 5 | 1 265 / 10 / 10 | 21,86 s | 49 (2,61 %) | 17 (0,91 %) | 204 (10,87 %) |
| v1-8 | 126 / 3 / 2 | 494 / 12 / 10 | 1 265 / 24 / 24 | 24,52 s | 46 (2,44 %) | 39 (2,07 %) | 38 (2,02 %) |
| v2-on | 142 / 35 / 35 | 502 / 93 / 91 | 1 205 / 245 / 0 | 60,44 s | 374 (20,23 %) | 373 (20,17 %) | 2 (0,11 %) |
| v2-off | 122 / 22 / 22 | 502 / 84 / 83 | 1 265 / 206 / 0 | 47,94 s | 312 (16,52 %) | 312 (16,52 %) | 0 |

Les 32 fins à quatre balles dans la fenêtre mais rejetées l’ont été pour inactivité. Les 451 parties V2 valides du lot Extreme ont toutes échoué au seuil de rareté. La proportion encore en cours à 87 s rend une fin dans cette fenêtre relativement ordinaire pour ces deux familles.

| Famille | [0,15[ s | [15,30[ | [30,45[ | [45,65[ | [65,87] | Sans fin à 87 s |
|---|---:|---:|---:|---:|---:|---:|
| v1-4 | 576 | 746 | 358 | 133 | 49 | 15 |
| v1-8 | 321 | 896 | 447 | 151 | 46 | 24 |
| v2-on | 16 | 160 | 326 | 518 | 374 | 455 |
| v2-off | 30 | 323 | 492 | 532 | 312 | 200 |

La durée correspond au tick terminal divisé par 120. Une partie sans conclusion à 87 s est censurée à droite. Aucune durée finale n’est extrapolée. La médiane est nulle au sens JSON (`null`) si le centre de la distribution est censuré. Pour les modes présentant un état incohérent, vérifier aussi `reasons` avant d’interpréter les absences de fin.

| Valides uniquement | Score moyen | Suspense moyen | Changements durables moyens | Scores [0,40[ | [40,60[ | [60,80[ | [80,100] |
|---|---:|---:|---:|---:|---:|---:|---:|
| v1-4 | 67,10 | 73,38 | 2,82 | 0 | 0 | 17 | 0 |
| v1-8 | 67,49 | 67,10 | 3,85 | 0 | 2 | 37 | 0 |
| v2-on | 83,68 | 77,75 | 6,37 | 0 | 0 | 41 | 332 |
| v2-off | 88,60 | 83,75 | 7,84 | 0 | 0 | 3 | 309 |

### Candidats et vidéos de contrôle

| Seed | Fin observée | Suspense /100 | Rareté /100 et référence | Ouverture + régularité + progression + suspense + finale + originalité | Total |
|---|---|---:|---|---|---:|
| `lab009a-extreme-v1-4-724` | VIOLET WINS! · 7 946 ticks · 66,217 s | 85,5 | 95,8 sur 1 264 | 7,3 + 12,2 + 14,9 + 17,1 + 10,1 + 10 | 71,6 |
| `lab009a-extreme-v1-8-789` | TURQUOISE WINS! · 7 899 ticks · 65,825 s | 93,5 | 95,4 sur 1 264 | 6,9 + 12,1 + 17,2 + 18,7 + 11,7 + 10 | 76,6 |
| `lab009a-advanced-v2-on-182` | RED WINS! · 10 065 ticks · 83,875 s | 97 | 65,5 sur 501 | 9,6 + 16,5 + 20 + 19,4 + 13,5 + 10 | 89 |

La première partie présente 13 changements de couleur, 65,9 % d’observations serrées et un déficit rattrapé de 50 % de l’effectif. Sa plus longue période sans changement dure 15,86 s. La V2 choisie compte 11 changements de majorité durables, deux tardifs et 89,8 % d’observations serrées. Le candidat V1 à huit balles est conservé sans rendu.

| Profil | MP4 sous renders/factory | Durée | Images dont résultat | Octets | Production |
|---|---|---:|---:|---:|---:|
| Rare · V1 quatre balles | `568f477e-4abd-4371-b80b-57c22060c813.mp4` | 70 s | 2 100 dont 113 | 6 432 579 | 57,988 s |
| Suspense · V2 avec collisions | `eb87da3c-7099-4249-9adc-318e5bfebdf8.mp4` | 87 s | 2 610 dont 93 | 12 881 973 | 94,114 s |

Rendus réels par sélection HTTP et POST /jobs, H.264 libx264 et AAC en 1 080 × 1 920 à 30 images/s. Les manifestes voisins portent le suffixe .manifest.json. Vérifications de la configuration, de la conclusion, du nombre d’images, de la durée et du décodage intégral. Contrôle visuel ponctuel à 2 et 68 s pour la V1, à 2 et 85 s pour la V2. Les images montrent bien les effectifs et les conclusions en anglais. Aucun visionnage humain continu ni essai sur téléphone.

## Architecture et politique de sélection

- `src/core/telemetry.js` échantillonne les couleurs deux fois par seconde et conserve des agrégats par seconde. Deux observations successives avec la même majorité unique confirment le leader. Un écart maximal de 25 % définit un duel serré. La situation reste considérée comme incertaine tant que le leader ne dépasse pas 75 %. Une remontée exige un déficit d’au moins 25 % du futur gagnant sur deux observations. Les bascules tardives sont celles du dernier cinquième.
- `scripts/intelligence/quality.mjs` applique les exclusions historiques avant classement, avec relecture déterministe. Le suspense des infections pondère proximité (27 %), incertitude (18 %), bascules durables plafonnées à quatre (22 %), remontée plafonnée à un demi-effectif (18 %) et bascule tardive (15 %). Pour la survie, le temps avec deux survivants et leur présence en fin de partie comptent. Les courses et objectifs utilisent la couverture temporelle de jalons et leur densité finale. Ces dernières métriques sont plus simples, sans attribution fictive d’un leader.
- Le total sur 100 conserve six composantes plafonnées à 15/20/20/20/15/10. Les déplacements moyens, les changements par seconde rapportés à l’effectif, la couverture de cinq segments et la lisibilité comptent. Les impacts bruts n’ajoutent aucun point. L’originalité vaut 10 dans les cohortes fixes, où le même réglage est volontairement réutilisé. La diversité se gère alors dans l’allocation et la sélection. La route historique conserve la comparaison aux configurations précédentes.
- `scripts/intelligence/editorial.mjs` définit les familles, les profils et le budget. Chaque famille reçoit au moins le maximum de 1 et de la partie entière du budget divisé par deux fois le nombre de familles. Le reste est distribué par lots selon le budget additionnel déjà reçu, l’affinité du profil, le score moyen, un bonus de réussite plafonné et la sous-représentation récente. Le poids de base reste positif. La seed, les paramètres, la taille des lots, la version et le même historique déterminent la répartition. L’ordre de réponse des workers ne départage jamais les candidats.
- La rareté utilise les autres essais de la famille dans cette recherche. La fraction de durées supérieures ou égales inclut ex æquo et essais encore en cours à 87 s. Le score vaut 100 fois le complément de la borne haute de Wilson à 95 % avec z = 1,96. Moins de 100 autres essais donne `null`. Cet indice descriptif prudent n’est pas une preuve de significativité, notamment après exploration adaptative de nombreuses seeds.
- Tous les profils exigent au moins 60 de total et 25 de suspense. Classic classe au total. Suspense exige 50 de suspense. Rare exige 40 de suspense et 90 de rareté. Experimental privilégie les variantes alternatives prévues par famille. Hors Classic, le classement combine 75 % de total et 25 % du signal du profil. La rareté ne peut sauver un rejet. Les seuils restent des hypothèses.
- `scripts/intelligence/discovery.mjs` orchestre les lots en partageant les workers de `search.mjs` et la sélection de `service.mjs`. Un seul créneau par Factory avec les recherches historiques. Un ou deux workers, chacun limité à 128 Mio de vieille génération V8. La mémoire totale du processus peut dépasser cette limite. Les lots terminés sont libérés. Le timeout spécifique de sécurité d’un lot reste de 180 s.
- `scripts/intelligence/vault.mjs` ajoute via `scripts/creative/store.mjs` trois tables dans `renders/creative/factory.sqlite`. Les recherches conservent les réglages, décisions et points de reprise. Les essais gardent les seeds et résultats compacts. Les simulations valides conservent aussi configuration, score, résultat, télémétrie agrégée, profil, référence et versions. Aucun enregistrement de tous les ticks. Les identifiants de concepts relient sélection et production à la table plans.
- Une annulation ou expiration contrôlée enregistre les réponses déjà reçues du lot. Une coupure brutale peut faire recalculer la partie non validée du dernier lot. Le stockage transactionnel et les clés uniques empêchent de compter deux fois une seed. Réserver chaque préfixe à une seule recherche dans la base. Pour rejouer une étude indépendante, utiliser la base isolée du benchmark. Une seule instance Factory doit piloter une même base lors des reprises.
- Le choix automatique part du déficit des profils dans les 50 dernières productions terminées hors aperçus et de l’usage des jeux sur les dix dernières. Les anciennes productions sans profil alimentent la diversité des jeux. La rotation automatique propose infection, triangles, hellyeah, laser ou merge-arena. Les 13 jeux à fin vérifiable sont aussi ciblables explicitement. Les modes ouverts restent disponibles au Studio. Les demandes explicites et recommandations sont enregistrées. Après deux productions consécutives du même profil automatique ou du même jeu en mode groupé, une nouvelle sélection identique est refusée. Une demande explicite ciblée peut privilégier ce style. Les réservations non produites ne comptent pas dans les quotas.
- Un résultat sans présélection indique `completed`, `eligible: 0`, `NO_VALID_CANDIDATE` et `DEFER`. La prochaine demande automatique considère une autre option. Aucune substitution ou production implicite. La version moteur et la révision éditoriale sont vérifiées avant reprise et sélection. Une nouvelle simulation doit retrouver la télémétrie, le score, la durée et la conclusion. Une réservation unique et atomique lie le candidat au plan. Après échec de production, la réservation reste protégée et nécessite une revue manuelle.

## Factory, PowerShell et n8n

Voir [les commandes PowerShell et la procédure n8n](../README.md#découverte-de-seeds-et-diversité-v28). Même authentification Bearer locale, même validation JSON que la Factory. Ne jamais transmettre de jeton dans le corps ou le workflow. Aucun accès au fournisseur IA pour la découverte ou la sélection.

| Route | Usage |
|---|---|
| POST /discoveries | JSON des options. Retour 202 avec id et paramètres résolus |
| GET /discoveries | 20 dernières recherches avec identifiants, préfixes et états |
| GET /discoveries/:id | Progression completed sur options.count, état, compteurs, résumé final et motifs |
| DELETE /discoveries/:id | Interruption contrôlée et sauvegarde |
| POST /discoveries/:id/resume | Objet vide ou nouveau timeoutMs pour cette tentative |
| GET /vault | Liste par mérite, puis seed, statut ready par défaut. Filtres game, profile, family, run, status. Pagination limit de 1 à 100 et offset |
| GET /vault/:id | Détails, configuration, télémétrie, sélection et résultat disponible |
| POST /vault/:id/select | Corps JSON vide `{}`. Rejeu, réservation et retour du plan sans encodage |
| POST /jobs | Configuration exacte du plan et en-tête X-Bounce-Concept-Id. Suivi historique par GET /jobs/:id |

États des candidats disponibles par filtre explicite — ready, excluded, selected, submitted, produced, failed. Les candidats en cours d’analyse ne sont pas sélectionnables. Les statuts submitted et produced se fondent sur l’association du travail et sa clôture en base. Les routes /searches historiques et les anciens workflows restent séparés.

```json
{
  "seed": "comparaison-locale-01",
  "game": "infection",
  "profile": "auto",
  "weights": { "classic": 40, "suspense": 30, "rare": 20, "experimental": 10 },
  "preset": "advanced",
  "count": 2000,
  "workers": 2,
  "batchSize": 64,
  "timeoutMs": 1800000
}
```

Plafonds quick 25, standard 100, deep 500, advanced 2 000, extreme 5 000 et overnight 20 000. Utiliser count pour réduire chaque plafond, au moins une seed par famille. Taille de lot de 8 à 128, délai de 1 ms à 12 h par tentative. Les poids sont des entiers de somme 100. Le préfixe accepte 1 à 60 lettres ASCII, chiffres, tirets ou soulignements. Omettre la seed pour un nouveau préfixe automatique. Pour cibler uniquement les deux familles V1, choisir `color-infection`. Le jeu `infection` regroupe V1 et V2. Les résultats d’un petit budget peuvent être insuffisants pour Rare.

## Vérifications et suite

| Commande exécutée | Résultat |
|---|---|
| npm.cmd run test:all | 179 Vitest et 13 Playwright réussis |
| npm.cmd run build | Vite réussi, 102 modules |
| npm.cmd run test:production | 6 réussis |
| npm.cmd run test:factory | 6 réussis |
| npm.cmd run test:creative | 12 réussis |
| npm.cmd run test:creative:render | 2 réussis, aperçus historiques de 5 et 65 s |
| npm.cmd run test:intelligence | 8 réussis |
| npm.cmd run test:intelligence:render | 3 réussis, vidéos de 73, 73 et 77 s |
| npm.cmd run test:discovery | 10 réussis |
| npm.cmd run benchmark:search | 1/25, 15/100 et 69/500 valides, env. 1,50, 7,31 et 39,86 s en charge |
| node tests/discovery-benchmark.mjs | 7 500 essais selon le tableau, équivalent à npm run benchmark:discovery |
| node tests/discovery-render.mjs 1798482173513 | Deux MP4 validés dans l’étude isolée |

Les 239 tests distincts comprennent les 229 historiques. Les suites historiques de rendu écrivent aussi leurs propres médias et plans locaux. Le nouveau test HTTP utilise un encodeur simulé. Le script de rendu utilise l’encodeur réel. Contrôle complémentaire en mémoire avec deux essais Experimental par jeu à conclusion, soit 26 simulations terminées côté service. Ce contrôle vérifie l’exécution des 26 familles sans garantir un candidat acceptable pour chaque jeu. La requête SQL finale de rareté a également été recomparée aux 741 résultats du benchmark, sans divergence.

Tests automatisés et mesures dans `tests/integration/discovery.test.mjs`, `tests/discovery-benchmark.mjs` et `tests/discovery-render.mjs`. Routes dans `scripts/factory-api.mjs`, commandes dans `package.json`, workflow dans `workflows/bounce-lab-seed-discovery.json`. Les graphes sont vérifiés statiquement. L’import et l’exécution du nouveau workflow dans n8n, la liaison Docker de cette version, la coupure électrique réelle et la répétabilité entre plateformes restent non vérifiés.

Recommandations pour l’étape suivante — examiner les longues périodes sans changement du meilleur quartet, confronter plusieurs V1 et V2 à des évaluations humaines en aveugle, élargir les familles de survie et de course et mesurer Overnight seul sur une machine au repos. Suivre la taille de SQLite dans le temps. Ne pas supprimer l’historique pour faire de la place aux vidéos.
