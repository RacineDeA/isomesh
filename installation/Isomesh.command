#!/bin/bash
# Isomesh — double-cliquez sur ce fichier (macOS) pour lancer l'app en arrière-plan. La première fois : clic droit › Ouvrir.
cd "$(dirname "$0")/.."
if ! command -v node >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then echo "Installation de Node.js…"; brew install node
  else echo "Node.js est nécessaire : https://nodejs.org (version LTS), puis relancez ce fichier."; open https://nodejs.org; read -rp "Entrée pour fermer"; exit 1; fi
fi
bash installation/isomesh.sh start
echo; read -rp "Entrée pour fermer cette fenêtre (Isomesh continue en arrière-plan)"
