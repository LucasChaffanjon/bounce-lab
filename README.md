# Bounce Lab Studio V2

## Mission 012C — Swarm Rush

Dans **Expérimental → Swarm Rush**, une balle rebondit dans une arène circulaire. À chaque nouveau contact avec l’arc lumineux mobile, une balle apparaît. Toutes les balles peuvent déclencher une naissance. Le compteur affiche la population actuelle et la cible. Une fois la cible atteinte, les balles continuent de bouger pendant trois secondes de célébration, puis l’aperçu s’arrête.

Le Studio propose la vitesse, la taille et les collisions, ainsi que la largeur de l’arc (8 à 120°) et la population cible (2 à 64, 50 par défaut). Le rayon des balles dans l’arène vaut 40 % du réglage de taille pour garder de la place à pleine population. Les traînées peuvent être masquées. La première trajectoire est orientée de manière à montrer une naissance dès le premier rebond. Le mouvement de l’arc et les trajectoires restent déterministes à 120 Hz.

Depuis le dossier principal, ouvrir le Studio du worktree sur un port dédié. Les dépendances peuvent être réinstallées depuis le cache npm local si nécessaire.

```powershell
Set-Location .worktrees/swarm-rush
npm.cmd ci --offline --no-audit --no-fund
npm.cmd run dev -- --port 5191 --strictPort
```

Ouvrir `http://127.0.0.1:5191`, choisir **Importer une configuration JSON**, sélectionner [examples/swarm-rush.json](examples/swarm-rush.json), puis cliquer sur **Démarrer**. La démo à collisions activées, seed `swarm-studio-10`, passe de 1 à 2 balles à 0,708 s, atteint 10 balles à 31,092 s et 50 au tick 7 998 (66,650 s). Les dix dernières balles apparaissent en 2,55 s. La durée d’export configurée de 70 s laisse au moins trois secondes après la conclusion.

La télémétrie relève le parent, la nouvelle balle, la population et le tick de chaque naissance. La recherche de seeds sait faire varier le réglage de vitesse, la taille, les collisions, la largeur de l’arc et la cible. Le test Playwright de Swarm Rush vérifie le worker, la parité Node et Edge et une célébration sur un export court.

```powershell
npm.cmd test
npm.cmd run test:e2e -- tests/e2e/swarm-rush.spec.js
npm.cmd run build
```

## V2.11 — démarrage Windows

Dans PowerShell, depuis le projet, lancez `npm.cmd run token:save` si le token Factory est absent ou doit être remplacé. Saisissez le token utilisé dans n8n à l’invite masquée et validez avec Entrée. Échap annule. Windows protège le fichier par DPAPI pour votre compte.

Au premier passage, attendez la fin des travaux puis fermez avec Ctrl+C l’ancienne Factory dans son terminal. Le nouveau lanceur vérifie son identité avant toute authentification.

```powershell
npm run start:all
npm run status:all
npm run stop:all
```

Le lanceur utilise le conteneur n8n existant, le Studio et la Factory locale en mode mock. Les services déjà démarrés ailleurs restent sous votre contrôle. Relancez `npm run token:save` pour remplacer la valeur ou `npm run token:remove` pour supprimer la copie locale.

Depuis V2.12.3, Studio et Factory tournent dans deux processus Windows détachés. Si l’un quitte, l’autre peut poursuivre son activité. Les journaux de démarrage et de sortie sont sous `%LOCALAPPDATA%\BounceLab`.

Le précontrôle Node et navigateur refuse une simulation divergente avant l’encodage. Une interruption conserve les réservations. Consultez le [guide de reprise, des ports et des tests](docs/mission-010a.md) avant de soumettre un nouveau travail.

Studio local de vidéos verticales (9:16) avec moteur Canvas 2D, Web Audio, export WebM dans le navigateur et production MP4 en ligne de commande.

## V2.14 — Conception de jeux

L’agent de conception prépare un cahier des charges et un prompt Codex. Il utilise le catalogue Vite, la [mémoire éditoriale](examples/editorial-preferences.json), jusqu’à huit scores récents du Seed Vault et les six dernières critiques disponibles par travail distinct. Les scores éditoriaux et historiques restent distincts. Les constats d’une critique sans analyse visuelle restent signalés comme tels.

Avec la Factory en mode mock et `Send-BounceJson` défini comme en V2.8, créer puis relire un brouillon.

```powershell
if ((Invoke-RestMethod "$base/status" -Headers $h).providerMode -ne 'mock') { throw 'Factory hors mode mock' }
$proposal = Send-BounceJson 'creative/game-designs' @{}
$saved = Invoke-RestMethod "$base/creative/game-designs/$($proposal.id)" -Headers $h
$saved.codexPrompt
```

Depuis V2.14.1, le mock propose **Split Rim**. Les contacts avec la zone lumineuse du rebord font apparaître progressivement de nouvelles balles. La mémoire éditoriale consigne le rejet de Relay Vault et privilégie les affrontements physiques lisibles dès les premières secondes. Luna compare une piste de multiplication à une autre mécanique physique avant de proposer un brouillon.

Une Factory déjà configurée pour GPT-6 Luna produit un nouveau cahier des charges avec Structured Outputs et réserve une tentative sur le registre IA commun. Les brouillons validés sont enregistrés dans `renders/creative/factory.sqlite` et relus par identifiant. La Factory refuse l’identité des concepts écartés ainsi que les identités et les couples mécanique–objectif du catalogue. Ce contrôle repose sur les identités et la classification déclarées. La similarité de deux variantes et l’anglais des textes restent à vérifier en revue humaine.

Chaque cahier des charges fixe les règles, la progression, les paramètres, les événements, la télémétrie, les seeds, la vraie fin et les tests. La norme de production exige une vraie fin sur les ticks de 65 à 87 s, trois secondes de célébration animée et une vidéo verticale de 90 s maximum. Les durées et la lisibilité sont à vérifier après implémentation.

Pour une phase ultérieure, lancer Codex sur décision humaine depuis une révision approuvée, dans un dépôt jetable indépendant avec un worktree et une branche de travail dédiés. Préparer les dépendances hors exécution, puis isoler le processus du réseau, des secrets, des identifiants Git, de l’espace principal et de la base Factory. Transmettre uniquement le cahier des charges et le code approuvé. Récupérer le diff et les résultats des tests pour revue humaine avant intégration. La route actuelle produit uniquement des données et ne déclenche aucun développement ni merge.

