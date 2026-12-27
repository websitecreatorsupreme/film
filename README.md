# Ciné — tierlist et programme de films

Site statique (GitHub Pages) : classement de films en tierlist, programme de visionnage jour par jour, catalogue en grille avec affiches TMDB, export .ics.

## Données
- Le **catalogue** (419 films, fiches, humeurs, courants, acteurs) est dans `catalog.js`. Il est généré par `tools/build_catalog.py` à partir de `catalog.js` + `tools/cast.txt` + `tools/courants.py` (idempotent : relancer le script ne change rien tant qu'aucun film n'est ajouté).
- Le **classement et le planning** de l'utilisatrice sont dans `seed.json` (dépôt public, choix assumé) : à la première ouverture sur un appareil, `shim.js` les charge ; ensuite ils vivent dans le navigateur (localStorage) et sont sauvegardables avec Exporter → « Télécharger une sauvegarde ». Pour mettre `seed.json` à jour, remplacer son contenu par une sauvegarde récente (même format, champ `kind: "cine-backup"`). Exporter → « Charger les données du site » recharge `seed.json` sur un appareil existant.
- Ajouter des films : les ajouter dans `tools/build_catalog.py` (ligne FILMS `[id, titre, cinéaste, année, doc, split, attente, fiche, durée, rang initial]`, `-1` = va dans le bac « à classer »), compléter `tools/cast.txt` (`id:Acteur1,Acteur2`) et les humeurs/courants, relancer le script, mettre à jour le nombre de films dans les textes, puis pousser. Les données locales ne sont pas touchées : les nouveaux films arrivent dans le bac à classer.
- `programme.js` : logique du programme (planning, synchro avec le classement, nombre de films par jour, ICS, affiches). `index.html` : tierlist. `shim.js` : remplace l'API de stockage de l'artefact Claude d'origine.

## Cache
GitHub Pages met les fichiers en cache ~10 min et les navigateurs aussi : à chaque modification de `catalog.js`, `programme.js`, `programme.css` ou `shim.js`, changer le `?v=…` correspondant dans `index.html` (ex. `sed -i -E "s/\?v=[0-9]+/?v=$(date +%Y%m%d%H%M)/g" index.html`).
