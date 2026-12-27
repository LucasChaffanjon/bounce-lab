# Bounce Lab Studio V2

Studio local de vidéos verticales (9:16) avec moteur Canvas 2D, Web Audio, export WebM dans le navigateur et production MP4 en ligne de commande.

## Production MP4 locale V2.4

Depuis la racine du dépôt, disposer de Node.js, des dépendances du projet (`npm ci` sur une installation neuve), d’Edge ou de Chromium déjà disponible pour Playwright, de FFmpeg avec libx264 et AAC et de FFprobe dans le PATH. Ouvrir un nouveau terminal après une installation Windows. La commande de rendu ne télécharge rien. Elle ouvre son propre serveur Vite sur la boucle locale et lance le navigateur sans fenêtre.

```bash
npm run render -- --config examples/plinko-fullhd30.json --output renders/example.mp4
npm run render -- --config examples/plinko-fullhd60.json --output renders/mission-005/plinko-5s-fullhd60.mp4
npm run render -- --config examples/plinko-65s.json --output renders/mission-005/plinko-65s-fullhd30.mp4
```

Choisir un nouveau nom à chaque exécution. Le MP4 et son voisin `nom.manifest.json` sont protégés contre l’écrasement. Seuls les chemins relatifs sous `renders/` sont admis pour la sortie, avec extension .mp4 et composants ordinaires sans traversée, lien symbolique ou jonction. La publication utilise des liens physiques exclusifs sur le même volume, par exemple NTFS. Les entrées doivent être des fichiers du projet. Les résultats restent hors Git.

| Option supplémentaire | Effet |
|---|---|
| `--cpu` | Imposer libx264 sans essayer NVENC |
| `--keep-webm` | Conserver le WebM source dans le dossier de travail indiqué à la fin |
| `--sample chemin/impact.wav` | Fournir explicitement l’échantillon local du mode sample, identifié par son nom et son SHA-256 |

Le JSON décrit toujours le profil WebM de simulation. Le moteur 2.3.0 et les quatre profils sont inchangés. La commande Node 2.4.0 valide la configuration avec le studio, appelle `renderConfiguration`, puis utilise le téléchargement Playwright pour écrire le WebM. Le navigateur conserve son tampon pendant le rendu. Le transfert vers Node évite une copie vidéo en Base64.

FFmpeg utilise le flux WebM local pour produire H.264 yuv420p à cadence constante, AAC stéréo 48 kHz à 192 kbit/s et faststart. Si h264_nvenc est annoncé, la conversion réelle est tentée avec le préréglage p5 et CQ 19. En cas d’échec, la même source passe à libx264, préréglage fast et CRF 18. Le nom de l’encodeur, les tentatives et les erreurs apparaissent dans le journal et le manifeste.

FFprobe compte les images et contrôle le conteneur, les codecs, les dimensions, le format de pixels, les cadences, les débuts de piste et les durées. Tolérances de 25 ms au début et 50 ms sur la durée. La commande vérifie que le bloc moov précède mdat et décode ensuite intégralement les pistes avec FFmpeg avant de publier le résultat. Les erreurs d’encodage ou de validation laissent les intermédiaires disponibles et un diagnostic dans `renders/.../.render-*/`.

Le manifeste contient la configuration, les empreintes SHA-256 de la configuration, de la partition, du sample éventuel, du WebM et du MP4, la version du moteur, le commit et l’état Git si disponibles, les versions des outils et les mesures FFprobe. `renderMs` mesure la fonction de rendu, `conversionMs` comprend les éventuelles tentatives GPU et CPU, `validationMs` inclut les contrôles et l’empreinte finale. `totalMs` va du démarrage du script jusqu’à la fin des validations, avec préparation, transfert et fermeture du navigateur, hors démarrage npm et publication finale.

| Code de sortie | Interprétation |
|---|---|
| 0 | MP4 et manifeste produits |
| 2 | Arguments, chemin ou configuration refusés |
| 3 | Outil indisponible, rendu ou conversion en échec |
| 4 | Validation ou publication en échec |
| 130 | Interruption traitée par la commande |

Exécuter `npm run test:production` pour les tests locaux avec les vrais outils, en complément de `npm run test:all` et `npm run build`. Les fichiers de ces tests sont isolés dans des sous-dossiers uniques de `renders/`. Le test de repli force un refus de la première tentative, même sur une machine compatible NVENC.