```powershell
npm.cmd run test:game-design
```

## V2.13.1 — Gravité dynamique

La [mémoire éditoriale](examples/editorial-preferences.json) enregistre la préférence pour la gravité. Une nouvelle recherche dynamique répartit les essais entre gravité (70 %), vitesse (20 %) et élasticité (10 %), sous réserve du minimum d’un essai par famille. Les profils classiques et leur répartition restent disponibles. Les effets de gravité durent 6, 9 ou 12 secondes, puis le calendrier restaure la valeur de départ. Le bandeau anglais affiche le nom de l’effet et les secondes restantes.

Dans le terminal client qui définit `Send-BounceJson` et les en-têtes Factory (section V2.8), lancer une recherche exclusivement gravitaire. Le classement conserve le score des rebondissements et peut ajouter jusqu’à deux points d’ordre pour l’écart de position observé en rejouant la même seed avec puis sans l’effet. Cet écart est exprimé en pixels logiques et sert d’indice éditorial.

```powershell
$run = Send-BounceJson 'discoveries' @{game='infection-mobile'; profile='dynamic'; effect='gravity'; preset='deep'; count=500}
do {
    Start-Sleep -Seconds 5
    $run = Invoke-RestMethod "$base/discoveries/$($run.id)" -Headers $h
} while ($run.status -eq 'running')
if ($run.status -ne 'completed' -or $run.error) { throw "Recherche $($run.status) $($run.error)" }
$ranking = Send-BounceJson 'vault/rank' @{run=$run.id}
$ranking.items | Format-Table id,family,seed,effectBonus,clarity
```

Pour produire, choisir un candidat de ce classement et reprendre les commandes `/direct` et `/jobs` de V2.9. La configuration exacte est rejouée avant réservation. Le précontrôle Node et navigateur valide ensuite le calendrier appliqué et la conclusion avant encodage. En cas de `NO_VALID_CANDIDATE`, la recherche a terminé sans candidat de production.

Le critique V2 rapporte l’écart du rejeu et, lorsqu’une analyse visuelle est disponible, la lisibilité du bandeau sur des images prises pendant l’effet. Une image fixe permet de lire un libellé et un compte à rebours. La perception d’un mouvement se vérifie en lecture continue. Les parties classiques suivent le même barème, sans rubrique d’effet.

## Physique dynamique V2.10

Consulter le [rapport 009C](docs/mission-009c.md) et le [registre local des préférences](examples/editorial-preferences.json). Les calendriers sont facultatifs. Les deux modes Color Infection acceptent la version 1. Le Studio conserve son affichage historique. Les exports utilisent des couleurs sans numéros.

Après démarrage de la Factory et définition de `Send-BounceJson` dans le terminal client comme expliqué en V2.8, choisir une seule demande à la fois.

```powershell
# V1 à quatre balles, comparaison à trois vitesses
$request = @{game='infection-fast';profile='classic';preset='extreme';count=5000}
# Pour lancer la variante dynamique V2 à la place, décommenter cette ligne
# $request = @{game='infection-mobile';profile='dynamic';preset='advanced';count=1200}
$run = Send-BounceJson 'discoveries' $request
do {
    Start-Sleep -Seconds 5
    $run = Invoke-RestMethod "$base/discoveries/$($run.id)" -Headers $h
} while ($run.status -eq 'running')
if ($run.error) { throw $run.error }
$run.summary | Format-Table family,tested,valid,eligible
$ranking = Send-BounceJson 'vault/rank' @{run=$run.id}
$ranking.items | Format-Table id,family,seed,clarity
```

Choisir ensuite un identifiant et suivre la procédure V2.9. Pour Seed Discovery dans n8n, régler le corps JSON de Découvrir sur `{"game":"infection-mobile","profile":"dynamic","preset":"advanced","count":1200}` ou remplacer dynamic par suspense pour une recherche classique. Pour Editorial Production, filtrer **Proposition créative** avec `{"family":"v2-4-d0"}` pour la gravité ou `{"family":"v2-4-d1"}` pour les candidats historiques qui combinent vitesse et restitution. Les deux workflows restent manuels et utilisent le même credential. Respecter les refus de diversité.

Lancer `npm.cmd run test:dynamic` puis, pour reproduire l’étude isolée, `npm.cmd run test:dynamic:render`. Cette seconde commande cherche 6 800 seeds sur une base neuve et peut produire cinq MP4. Elle conserve les réservations existantes et saute les candidats indisponibles.

## Direction éditoriale locale V2.9

Voir le [rapport, les comparaisons et les limites](docs/mission-009b.md). Conserver le démarrage PowerShell local et la fonction `Send-BounceJson` de la section suivante. Pour rechercher en priorité des V2 à trois, quatre et cinq balles, remplacer le JSON de découverte par `@{game='infection-mobile'; preset='advanced'; count=600; profile='suspense'}`. Les recherches historiques restent disponibles.

Après la recherche, ces commandes permettent d’examiner un classement V2 sans réservation. Omettre le filtre `run` en utilisant `@{}` pour consulter un échantillon de toute la bibliothèque.

```powershell
$ranking = Send-BounceJson 'vault/rank' @{run=$run.id}
if (!$ranking.items.Count) { throw 'Aucun candidat disponible' }
$ranking.items | Format-Table id,family,seed,clarity,@{Name='V2';Expression={$_.score.total}}
$candidateId = [guid](Read-Host 'Identifiant à examiner')
$review = Send-BounceJson "vault/$candidateId/rescore" @{}
$review.insights.contacts
$review.insights.moments
$review.score.parts
```

Le bloc suivant réserve le candidat puis lance la production. Choisir `plum`, `midnight` ou `cobalt`, ou transmettre un objet vide pour le choix local. Après une réservation, conserver le plan pour pouvoir soumettre la même configuration si la file refuse l’admission.

