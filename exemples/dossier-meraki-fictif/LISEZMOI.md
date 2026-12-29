# Dossier client fictif avec des switchs Meraki

Tout est inventé (noms, adresses, numéros de série, règles) : ces fichiers servent à essayer l'import d'exports Meraki et aux tests automatiques.

**À essayer :** Fichier › Importer › Dossier client complet › « Un dossier… », puis choisissez ce dossier (ou glissez-le sur le schéma).

| Fichier | Contenu |
|---|---|
| `Meraki/ORME/Inventaire.json` | Réponse de l'API Meraki `GET /organizations/{id}/devices` : 3 switchs, 3 bornes |
| `Meraki/ORME/Ports-<série>.json` | `GET /devices/{série}/switch/ports` : description, VLAN et état de chaque port |
| `Meraki/ORME/Voisins-<série>.json` | `GET /devices/{série}/lldpCdp` : ce que chaque port voit en LLDP et CDP |
| `Meraki/ORME/Stacks.json`, `Agregations.json` | `GET /networks/{id}/switch/stacks` et `/switch/linkAggregations` |
| `Meraki/SIMULATION/` | Données de démonstration sans vrai numéro de série : ignorées à l'import |
| `pare-feu-sonicwall.exp` | Paire SonicWall en haute disponibilité, WAN en PPPoE, objets par adresse MAC, redirections limitées à un prestataire |
| `startup-config.cfg`, `lldp_neighbors.txt` | Switch D-Link DGS-1510 et ses voisins LLDP, sans nom d'équipement dans le nom du fichier |

Le numéro de série doit figurer dans le nom des fichiers de ports et de voisins : l'API ne le répète pas dans leur contenu.
