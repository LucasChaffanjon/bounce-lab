# Bounce Lab V2.7 — audit et mesures locales

## Catalogue au 28 décembre 2026

Les 18 identifiants sont ceux du catalogue Vite. Les événements natifs sont `bounce`, `winner` et, pour les modes scénarisés, `music-note`. Le moteur peut aussi émettre un rebond lors d'une collision entre balles. Le filtre de 55 ms et les impacts forcés influencent ce compteur. Les autres indicateurs ci-dessous proviennent de la lecture de l'état après chaque pas. Un drapeau de fin, une variation de compteur et un événement natif sont trois observations distinctes.

Pour les modes physiques, `speed`, `gravity`, `count`, `ballSize`, `elasticity` et `collisions` peuvent influencer les trajectoires. Le rayon est parfois plafonné localement. Les modes scénarisés suivent leur partition. La présence d'un objectif ne garantit jamais une fin dans une fenêtre donnée.

| Jeu | Type et intérêt visuel | Fin et observations réelles | Leviers de durée et d'activité, limites |
|---|---|---|---|
| color-infection | Compétition entre couleurs, majorité changeante | `infectionFinished`, `winningColorId`, palette et unanimité des balles actives. Infections comptées, aucun `winner` individuel | Nombre, vitesse, gravité et rebonds modifient les croisements. Les segments changent entièrement de couleur. Souvent très court |
| color-infection-v2 | Compétition, reconquêtes par portions multicolores | Même unanimité et même identité de couleur. Les anciennes portions peuvent encore contaminer | Nombre, taille, vitesse, gravité et collisions. Les retours de couleur peuvent prolonger la partie au-delà du budget |
| cascade | Objectif collectif, sept anneaux alternés | `_ringsFinished` et tous les anneaux inactifs. Impacts et disparition d'anneaux. `winner` technique ignoré | Rotation, vitesse et nombre de balles. Certaines ouvertures peuvent rester hors d'atteinte |
| spiral | Objectif collectif, dix arcs en rotation | Même vérification des anneaux. Le premier survivant indiqué par le moteur ne représente pas un gagnant individuel | Rotation progressive, vitesse, rayon. Derniers arcs parfois très lents |
| escape | Objectif collectif, sortie par une ouverture | Toutes les balles inactives et signal `winner` du mode. Le pointeur désigne le dernier indice, pas forcément le dernier sorti | Rotation, vitesse, gravité. Une désactivation hors limites ne prouve pas une sortie par la brèche. Conclusion neutre uniquement |
| glass-break | Objectif collectif, plateformes cassées | `glassFinished`, neuf plateformes inactives, PV, compteur `glassBroken`. Premier survivant technique ignoré | Vitesse, nombre et gravité. Trampoline et PV en partie codés en dur, souvent très court |
| merge-arena | Objectif de fusion, croissance par niveaux | `mergeFinished` avec une seule balle vivante, `mergeCount` et niveaux. Aucun joueur déclaré vainqueur | Nombre initial, vitesse et `mergeGrowthPercent`. Seuls les niveaux égaux fusionnent. Un effectif qui n'est pas une puissance de deux peut bloquer la fin |
| triangles | Objectif destructible avec score, dernier bloc | Tous les PV épuisés, `winner` du meilleur score. En cas d'égalité, message collectif | Nombre, gravité, vitesse et élasticité. Les derniers PV isolés peuvent persister longtemps |
| hellyeah | Course compétitive, barrières et rampes | `raceFinished` et `winner` au premier franchissement. Barrières cassées, coups et progression verticale | Gravité, vitesse, nombre, `obstacleBarrierCount`, `obstacleBarrierHP`, `obstacleHpIncrease`, `obstacleRampCount`. Risque de blocage |
| obstacle | Course compétitive, alternance de rampes | `winner` au premier passage sous le seuil final. Position verticale et désactivations | Vitesse, gravité et élasticité. Les rampes sont fixes, les réglages de la variante ne s'appliquent pas |
| knockout | Élimination, arène rétrécissante | Une seule balle vivante et `winner`. Les sorties ne sont pas des impacts de paroi | Vitesse et gravité, contraction fixe. Des sorties simultanées peuvent laisser zéro survivant |
| laser | Élimination, barrière tournante | Une seule balle vivante et `winner`. Décompte des sorties et rebonds | `rotation`, trajectoires et nombre. Un appel de rebond sur une balle déjà morte est filtré. Fin souvent précoce |
| trail-duel | Élimination, sillages adverses | Changements simultanés de `alive`, scores des adversaires et `winner` du dernier survivant | Nombre, taille, vitesse et collisions. Élimination mutuelle possible, aucun faux gagnant |
| grow | Croissance mesurable, potentiellement infinie | Rayons et rebonds. Le plafond de taille n'émet aucune fin | `growth`, vitesse, gravité et nombre. Saturation possible, exclu de la production |
| magnet | Mouvement potentiellement infini, attraction centrale | Positions et rebonds, aucun résultat terminal | Gravité, élasticité et vitesse. Orbites répétitives, exclu |
| plinko | Flux potentiellement infini entre les plots | Rebonds et recyclage des balles en haut. Aucun classement final | Nombre, gravité, vitesse, taille et élasticité. Exclu |
| rhythm-bounce | Chorégraphie musicale sans victoire | `music-note`, temps de partition et voix. La fin d'une partition ne valide aucun objectif | BPM, événements, voix et boucle de la partition. Exclu |
| wall-melody | Contacts musicaux scénarisés sans victoire | `music-note`, temps, compteur de notes et voix. Aucun événement de victoire | Partition, BPM, positions et boucle. Exclu |