```powershell
$plan = Send-BounceJson "vault/$candidateId/direct" @{theme='midnight'}
$job = Send-BounceJson 'jobs' $plan.config ($h + @{'X-Bounce-Concept-Id'=$plan.conceptId})
do {
    Start-Sleep -Seconds 5
    $job = Invoke-RestMethod "$base/jobs/$($job.id)" -Headers $h
} while ($job.status -in @('queued','running'))
if ($job.status -ne 'completed' -or !$job.result.verified -or !$job.result.fullyDecoded) { throw "Échec de validation $($job.error)" }
$job.result
```

Dans n8n, importer [Editorial Production V2.12.2](workflows/bounce-lab-editorial-production.json) et associer les cinq nœuds HTTP au credential Header Auth **Bounce Lab Factory**. Conserver le déclencheur manuel. Le nœud **Proposition créative** accepte un objet vide ou des filtres `game`, `family` et `profile`, par exemple `{"family":"v2-4"}`. Classement V2 applique le jeu, la famille et le profil proposés. Direction applique le concept au titre et le thème à la présentation. Une exécution réussie produit un MP4 local et retourne ses métadonnées. Le workflow Seed Discovery reste indépendant.

Si un travail s’arrête sur `PREFLIGHT_MISMATCH`, ce workflow reprend le candidat suivant du même classement, avec la proposition initiale. Il tente au maximum cinq candidats. Le résumé indique le nombre de travaux acceptés par Factory, y compris si la liste est épuisée avec l’état `NO_COMPATIBLE_CANDIDATE`. Une autre erreur de production arrête le workflow. Chaque candidat passe le rejeu, la réservation et le précontrôle habituels.

Factory conserve les divergences dans SQLite avec la seed, l’empreinte de la configuration et de la conclusion attendue, les versions du moteur et de Node/V8, ainsi que l’identité de l’installation navigateur et la version observée. Le classement écarte les correspondances dans le même environnement. Les réservations et les diagnostics des travaux échoués restent dans l’historique.

Exécuter `npm.cmd run test:editorial` pour les tests locaux, ou `node tests/editorial-n8n.mjs` pour exécuter le workflow avec une Factory simulée dans l’image locale `n8nio/n8n:3.7.6`. Le test Docker utilise un conteneur temporaire isolé du réseau. Les rendus comparatifs de `npm.cmd run test:editorial:render` utilisent une base de test séparée. Les candidats déjà réservés ne sont pas rendus une seconde fois.

## Découverte de seeds et diversité V2.8

La [mission 009A](docs/mission-009a.md) détaille les mesures sur 7 500 simulations, les paramètres, la reprise, les deux rendus de contrôle et les limites statistiques. La recherche fonctionne localement avec Node.js 26 et SQLite. Aucun fournisseur IA n’est sollicité par ces routes.

Dans un premier terminal PowerShell, démarrer la Factory à la racine du projet. Utiliser le même jeton privé aléatoire de 32 octets en hexadécimal que pour le credential Factory.

```powershell
$secret = Read-Host "Jeton Factory" -AsSecureString
$env:BOUNCE_LAB_API_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
$env:BOUNCE_AI_PROVIDER = 'mock'
npm.cmd run factory
```

Dans un second terminal, lancer une première recherche sans rendu. Le serveur attribue un préfixe unique si `seed` est omis. Garder l’identifiant affiché pour une reprise.

```powershell
$secret = Read-Host "Jeton Factory" -AsSecureString
$token = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
$base = 'http://127.0.0.1:8787'
$h = @{ Authorization = "Bearer $token" }
function Send-BounceJson($route, $payload, $headers = $h) {
    $bytes = [Text.Encoding]::UTF8.GetBytes(($payload | ConvertTo-Json -Depth 20 -Compress))
    Invoke-RestMethod -Uri "$base/$route" -Method Post -Headers $headers -Body $bytes -ContentType 'application/json' -MaximumRedirection 0
}
$run = Send-BounceJson 'discoveries' @{ game='infection'; preset='advanced'; profile='auto'; count=2000; workers=2; batchSize=64; timeoutMs=1800000 }
$run.id
do {
    Start-Sleep -Seconds 5
    $run = Invoke-RestMethod "$base/discoveries/$($run.id)" -Headers $h
    Write-Host "$($run.status) $($run.completed)/$($run.options.count)"
} while ($run.status -eq 'running')
$run.summary | Format-Table family,tested,valid,eligible,median,blocked
if ($run.error) { throw $run.error }
$list = Invoke-RestMethod "$base/vault?run=$($run.id)&limit=20" -Headers $h
$list.items | Format-Table id,family,seed,duration,total,suspense,rarity
```

Les profils sont `classic`, `suspense`, `rare`, `experimental` et le choix automatique `auto`. La politique initiale est de 40/30/20/10. Une recherche peut légitimement terminer sans présélection. Pour interrompre une recherche active, exécuter `Invoke-RestMethod "$base/discoveries/$($run.id)" -Method Delete -Headers $h`. Pour reprendre, utiliser `$run = Send-BounceJson "discoveries/$($run.id)/resume" @{timeoutMs=3600000}` puis relancer la boucle. Les 20 dernières recherches sont consultables via `GET /discoveries`.

**Rendu facultatif** après examen manuel d’un candidat disponible. La sélection réserve le candidat une fois. Le MP4 est créé uniquement par la commande qui envoie le travail à `/jobs`.

```powershell
$candidateId = [guid](Read-Host "Identifiant du candidat retenu")
$candidate = Invoke-RestMethod "$base/vault/$candidateId" -Headers $h
$candidate.telemetry.end
$plan = Send-BounceJson "vault/$candidateId/select" @{}
$job = Send-BounceJson 'jobs' $plan.config ($h + @{'X-Bounce-Concept-Id'=$plan.conceptId})
do {
    Start-Sleep -Seconds 5
    $job = Invoke-RestMethod "$base/jobs/$($job.id)" -Headers $h
} while ($job.status -in @('queued','running'))
if ($job.status -ne 'completed' -or !$job.result.verified -or !$job.result.fullyDecoded) { throw "Échec de validation $($job.error)" }
$job.result
```

Dans n8n, importer [Seed Discovery](workflows/bounce-lab-seed-discovery.json), conserver le workflow inactif et associer aux trois nœuds HTTP le credential Header Auth **Bounce Lab Factory** existant. Le champ `Authorization` contient `Bearer` suivi d’un espace et du jeton. Lancer manuellement, ajuster le JSON du nœud Découvrir si nécessaire, puis consulter la sortie Seed Vault. Le workflow utilise `host.docker.internal:8787`, attend cinq secondes entre consultations, s’arrête après 372 contrôles et ne rend ni ne publie de vidéo. Adapter ensemble délai et plafond de consultations pour une longue recherche.

