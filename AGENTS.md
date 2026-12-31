# Bounce Lab Studio — guide de contribution

## Périmètre

- Studio local en JavaScript ES modules, Vite, Canvas 2D et Web Audio. Conserver le fonctionnement local et les fonctionnalités existantes.
- Examiner git status --short et le diff avant et après intervention. Préserver les changements locaux. Ne rien publier sur GitHub sans accord explicite.
- Limiter chaque changement au besoin demandé. Séparer ajout de jeu, évolution du moteur et modification du format vidéo. Documenter les changements visibles dans le README et l’interface.
- Utiliser UTF-8 et vérifier les accents à l’écran. Ne pas reformater les fichiers sans rapport avec la tâche. Employer uniquement des médias originaux ou autorisés.

## Repères

- npm ci installe les dépendances verrouillées. npm run dev démarre Vite. npm run build compile. npm run preview sert la compilation.
- index.html charge src/main.js qui gère le catalogue, les réglages, les ressources et les commandes. src/style.css contrôle la présentation.
- src/core/engine.js gère la simulation et le rendu. utils.js fournit les dimensions et la géométrie. destructibleRings.js est partagé par Cascade et Spiral.
- src/core/audio.js joue les sons en direct. src/core/recorder.js recrée le son hors ligne et encode avec Mediabunny. public/musics.json contient les mélodies et public/rhythm-tracks.json les partitions rythmiques.

## Ajouter un mode

- Partir de src/games/EXEMPLE_NOUVEAU_MODE.txt. Créer src/games/mon-jeu.js. Vite importe immédiatement tous les JS de ce dossier. Placer les utilitaires partagés dans core et les tests hors de games.
- Exporter id stable et unique en kebab-case, name et create(engine). Fournir description et category de préférence. src/catalog.js attribue « Autres » si category est absente, vide ou non textuelle. Déclarer competitive pour un affrontement.
- Conserver les identifiants obstacle et color-infection pour les originaux, hellyeah et color-infection-v2 pour les variantes.
- Initialiser tout état propre au mode dans create sur l’instance du moteur. Utiliser populate et newBall selon le besoin. Éviter les variables globales mutables, les effets à l’import, le DOM et les minuteries dans les jeux.
- Le pas dt est exprimé en secondes. Ordre actuel du calcul à 120 Hz — preStep, intégration commune, step, collisions entre balles si activées, postStep. Éviter une double intégration ou une double résolution des chocs.
- scriptedMotion désactive l’intégration commune et les collisions automatiques entre balles. Gérer explicitement les trajectoires et émettre les événements music-note avec time en secondes de simulation, note et duration en secondes.
- Appeler engine.bump sur une balle vivante. Le délai par balle de 55 ms filtre aussi le compteur et onBounce. Réserver force aux impacts distincts. Utiliser engine.win pour le premier gagnant si la règle le prévoit. La victoire ne suspend pas le moteur.
- Garder le dessin indépendant de la simulation. Utiliser drawBackground, draw et drawOverlay selon la couche. Encadrer les changements de contexte par save et restore. Utiliser W et H de utils.js et engine.elapsed pour les animations.

## Déterminisme et inventaire V2.2