### Mesures de référence sur ce poste

FFmpeg et FFprobe 9.1, Edge 159, Plinko, six balles et seed `studio-003`. Le pilote 580.92 de la RTX A2000 Laptop expose NVENC 13.0. Ce FFmpeg requiert 13.1 et a refusé l’encodage GPU. Les trois MP4 ont été encodés par libx264 et décodés entièrement.

| Full HD | Rendu WebM | Conversion avec repli | Validation | Total | Octets |
|---|---:|---:|---:|---:|---:|
| 5 s à 30 images/s | 2,084 s | 0,920 s | 0,500 s | 4,810 s | 888 771 |
| 5 s à 60 images/s | 3,034 s | 1,346 s | 0,806 s | 6,539 s | 977 702 |
| 65 s à 30 images/s | 27,158 s | 7,127 s | 5,173 s | 40,918 s | 9 249 000 |

## Installation sur Mac (VS Code)

1. Installe **Node.js LTS** sur https://nodejs.org si tu ne l'as pas déjà (vérifie avec `node -v`).
2. Dézippe `bounce-lab-studio.zip` puis ouvre le dossier `bounce-lab-studio` dans VS Code.
3. Ouvre le terminal intégré de VS Code via **Terminal → Nouveau terminal**.
4. Lance :

   ```bash
   npm install
   npm run dev
   ```

5. Ouvre l'adresse indiquée par Vite (en général `http://127.0.0.1:5173/`) dans Chrome.

**Important :** ouvrir `index.html` en double-cliquant ne fonctionne pas : les modules sont chargés par Vite.

## Rejouer une simulation avec une seed

Dans Paramètres, saisir une **Seed** puis valider avec Entrée ou quitter le champ. Une valeur différente relance la scène depuis son état initial. **Générer** propose une nouvelle seed. **Copier** copie la valeur active. Une saisie vide ou constituée d’espaces est remplacée par un entier aléatoire affiché en décimal. La seed reste active dans la session, y compris au changement de jeu et après rechargement local.

Pour retrouver une séquence, conserver aussi le jeu, ses paramètres, la partition et la version du code. Repartir du début avec Réinitialiser après tout réglage. La seed ne mémorise ni ces réglages ni leurs modifications en cours de lecture. Les deux modes musicaux suivent la partition et peuvent rester identiques avec des seeds différentes.

La seed est du texte sensible à la casse, sans espaces périphériques et normalisé en Unicode NFC. Ainsi, 0 est valide, 007 diffère de 7. Le moteur utilise un état de 32 bits par flux, donc des collisions entre seeds sont possibles. La reproductibilité porte sur les pas physiques et les événements dans le même environnement. Les pixels, le son direct, les fichiers encodés et les résultats entre navigateurs ne sont pas garantis identiques.

L’export WebM repart du début avec la seed active et une copie des réglages. La lecture et les paramètres sont verrouillés pendant le calcul. Le bouton d’arrêt reste disponible.

## Configuration JSON v1

[Exemple Plinko prêt à importer](examples/plinko.json) — 6 balles, 5 secondes, seed `studio-003`. Utiliser **Importer une configuration JSON** puis **Exporter la configuration JSON** pour conserver les réglages. Un import valide démarre à zéro en pause. Un fichier invalide laisse l’aperçu en place. Le studio analyse uniquement des données JSON et refuse les propriétés inconnues.

Le navigateur conserve la dernière configuration valide dans `localStorage` sous `bounce-lab.config.v1`, par origine (protocole, hôte et port). Une erreur de stockage ou de restauration est affichée dans le panneau. Le fichier JSON permet de changer de poste. La position de lecture, les compteurs, le presse-papiers et les fichiers binaires restent hors de la configuration.

### Champs et unités

Reprendre tous les champs de l’exemple. Les nombres doivent être des nombres JSON, les interrupteurs des booléens. Les plages comprennent leurs bornes sauf mention contraire.

