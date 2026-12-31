# Bounce Lab V2.11 — exploitation locale

## Première installation sous Windows 11

Utiliser Node 26, Docker Desktop, le conteneur existant nommé n8n et les outils de rendu déjà installés. Ouvrir PowerShell dans le projet sous le compte habituel. Si PowerShell bloque npm.ps1, utiliser npm.cmd. Aucun changement de politique Windows ou droit administrateur n’est requis.

1. Attendre la fin des travaux et des recherches dans les anciens terminaux. Fermer l’ancienne Factory avec Ctrl+C dans son terminal. Une ancienne version ne connaît ni la preuve d’identité ni le statut protégé.
2. Préparer le token Factory déjà utilisé par le credential Header Auth de n8n, sans espace, saut de ligne ni préfixe Bearer.
3. Exécuter `npm.cmd run token:save`. Depuis V2.12, saisir le token à l’invite masquée, puis valider avec Entrée. Échap annule. Réserver la saisie à cette invite.
4. Lancer les commandes quotidiennes. Conserver le credential n8n tel quel si la valeur est inchangée.

La validation Factory exige 32 à 256 caractères parmi lettres ASCII, chiffres et . _ ~ + / - avec au moins huit caractères distincts et éventuellement un ou deux signes = finaux. La validation du format ne garantit aucune entropie.

Windows PowerShell chiffre avec ConvertFrom-SecureString sans clé fournie, via DPAPI du compte Windows. Le stockage est %LOCALAPPDATA%\BounceLab\factory.dpapi. Le lanceur déchiffre en mémoire par canal privé et transmet le token au superviseur par IPC. Les arguments et journaux ne contiennent aucune valeur. Les autres processus du même compte peuvent potentiellement déchiffrer le fichier. Protéger la session et désactiver la synchronisation du presse-papiers avant la copie si nécessaire.

Pour une rotation, arrêter les services gérés puis refaire token:save. Si la valeur change, mettre à jour le credential dans n8n. Pour supprimer la copie locale, lancer `npm.cmd run token:remove` et confirmer par OUI. Cela ne révoque aucune instance déjà active ni la variable BOUNCE_LAB_API_TOKEN, utilisée en secours si le fichier manque. La commande historique npm run factory utilise toujours son environnement.

## Utilisation quotidienne

```powershell
npm.cmd run start:all
npm.cmd run status:all
npm.cmd run stop:all
```

Le superviseur détaché vérifie les services locaux avant lancement. Docker Desktop est recherché sous LocalAppData puis Program Files. Le lanceur attend la réponse du moteur Docker local avant de démarrer le conteneur existant. Aucun téléchargement, création de volume ou changement de réseau. Le Studio écoute sur http://127.0.0.1:5173, n8n sur http://127.0.0.1:5678 et Factory sur http://127.0.0.1:8787/health. Conserver la liaison du conteneur à 127.0.0.1:5678. Les workflows existants restent manuels.

Le lanceur démarre Factory en mock par défaut. Depuis V2.12, il vérifie que le fournisseur d’une instance réutilisée correspond au mode demandé. Vérifier la ligne IA avant de lancer un workflow. GET /health reste public. Une réponse HMAC sur un nonce aléatoire permet au lanceur de vérifier que le serveur connaît le token avant GET /status authentifié. Le statut indique les travaux en file ou actifs, les recherches, les plans en cours et les entrées ready de la Seed Vault. Une valeur inconnue n’équivaut pas à zéro.

En cas de conflit, consulter status:all et identifier le propriétaire avec
```powershell
Get-NetTCPConnection -State Listen -LocalPort 5173,5678,8787 | Select-Object LocalAddress,LocalPort,OwningProcess
```
Fermer uniquement l’application identifiée depuis son interface si nécessaire. Pour un token incompatible, vérifier la rotation et le compte Windows. Les journaux docker.log, n8n.log, studio.log, factory.log et stack.log sous %LOCALAPPDATA%\BounceLab contiennent des événements de cycle de vie. Aucun flux brut des services n’y est recopié.

Depuis V2.12.3, le superviseur lance Studio et Factory dans deux processus Node détachés et garde un canal privé par processus. Seule Factory reçoit le token de service. Les journaux enregistrent les PID, les phases d’échec et, quand Node ou le superviseur peut les observer, les codes de sortie et signaux. Le processus encore actif journalise la perte du canal si le superviseur disparaît. Une terminaison forcée de tous les processus peut empêcher toute écriture finale.

