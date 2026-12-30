# Configurations d'équipements fictives

Exemples pour essayer l'import « Configurations d'équipements » (menu Importer, ou glisser plusieurs fichiers sur l'accueil).
Tout est inventé : noms, adresses (plages de documentation 192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24 et réseaux privés) et « secrets ».
Les faux secrets (`SECRET-…`, `ENC …`) servent aux tests : ils ne doivent jamais apparaître dans le schéma importé.

| Site | Fichiers |
|---|---|
| Siège | `FW-01-fortigate.conf` (FortiGate), `SW-CORE-ios-xe.txt` (Cisco Catalyst 9300), `SW-ETAGE1-ios.txt` (Cisco IOS), `SW-ETAGE2-dlink.cfg` (D-Link DGS-1210, ancienne syntaxe ; le même en sauvegarde binaire de la page web : `SW-ETAGE2-dlink-web.bin` en clair entre des octets binaires, `SW-ETAGE2-dlink-gzip.bin` compressé) |
| Agence | `FW-AGENCE-pfsense.xml` (pfSense), `SW-AGENCE-dgs1510.txt` (D-Link DGS-1510, syntaxe standard) |
| Datacenter | `FW-DC-asa.txt` (Cisco ASA), `SW-DC-nxos.txt` (Cisco Nexus) |
| Routes et NAT | `RT-AGENCE-ios.txt` (routeur Cisco ISR : routes statiques vers l'entrepôt et vers un site partenaire par tunnel, NAT sortant, redirection de port et NAT 1:1, sans règle de filtrage), `FW-NAT-fortigate.conf` (FortiGate : IP virtuelles publiées en DMZ, pool de NAT sortant, route vers un objet d'adresse et route par un tunnel IPsec) |
| Autres | `FW-JUNIPER-srx.conf` (Juniper SRX), `FW-SONICWALL.txt` (SonicWall SonicOS, `show current-config`), `FW-SONICWALL-export.exp` (le même en sauvegarde .exp « Export Settings »), `SW-ATELIER-dgs1520.txt` (D-Link DGS-1520 empilé, seul : sa passerelle est déduite), `SW-WIFI-dgs1520.txt` (D-Link DGS-1520 avec des VLAN Wi-Fi sans adresse IP : une zone par VLAN quand même), `SW-ATELIER-dgs1210-snmp.bin` (config.bin d'un DGS-1210-26 en firmware 4.00 : en-tête du modèle puis liste de valeurs SNMP compressée, format reconstitué d'après un vrai fichier, valeurs inventées), `SW-DEPOT-procurve.cfg` (HPE ProCurve / ArubaOS-Switch qui route : ports à lettre, VRRP, ACL, DHCP ; les autres exemples HPE Aruba sont dans `../dossier-aruba-fictif/`) |

Importez les fichiers d'un même site ensemble : les liaisons entre équipements sont déduites des descriptions d'interfaces et des réseaux partagés.