| Champ | Valeurs admises |
|---|---|
| `schemaVersion`, `game`, `seed` | 1, identifiant exact du catalogue, texte non vide normalisé |
| `duration` | 5 à 90 secondes entières |
| `physics.count` | 1 à 2 560 balles, minimum 2 en mode compétitif |
| `physics.gravity` | 0 à 1 000 pixels logiques/s² par pas de 10 |
| `physics.speed` | multiplicateur de déplacement 0,2 à 3 par pas de 0,1 |
| `physics.elasticity` | coefficient 0,2 à 1 par pas de 0,01 |
| `physics.ballSize` | rayon de base de 5 à 28 pixels logiques entiers |
| `physics.growth` | croissance par rebond de 1 à 45 % entiers |
| `physics.rotation` | vitesse de base 0 à 4 rad/s par pas de 0,1, modulée selon le jeu |
| `physics.collisions`, `visual.trails` | booléens |
| `audio.audioMode` | bounce, melody, sample ou off |
| `audio.volume`, `audio.instrument` | gain 0 à 1 par pas de 0,01 et sine, triangle, square ou sawtooth |
| `audio.notes`, `audio.musicPreset` | saisie libre et custom, ou texte exact et identifiant de musics.json |
| `audio.sample` | null ou objet avec name et sha256 en hexadécimal minuscule, obligatoire en mode sample |
| `rhythmTrack` | identifiant de rhythm-tracks.json ou null pour la partition interne |
| `export` | profil complet parmi les quatre valeurs ci-dessous, dimensions en pixels, cadence en images/s, sampleRate en Hz et débits en bits/s |

Cinq options supplémentaires de `physics` sont facultatives et accessibles par JSON. Merge Arena accepte `mergeGrowthPercent` de 1 à 100 % (25 par défaut). Hell Yeah v2 accepte `obstacleBarrierCount` de 1 à 12 (6), `obstacleBarrierHP` de 1 à 100 points (4), `obstacleRampCount` de 1 à 20 (9), tous entiers, et `obstacleHpIncrease` strictement positif jusqu’à 20 points par barrière (1). Les réglages s’appliquent selon les mécaniques propres au mode.

Les échantillons restent locaux. Après rechargement, sélectionner à nouveau le fichier demandé. Un rendu en mode sample exige le nom et l’empreinte SHA-256 du fichier. Choisir un autre fichier dans le studio remplace la référence. Les partitions et préréglages nommés doivent être disponibles au chargement.

### Rendu interne dans le navigateur

Depuis un module du projet exécuté par Vite, ou depuis la console du serveur de développement à la racine, lancer directement un rendu sans clic.

```js
const { loadConfig } = await import("/src/core/config.js");
const { renderConfiguration } = await import("/src/core/recorder.js");
const config = loadConfig(await (await fetch("/examples/plinko.json")).text());
const tracks = await (await fetch("/rhythm-tracks.json")).json();
const presets = await (await fetch("/musics.json")).json();
const controller = new AbortController();
const job = renderConfiguration(config, { tracks, presets, signal: controller.signal });
const { blob, manifest } = await job;
```

`normalizeConfig(obj)` valide et copie les champs, `loadConfig(text)` analyse puis normalise, `serializeConfig(obj)` produit le JSON. Les références aux bibliothèques sont vérifiées séparément à la restauration et au rendu. Fournir `tracks` pour une partition nommée, `presets` pour une mélodie nommée et `sampleFile` (File local) en mode sample. Le navigateur doit prendre en charge WebCodecs, Web Audio et Web Crypto sur localhost ou en contexte sécurisé.

La promesse rend un Blob WebM et un manifeste sérialisable contenant `engineVersion`, `profile`, `simulationHz`, la configuration complète, son empreinte `configSha256`, `trackSha256` et la référence `sample`. Les empreintes JSON portent sur JSON.stringify en UTF-8 dans l’ordre des clés fourni. Conserver le manifeste avec la vidéo et archiver les ressources correspondantes. La fonction ne télécharge rien. L’interface télécharge seulement la vidéo.

Pour annuler, appeler `controller.abort()` avant la résolution. L’annulation est coopérative et peut attendre la fin d’une opération native. La promesse rejette avec AbortError par défaut. Les autres erreurs sont propagées à l’appelant. Chaque session possède son moteur, son Canvas détaché, sa partition copiée et sa liste d’événements. L’interface suspend temporairement un aperçu actif et le reprend à la fin, sans réinitialiser ses balles ou ses compteurs.

## Tests de stabilisation

Après `npm ci`, lancer les commandes depuis la racine du dépôt.

