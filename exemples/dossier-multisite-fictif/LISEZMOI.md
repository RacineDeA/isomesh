# Dossier client fictif de trois sites

Tout est inventé (noms, adresses, règles) : ces fichiers servent à essayer l'import d'un client qui a plusieurs sites, et aux tests automatiques.

**À essayer :** Fichier › Importer › Dossier client complet › « Un dossier… », puis choisissez ce dossier. Isomesh dessine une vue d'ensemble, les pages de chaque site et écrit la documentation.

| Dossier | Contenu |
|---|---|
| `SIEGE/` | FortiGate (deux accès Internet, trois VPN, DHCP) et deux switchs Cisco |
| `LYON/` | pfSense et switch D-Link |
| `DEPOT/` | Cisco ASA |

Erreurs glissées exprès, à retrouver dans la documentation du schéma : administration ouverte à Internet, bureau à distance publié, VLAN non transporté entre les deux switchs du siège, redirection sans règle, réseaux VPN différents entre le siège et Lyon, même réseau 192.168.1.0/24 à Lyon et au dépôt.