stop:all contacte le superviseur via un canal nommé. Attendre la fin des travaux Factory avant de réessayer un arrêt refusé. Vérifier aussi les exécutions dans n8n, dont la file interne n'est pas inspectée. Seuls les services lancés par la session sont arrêtés. Pour n8n, l’identifiant et la date de démarrage doivent encore correspondre. Docker Desktop reste disponible pour les autres conteneurs. Après perte du superviseur, les services encore actifs sont traités comme préexistants au prochain démarrage.

## Reprise après interruption

Au démarrage de Factory après acquisition du port 8787, une transaction SQLite marque interrupted les productions queued ou running de la session précédente, les anciennes soumissions sans statut et les réservations Vault sans travail. Les résultats completed et failed restent intacts. Le journal factory_jobs conserve la configuration, le statut et le dernier instantané du travail. Une base inaccessible bloque le démarrage. Utiliser une seule Factory de production par base. Ne pas lancer les tests vidéo qui utilisent la base partagée pendant une reprise.

Consulter GET /jobs/:id avec le credential Factory et vérifier les MP4, manifestes et dossiers .render-* sous renders/factory. Une interruption entre publication et écriture SQLite peut laisser un fichier valide avec un état interrupted. Vérifier le manifeste, l’empreinte et le décodage avant toute décision. Aucune relance ni suppression automatique. Un concept déjà soumis demeure verrouillé. Une réservation sans jobId peut être soumise explicitement une fois avec sa configuration exacte. Les anciennes commandes sans concept antérieures au journal ne sont pas reconstructibles. Les découvertes disposent de leur reprise existante. Les recherches simples en mémoire doivent être relancées manuellement si nécessaire.

## Divergence et précontrôle

Le fichier tests/fixtures/divergence.json reprend la configuration du diagnostic .render-VNmhMV. Avec Node 26.15.1 et Edge 159.0.4402.78, Math.sin(-0.8513317354954779) vaut respectivement -0.7521586616571876 et -0.7521586616571877. Un écart de vitesse verticale existe dès l’initialisation. Le premier écart de position mesuré concerne la balle d’indice 7 au tick 254. Node conclut ORANGE WINS! au tick 8664, Edge reste sans conclusion à 9120. Dans une expérience de test uniquement, injecter les vitesses initiales de Node dans Edge restitue le résultat au tick 8664. Cette expérience isole le rôle des vitesses initiales sans établir qu’un unique appel explique tout l’écart. Une mise à jour des runtimes peut modifier cette observation. Conserver la seed et enquêter en cas de changement.

La recherche reste sous Node. Avant le WebM, le producteur rejoue la configuration sous Node et dans la page Playwright utilisée ensuite pour encoder, sans dessin ni synthèse sonore. Chaque passe contrôle la seed et les événements programmés, avec limite de 30 secondes vérifiée toutes les 120 itérations. La signature FNV sur 32 bits résume les états de vie, identifiants, couleurs, scores et compteurs d’impacts à chaque tick. Elle ne prouve aucune identité binaire des trajectoires. Les applications du calendrier, le premier résultat et son tick doivent aussi correspondre au plan lorsqu’il existe. Les aperçus sans plan peuvent rester sans conclusion.

PREFLIGHT_MISMATCH interrompt le travail sans WebM ni MP4. Le diagnostic failure.json conserve les observations disponibles et la sélection. Depuis V2.12.1, le workflow Editorial Production peut essayer le candidat suivant du même classement, dans la limite de cinq tentatives et avec un précontrôle complet par candidat. Les validations de résultat après rendu, FFprobe, décodage intégral et empreintes restent nécessaires. Le moteur 2.3.0 et les données de la Vault ne sont pas recalculés.

## Vérifications

- `npm run test:reliability` vérifie la divergence réelle, le diagnostic, SQLite, les services simulés, le contrôle d’accès et DPAPI avec des valeurs synthétiques.
- `npm run test:stack` requiert n8n déjà actif. `npm run test:stack -- --simulated` remplace Docker et n8n par des réponses de test. Les deux variantes utilisent de vrais processus Studio et Factory sur les ports 15574 et 15878, une base en mémoire et des travaux simulés. Elles vérifient le double démarrage, le refus pendant un travail, la survie du Studio après une panne Factory et l’arrêt sélectif.
- `npm run test:reliability:render` produit trois fichiers Full HD avec des seeds fixes sous renders/mission-010a. Lire preflight.ms et totalMs dans chaque manifeste.
- Conserver les suites historiques, npm run test:all et npm run build. Les rendus des suites creative et intelligence ajoutent des entrées locales.

Les commandes V2.12 d’enregistrement de la clé, d’activation explicite, de vérification des quotas et d’essai unique figurent dans le [README](../README.md#v212--activation-facultative-dopenai-et-budget).