- `npm test` exécute Vitest sur le catalogue et les 18 jeux. Chaque simulation dure 1 200 pas à 120 Hz avec un Canvas simulé, puis le moteur est réinitialisé.
- `npm run test:e2e` lance Playwright sur le port 5187. Les tests couvrent les 18 sélections, la lecture, la pause, la seed, la copie simulée et les configurations JSON, le rechargement et l’isolation des exports en cas de succès, panne et annulation. Le rendu nécessite les encodeurs VP8 et Opus.
- `npm run test:all` enchaîne les deux suites.
- `npm run build` vérifie la compilation de production.

Playwright utilise Edge si installé dans le chemin Windows prévu par `playwright.config.js`. Sinon, installer Chromium une fois avec `npx playwright install chromium`. Aucun serveur à lancer manuellement.

## Modes inclus

- Cercle grandissant : taille augmentée au rebond.
- Escape the Ring : ouverture rotative ; les balles tentent de sortir.
- Plinko : plots disposés en quinconce.
- Triangle Breaker : blocs triangulaires numérotés ; le nombre descend à chaque collision, bloc détruit à 0.
- Course d'obstacles : plateformes et ligne d'arrivée ; première balle gagnante.
- Anneaux en cascade : chaque anneau disparaît quand une balle franchit son ouverture.
- Spirale hypnotique : arcs en spirale qui disparaissent au franchissement.
- Duel des traînées : le trait de chaque balle va du dernier rebond à sa position ; traverser le trait d'une autre balle élimine.
- Last Ball Standing : cercle rétrécissant, dernières balles survivantes.
- Laser Survivor : balai laser rotatif éliminant les balles.
- Bol magnétique : attraction centrale et rebonds.

## Ajouter un jeu avec un seul fichier JS

Chaque `id` doit être unique. Les variantes utilisent désormais `hellyeah` et `color-infection-v2`. Les originaux conservent `obstacle` et `color-infection`. Sans `category` textuelle non vide, le catalogue classe le jeu dans **Autres**.

Le catalogue est **automatique** : `import.meta.glob('../games/*.js', { eager: true })` dans `src/core/config.js` détecte les nouveaux modules. Il n'y a **aucun** tableau de modes à maintenir.

Copie l'exemple `src/games/EXEMPLE_NOUVEAU_MODE.txt` dans un nouveau fichier, par ex. `src/games/mon-jeu.js`. Définis au moins `id`, `name`, `create(engine)` ; `step(engine, dt)` et `draw(engine, ctx)` sont recommandés. Sauvegarde, Vite recharge le studio.

L'API commune expose `engine.newBall`, `engine.populate`, `engine.bump`, `engine.win`, `engine.balls`, `engine.settings`, `engine.elapsed`, `engine.ctx`, et les helpers dans `src/core/utils.js`.

**Collisions balles / balles** : l'interrupteur du panneau de droite active/désactive cette résolution indépendamment du mode.

## Musique

- Par défaut : court bruit synthétique à chaque rebond.
- Mélodie : notes au format `C4 D4 F#4 A4`, un son par rebond.
- Son importé : un fichier local audio est lu à chaque rebond, sans envoyer de fichier à un serveur.
- Le contexte audio s'active au premier clic (politique des navigateurs).
- Les durées des notes musicales ne sont pas reproduites. Utilise uniquement des sons et musiques pour lesquels tu disposes des droits nécessaires.

## Export

Dans **Paramètres → Export → Profil vidéo WebM**, choisir une résolution et une cadence. L’aperçu reste en 540 × 960. La barre sous les commandes affiche la phase, les images calculées et le temps écoulé. Après la dernière image, attendre la reconstruction audio et la finalisation. L’export vérifie la disponibilité de VP8 et Opus avec WebCodecs et signale tout refus du profil.

| Profil JSON et exemple | Dimensions | Images/s | Pas par image | Débit vidéo cible |
|---|---:|---:|---:|---:|
| [sd30](examples/plinko.json) | 540 × 960 | 30 | 4 | 3 Mbit/s |
| [hd30](examples/plinko-hd30.json) | 720 × 1280 | 30 | 4 | 5 Mbit/s |
| [fullhd30](examples/plinko-fullhd30.json) | 1080 × 1920 | 30 | 4 | 9 Mbit/s |
| [fullhd60](examples/plinko-fullhd60.json) | 1080 × 1920 | 60 | 2 | 15 Mbit/s |

