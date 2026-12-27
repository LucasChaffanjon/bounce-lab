# Bounce Lab Studio V2

Studio local de vidéos satisfaisantes verticales (9:16), avec moteur 2D Canvas, audio Web Audio et export MediaRecorder.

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

Le catalogue est **automatique** : `import.meta.glob('./games/*.js', { eager: true })` dans `src/main.js` détecte les nouveaux modules. Il n'y a **aucun** tableau de modes à maintenir.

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

Le canvas 540 × 960 s'enregistre avec MediaRecorder et l'audio Web Audio, en temps réel. Le format est MP4 si supporté ou sinon WebM. Pour une compatibilité TikTok optimale, convertir éventuellement vers MP4/H.264 (par exemple avec FFmpeg).

Commande optionnelle pour convertir après avoir installé FFmpeg :

```bash
ffmpeg -i bounce-lab.webm -c:v libx264 -pix_fmt yuv420p -c:a aac bounce-lab.mp4
```

Enregistrement limité à 5–90 secondes dans l'interface (paramètre ajustable dans `src/main.js`). L'export est à vitesse réelle, et dépend des codecs supportés par le navigateur.

## Structure

```
bounce-lab-studio/
├── index.html
├── package.json
├── README.md
└── src/
    ├── main.js             # interface + découverte automatique
    ├── style.css
    ├── core/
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