Les commandes `npm.cmd run test:discovery` et `npm.cmd run benchmark:discovery` lancent respectivement les tests et une étude isolée de 500, 2 000 puis 5 000 seeds. La commande facultative `node tests/discovery-render.mjs HORODATAGE` rend jusqu’à deux présélections de cette étude. Remplacer HORODATAGE par le nom numérique du dossier affiché par le benchmark.

## Production intelligente V2.7

Consulter [l’audit des 18 jeux, les scores et les mesures](docs/mission-008.md). La production intelligente valide la fin de partie avant encodage. Une prévisualisation de cinq secondes ou un export Studio à durée imposée ne vaut pas validation éditoriale.

### Premiers essais sous Windows

Utiliser Node.js 26 et le [démarrage PowerShell en mock](#premier-rendu-depuis-n8n) ci-dessous. Si une ancienne Factory occupe 8787, arrêter cette instance avec Ctrl+C dans son terminal puis la relancer depuis ce dépôt. Le projet reste sur 127.0.0.1. Dans un deuxième terminal, exécuter depuis la racine du dépôt le [script de production](examples/intelligent-production.ps1).

```powershell
$secret = Read-Host "Jeton Factory" -AsSecureString
$env:BOUNCE_LAB_API_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
try {
    .\examples\intelligent-production.ps1 -Game color-infection-v2 -Preset standard
} finally {
    Remove-Item Env:BOUNCE_LAB_API_TOKEN -ErrorAction SilentlyContinue
}
```

Pour la V1, préférer `-Game color-infection -Preset deep`. Le script envoie un concept, attend la recherche, vérifie la fenêtre par défaut, demande une seule vidéo, contrôle le résultat et recalcule le SHA-256 du MP4. Si la recherche échoue, il s’arrête sans lancer de rendu. La commande `npm.cmd run creative:history` affiche les derniers plans. Les MP4 et leurs manifestes sont sous `renders/factory/`.

### Workflow n8n V2.7

1. Dans n8n local, utiliser **Import from File** avec [bounce-lab-intelligent-production.json](workflows/bounce-lab-intelligent-production.json). Conserver les workflows 006 et 007 séparés.
2. Sélectionner le credential **Bounce Lab Factory** de type **Header Auth** sur **Plan créatif**, **Explorer**, **Recherche**, **Créer le travail** et **État**. L’adresse Docker est `http://host.docker.internal:8787`. Conserver l’en-tête supplémentaire `X-Bounce-Concept-Id` sur la création du travail.
3. Enregistrer en laissant le workflow inactif. Cliquer sur **Execute Workflow**. Le jeu est choisi par l’agent. Pour cibler la V2, mettre `{"mode":"production","search":true,"game":"color-infection-v2"}` dans **Plan créatif**.
4. Le nœud **Explorer** demande 500 candidats pour la V1 et 100 pour les autres jeux. Deux boucles bornées attendent la recherche (100 consultations espacées de 2 s) puis le rendu (960 consultations espacées de 5 s). Le résumé inclut le concept, la seed **retenue**, la durée, le score, l’issue, le nombre de candidats et les temps. Aucun déclencheur programmé ni publication.

### API authentifiée

Toutes les requêtes utilisent le Bearer de Factory. Les POST attendent du JSON UTF-8. Le mode mock reste le défaut. Une génération de plan peut appeler le fournisseur uniquement si l’opérateur l’a activé. La recherche ne contacte aucun fournisseur.

| Requête | Résultat |
|---|---|
| POST /creative/plan avec `{"mode":"production","search":true}` | 200, proposition non soumissible avec `requiresSearch: true`. La seed et la durée du modèle de base sont provisoires. Champ `game` facultatif |
| POST /searches avec `{"conceptId":"UUID_DU_PLAN","preset":"standard"}` | 202, identifiant de recherche, état, compteurs `completed` et `total`. 429 si une autre recherche tourne |
| GET /searches/:id | `running`, `completed` avec `plan` et `summary`, ou `failed` avec `error` |
| DELETE /searches/:id | Annule une recherche active et termine ses deux workers au maximum |
| POST /jobs | Envoyer uniquement le `plan.config` **du résultat de recherche** et le header `X-Bounce-Concept-Id` égal à `plan.conceptId`. Refus du brouillon, de toute modification et d’une seconde soumission |
| GET /jobs/:id | Attendre `completed`, vérifier `result.verified`, `fullyDecoded`, `outcome`, `resultFrames` et `searchId` |

La durée du fichier est `ceil(tickFinal / 120) + celebration`. L’arrondi à la seconde du schéma v1 ajoute moins d’une seconde de mouvement réel à la célébration. Le moteur et les positions continuent d’évoluer. L’enregistreur relève la première fin effective, compte les images de résultat encodées et compare l’issue à la pré-simulation avant la mise à disposition du fichier. Toute divergence empêche la publication locale. Le profil de production est `fullhd30`, le maximum vidéo de 90 s était déjà pris en charge par le schéma Studio v1.

Options de `POST /searches` en plus de `conceptId` :

| Option | Règle |
|---|---|
| preset, count | quick 25, standard 100 par défaut, deep 500. `count` entier positif plafonné par le preset |
| seed | Par défaut celle du brouillon. Sinon 1 à 100 caractères alphanumériques ASCII, tiret ou soulignement |
| vary, parameters | `vary: false` ne change que la seed. Par défaut, variations adaptées au jeu. `parameters` peut limiter les champs variables, par exemple `["speed","gravity"]` |
| minSeconds, maxSeconds | 65 et 87 par défaut, entiers ordonnés à partir de 5 pour les essais personnalisés |
| celebration, maxVideoSeconds | 3 et 90 par défaut. Célébration de 1 à 5 s. La somme du maximum de partie et de la célébration doit rester sous le plafond vidéo ou l’égaler |
| maxIdle, timeoutMs | 18 s sans progression par défaut (3 à 25). Délai de calcul de 120 000 ms par défaut (1 à 180 000) |

Le workflow et le script fournis exigent la fenêtre éditoriale standard. Les réglages courts servent aux essais. Les jeux sans fin sont exclus. La rotation automatique porte sur les deux Color Infection, Triangle Breaker et Hell Yeah v2. Les autres jeux avec fin peuvent être ciblés explicitement. Les plans et les titres sont en anglais, l’interface du Studio conserve sa langue.

`NO_VALID_CANDIDATE` indique l’absence de partie admissible. Examiner `summary.reasons` avant de choisir une autre seed de recherche ou un budget plus élevé. `SEARCH_CANCELLED`, `SEARCH_TIMEOUT` et `SEARCH_FAILED` ne lancent aucun rendu. Les 50 dernières recherches restent interrogeables en mémoire. Les lots terminés sont consignés dans la table SQLite `selections`, les résultats et le job sont liés par `conceptId` à `plans`. Les données restent sous `renders/creative/` hors Git.

### Compatibilité et tests

Le contrat historique `{"mode":"test"}` garde son aperçu de 5 s. Pour préserver les clients V2.6 qui exigent 65 s exactement, `{"mode":"production"}` sans `search:true` rend un **aperçu de compatibilité** marqué `preview:true`. Il recherche en interne une conclusion réelle de Color Infection V2 entre 57 et 62 s (100 candidats, 20 s maximum). Cet aperçu ne satisfait pas le minimum de partie de 65 s et ne doit pas être publié. Utiliser le nouveau workflow pour la production. Les exports libres du Studio, de la CLI et de `/jobs` sans association restent des outils manuels sans garantie de conclusion.

- `npm.cmd run test:intelligence` teste le classement, les erreurs, les workers, l’API et le workflow. Les contrôles unitaires des 19 modes font aussi partie de `npm.cmd run test:all`.
- `npm.cmd run benchmark:search` compare 25, 100 et 500 simulations, sans rendu, avec relevés CPU et RSS dans `renders/mission-008/`.
- `npm.cmd run test:intelligence:render` produit trois MP4 réels en mock, sous réserve de trouver des parties admissibles. Ce test utilise la base persistante et crée des médias locaux. Une absence de candidat est un échec explicite, sans vidéo de substitution.

## Bounce Lab Factory avec n8n

Factory exécute sur Windows une seule production MP4 à la fois, en utilisant le même moteur et la même validation que `npm run render`. Le serveur HTTP écoute exclusivement sur `127.0.0.1:8787`. Les fichiers restent dans le projet Windows. Le conteneur n8n n’a besoin ni d’un montage de fichiers ni de FFmpeg. Utiliser un terminal dans lequel `ffmpeg` et `ffprobe` sont accessibles et où Edge ou Chromium est déjà installé.

### Démarrage sécurisé sous PowerShell

Générer dans un gestionnaire de mots de passe une valeur aléatoire de 32 octets représentée par 64 caractères hexadécimaux. La conserver dans ce gestionnaire et dans le credential n8n. Ne pas écrire la valeur dans la commande, un fichier du projet, un workflow ou une capture de terminal. Exécuter ce bloc depuis la racine du dépôt.

```powershell
$secret = Read-Host "Jeton Factory" -AsSecureString
$env:BOUNCE_LAB_API_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
try {
    npm.cmd run factory
} finally {
    Remove-Item Env:BOUNCE_LAB_API_TOKEN -ErrorAction SilentlyContinue
}
```

Le jeton est transmis en mémoire via l’environnement du processus. Éviter les sessions partagées et les journaux de requêtes contenant les en-têtes HTTP. Factory retire cette variable de l’environnement avant de lancer les processus de production. Elle refuse un jeton absent, trop court ou trop répétitif. Arrêter avec Ctrl+C. Pour changer le jeton, redémarrer le service et mettre à jour le credential n8n. Le service ne lit pas de fichier .env pour démarrer.

### API et limites

L’en-tête `Authorization` doit contenir `Bearer`, une espace puis le jeton sur toutes les routes sauf la santé. La configuration se place directement dans le corps du POST en `application/json` UTF-8. Utiliser [l’exemple de cinq secondes](examples/plinko-fullhd30.json) sans enveloppe. Aucun chemin de sortie, échantillon local, programme ou URL de ressource n’est accepté.

| Méthode et route | Réponse |
|---|---|
| GET /health | 200 avec status ok, témoin de disponibilité du service HTTP |
| GET /games | 200, tableau des 19 jeux avec identifiant, nom et caractéristiques |
| GET /profiles | 200, tableau des quatre blocs export compatibles |
| POST /creative/plan | 200, CreativePlan v1 pour test ou production, sans lancer de rendu |
| POST /jobs | 202, travail avec id UUID, status queued et en-tête Location |
| GET /jobs/:id | 200, état, dates, progression, error et result. 404 si absent ou expiré |

Les états sont `queued`, `running`, `completed` et `failed`. Pendant le rendu, `progress.phase` passe par preparation, simulation, webm, mp4 et validation. Pour webm, `detail`, `completed` et `total` précisent l’étape et le nombre d’images. Certaines phases courtes peuvent se terminer entre deux consultations. En cas de succès, `result.video` et `result.manifest` sont des chemins relatifs Windows sous `renders/factory/`, accompagnés de sha256, bytes, encoder et totalMs. L’API ne sert pas les fichiers. En cas d’échec, consulter error et le diagnostic local éventuel dans le dossier .render-*.

- Un rendu actif et quatre en attente en FIFO. Les 100 derniers travaux terminés restent consultables en mémoire. Un redémarrage perd la file et les états HTTP, mais conserve les résultats et l’historique créatif sur disque. Un arrêt interrompt le rendu actif et abandonne la file.
- Corps limité à 32 Kio, 32 balles, 65 secondes sans sélection et jusqu’à 90 secondes avec sélection vérifiée, seed de 128 caractères et notes de 2 048 caractères au maximum. Délai de 15 minutes par rendu actif. Les échantillons locaux restent accessibles via la CLI. Les limites du studio restent inchangées.
- 400 pour JSON ou UTF-8 illisible, 401 pour jeton absent ou incorrect, 413 pour corps trop grand, 415 pour type refusé, 422 pour configuration ou ressource refusée, 429 pour file pleine avec Retry-After de cinq secondes. Ne pas rejouer automatiquement un POST dont le résultat est incertain, chaque acceptation crée un travail distinct.
- Factory impose libx264 pour éviter l’incompatibilité NVENC de cette machine. La CLI garde son choix automatique. La file limite cette instance de Factory, pas les commandes CLI séparées.

### Test PowerShell de cinq secondes

Dans un second terminal à la racine, saisir le même jeton. L’[exemple PowerShell](examples/factory.ps1) soumet Plinko Full HD, consulte l’état toutes les deux secondes, puis compare le SHA-256 du MP4 à l’API et au manifeste et vérifie le rapport de décodage.

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:8787/health'
$secret = Read-Host "Jeton Factory" -AsSecureString
$env:BOUNCE_LAB_API_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
try {
    .\examples\factory.ps1
} finally {
    Remove-Item Env:BOUNCE_LAB_API_TOKEN -ErrorAction SilentlyContinue
}
```

### Connexion de n8n dans Docker Desktop

1. Démarrer Factory sur Windows et ouvrir n8n sur http://localhost:5678. Dans un nœud HTTP Request, tester GET `http://host.docker.internal:8787/health` sans authentification. Sur ce poste, la connexion depuis le conteneur n8n a réussi avec l’écoute loopback. Dans le conteneur, localhost désigne le conteneur lui-même.
2. Créer un credential **Header Auth** dans n8n. Renseigner **Name** avec `Authorization` et **Value** avec le mot `Bearer`, une espace et le jeton. Ne pas mettre cette valeur dans les paramètres des nœuds. Restreindre l’accès au credential.
3. Utiliser **Import from File** pour [workflows/bounce-lab-factory.json](workflows/bounce-lab-factory.json). Le workflow est inactif et sans credential. Dans **Créer le travail** et **Consulter le travail**, sélectionner **Generic Credential Type → Header Auth** et le même credential.
4. Exécuter manuellement. Le premier HTTP Request envoie le JSON complet à POST /jobs. Après deux secondes, le second utilise GET `http://host.docker.internal:8787/jobs/{{ $json.id }}`. La boucle attend tant que le travail est queued ou running. La branche vraie de **MP4 validé** contient le résultat et la branche fausse remonte l’erreur. Le workflow ne lance aucune commande système.
5. Si le test de santé échoue sur une autre machine, vérifier d’abord Factory sur Windows puis la résolution de host.docker.internal dans Docker Desktop et les règles de sortie n8n. Garder l’écoute locale. Ne pas utiliser 0.0.0.0, désactiver le pare-feu, publier le port 8787 ou supprimer globalement les protections réseau de n8n.

Références utiles pour [le réseau Docker Desktop](https://docs.docker.com/desktop/features/networking/networking-how-tos/), [les credentials HTTP n8n](https://docs.n8n.io/integrations/builtin/credentials/httprequest/) et [l’import des workflows](https://docs.n8n.io/workflows/export-import/).

Lancer `npm run test:factory` pour les contrôles HTTP, la file et un vrai rendu de cinq secondes sur un port loopback éphémère. Ces tests génèrent leur propre jeton temporaire, sans modifier l’instance n8n.

## Agent créatif V2.6

### Premier rendu depuis n8n

Utiliser Node.js 26 (testé avec 26.15.1, SQLite intégré), les dépendances du verrou npm, FFmpeg, FFprobe et le navigateur déjà utilisés pour Factory. Après mise à jour des dépendances avec `npm.cmd ci`, arrêter l’ancienne instance de Factory dans son terminal avec Ctrl+C. Depuis la racine du dépôt, effectuer un premier essai sans clé OpenAI.

```powershell
$env:BOUNCE_AI_PROVIDER = 'mock'
$secret = Read-Host "Jeton du credential Bounce Lab Factory" -AsSecureString
$env:BOUNCE_LAB_API_TOKEN = [System.Net.NetworkCredential]::new('', $secret).Password
$secret.Dispose()
try {
    npm.cmd run factory
} finally {
    Remove-Item Env:BOUNCE_LAB_API_TOKEN,Env:BOUNCE_AI_PROVIDER -ErrorAction SilentlyContinue
}
```

1. Dans n8n local, importer [bounce-lab-creative-agent.json](workflows/bounce-lab-creative-agent.json) avec **Import from File**. Le [workflow Plinko](workflows/bounce-lab-factory.json) reste indépendant.
2. Ouvrir les trois nœuds HTTP Request **Plan créatif**, **Créer le travail** et **État**. Dans **Generic Credential Type → Header Auth**, sélectionner le credential existant **Bounce Lab Factory**. Le JSON indique son nom, sans identifiant propre à une installation. Seul le credential contient la valeur de l’en-tête `Authorization` au format `Bearer` suivi d’une espace et du jeton. Laisser aussi en place l’en-tête dynamique `X-Bounce-Concept-Id` du deuxième POST.
3. Enregistrer en laissant le workflow inactif. **Execute Workflow** produit une vidéo de cinq secondes. Contrôler le résumé, puis ouvrir le chemin relatif du MP4 sur Windows. Pour l’aperçu historique de 65 secondes uniquement, remplacer `{"mode":"test"}` par `{"mode":"production"}` dans **Plan créatif**. Le mode choisit la durée. Seul le serveur choisit le fournisseur.
4. Le workflow attend cinq secondes entre consultations, au maximum 960 fois, avec un délai global de 5 000 secondes. Il vérifie le rattachement au concept, le statut, le décodage intégral attesté par Factory, les chemins, la taille et la présence de l’empreinte. Une erreur HTTP interrompt l’exécution. Une expiration n’annule pas le job en cours. Aucun déclencheur planifié, publication ou nœud Execute Command.

### Contrat HTTP et choix créatifs

`POST /creative/plan` exige le même Bearer que `POST /jobs`. Envoyer exactement un champ `mode` en JSON UTF-8. Réponse 200 avec un **CreativePlan v1** directement dans le corps. Aucune vidéo n’est lancée par cette requête. Dans un deuxième terminal, après avoir défini le jeton comme dans le test PowerShell Factory, on peut reproduire les étapes HTTP suivantes. Ne pas relancer le POST de rendu si le résultat est incertain.

```powershell
$base = 'http://127.0.0.1:8787'
$headers = @{ Authorization = "Bearer $env:BOUNCE_LAB_API_TOKEN" }
$plan = Invoke-RestMethod "$base/creative/plan" -Method Post -Headers $headers -ContentType 'application/json' -Body '{"mode":"test"}'
$plan | ConvertTo-Json -Depth 10
$headers['X-Bounce-Concept-Id'] = $plan.conceptId
$body = [Text.Encoding]::UTF8.GetBytes(($plan.config | ConvertTo-Json -Depth 10 -Compress))
$job = Invoke-RestMethod "$base/jobs" -Method Post -Headers $headers -ContentType 'application/json' -Body $body
Invoke-RestMethod "$base/jobs/$($job.id)" -Headers $headers
```

Répéter uniquement le GET jusqu’à `completed` ou `failed`. L’en-tête de concept rend l’association unique et exige la configuration intacte. Sans cet en-tête, le contrat historique de `POST /jobs` demeure disponible sans rattachement.

| Champs de CreativePlan | Signification |
|---|---|
| schemaVersion, conceptId, name, game, seed, mode | Version 1, UUID attribué localement, nom, jeu et seed identiques à la configuration, format demandé |
| objective, visualHook, progression, rationale | Intention, question d’ouverture, déroulement et explication des réglages |
| difficulty, focusColor, expectedHighlight | Difficulté indicative, couleur initiale existante, seconde à partir de zéro, type et nombre d’événements simulés |
| config | Configuration complète du Studio v1, seule partie à transmettre dans le corps de POST /jobs |
| tiktok.title, tiktok.description, tiktok.hashtags | Suggestions éditoriales non publiées, sans prédiction d’audience |

Le module `scripts/creative/plan.mjs` combine le catalogue chargé par Vite, les exemples Plinko et deux variantes par jeu. Les 19 modes participent aux essais courts. La production intelligente sélectionne uniquement des jeux avec une fin. La séquence SQLite est réservée avant chaque consultation. Une demande échouée peut laisser un numéro inutilisé.

Chaque option associe seed, difficulté et réglages physiques. Rotation pour les anneaux et le laser, croissance pour Grow, fusion pour Merge Arena et barrières réglables pour Hell Yeah v2. Les modes scénarisés utilisent les voix des deux partitions locales identifiées comme originales, `walls-arpeggio` et `neon-piano`. Vérifier les droits avant toute diffusion. Sons synthétiques ou silence, aucun sample ni téléchargement. Les couleurs viennent des balles réellement initialisées. Le choix de couleur sert de repère éditorial. Le moteur conserve sa palette. Les textes et la difficulté sont des métadonnées, sans incrustation ni changement de règles.

Le fournisseur choisit dans ce vocabulaire fermé. Le serveur vérifie les valeurs, la couleur de la variante, le plan complet et les règles Factory. Il simule à 120 Hz et repère la seconde la plus dense en impacts, notes ou éliminations pour Knockout. Cette indication ne garantit ni résultat précis sur une autre plateforme ni qualité esthétique. Les deux modes utilisent le profil WebM intermédiaire `fullhd30`, puis le MP4 H.264/AAC de Factory à 1 080 × 1 920 et 30 images/s.

### Historique et diagnostic

`npm.cmd run creative:history` affiche les compteurs UTC du mois et les dix derniers plans de `renders/creative/factory.sqlite`. Cette base locale hors Git conserve les plans, l’empreinte SHA-256 de la configuration, une signature sans seed, le fournisseur, la version moteur, le job, son résultat et les champs réservés `publicationId` et `statisticsId`. Les fichiers sont dans `renders/factory/<jobId>.mp4` et `renders/factory/<jobId>.manifest.json`. Sauvegarder la base hors Git, Factory arrêtée. Ne pas purger tout `renders/` avec les vidéos. Un arrêt brutal peut laisser une association sans statut final. Vérifier les fichiers par jobId avant de demander un autre plan.

- 400 indique un JSON illisible ou un mode interdit. 401 indique un Bearer incorrect. 409 indique un concept inconnu, modifié ou déjà soumis. 413 indique un corps ou une entrée IA trop volumineux. 415 exige le type JSON.
- 422 indique un plan, une configuration ou une ressource invalide, ou un refus du modèle. 429 correspond à une file pleine pour les jobs ou à une limite d’utilisation pour les plans. Consulter l’historique avant de réessayer.
- 502 indique un fournisseur indisponible ou une réponse incomplète. Vérifier l’accès au modèle et sa compatibilité Structured Outputs. 503 peut signaler une clé, une base ou un compteur indisponible. 504 indique un timeout. Restaurer une base endommagée depuis une sauvegarde fiable. Ne pas supprimer le compteur pour débloquer les appels.
- En cas de port occupé, vérifier le terminal de Factory. Un GET /health réussi sur l’ancien service ne confirme pas la disponibilité de la nouvelle route. Dans Docker, utiliser `http://host.docker.internal:8787` et conserver l’écoute Windows sur 127.0.0.1.

### V2.13 — Critique vidéo indépendante

Le critique examine un travail Factory terminé à partir de son `jobId`. Il recalcule le SHA-256 du MP4, contrôle le manifeste et réutilise la preuve de décodage intégral. FFmpeg extrait entre 8 et 12 images, de l’ouverture au résultat. Le rejeu à 120 Hz aide à choisir les moments à examiner, avec les changements physiques et annotations attestés par le manifeste. Le JSON fournit les temps des images dans le MP4 et, quand ils sont connus, les ticks des événements.

```powershell
npm.cmd run test:critique
npm.cmd run critique:video -- 968ff27b-5507-4ef8-a543-893cace1a5c2
```

Remplacer l’identifiant d’exemple par celui d’un MP4 Factory présent sous `renders/factory/`, avec son manifeste et son entrée dans l’historique. La commande locale utilise toujours le mock. Pour utiliser Factory, démarrer le service comme d’habitude puis appeler la route avec son Bearer et un corps vide.

```powershell
$jobId = "968ff27b-5507-4ef8-a543-893cace1a5c2"
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8787/jobs/$jobId/critique" -Headers @{ Authorization = "Bearer $env:BOUNCE_LAB_API_TOKEN" }
```

En mode OpenAI configuré sur GPT‑6 Luna, Factory soumet les images et les preuves à Responses avec Structured Outputs. La critique réserve au plus une tentative sur le registre IA commun. Le plafond de texte couvre les données et le schéma, et la réservation ajoute le coût estimé des JPEG. En mock, le rapport porte sur les contrôles techniques et la télémétrie, et le contrôle visuel reste à faire. Les JPEG sont temporaires en mémoire. [GPT‑6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)

Le barème sur 100 donne 20 au suspense, 20 aux rebondissements, 15 à la lisibilité, 15 à l’accroche, 15 à la conclusion, 10 au rythme et 5 à l’originalité. Le rapport associe `ACCEPT`, `IMPROVE` ou `REJECT` à des raisons, des références d’images et des recommandations. Une contrainte de production invalidée ou un total inférieur à 50 donne `REJECT`. `ACCEPT` exige au moins 75 et des contrôles visuels et locaux satisfaisants. Les scores expriment une appréciation éditoriale. Les critiques sont conservées dans `renders/creative/factory.sqlite` et réutilisées pour le même job, la même version, le même fournisseur et la même empreinte. Les vidéos et le rapport restent locaux. Le lancement de la critique est manuel.

### V2.12 — Activation facultative d’OpenAI et budget

Le mock est le défaut, même en présence d’une clé. Le SDK officiel utilise la Responses API et les sorties structurées strictes, sans outils, avec `store: false`. En mode OpenAI, les demandes authentifiées de proposition ou de plan peuvent être facturées, y compris en mode test. Le statut se consulte localement. [Responses API](https://developers.openai.com/api/docs/quickstart) · [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)

En mode OpenAI, `POST /creative/direction` propose un concept, un triplet jeu/famille/profil et un thème parmi des choix fermés. Le menu utilise les familles prêtes et compatibles de la Seed Vault, les priorités locales et les configurations statiques ou dynamiques déjà validées. Il transmet des résumés de familles. Le classement V2, le rejeu, la réservation et les vérifications de conclusion restent locaux. Une famille devenue indisponible interrompt le workflow. Les légendes et événements visibles restent définis par le Director local. En mode mock, le workflow utilise les filtres manuels et la direction locale habituelle.

Depuis la racine du dépôt sous PowerShell, lancer `npm.cmd run openai:key:save` et saisir la clé à l’invite masquée. Échap annule. La clé est protégée par DPAPI dans `%LOCALAPPDATA%\BounceLab\openai.dpapi`. Le lanceur déchiffre ce fichier pour Factory lorsque le mode OpenAI est demandé. Exécuter `npm.cmd run creative:init` une seule fois si le registre payant n’a jamais été initialisé.

```powershell
npm.cmd run stop:all
$env:BOUNCE_AI_PROVIDER = 'openai'
npm.cmd run start:all
npm.cmd run status:all
```

Le statut affiche le fournisseur, le modèle et les quotas UTC. Pour autoriser **un seul appel potentiellement facturé**, lancer `npm.cmd run openai:probe` après vérification du statut. La commande affiche une proposition validée, avec zéro relance et sans réserver de candidat, lancer de recherche ni produire de vidéo. Pour revenir au mock, attendre la fin des exécutions n8n et des travaux en cours.

```powershell
npm.cmd run stop:all
Remove-Item Env:BOUNCE_AI_PROVIDER -ErrorAction SilentlyContinue
npm.cmd run start:all
npm.cmd run status:all
```

| Variable | Défaut et unité |
|---|---|
| BOUNCE_AI_PROVIDER | mock ou openai, au démarrage uniquement |
| OPENAI_API_KEY | facultative avec DPAPI, lue par le lancement direct `npm.cmd run factory` |
| BOUNCE_AI_MODEL | gpt-6-luna |
| BOUNCE_AI_DAILY / BOUNCE_AI_MONTHLY | plafonds locaux de 10 / 300 tentatives, calendrier UTC |
| BOUNCE_AI_BUDGET_USD | plafond local de 5 USD estimés par mois, 0 bloque les appels |
| BOUNCE_AI_INPUT_BYTES | 24 576 octets pour la requête sérialisée avec schéma, maximum 32 768 |
| BOUNCE_AI_OUTPUT_TOKENS | 1 024, maximum 4 096 |
| BOUNCE_AI_TIMEOUT_MS | 30 000 par tentative, maximum 90 000 |
| BOUNCE_AI_RETRIES | pour les plans historiques, 1 tentative supplémentaire sur erreur transitoire, de 0 à 2 |
| BOUNCE_AI_INPUT_USD / BOUNCE_AI_OUTPUT_USD | 0.10 / 0.50 USD par million de tokens pour Luna, les deux tarifs sont obligatoires pour tout autre modèle |

Chaque tentative réserve un appel et un montant avant le réseau dans une transaction SQLite exclusive en écriture. Les reprises du SDK sont désactivées. Réservation indicative sur la limite d’octets plus 1 024 tokens de marge et la sortie maximale. Les tokens d’entrée et sortie déclarés ajustent ensuite l’estimation. En l’absence d’usage exploitable, la réservation reste décomptée jusqu’à la fin du mois UTC. Un compteur absent, incohérent ou illisible bloque les appels. Ne pas partager plusieurs copies de la base pour un même budget.

Au tarif standard indiqué, 5 000 tokens d’entrée et 500 de sortie coûtent environ 0,00075 USD, soit 0,225 USD pour 300 tentatives de ce type. Le plafond porte sur l’estimation de cet agent. Consulter la consommation du projet OpenAI pour la facturation réelle. [Tarifs GPT‑6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna)

### Vérifications de l’agent

`npm.cmd run test:creative` vérifie le plan, les variantes, les quotas, le SDK avec transport simulé, l’API et le graphe n8n. `npm.cmd run test:creative:render` produit réellement deux MP4 locaux en mock (5 et 65 s), ajoute deux plans à l’historique et vérifie FFprobe, le décodage intégral, les empreintes et le manifeste. Les tests ne sélectionnent jamais OpenAI depuis l’environnement. Un contrôle statique du workflow ne valide pas les credentials ni son exécution dans n8n.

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

- `npm test` exécute Vitest sur le catalogue et les 19 jeux. Chaque simulation dure 1 200 pas à 120 Hz avec un Canvas simulé, puis le moteur est réinitialisé.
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