Chaque exemple est un fichier complet de cinq secondes. Le format reste `schemaVersion: 1`. Une ancienne configuration sans `export.profile` est interprétée comme `sd30` et doit conserver les valeurs historiques. Le champ est explicite à la sauvegarde. Les valeurs de résolution, cadence, codecs et débits doivent correspondre à l’identifiant. Utiliser le bloc `export` complet de l’exemple souhaité. Les versions antérieures du studio peuvent refuser ce nouveau champ.

Le moteur 2.3.0 conserve le monde logique 540 × 960 et les 120 Hz. Le Canvas d’export dessine directement à la résolution finale avec une échelle de 1, 4/3 ou 2. Les flous sont ajustés séparément. La première image correspond à t=0. L’horodatage des événements audio se fait à l’émission et la simulation couvre le dernier intervalle jusqu’à la durée demandée. Mediabunny assemble le WebM VP8 et la piste stéréo Opus à 48 kHz et 128 kbit/s.

Pour piloter le rendu depuis le code, reprendre l’exemple de la section « Rendu interne » et sélectionner un objet de `profiles`. Le rappel `onProgress` est facultatif.

```js
const { profiles } = await import("/src/core/config.js");
const fullHD = profiles.find(p => p.profile === "fullhd60");
const result = await renderConfiguration({ ...config, export: fullHD }, {
  tracks, presets,
  onProgress({ phase, completed, total, elapsedMs }) {
    if (completed % 60 === 0) console.log(phase, completed, total, elapsedMs);
  }
});
```

### Vérification des exports

Exécuter `node tests/benchmark.mjs` à la racine pour reproduire les quatre rendus courts et celui de 65 secondes en Full HD 30. Le script démarre Vite localement et lance Edge ou Chromium via Playwright. Il écrit les vidéos, mesures JSON avec manifeste et captures à deux secondes dans un sous-dossier horodaté de `renders/mission-004/`, ignoré par Git. Le chronomètre mesure l’appel à `renderConfiguration`, hors sauvegarde et vérification. Le script rouvre chaque fichier enregistré et décode les deux pistes en entier. La durée du conteneur peut dépasser légèrement celle des images en raison de la fin de piste Opus.

Mesures locales sur Edge 159.0.4402.78, Plinko, six balles, seed `studio-003`. Une exécution par profil, sans moyenne ni garantie de performance.

| Profil | Durée demandée | Durée du conteneur | Temps de rendu | Octets | Images décodées |
|---|---:|---:|---:|---:|---:|
| sd30 | 5 s | 5,013 s | 1,295 s | 1 073 694 | 150 |
| hd30 | 5 s | 5,013 s | 0,837 s | 1 693 162 | 150 |
| fullhd30 | 5 s | 5,013 s | 1,286 s | 3 019 761 | 150 |
| fullhd60 | 5 s | 5,013 s | 2,407 s | 5 499 815 | 300 |
| fullhd30 | 65 s | 65,013 s | 24,150 s | 41 437 778 | 1 950 |

Les fichiers et le tampon audio sont assemblés en mémoire. Le champ `maxHeap` échantillonne le tas JavaScript pendant le rendu lorsque le navigateur l’expose. Il exclut notamment les allocations natives de l’encodeur et la mémoire graphique. Le banc désactive la surveillance Vite pour éviter un verrouillage Windows lors de l’écriture de gros fichiers.

## Structure

```
bounce-lab-studio/
├── index.html
├── package.json
├── README.md
└── src/
    ├── main.js             # interface et persistance JSON
    ├── style.css
    ├── core/
    │   ├── config.js           # catalogue, validation et manifeste
    │   ├── engine.js       # physique, collisions et rendu
    │   ├── utils.js        # outils géométriques
    │   ├── audio.js        # effets sonores + notes + imports
    │   └── recorder.js     # export vidéo avec audio
    └── games/
        ├── grow.js
        ├── escape.js
        ├── plinko.js
        ├── triangles.js
        ├── obstacle.js
        ├── cascade.js
        ├── spiral.js
        ├── trail-duel.js
        ├── knockout.js
        ├── laser.js
        ├── magnet.js
        └── EXEMPLE_NOUVEAU_MODE.txt
```

