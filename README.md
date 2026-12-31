# Ciné — tierlist et programme de films

Site statique (GitHub Pages) : classement de films en tierlist, programme de visionnage jour par jour, catalogue en grille avec affiches TMDB, export .ics.

## Pages
Une adresse par page, en dossiers : `programmation/`, `catalogue/`, `tierlist/` (la racine redirige vers `programmation/` ; `ce-soir/` et `calendrier/` redirigent aussi). Les trois `index.html` sont **générés** : même application, seul `<body data-page="…">` change. Ne pas les éditer à la main : modifier les sources (`index.html` du dossier de travail, `programme.js`, `programme.css`, `theme.css`) puis regénérer avec le script de synchro (copie des fichiers, ajout de `shim.js`, versions `?v=…` et pages). Dans l'artefact Claude d'origine, la navigation se fait par ancres (`#programmation`, `#catalogue`, …).

## Données
- Le **catalogue** (419 films, fiches, humeurs, courants, acteurs) est dans `catalog.js`. Il est généré par `tools/build_catalog.py` à partir de `catalog.js` + `tools/cast.txt` + `tools/courants.py` (idempotent : relancer le script ne change rien tant qu'aucun film n'est ajouté).
- Le **classement et le planning** de l'utilisatrice sont dans `seed.json` (dépôt public, choix assumé) : à la première ouverture sur un appareil, `shim.js` les charge ; ensuite ils vivent dans le navigateur (localStorage) et sont sauvegardables avec Exporter → « Télécharger une sauvegarde ». Pour mettre `seed.json` à jour, remplacer son contenu par une sauvegarde récente (même format, champ `kind: "cine-backup"`). Exporter → « Charger les données du site » recharge `seed.json` sur un appareil existant.
- Ajouter des films : les ajouter dans `tools/build_catalog.py` (ligne FILMS `[id, titre, cinéaste, année, doc, split, attente, fiche, durée, rang initial]`, `-1` = va dans le bac « à classer »), compléter `tools/cast.txt` (`id:Acteur1,Acteur2`) et les humeurs/courants, relancer le script, mettre à jour le nombre de films dans les textes, puis pousser. Les données locales ne sont pas touchées : les nouveaux films arrivent dans le bac à classer.
- `programme.js` : logique du programme (planning, synchro avec le classement, nombre de films par jour, ICS, affiches). `index.html` : tierlist. `shim.js` : remplace l'API de stockage de l'artefact Claude d'origine.

## Cache
GitHub Pages met les fichiers en cache ~10 min et les navigateurs aussi : à chaque modification de `catalog.js`, `programme.js`, `programme.css` ou `shim.js`, changer le `?v=…` correspondant dans `index.html` (ex. `sed -i -E "s/\?v=[0-9]+/?v=$(date +%Y%m%d%H%M)/g" index.html`).


## Publier mon planning (même planning sur tous les appareils)

Le site garde les données de chaque appareil dans son navigateur. Pour les partager :

- **Séances → Publier** envoie le classement et le planning dans `seed.json` (commit sur ce dépôt, via l'API GitHub).
- Il faut un jeton GitHub (fine-grained, uniquement le dépôt `film`, permission *Contents : Read and write*), collé une fois par appareil. Il reste dans le navigateur (`localStorage`, clé `gh-token`) : **jamais dans le dépôt ni dans les sauvegardes**.
- À l'ouverture, un appareil déjà synchronisé et sans modification non publiée récupère automatiquement la version publiée si elle est plus récente. Un appareil avec des modifications non publiées n'est jamais écrasé sans confirmation.
- « Récupérer la version publiée » marche sans jeton.

## Abonnement au calendrier (iPhone / Mac)

`programme.ics` est le calendrier « films » auquel l'iPhone s'abonne (`webcal://websitecreatorsupreme.github.io/film/programme.ics`).
Le bouton « Publier » de l'appli le met à jour en même temps que `seed.json` ; `python3 tools/make_feed.py` le régénère depuis `seed.json`.

## Page TOP

`top/` : mes 10 films préférés (document `top/state`, `{ids:[10 identifiants ou null]}`). Il est inclus dans les sauvegardes et dans `seed.json` (clé `top`), donc publié par « Publier ».

## Tierlist par réalisateurs

La tierlist classe des **réalisateurs** (64 noms, dont une carte « Autres films (culture générale) »), pas des films. Plus un réalisateur est haut, plus tôt ses films passent au calendrier (dans l'ordre de sa liste, défini dans `catalog.js` → `DIRS`). « Synchroniser » reconstruit le programme à venir sur cette base et retire du calendrier les films des réalisateurs non classés (ils restent au catalogue).

L'ancienne tierlist par films est conservée : `archives/tierlist-films-2026-12-31.json` et le tag git `tierlist-films-v1` (code d'alors). Son document `tierlist/state` n'est pas supprimé ; le nouveau classement est dans `tierlist/dir` (clé `tierlistDir` dans `seed.json`).

### Ordre des films (par rang)

Dans la Tierlist, le bouton « Ordre des films » montre les films de chaque rang. Par défaut : réalisateurs dans l'ordre du classement, films de chacun « incontournables d'abord » (ordre `ESS` dans `prog/dirs/ess.py`, copié dans `catalog.js` → `DIRS`). On peut y glisser un film vers un autre rang (ou hors programme) et le réordonner. Les retouches sont dans le document `tierlist/films` (`tierlistFilms` dans `seed.json` : `seq` = films par rang, `moves` = film → rang, -1 = hors programme). « Revenir à l'ordre automatique » les efface. Si on change le rang d'un réalisateur, ses films suivent, sauf ceux déplacés à la main.
