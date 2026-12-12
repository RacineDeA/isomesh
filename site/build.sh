#!/usr/bin/env bash
# Assemble le site GitHub Pages dans _site/ (ou dans le dossier passé en argument) :
#   /            page de présentation (site/index.html)
#   /demo/       l'application elle-même (app/index.html) : sans serveur, elle passe en mode local,
#                ouvre le schéma de démonstration et enregistre tout dans le navigateur du visiteur
#   /gifs/       les animations de docs/gifs
#   /img/        captures des nouveautés (site/captures.cjs) et image de partage
# Utilisé par .github/workflows/pages.yml, et en local pour prévisualiser : bash site/build.sh
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
rm -rf "$OUT"
mkdir -p "$OUT/demo" "$OUT/gifs" "$OUT/img" "$OUT/exemples"
cp site/index.html "$OUT/index.html"
cp docs/identite/logo-symbole.svg "$OUT/favicon.svg"
cp app/index.html "$OUT/demo/index.html"
cp docs/gifs/*.gif "$OUT/gifs/"
cp site/img/* "$OUT/img/"
cp exemples/inventaire-fictif.csv exemples/scan-nmap-fictif.xml "$OUT/exemples/"
node site/csp.js "$OUT/index.html" site
node site/csp.js "$OUT/demo/index.html" app
touch "$OUT/.nojekyll"
echo "Site assemblé dans $OUT/"