## Limites de cette V2

Le moteur utilise des collisions circulaires et segments 2D maison, pas un moteur de corps rigides complet. Les chocs sous fortes vitesses peuvent traverser une barrière fine ; rester sur des réglages modérés. Les jeux d'élimination nécessitent au moins deux balles. Les anneaux peuvent rester intacts si personne ne franchit l'ouverture : ce comportement est intentionnel. Le mode de course et le mode versus restent des prototypes ajustables.

## Bibliothèque de mélodies (`public/musics.json`)

Les morceaux sont stockés dans `public/musics.json` :

```json
[
  { "id": "mon-air", "name": "Mon air", "notes": "C4 E4 G4 C5" },
  { "id": "autre-air", "name": "Autre air", "notes": "A4 F#4 D4" }
]
```

Pour en ajouter, ajoute un objet dans le tableau en conservant des `id` uniques et les virgules entre objets. Redémarre ou rafraîchis la page pour voir les nouveautés. Sélectionne le morceau dans **Bibliothèque musicale** : le studio active le mode **Mélodie** et charge automatiquement les notes. Modifier les notes manuellement fait repasser la sélection en **Personnalisée**.

Les exemples fournis sont des mélodies originales ou appartenant au domaine public.


## Mode Rhythm Bounce — parcours synchronisé à la musique

Choisis « Rhythm Bounce — Parcours musical », puis la **Partition rythmique** à droite.
Les partitions se trouvent dans `public/rhythm-tracks.json`. Chaque entrée est une note
avec `beat` (instant en battements, à partir de 0), `note` (`C4`, `F#4`, etc.),
`voice` (une balle différente pour chaque voix), `duration` (durée en battements)
et, si souhaité, `x` et `y` (position exacte de la plateforme).
Le tempo `bpm` gouverne les **instants d'impact** ; deux notes partageant le même
`beat` se jouent simultanément. `lengthBeats` définit la longueur de la boucle,
et `loop` indique si elle recommence.

Exemple :

```json
{
  "id": "mon-parcours", "name": "Mon parcours", "bpm": 120,
  "lengthBeats": 8, "loop": true,
  "events": [
    {"beat": 0, "note": "C4", "voice": 0, "duration": 1, "x": 110, "y": 310},
    {"beat": 0, "note": "E4", "voice": 1, "duration": 1, "x": 270, "y": 360},
    {"beat": 0, "note": "G4", "voice": 2, "duration": 1, "x": 420, "y": 310},
    {"beat": 2, "note": "D4", "voice": 0, "duration": 1, "x": 170, "y": 490}
  ]
}
```

**Limites actuelles :** la synchronisation est assurée par l'horloge de simulation
(120 pas/seconde) et les sons Web Audio sont déclenchés à chaque événement.
Elle convient aux animations rythmées mais ne remplace pas un séquenceur
audio professionnel à synchronisation échantillon près. Les autres modes
continuent à utiliser les collisions physiques normales ; ce mode utilise
des trajectoires programmées pour obtenir des atterrissages musicaux exacts.
Mettre « Mode audio » sur autre chose que Silence pour entendre les notes.


## Nouveau mode : Wall Melody

Choisir « Wall Melody — Rebonds musicaux » dans la bibliothèque de jeux. Le même
sélecteur `Partition rythmique` charge les événements de `public/rhythm-tracks.json`.
Chaque `voice` crée une balle, et chaque `beat` déclenche une collision et une note.
`wall` est facultatif : `left`, `right`, `top`, `bottom`, `obstacle`.
Les coordonnées facultatives `x` et `y` positionnent le contact (elles sont
projetées sur le bord demandé). Exemple :

```json
{"beat":2,"note":"G4","voice":0,"duration":0.5,"wall":"top","x":245}
```

**Conception** : les trajectoires et vitesses sont calculées en fonction du BPM
(la vitesse varie entre deux notes pour respecter le tempo). Les rebonds sont
scénarisés et visuellement synchronisés, pas une simulation newtonienne. La
gravité, l'élasticité et les collisions entre balles ne s'appliquent pas à ce mode.
Le son est déclenché par le moteur audio à chaque événement ; des décalages
de quelques millisecondes peuvent subsister selon le navigateur.