## Architecture et interprétation du score

La proposition du fournisseur est validée une seule fois. La recherche indépendante utilise deux workers Node au maximum par Factory, une seule recherche active, aucun canevas, encodeur ou lecteur audio. Un moteur neuf rejoue le mode avec son flux de nombres pseudo-aléatoires. Le candidat zéro conserve les réglages de départ et chaque seed reçoit le suffixe de son indice. Les variantes sont tirées avec le flux distinct `search-v1` avant le premier tick. L'ordre des workers ne départage jamais les ex æquo.

L'observateur compte les impacts, désactivations, changements de couleur, variations d'objectif et leaders de couleur. Il échantillonne les déplacements à 4 Hz, conserve des indicateurs par seconde et identifie le premier tick terminal à 120 Hz. Une égalité entre couleurs ne désigne pas de leader. Les changements entre deux majorités uniques distinctes comptent pour les retournements. Les couleurs restantes et les balles actives sont mesurées séparément.

Une configuration invalide est refusée avant le calcul. Un état non fini, une fin incohérente, trop précoce ou absente au dernier tick, plus de 6 s sans mouvement visible suffisant, plus de 18 s sans progression par défaut, un doublon ou un échec du second passage excluent le candidat. Une partie qui dépasse le plafond est enregistrée comme `NO_CONCLUSION` car son issue ultérieure reste inconnue.

La proximité compare uniquement les simulations du même jeu. Une seed réutilisée vaut 1. Sinon on soustrait à 1 les écarts normalisés de nombre (25 %), vitesse (20 %), gravité et taille (15 % chacun), élasticité et collisions (10 % chacun), traînées (5 %). Seuil d'exclusion à 0,92. Cette approximation peut écarter des trajectoires différentes obtenues avec une physique voisine. L'historique et la version du code font partie du contexte nécessaire pour reproduire une sélection.

| Composante | Points | Mesure |
|---|---:|---|
| Ouverture | 15 | Activité moyenne des trois premières secondes |
| Régularité | 20 | Activité moyenne et couverture spatiale |
| Progression | 20 | Présence de changements dans cinq segments et densité de secondes actives |
| Suspense | 20 | Basculements de majorité et temps avec au moins trois couleurs. Pour les autres familles, répartition de la progression et présence tardive de changements |
| Finale | 15 | Activité et progression des six dernières secondes |
| Originalité | 10 | Distance à la sélection historique la plus proche |

L'activité combine déplacement (60 %), changements de jeu (30 %) et impacts saturés à trois par seconde (10 %). Pour une course, les seuils verticaux atteints et les barrières cassées donnent une approximation de progression. Pour un objectif, ce sont les PV ou les objets restants. Pour la survie, ce sont les éliminations. Le résumé utilise le meilleur total, puis l'indice le plus faible en cas d'égalité. Les pondérations sont des hypothèses éditoriales. Aucune statistique TikTok n'a servi à les calibrer.

## Mesures de recherche

Exécution locale de `node tests/intelligence-benchmark.mjs`, avec Node 26.15.1, Color Infection V2, seed de recherche `studio008` et historique vide. Les trois tailles utilisent des préfixes de la même série. Les 625 évaluations couvrent donc 500 seeds distinctes.

| Budget | Valides | Trop courtes | Sans fin à 87 s | Inactivité | Rejet | Temps écoulé | CPU cumulé | Pic RSS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 25 | 1 | 17 | 7 | 0 | 96 % | 0,966 s | 2,265 s | 197 Mio |
| 100 | 15 | 59 | 25 | 1 | 85 % | 4,337 s | 9,281 s | 297 Mio |
| 500 | 69 | 331 | 99 | 1 | 86,2 % | 17,677 s | 35,953 s | 358 Mio |

