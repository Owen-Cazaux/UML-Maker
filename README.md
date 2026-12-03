# UML-Maker
Application pour faire des diagrammes UML

L'application doit être local, et parfaitement fonctionner localement.

Fonctionnement : 

Pour les diagrammes UML suivants :
- Diagramme de cas d'utilisatation
- Diagramme d'activité
- Diagramme de séquence
- Diagramme de classe
- Diagramme de déploiement


L'application doit permettre de faire chacun de ces diagrammes de manière personnalisé, simple et très rapide.

Les visuels des éléments de chaques diagrammes doivent respecter le modèle des éléments UML
L'application doit détecter lorsqu'un schéma ne respecte pas les normes UML

technologie : 
  - React
  - node.js

Concernant les exports, l'application doit pouvoir exporter les schéma dans un format que l'application sera capable de rouvrir 
elle doit également pouvoir les exporter en PDF et en PNG



---

## Installation et lancement

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
npm install      # une seule fois
npm start        # compile l'application puis l'ouvre sur http://localhost:3001
```

Pour développer (rechargement à chaud) : `npm run dev` puis ouvrir http://localhost:5173.

| Commande            | Rôle                                                         |
| ------------------- | ------------------------------------------------------------ |
| `npm start`         | Compile et lance l'application locale (port 3001)            |
| `npm run dev`       | Serveur Node + Vite en mode développement                    |
| `npm test`          | Tests unitaires (règles UML, syntaxe, format de fichier)     |
| `npm run typecheck` | Vérification TypeScript                                      |

Tout fonctionne hors ligne : le serveur écoute uniquement sur `127.0.0.1` et
enregistre les diagrammes dans le dossier `diagrams/` du projet (modifiable avec la
variable d'environnement `UML_MAKER_DATA` ; le port avec `UML_MAKER_PORT`).

## Utilisation

- **Accueil** : créer un diagramme (ou partir d'un exemple), rouvrir un diagramme
  enregistré, ouvrir un fichier `.umlmaker` (bouton ou glisser-déposer). La liste
  affiche une miniature de chaque diagramme ; on peut la filtrer (recherche `Ctrl+F`,
  sans tenir compte des accents), par type, et la trier (date, nom, type).
- **Créer un élément** : glisser depuis la palette, cliquer dans la palette puis sur le
  canevas, touches `1` à `9`, ou **double-clic sur le fond** (élément principal du diagramme).
- **Relier** : sélectionner un élément puis glisser la pastille **+** vers un autre
  élément. Le type de lien UML est choisi automatiquement (association, inclusion,
  réalisation, flot…) ; on peut forcer un type dans la palette ou le changer ensuite
  dans les propriétés. Relâcher dans le vide crée l'élément suivant.
- **Séquence** : glisser le long d'une ligne de vie vers une autre crée un message à
  cette hauteur ; les barres d'activation, créations («create») et destructions (X)
  sont calculées automatiquement.
- **Modifier un texte** : double-clic (nom, compartiment d'attributs ou d'opérations,
  garde d'un flot, nom d'un message) ou panneau de propriétés.
- **Mise en forme** :
  - des **guides d'alignement** (lignes roses) apparaissent pendant un déplacement et
    aimantent les bords et centres des autres éléments (`Alt` pour les ignorer) ;
  - **Ranger** (`Ctrl+Maj+L`) réorganise tout le diagramme selon son type (héritage de
    haut en bas, acteurs face à leurs cas, couloirs d'activité, messages régulièrement
    espacés…), annulable avec `Ctrl+Z` ;
  - **couleurs** de fond et de bordure par élément (ou pour toute une sélection) dans
    le panneau de propriétés ;
  - **mini-carte** en bas à droite pour naviguer, et **mode sombre** (boutons de la
    barre d'outils et de l'accueil).
- Raccourcis : `Suppr`, `Ctrl+Z`/`Ctrl+Y`, `Ctrl+C`/`V`/`D`, `Ctrl+A`, flèches,
  `F2`, `Ctrl+Maj+L` (ranger), `Ctrl+molette` (zoom), `Espace`+glisser (déplacement),
  `Alt` (sans magnétisme).
- L'enregistrement est **automatique**.

### Syntaxe des membres de classe

```
attribut  : [+|-|#|~] [/]nom [: Type] [[multiplicité]] [= défaut] [{static}]
opération : [+|-|#|~] nom(param : Type, …) [: TypeRetour] [{abstract}] [{static}]
```

## Conformité UML

Le panneau **Conformité UML** vérifie le diagramme en continu ; les éléments fautifs
sont entourés (rouge : erreur, orange : avertissement) et un clic sur un problème le
sélectionne. Beaucoup de problèmes ont un bouton **Corriger** (ajouter le nœud
initial ou final, remplacer un lien non conforme, renommer une classe en
`PascalCase`, saisir le nom manquant…) et **Tout corriger** applique d'un coup les
corrections automatiques. Exemples de règles vérifiées :

- **Tous** : liens autorisés selon les types d'éléments, héritage circulaire, éléments sans nom, doublons.
- **Cas d'utilisation** : pas d'association acteur–acteur, acteur hors du système, include/extend entre cas uniquement, inclusions circulaires, éléments isolés.
- **Activité** : un nœud initial (sans flot entrant, un seul sortant), nœuds finaux sans sortie, décision (1 entrée, ≥ 2 sorties gardées, un seul `[else]`), fusion, fork/join, flots d'objet, nœuds inaccessibles.
- **Séquence** : retours sans appel synchrone, messages avant création ou après destruction, création multiple, opérandes de fragments (`alt`, `opt`, `loop`…).
- **Classe** : syntaxe des attributs et opérations, multiplicités, héritage classe → interface (réalisation attendue), multiplicité du composite, classe abstraite.
- **Déploiement** : chemins de communication entre nœuds, artefacts non déployés, imbrication équipement / environnement d'exécution.

## Exports

- **Fichier `.umlmaker`** (JSON) : rouvrable dans l'application (bouton « Ouvrir un fichier »).
- **PNG** haute résolution, **PDF** vectoriel (texte sélectionnable), **SVG**.
- **PDF groupé** depuis l'accueil : cocher plusieurs diagrammes (ou ajouter des
  fichiers `.umlmaker`) pour les réunir dans un seul PDF, avec page de garde,
  sommaire cliquable, signets et numéros de page.

## Architecture

```
server/index.ts        API REST locale (Express) + service de l'application compilée
src/model/             types, registre des éléments UML, géométrie, séquence, format de fichier
src/validation/        règles de conformité UML (une par type de diagramme) + tests
src/render/            dessin SVG des formes et liens UML (partagé éditeur / exports)
src/editor/            canevas, palette, propriétés, panneau de conformité
src/export/            exports PNG / PDF / SVG / .umlmaker
src/home/              écran d'accueil
```