- src/core/random.js normalise les seeds en texte (trim, NFC, casse et zéros initiaux conservés). Une valeur vide est résolue une fois avec crypto.getRandomValues sur 32 bits. Le générateur combine le nom du flux et la seed par FNV-1a sur unités UTF-16 puis utilise Mulberry32. Une modification de cet algorithme ou de l’ordre des tirages peut changer les replays.
- Engine initialise ses flux depuis settings.seed puis conserve la valeur active dans engine.seed. reset() rembobine les deux flux et reset(seed) change de graine. Utiliser engine.random() dans [0, 1[ ou engine.rand(min, max) en simulation. Réserver engine.visualRandom() au dessin décoratif. Aucun état de générateur partagé ni remplacement global de Math.random.
- Physique migrée depuis Math.random et utils.rand — vitesse par défaut de newBall et initialisation des 16 modes physiques. En cours de jeu, les deux Color Infection choisissent une cible, Hell Yeah et Glass Break ajoutent des impulsions, Knockout relance les balles lentes, Plinko varie rebonds et retours, Merge Arena dispose d’un angle de secours. Rhythm Bounce et Wall Melody utilisent la partition.
- Rendu — aucun tirage visuel actuel. performance.now et requestAnimationFrame pilotent l’aperçu. Comparer à nombre de pas identique (120 Hz), jamais selon le temps réel écoulé. Les événements sont testés à l’émission avant distribution après rendu.
- Audio — AudioContext.currentTime et Math.random pour le timbre des rebonds en direct restent indépendants. Export — Date.now nomme le fichier, setTimeout laisse respirer l’interface et libère l’URL. Ces horloges ne pilotent pas la simulation exportée.
- Pour chaque jeu, tester le replay, les événements et les cadences de dessin 30 et 60 images/s. Vérifier plusieurs seeds si le mode consomme des tirages physiques. Ne pas garantir une identité binaire entre plateformes.

## Audio et export

- Préserver les coordonnées logiques 540 × 960 et les 120 Hz. Seul le Canvas dédié change de taille. Appliquer setTransform avant setMode. Ne pas remettre la matrice à zéro dans les jeux. Les coordonnées, polices et épaisseurs suivent la transformation. Multiplier les shadowBlur non nuls par engine.renderScale ou utiliser glow qui applique déjà ce facteur.
- WebM VP8/Opus à 48 kHz. Profils sd30, hd30 et fullhd30 à quatre pas par image, fullhd60 à deux pas. Échantillonner à i/fps et avancer la simulation pendant toute la durée. Horodater le son à l’émission. Vérifier les encodeurs avant de rendre et préserver onProgress.
- Le schéma v1 accepte le profil historique sans export.profile. Les nouvelles sauvegardes incluent l’identifiant et les paramètres cohérents. Les anciens lecteurs stricts peuvent refuser ce champ. Conserver le profil dans le manifeste et la persistance locale.
- Chaque renderConfiguration de src/core/recorder.js crée son moteur et son Canvas détaché. Ne jamais lui passer le moteur d’aperçu. Conserver la copie des ressources, le nettoyage en finally, AbortSignal et le retour { blob, manifest } sans téléchargement automatique.
- src/core/config.js définit le schéma v1, les plages, le catalogue et la version de reproduction 2.3.0. Synchroniser ces règles avec l’interface et les quatre exemples examples/plinko*.json. Valider les fichiers comme données JSON uniquement, puis vérifier les ressources avant application. Aucune exécution, URL ou lecture de chemin issu du JSON.
- Persister uniquement les configurations valides sous bounce-lab.config.v1. Les échantillons sont référencés par nom et SHA-256. Ne pas stocker les binaires. Documenter les incompatibilités de schéma et de moteur avant de changer une version.
- Tester les allers-retours des 18 modes, la restauration après rechargement, les références manquantes et l’identité de l’aperçu après succès, erreur et annulation. Vérifier le rendu direct avec partition et échantillon.

## Production MP4 V2.4

- Conserver le moteur 2.3.0 et le schéma WebM v1 pour la simulation. La commande npm run render utilise scripts/render.mjs, les fonctions Playwright communes de scripts/browser.mjs et renderConfiguration dans le navigateur. Toujours fermer navigateur et serveur Vite local, y compris après panne.
- Réserver les sorties à renders/ via scripts/paths.mjs. Refuser les traversées et les jonctions. Ne jamais écraser une vidéo ou un manifeste. Écrire dans un dossier de travail unique, publier après validation et conserver le diagnostic en cas d’échec.
- Appeler FFmpeg et FFprobe installés via spawn avec arguments séparés et shell désactivé. Aucun exécutable ou chemin fourni par la configuration JSON. Préserver le repli libx264 et inscrire le résultat de chaque tentative dans le manifeste. Une présence dans la liste des encodeurs ne valide pas NVENC.
- Lancer npm run test:production en complément des suites générales. Vérifier les deux pistes, le nombre d’images, le début et la durée, yuv420p, faststart, le décodage intégral et les empreintes SHA-256. Distinguer une tentative GPU refusée d’une mesure d’encodage GPU réussie.

## Factory locale et n8n

- Démarrer avec npm run factory. Conserver l’écoute explicite 127.0.0.1:8787. N’autoriser que GET /health sans authentification. Les autres routes exigent le Bearer de BOUNCE_LAB_API_TOKEN. Ne jamais journaliser, commiter ou inclure un secret dans le workflow. Ne pas propager le jeton aux processus enfants.
- Valider avant admission avec le catalogue et les fonctions de src/core/config.js chargés par Vite. Factory impose ses limites dans scripts/jobs.mjs, sans modifier le schéma du studio. Ne jamais accepter de chemin, d’URL de ressource ou de commande transmis par HTTP. La destination est renders/factory/<uuid>.mp4.
- Partager scripts/production.mjs entre Factory et la CLI. Conserver libx264 dans Factory, la sélection automatique dans la CLI, la FIFO à un travail actif, les annulations et le nettoyage du navigateur, de Vite et des processus multimédias. Les résultats HTTP sont des références locales, sans accès direct au système de fichiers.
- Lancer npm run test:factory en complément des suites générales et MP4. Contrôler le workflow workflows/bounce-lab-factory.json sans enregistrer de credential. Le test depuis le conteneur via host.docker.internal est distinct d’une exécution des nœuds n8n. Ne pas élargir les permissions réseau ni activer Execute Command.

## Agent créatif V2.6

- Utiliser Node.js 26 et le module intégré node:sqlite. Conserver le mode mock par défaut. Seul scripts/factory.mjs peut activer OpenAI via BOUNCE_AI_PROVIDER. Retirer OPENAI_API_KEY de l’environnement avant Vite et tout processus enfant. Aucun appel payant en test, aucun secret dans le code, les erreurs, les logs, le Studio ou n8n.
- POST /creative/plan exige le Bearer Factory. Il génère un CreativePlan v1 dans scripts/creative/plan.mjs. Préserver les aperçus historiques de 5 et 65 s ainsi que le schéma Studio v1. Le rendu passe exclusivement par POST /jobs. X-Bounce-Concept-Id associe une seule fois la configuration exacte au travail.
- Les variantes partent du catalogue réel et des exemples validés. Maintenir les scènes par identifiant, les options propres à chaque jeu, la distinction entre modes physiques et scénarisés et le choix de jeux continus pour 65 s. Ne pas inventer de réglage de palette. Vérifier la couleur au démarrage et le moment fort par simulation isolée à 120 Hz. Seules les partitions originales locales walls-arpeggio et neon-piano sont admises par l’agent. Ne pas importer de notes ou de fichiers proposés par un modèle.
- scripts/creative/provider.mjs utilise le SDK officiel Responses et des choix fermés, sans outil, redirection ou relance automatique du SDK. Vérifier les décisions et le plan complet avant persistance. Ne pas promettre de victoire, de résultat de diffusion ou de statistique. Réserver chaque tentative, y compris les reprises, avant le réseau avec BEGIN IMMEDIATE. Fermer l’accès payant si la vérification échoue. Conserver la réservation sans usage mesuré. Les tarifs par million de tokens sont à vérifier lors d’un changement de modèle.
- scripts/creative/store.mjs conserve historique, associations et compteurs UTC dans renders/creative/factory.sqlite hors Git. Ne jamais purger la base avec les médias. npm run creative:history affiche les derniers plans. npm run creative:init initialise uniquement sur décision locale le registre payant et ne réinitialise aucun compteur.
- Lancer npm run test:creative et npm run test:creative:render en plus des autres suites. La seconde commande ajoute des plans et deux MP4 locaux. Conserver le workflow 006 et workflows/bounce-lab-creative-agent.json séparés. Vérifier les deux branches de chaque condition, le plafond de consultations, le résumé et le credential Header Auth par nom uniquement. Aucune publication, planification automatique ou activation sans accord.

## Règles éditoriales permanentes et production intelligente V2.7

- Utiliser exclusivement l’anglais dans les images destinées à TikTok, y compris les noms de jeux, participants, instructions, scores, compteurs, chronomètres, annotations et conclusions. Aucun texte français dans les vidéos. Titres, descriptions et hashtags en anglais. Conserver le Studio et la documentation en français. Vérifier la lisibilité mobile et les marges.
- Exiger une vraie conclusion en production. Ne jamais couper la partie avant son résultat, inventer un gagnant ou falsifier une issue. Rejeter les longues périodes d’inactivité. Favoriser un enjeu immédiatement compréhensible, le suspense, les retournements et la diversité. La qualité prime sur la quantité. Les scores restent des hypothèses à valider avec les statistiques réelles.
- Pour la production, POST /creative/plan avec mode production et search true génère une proposition. POST /searches explore puis classe. Soumettre uniquement le plan sélectionné à POST /jobs. Conserver les anciens workflows et identifier les aperçus comme tels. Ne jamais convertir NO_VALID_CANDIDATE en rendu de remplacement.
- Utiliser scripts/intelligence pour la recherche, deux workers maximum, une recherche active par Factory, un délai borné et aucune IA dans la boucle. Ne jamais modifier les paramètres en cours de partie, le RNG, le pas de 120 Hz ou les règles pour obtenir un résultat. Comparer les résultats à historique identique. Conserver l’historique SQLite et les motifs des choix et rejets.
- Partager src/core/outcome.js entre télémétrie et rendu. L’unanimité des couleurs est la seule victoire de Color Infection, sans attribution à une balle. Vérifier la cohérence des drapeaux et des états pour chaque jeu. Lire docs/mission-008.md avant d’ajouter une condition terminale. Maintenir les traductions dans le rendu, sans modifier les bibliothèques musicales.
- Partie standard de 65 à 87 s, puis 3 s de célébration animée et arrondi à la seconde supérieure, maximum vidéo 90 s. N’ajouter ni écran noir, image dupliquée, ralentissement de remplissage ou attente. Comparer tick et résultat du rendu au plan. Vérifier le nombre d’images de résultat et le décodage intégral avant publication locale.
- Lancer npm run test:intelligence, npm run benchmark:search et npm run test:intelligence:render en complément des suites générales. Vérifier le workflow inactif workflows/bounce-lab-intelligent-production.json et ses deux boucles bornées. Ne pas confondre graphe validé, appel depuis Docker et exécution réelle de n8n.

## Découverte de seeds et diversité V2.8

- Ne pas optimiser uniquement la facilité de production, le nombre d’objets ou la quantité d’impacts. Rechercher des affrontements lisibles, des retournements significatifs et du suspense. Explorer les configurations rares sans sacrifier la qualité. Maintenir une diversité de jeux et de styles. Les scores et proportions éditoriales restent des hypothèses à confronter aux futures statistiques TikTok.
- Toute production doit aller jusqu’à sa véritable conclusion. Tous les textes visibles dans les vidéos sont en anglais. Conserver le Studio et la documentation en français. Aucune publication ou planification automatique.
- Lire docs/mission-009a.md. Garder les anciennes routes et les budgets de scripts/intelligence/search.mjs. Les découvertes réutilisent ces workers sans IA. Une seule recherche active par Factory, un à deux workers, lots de 8 à 128, délai borné. Aucun changement de règles, de seed ou de paramètres en cours de partie.
- Conserver un plancher d’exploration pour chaque famille homogène, un ordre reproductible à historique égal et les compteurs entiers. Mesurer les durées censurées séparément. Évaluer la rareté sur les autres seeds de la même famille après les contrôles de validité. Ne rien sélectionner sur un report ou une interruption.
- Préserver les tables discoveries, trials et vault de la base Factory. Modifier la révision dans editorial.mjs lors d’un changement incompatible des familles, de la télémétrie, de l’éligibilité ou du classement. Refuser les versions incompatibles et rejouer le candidat avant réservation atomique. Seul POST /jobs avec le concept sélectionné déclenche la production.
- Lancer npm run test:discovery et npm run benchmark:discovery. Garder les bases de benchmark et les vidéos sous renders, hors Git. Le workflow bounce-lab-seed-discovery.json reste manuel, borné et sans rendu. Distinguer sa vérification statique d’une exécution n8n.

## Direction éditoriale V2.9

- L’utilisateur préfère la lisibilité de Color Infection V1 à quatre balles. En V2, privilégier trois à cinq participants avec infection-mobile. Garder les parties plus denses pour diversifier les comparaisons. Ne pas généraliser cette préférence aux autres mécaniques ou en déduire une performance TikTok.
- Compter les contacts par paire et par épisode dans scripts/intelligence/insights.mjs. Un rebond peut précéder une remontée. La transmission passe par les traînées. Ne jamais annoncer un sauvetage sur la seule base d’une proximité temporelle. Ne consommer aucun tirage aléatoire et ne modifier aucun état de jeu dans les observateurs.
- Conserver score historique et score V2 dans des champs distincts. Comparer à version et pondérations identiques après les filtres éliminatoires. Rejouer avant réservation. Isoler les nouvelles analyses de la télémétrie 009A. Préserver les anciennes réservations, y compris les échecs.
- Le Director local choisit des événements observés, des légendes anglaises fermées et un thème connu. Aucun appel IA. Tout futur modèle ne pourra proposer que des choix bornés et revérifiés. Garder les couleurs fonctionnelles et les traînées infectieuses. Réserver les effets de présentation au rendu dédié. Vérifier la lisibilité mobile, les effectifs, la chronologie, les marges et la véritable conclusion.
- Consulter docs/mission-009b.md. Exécuter npm run test:editorial et, pour les vérifications vidéo, npm run test:editorial:render. Ce dernier travaille sur une base d’étude isolée, sans réutiliser les candidats déjà produits. Vérifier les manifestes, les images de contrôle et le workflow manuel bounce-lab-editorial-production.json. Aucun secret, aucune publication.

## Physique dynamique et préférences V2.10

- Préférer une recherche V1 à quatre balles plus approfondie à vitesse 0,3 avant d’envisager une simulation lente. Conserver la V2 à trois à cinq balles autour de 0,3. Favoriser les deux Color Infection et garder Triangle Breaker secondaire. Les priorités dans examples/editorial-preferences.json sont ajustables. Ne pas attribuer une cause précise à une préférence qualitative sans retour explicite.
- Conserver palettes et annotations anglaises, sans numéros de participants en vidéo. Utiliser PURPLE WINS! à l’écran. Garder les identifiants et libellés historiques dans la télémétrie pour la compatibilité des replays.
- Lire docs/mission-009c.md. Limiter physics.schedule v1 aux deux Color Infection. Valider avant le premier tick. Aucun changement conditionné par le gagnant, le temps réel ou un tirage supplémentaire. La vitesse multiplie le déplacement, sans modifier la cadence de lecture. Préserver les profils statiques et le calendrier dans les empreintes. Vérifier les valeurs réellement appliquées et la conclusion avant toute publication locale.
- Lancer npm run test:dynamic et npm run test:dynamic:render. Conserver un diagnostic si Node et le navigateur divergent. Ne pas assouplir les conditions de victoire ou ignorer une divergence.

## Fiabilité et démarrage Windows V2.11

- Lire docs/mission-010a.md. Garder la configuration 009C originale dans tests/fixtures/divergence.json. Vérifier le refus avant WebM, le diagnostic et les contrôles finaux indépendants. Aucun ajustement des vitesses initiales en production. Versionner le moteur avant toute modification des calculs physiques.
- Conserver la transaction SQLite entre réservation et admission, la reprise après acquisition du port 8787 et les états interrupted. Aucun redémarrage implicite de production. Vérifier les fichiers présents avant toute décision de reprise.
- Utiliser npm run token:save et npm run token:remove uniquement à l’initiative de l’utilisateur. Ne jamais lire son presse-papiers ou ses identifiants en test. Conserver DPAPI hors dépôt, les journaux à vocabulaire fermé, le fournisseur mock et les ports locaux. Ne jamais tuer un processus pour libérer un port.
- Vérifier npm run start:all, npm run status:all et npm run stop:all. Lancer npm run test:reliability, npm run test:reliability:render et npm run test:stack. Le dernier requiert n8n déjà actif. Distinguer services simulés, démarrage à froid et réutilisation réelle.

## Vérification avant livraison

- Après npm ci, exécuter npm test (Vitest), npm run test:e2e (Playwright) ou npm run test:all (les deux), puis npm run build. Décrire les vérifications réalisées et les contrôles non exécutés.
- Playwright démarre Vite sur le port 5187 et utilise Edge au chemin Windows configuré ou Chromium installé avec npx playwright install chromium. Garder les tests dans tests/unit et tests/e2e. Adapter les effectifs attendus lors de tout ajout intentionnel au catalogue.
- Vérifier le catalogue, le changement de mode, la pause, la reprise et les réinitialisations successives. Tester les modes concernés avec collisions et traînées activées puis désactivées. Pour le moteur partagé, couvrir tous les modes.
- Contrôler positions finies, rayons positifs, impacts, éliminations, victoire et cas limites à grande vitesse. Vérifier les variantes indépendamment.
- Tester silence, volume nul, rebond, mélodie, échantillon et partitions avec accords et boucles. Comparer aperçu et export.
- Pour les changements vidéo, tester export court et long, arrêt anticipé, échec de codec et nouvel export. Décoder le fichier et contrôler dimensions, cadence, durée, pistes et synchronisation au début et à la fin.
- Pour les profils de rendu, lancer node tests/benchmark.mjs et contrôler les rapports dans renders/mission-004. Distinguer durée du conteneur, nombre d’images et décodage complet des deux pistes. Examiner les PNG à deux secondes. Les médias et mesures locales restent hors Git.
