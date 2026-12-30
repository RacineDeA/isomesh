# Dossier client fictif : switchs HPE Aruba

Tout est inventé (noms, adresses, règles, secrets) : ces fichiers servent à essayer l'import des configurations HPE Aruba, et aux tests automatiques.
Ils sont écrits d'après la documentation HPE et des extraits publics, pas copiés d'un équipement réel.

**À essayer :** Fichier › Importer › Dossier client complet › « Un dossier… », puis choisissez ce dossier.

| Fichier | Contenu |
|---|---|
| `SW-COEUR-A.txt`, `SW-COEUR-B.txt` | Paire VSX de switchs AOS-CX (6300M) : agrégats, VLAN, passerelles virtuelles (active-gateway et VRRP), ACL avec groupes, routes statiques, DHCP |
| `SW-ETAGE1.cfg` | Pile de deux ArubaOS-Switch (2930M) : ports `1/1` à `2/52`, agrégat `Trk1` |
| `SW-ATELIER.cfg` | ArubaOS-Switch seul (2530) : ports `1` à `52` |

Un cinquième exemple, `../configs-fictives/SW-DEPOT-procurve.cfg`, est un ancien châssis ProCurve qui route : ports à lettre (`A1`), VRRP, ACL, DHCP.
