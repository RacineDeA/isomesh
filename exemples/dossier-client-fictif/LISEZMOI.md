# Dossier client fictif

Tout est inventé (noms, adresses, numéro de série, règles) : ces fichiers servent à essayer l'import d'un dossier client complet et aux tests automatiques.

**À essayer :** Fichier › Importer › Dossier client complet, puis choisissez tous les fichiers de ce dossier d'un coup. Avec « Présentation propre, en deux pages » cochée, vous obtenez la page « Câblage physique » et la page « Réseaux et VLAN ».

| Fichier | Contenu |
|---|---|
| `pare-feu-sonicwall.exp` | Sauvegarde du pare-feu SonicWall : interfaces, objets, 11 règles |
| `access-rules.csv` | Les mêmes règles exportées en CSV : non reprises, puisqu'elles sont déjà dans le `.exp` |
| `VAL-SWI-001.cfg`, `VAL-SWI-002.cfg` | Switchs D-Link DGS-1520 (le premier est une pile de deux) |
| `VAL-SWI-003.cfg` | Switch Cisco IOS |
| `table-mac-*.txt` | Table MAC de chaque switch : elle dit qui est branché sur quel port |
| `postes-ad-dhcp.csv` | Inventaire AD + DHCP : noms, IP et adresses MAC |