Les mesures CPU correspondent au processus Node avec ses workers et le travail de coordination. Le RSS est échantillonné toutes les 50 ms, inclut le processus principal et la mémoire conservée entre essais. Ces chiffres ne mesurent ni le taux CPU global du PC ni la VRAM. Les plafonds 25, 100 et 500 sont conservés. Le meilleur score passe de 91 pour les deux premiers lots à 94,1 pour le dernier. Rapports hors Git dans `renders/mission-008/1798474113590-*.json`.

Lors d'un essai exploratoire de 25 candidats par jeu sur les onze autres modes à conclusion, Triangle Breaker et Hell Yeah v2 ont fourni des candidats. Après ciblage de leurs paramètres, deux essais de 100 simulations ont donné respectivement 21 et 8 candidats valides. Ces essais de simulation ne sont pas des vérifications MP4.

## Trois productions réelles par Factory

Les trois lots de production sont distincts du banc de mesure. Chaque travail a utilisé un plan mock, SQLite, la route de recherche, puis la file MP4 locale. Les trois productions ont passé le contrôle FFprobe et le décodage intégral H.264/AAC en 1080 × 1920 à 30 images/s. Le tick, l'identité de la couleur, le message et le nombre d'images de conclusion ont été contrôlés lors du rendu puis comparés avant publication locale. Les conclusions ont également été examinées sur des images extraites des MP4.

| Mesure | V2 rose | V1 bleue | V2 verte |
|---|---:|---:|---:|
| Candidats | 100 | 300 | 100 |
| Valides | 15 | 3 | 21 |
| Trop courts | 57 | 294 | 62 |
| Sans conclusion | 28 | 1 | 17 |
| Inactifs | 0 | 2 | 0 |
| Rejet | 85 % | 99 % | 79 % |
| Recherche | 5,240 s | 2,734 s | 5,704 s |
| Tick de fin | 9 548 | 7 883 | 9 558 |
| Partie | 79,567 s | 65,692 s | 79,650 s |
| Vidéo | 83 s | 69 s | 83 s |
| Images de résultat | 103 | 99 | 100 |
| Changements de couleur | 511 | 73 | 191 |
| Changements de leader | 60 | 12 | 9 |
| Balles actives à la fin | 8 | 9 | 8 |
| Couleurs à la fin | 1 | 1 | 1 |
| Plus long intervalle sans progression | 3,575 s | 4,458 s | 3,358 s |
| Production MP4 | 77,219 s | 43,459 s | 73,154 s |
| Taille en octets | 15 002 359 | 9 880 516 | 13 587 836 |
| Ouverture / 15 | 11,8 | 7 | 11,5 |
| Régularité / 20 | 18,5 | 13,3 | 18,9 |
| Progression / 20 | 20 | 20 | 20 |
| Suspense / 20 | 17,4 | 15,5 | 18,4 |
| Finale / 15 | 14,3 | 11,5 | 14,1 |
| Originalité / 10 | 10 | 10 | 3 |
| **Total / 100** | **92** | **77,3** | **85,9** |

Sur 500 candidats, 39 étaient admissibles et 461 ont été rejetés (92,2 %). Les 36 autres admissibles ont été départagés par le score. Les fichiers sont dans `renders/factory/`, avec un manifeste homonyme portant le suffixe `.manifest.json`.

| Message | Seed | MP4 |
|---|---|---|
| PINK WINS! | lab-production-2-color-infection-v2-a-86 | 35a38529-bb1a-4ee8-855e-9549ddbe24bf.mp4 |
| BLUE WINS! | lab-production-3-color-infection-a-15 | 992e8cfd-f020-4476-9207-fe2d8d6eb8af.mp4 |
| GREEN WINS! | lab-production-4-color-infection-v2-b-51 | be6cbc1f-3d6f-4e06-9944-f7fa36c74881.mp4 |

Le score de nouveauté plus faible de la troisième vidéo illustre l'effet de l'historique. La V1 a conservé neuf balles pendant la partie, même si les couleurs minoritaires disparaissaient. La V2 peut afficher des segments d'anciennes couleurs après l'unanimité. Le résultat concerne les balles, conformément à la règle du jeu.

## Limites et suite

La langue et la disposition ont été contrôlées dans le navigateur ou sur canevas de test, sans validation sur chaque modèle de téléphone. Les bandeaux de l'application de diffusion peuvent varier. Les jeux hors Color Infection nécessitent davantage de validation visuelle longue. La V1 reste sélective. L'historique SQLite se développe avec chaque recherche et la file HTTP reste en mémoire. La recherche peut produire des résultats différents après changement de moteur, de plateforme ou d'historique. Toute divergence constatée sur le résultat du rendu bloque le MP4.

Pour la mission suivante, comparer à l'aveugle des vidéos bien et mal classées et mesurer les temps morts visuels, les recouvrements et la lisibilité du dernier événement. Utiliser ensuite les données réelles disponibles avec autorisation pour réviser les pondérations par jeu.
