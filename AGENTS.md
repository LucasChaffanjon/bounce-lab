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

- Préserver les coordonnées logiques 540 × 960 et le ratio 9/16. Pour la HD, adapter la surface de rendu et la transformation du contexte, puis vérifier ombres, textes et traits.
- L’export existant produit du WebM VP8/Opus à 30 images/s avec audio à 48 kHz. Conserver cette voie lors de l’ajout du MP4. Vérifier le conteneur et les pistes réellement encodées.
- Chaque renderConfiguration de src/core/recorder.js crée son moteur et son Canvas détaché. Ne jamais lui passer le moteur d’aperçu. Conserver la copie des ressources, le nettoyage en finally, AbortSignal et le retour { blob, manifest } sans téléchargement automatique.
- src/core/config.js définit le schéma v1, les plages, le catalogue et la version de reproduction 2.2.1. Synchroniser ces règles avec l’interface et examples/plinko.json. Valider les fichiers comme données JSON uniquement, puis vérifier les ressources avant application. Aucune exécution, URL ou lecture de chemin issu du JSON.
- Persister uniquement les configurations valides sous bounce-lab.config.v1. Les échantillons sont référencés par nom et SHA-256. Ne pas stocker les binaires. Documenter les incompatibilités de schéma et de moteur avant de changer une version.
- Tester les allers-retours des 18 modes, la restauration après rechargement, les références manquantes et l’identité de l’aperçu après succès, erreur et annulation. Vérifier le rendu direct avec partition et échantillon.

## Vérification avant livraison

- Après npm ci, exécuter npm test (Vitest), npm run test:e2e (Playwright) ou npm run test:all (les deux), puis npm run build. Décrire les vérifications réalisées et les contrôles non exécutés.
- Playwright démarre Vite sur le port 5187 et utilise Edge au chemin Windows configuré ou Chromium installé avec npx playwright install chromium. Garder les tests dans tests/unit et tests/e2e. Adapter les effectifs attendus lors de tout ajout intentionnel au catalogue.
- Vérifier le catalogue, le changement de mode, la pause, la reprise et les réinitialisations successives. Tester les modes concernés avec collisions et traînées activées puis désactivées. Pour le moteur partagé, couvrir tous les modes.
- Contrôler positions finies, rayons positifs, impacts, éliminations, victoire et cas limites à grande vitesse. Vérifier les variantes indépendamment.
- Tester silence, volume nul, rebond, mélodie, échantillon et partitions avec accords et boucles. Comparer aperçu et export.
- Pour les changements vidéo, tester export court et long, arrêt anticipé, échec de codec et nouvel export. Décoder le fichier et contrôler dimensions, cadence, durée, pistes et synchronisation au début et à la fin.
