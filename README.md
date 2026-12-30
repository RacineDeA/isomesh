<p align="center">
  <img src="docs/banner.svg" alt="Isomesh — schémas d'infrastructure isométriques, collaboratifs et auto-hébergés" width="100%">
</p>

<p align="center">
  🇫🇷 Français · <a href="README.en.md">🇬🇧 English</a>
</p>

<p align="center">
  <a href="#-nouveautés-de-la-version-22"><img alt="Version 2.2" src="https://img.shields.io/badge/version-2.2-F59E0B?style=for-the-badge"></a>
  <a href="https://github.com/RacineDeA/isomesh/stargazers"><img alt="Étoiles sur GitHub" src="https://img.shields.io/github/stars/RacineDeA/isomesh?style=for-the-badge&logo=github&logoColor=white&label=%C3%A9toiles&color=FACC15&cacheSeconds=3600"></a>
  <a href="https://github.com/RacineDeA/isomesh/releases"><img alt="Téléchargements" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FRacineDeA%2Fisomesh%2Fcompteurs%2Ftelechargements.json&style=for-the-badge&logo=github&logoColor=white&label=t%C3%A9l%C3%A9chargements&color=22C55E&cacheSeconds=3600"></a>
  <a href="https://github.com/RacineDeA/isomesh/pkgs/container/isomesh"><img alt="Téléchargements de l'image Docker" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FRacineDeA%2Fisomesh%2Fcompteurs%2Fdocker.json&style=for-the-badge&logo=docker&logoColor=white&cacheSeconds=3600&label=image%20docker"></a>
  <a href="#-installation"><img alt="Installation" src="https://img.shields.io/badge/installation-30_secondes-22D3EE?style=for-the-badge"></a>
  <img alt="Zéro dépendance" src="https://img.shields.io/badge/d%C3%A9pendances-0-4F6EF7?style=for-the-badge">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-amd64_%7C_arm64-2496ED?style=for-the-badge&logo=docker&logoColor=white">
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-A78BFA?style=for-the-badge">
  <a href="https://github.com/sponsors/RacineDeA"><img alt="Soutenir le projet" src="https://img.shields.io/badge/soutenir-GitHub_Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white"></a>
</p>

<p align="center">
  <b>Dessinez votre infra en 3D isométrique, à plusieurs, en temps réel.</b><br>
  Réseau, serveurs, baies, cloud, Kubernetes : un schéma beau <i>et</i> utile — fiches techniques, plan IP, analyse de pannes, runbook.<br>
  Un seul fichier HTML, un petit serveur Node.js sans dépendance, vos données restent chez vous.
</p>

<p align="center">
  <img src="docs/gifs/hero.gif" alt="Accueil des projets, ouverture d'un schéma et navigation entre les pages" width="92%">
</p>

---

## 🆕 Nouveautés de la version 2.2

- ⇄ **Comparer avec un nouveau scan** : réimportez un scan Nmap ou un inventaire CSV sur un schéma existant ; les nouveaux équipements, ceux qui ont changé (IP, nom, OS…) et ceux qui ont disparu s'affichent en couleur, à accepter ou refuser un par un ([mode d'emploi](#-garder-le-schéma-à-jour))
- 🕓 **Comparer une version** : depuis l'historique, le schéma montre ce qui a changé depuis une version (vert, orange, rouge) et **qui l'a fait**
- 🔑 **Clés d'accès (passkeys)** : connexion sans mot de passe avec l'empreinte, le visage ou le code PIN de l'appareil, insensible à l'hameçonnage
- 💻 **Appareils connectés** : chaque session listée dans « Mon compte », déconnexion à distance, alerte quand le compte se connecte depuis une adresse inhabituelle
- 🏢 **Connexion d'entreprise (SSO OpenID Connect)** : Microsoft Entra ID, Google Workspace, Keycloak, Authentik… avec des droits qui suivent les groupes ([mise en place](#-connexion-dentreprise-sso))
- 🧱 **Matrice des flux entre zones** : qui parle à qui, sur quels ports et pourquoi, contrôlée selon les recommandations de l'ANSSI et confrontée au schéma ([détails](#-matrice-des-flux-entre-zones))
- 🔌 **Import de sorties d'équipements** : collez (ou choisissez en fichier) un `show cdp neighbors`, un `show lldp neighbors`, une table ARP ou une table MAC, les voisins et les liaisons sont déduits, ports compris
- 💾 **Sauvegardes chiffrées** planifiées, vérifiables et restaurables en un clic, y compris sur un serveur neuf ([détails](#-sauvegardes-chiffrées))
- 🔗 **Journal d'audit infalsifiable** : chaque ligne est scellée avec l'empreinte de la précédente, un bouton vérifie la chaîne
- 🔏 **Distribution signée** : image Docker signée avec cosign, avec son SBOM ; installeurs publiés avec des empreintes SHA-256 signées ([vérifier](#verifier))
- 🧪 **Imports testés avec des fichiers piégés** : des milliers de CSV, XML, JSON et sorties d'équipements abîmés à chaque version

## 🆕 Nouveautés de la version 2.1

- 👥 **Collaboration plus vivante** : quand quelqu'un déplace un élément, les autres le voient bouger pendant le glissement, et la fiche indique « … modifie cet élément »
- 🔎 **Plans lisibles en vue d'ensemble** : titres de zone toujours lisibles, adresses IP masquées de loin et réaffichées en zoomant, infobulles qui n'apparaissent plus au simple survol
- 🛰 **Plans générés plus compacts** depuis un scan Nmap ou un inventaire CSV
- 🧰 **Outils à portée de main** dans le panneau de droite : inventaire, plan IP, baies, documentation, scènes, analyse réseau ; le bouton des contrôles affiche le vrai décompte
- 🗄 **Démo enrichie** avec une baie et une documentation liée

## 🆕 Nouveautés de la version 2.0

- 🛰 **Plan généré automatiquement** depuis un scan Nmap ou un inventaire CSV
- 🗂 **Import d'un schéma Microsoft Visio** (`.vsdx`) : le plan est redessiné en isométrique, une page par page Visio
- 🧾 **Import de configurations d'équipements** (Cisco, FortiGate, pfSense, OPNsense, Juniper, SonicWall, D-Link, HPE Aruba) : l'infrastructure dessinée d'un coup, règles de pare-feu comprises dans la matrice des flux
- 🗺 **Vue 2D à plat**, en plus de la vue isométrique
- 📁 **Dossiers et sous-dossiers**, personnels ou d'équipe, et **dossiers réservés** visibles seulement de leurs membres
- 👥 Page **« Équipe et droits »** pour gérer rôles et accès ; un nouveau schéma est privé par défaut
- 🔑 **Double authentification** (TOTP et codes de secours), facultative ou exigée par l'administrateur
- 📜 **Journal d'audit** plus lisible, **notifications** qui disent ce qui a changé
- 🗑 **Corbeille** de 30 jours
- 📘 **[Guide complet en PDF](docs/Guide-Isomesh.pdf)** (59 pages)
- 🧹 Une trentaine de corrections après un test complet sur une ESN fictive

Déjà installé ? Voir [Mettre à jour](#-mettre-à-jour) : vos comptes et vos schémas sont conservés.

---

## ✨ En bref

| | |
|---|---|
| 🧊 **Isométrique et vivant** | Près de 70 icônes 3D (réseau, serveurs, cloud, sécurité, Kubernetes…), zones VLAN/DMZ, liaisons typées (fibre, Ethernet, Wi-Fi, VPN, 4G/5G) avec paquets animés. |
| 👥 **Collaboratif en temps réel** | Curseurs nommés des collègues, sélections partagées, mode « suivre », avatars, notifications, commentaires. |
| 🗺 **Vue ISO ou 2D** | Chaque page s'affiche en isométrique ou à plat (plan réseau classique), d'un clic sur **ISO / 2D** ou avec la touche `D`. |
| 📁 **Dossiers et corbeille** | Arborescence de dossiers et sous-dossiers (panneau affichable au choix), personnels ou d'équipe, convertibles à tout moment par les comptes autorisés, rangement par glisser-déposer. **Dossiers réservés** (un par client, par exemple) : visibles seulement de leurs membres, qui ont leurs droits sur tout ce qui est rangé dedans. Un schéma supprimé reste 30 jours dans la corbeille, restaurable en un clic. |
| 🛰 **Plan généré automatiquement** | Importez un scan **Nmap** ou un inventaire **CSV** : zones par VLAN ou sous-réseau, switchs, passerelles et liaisons sont déduits. Pour essayer : [inventaire CSV](exemples/inventaire-fictif.csv) et [scan Nmap](exemples/scan-nmap-fictif.xml) fictifs. |
| 🗂 **Import Visio** | Importez un dessin **Microsoft Visio** (`.vsdx`) : chaque page Visio devient une page Isomesh, la disposition est conservée. Les formes réseau deviennent des équipements (icône d'après la forme et son texte, IP, nom, OS et constructeur repris des données de forme), les connecteurs des liaisons (fibre, Wi-Fi, WAN… devinés d'après leur texte), les conteneurs et grands cadres des zones. Pour essayer : [dessin Visio fictif](exemples/schema-visio-fictif.vsdx). Un ancien `.vsd` doit d'abord être réenregistré en `.vsdx` dans Visio. |
| 🧾 **Import de configurations** | Choisissez les configurations de vos équipements (une par fichier, plusieurs d'un coup, ou glissées sur l'accueil) : **Cisco** IOS / IOS-XE / NX-OS / ASA, **Fortinet** FortiOS, **pfSense** et **OPNsense** (`config.xml`), **Juniper** Junos (accolades ou `display set`), **SonicWall** SonicOS (`show current-config` ou sauvegarde `.exp`), **D-Link** (DES / DGS, ancienne et nouvelle syntaxe), **HPE Aruba** (ArubaOS-Switch / ProCurve et AOS-CX, `show running-config`). Le schéma est dessiné en étages (Internet, pare-feu, routeurs, cœur, accès) : une zone par réseau ou VLAN, les machines connues (objets d'adresse, réservations DHCP) dans leur zone, les liaisons déduites des descriptions d'interfaces (avec les ports des deux côtés), des sous-réseaux partagés et des VLAN transportés. Les **routes statiques** dessinent les réseaux distants (zone et nuage reliés à leur passerelle : équipement importé, routeur déduit en pointillés, ou tunnel VPN) ; le **NAT** (redirections de ports, IP virtuelles, NAT 1:1 et sortant) est listé dans la fiche de l'équipement, et les flux vers une adresse publique traduite visent le serveur interne, la traduction écrite dans leur justification. Les politiques de pare-feu et les ACL appliquées aux interfaces remplissent la **matrice des flux** ; le bouton « Importer des règles de pare-feu… » de la matrice les ajoute aussi à un schéma existant, sans doublon. L'analyse se fait dans le navigateur : rien n'est envoyé ailleurs, et mots de passe, clés, secrets partagés et communautés SNMP ne sont jamais repris. Pour essayer : [configurations fictives](exemples/configs-fictives/). |
| 🗄 **Vue baies** | Élévation des racks au U près : glisser-déposer, taux de remplissage, détection des chevauchements. |
| 🔌 **Ports des switchs** | 8 à 96 ports + SFP, façade qui montre ce qui est branché sur chaque port, ports en double signalés. |
| 📘 **Documentation liée** | Un runbook Markdown par schéma, avec des `[[références]]` cliquables vers les équipements. |
| 🔎 **Vraiment utile** | Fiches CMDB, plan d'adressage IP, contrôles automatiques, analyse des points uniques de défaillance et simulation de pannes. |
| 🎬 **Présentable** | Scènes, mode présentation cinématique, pointeur laser, liens de consultation sans compte, intégration en iframe. |
| 🔐 **Sérieux sur la sécurité** | CSP stricte, scrypt, CSRF, journal d'audit, droits par schéma, anti-SSRF. Voir [docs/SECURITE.md](docs/SECURITE.md). |
| 🌐 **Français ou anglais** | Toute l'interface, les modèles et le tutoriel, dans la langue du navigateur ; le bouton 🌐 permet de changer. |
| 📦 **Zéro dépendance** | Aucun `npm install`. Fonctionne même sans serveur : ouvrez `app/index.html`. |

---

## 🚀 Installation

### Quelle méthode choisir ?

| Votre situation | Méthode | Durée |
|---|---|---|
| Un serveur (ou un PC) qui a **Docker**, pour toute une équipe | [🐳 Docker](#-docker-recommandé) | 2 min |
| Juste **essayer sur votre poste** Windows, Mac ou Linux, sans Docker | [🪟 Windows](#-windows) · [🍎 🐧 macOS · Linux](#--macos--linux) | 1 min |
| Un serveur Linux **en ligne, en HTTPS** avec un nom de domaine, sans Docker | [🌍 Serveur en ligne](#serveur-en-ligne) | 5 min |
| **Rien installer** du tout | [📦 Mode local](#-sans-rien-installer) | 0 min |

Quelle que soit la méthode, le premier démarrage affiche un **lien de première installation** : ouvrez-le pour créer le compte administrateur.

<p align="center"><img src="docs/gifs/installation.gif" alt="Vérification de la signature de l'image (cosign, empreinte SHA-256), docker run puis lien de première installation" width="78%"></p>

### 🐳 Docker <sub>(recommandé)</sub>

Il faut **Docker** : [Docker Desktop](https://www.docker.com/products/docker-desktop/) sous Windows et macOS (lancé avant de taper les commandes), ou Docker Engine sous Linux. Pas besoin de télécharger le code : l'image est prête sur `ghcr.io/racinedea/isomesh` (Intel/AMD et ARM), reconstruite à chaque changement.

**1. Lancer Isomesh**

Linux, macOS (Terminal) :

```bash
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

Windows (PowerShell) : la même commande, mais la fin de ligne se coupe avec un accent grave `` ` `` et non une barre oblique `\`. Le plus simple est de la taper sur une seule ligne :

```powershell
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

| Option | Pourquoi |
|---|---|
| `--name isomesh` | le nom du conteneur, utilisé par toutes les commandes suivantes |
| `--restart unless-stopped` | redémarre tout seul avec la machine (et avec Docker Desktop) |
| `-p 8080:8080` | Isomesh répond sur le port 8080 de la machine. Port déjà pris ? `-p 8090:8080` et ouvrez le port 8090 |
| `-v isomesh-data:/data` | **vos données** (comptes, schémas, sauvegardes) vont dans le volume `isomesh-data`, jamais dans le conteneur : on peut supprimer et recréer le conteneur sans rien perdre |
| `--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges` | durcissement : seul `/data` est inscriptible, aucun droit système (à garder) |

**2. Créer le compte administrateur**

```bash
docker logs isomesh
```

Ouvrez le lien affiché après « ➜ Première installation » (ou ouvrez `http://localhost:8080` et saisissez le code indiqué). Les autres adresses listées (`172.17…`) sont internes à Docker : ignorez-les.

**3. Ouvrir Isomesh**

- sur la machine elle-même : `http://localhost:8080`
- depuis un autre poste : `http://<adresse-IP-de-la-machine>:8080` (autorisez le port 8080 dans le pare-feu de la machine si besoin)

Pour que le lien de première installation affiche directement la bonne adresse, ajoutez `-e PUBLIC_URL=http://<adresse-ou-nom>:8080` à la commande `docker run`.

<details>
<summary><b>Avec Docker Compose, ou en construisant l'image vous-même depuis le code</b></summary>

**Docker Compose** : le fichier [`docker-compose.yml`](docker-compose.yml) du dépôt reprend toutes les options ci-dessus (et limite la mémoire à 512 Mo). Il construit l'image depuis le code :

```bash
git clone https://github.com/RacineDeA/isomesh
cd isomesh
docker compose up -d --build
docker compose logs isomesh
```

**Construire l'image sans Compose** (par exemple pour tester une modification) :

```bash
git clone https://github.com/RacineDeA/isomesh
cd isomesh
docker build -t isomesh .
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data isomesh
```

Attention : la dernière ligne lance l'image **locale** `isomesh`, pas `ghcr.io/racinedea/isomesh`. Pour la mettre à jour, il faudra donc la reconstruire (voir plus bas) : un `docker pull` ne la change pas.
</details>

### 🪟 Windows

Dans **PowerShell** :

```powershell
irm https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.ps1 | iex
```

Installe Node.js si besoin (winget), crée un raccourci **Isomesh** (avec son logo) sur le Bureau et ouvre le navigateur. Isomesh tourne ensuite **en arrière-plan, sans fenêtre** : fermer le navigateur ne l'arrête pas, et le raccourci rouvre simplement l'app. Pour l'arrêter : menu Démarrer › Isomesh › **Arrêter Isomesh**.

### 🍎 🐧 macOS · Linux

```bash
curl -fsSL https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.sh | bash
```

Crée aussi les icônes : apps **Isomesh** et **Arrêter Isomesh** dans `~/Applications` sous macOS (Launchpad, Spotlight, Dock), entrée **Isomesh** dans le menu des applications sous Linux.

Isomesh tourne ensuite **en arrière-plan** : vous pouvez fermer le terminal. Les commandes utiles :

| Commande | Effet |
|---|---|
| `isomesh` | ouvre Isomesh (le démarre si besoin) |
| `isomesh stop` | l'arrête |
| `isomesh status` | indique s'il tourne |
| `isomesh logs` | affiche le journal |
| `isomesh update` | le met à jour |

### 📦 Sans rien installer

- **Mode local** : téléchargez le ZIP et ouvrez `app/index.html`. Tout est sauvegardé dans le navigateur (sans collaboration).
- **Double-clic** : `installation/Isomesh.command` (macOS, tourne en arrière-plan) ou `installation/Isomesh.bat` (Windows, tourne tant que sa fenêtre reste ouverte ; préférez la commande PowerShell ci-dessus pour l'arrière-plan).
- **npx** : `npx github:RacineDeA/isomesh`

### 🔄 Mettre à jour

Une mise à jour remplace **le code** d'Isomesh, jamais **vos données** : les comptes et les schémas restent dans le volume Docker ou le dossier de données. Prudence quand même : faites une sauvegarde juste avant (**Équipe et droits › Sauvegardes › Sauvegarder**, voir [Sauvegardes chiffrées](#-sauvegardes-chiffrées)).

#### 🐳 Docker, avec l'image prête (`ghcr.io/racinedea/isomesh`)

Trois commandes, identiques sous Windows, macOS et Linux :

```bash
docker pull ghcr.io/racinedea/isomesh
docker rm -f isomesh
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

1. `docker pull` télécharge la nouvelle version de l'image ;
2. `docker rm -f` supprime l'ancien conteneur (le volume `isomesh-data` n'est **pas** touché) ;
3. `docker run` recrée le conteneur avec la nouvelle image, **exactement comme à l'installation** (même nom de volume, mêmes options `-e` si vous en aviez ajouté).

Puis rechargez la page sans le cache du navigateur : **Ctrl+F5** (Windows, Linux) ou **⌘⇧R** (macOS). Pas besoin de recréer le compte : le lien de première installation n'apparaît plus.

#### 🐳 Docker, avec une image construite depuis le code

```bash
cd isomesh                       # le dossier cloné
git pull
docker build --no-cache -t isomesh .
docker rm -f isomesh
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data isomesh
```

Avec Compose : `git pull`, puis `docker compose up -d --build`.

<details>
<summary><b>Docker : vérifier quelle version tourne, et dépannage</b></summary>

- **Quelle image tourne ?** `docker ps --format "{{.Names}}  {{.Image}}  {{.Status}}"`. Si la colonne image affiche `isomesh` et non `ghcr.io/racinedea/isomesh`, c'est une image construite localement : `docker pull` ne la met pas à jour, il faut la reconstruire.
- **De quel commit vient l'image prête ?** `docker inspect --format "{{index .Config.Labels \"org.opencontainers.image.revision\"}}" ghcr.io/racinedea/isomesh` donne le commit, à comparer avec le [dernier commit de `main`](https://github.com/RacineDeA/isomesh/commits/main).
- **Le code a changé mais l'app semble identique** : c'est presque toujours le cache. Reconstruisez avec `--no-cache`, vérifiez que `docker rm -f` puis `docker run` ont bien été faits (un simple `docker restart` garde l'ancienne image), puis Ctrl+F5.
- **Éditeur vide après un build sous Windows** (fins de ligne Windows dans le clone) : corrigé depuis le 15/12/2026, faites `git pull` et reconstruisez avec `--no-cache`.
- **« name is already in use »** au `docker run` : l'ancien conteneur existe encore, faites `docker rm -f isomesh` avant.
- **« port is already allocated »** : un autre programme utilise le port 8080, changez `-p 8080:8080` en `-p 8090:8080`.
- **« Envoi du mot de passe bloqué »** à la création du compte : une extension du navigateur refuse l'envoi d'un mot de passe en HTTP. Ouvrez la page en navigation privée (sans extensions), ou désactivez l'extension pour ce site. Hors de la machine elle-même, préférez HTTPS.
- **Mes schémas ont disparu** : le conteneur a été recréé avec un autre volume (`-v` oublié ou nom différent). `docker volume ls` liste les volumes : recréez le conteneur avec le bon nom après `-v`.
- **Copie brute du volume**, en plus des sauvegardes chiffrées (l'image n'a pas de shell, on passe par une petite image `alpine`) :
  ```bash
  docker run --rm -v isomesh-data:/data:ro -v "${PWD}:/copie" alpine tar czf /copie/isomesh-data.tar.gz -C /data .
  ```
  crée `isomesh-data.tar.gz` dans le dossier courant (fonctionne aussi dans PowerShell).
</details>

#### Autres installations

| Installation | Pour mettre à jour |
|---|---|
| 🪟 Windows | menu Démarrer › Isomesh › **Mettre à jour Isomesh** (ou relancer la commande PowerShell d'installation). Une copie des données est faite avant (dossier `sauvegardes`, les 5 dernières sont gardées). |
| 🍎 🐧 macOS · Linux | `isomesh update`, avec la même copie des données avant. |
| 🌍 Serveur en ligne | dans le dossier cloné : `git pull`, puis `sudo bash installation/serveur-linux.sh votre-domaine` (voir ci-dessous) |
| 📦 Sans rien installer | remplacer les fichiers **au même endroit** : les schémas sont dans le navigateur, liés à l'emplacement de `app/index.html`. Par précaution, exportez-les avant (Fichier › Exporter). |

<a id="verifier"></a>
<details>
<summary><b>🔏 Vérifier ce que vous installez (signatures, SBOM, empreintes)</b></summary>

Tout ce qui est distribué est signé par le workflow GitHub qui l'a construit, avec [Sigstore](https://www.sigstore.dev/) : pas de clé secrète à garder, la signature prouve que le fichier sort de ce dépôt, de ce workflow, et n'a pas été modifié depuis.

**L'image Docker** est signée avec cosign, et porte la liste de ses composants (SBOM, format SPDX) et sa provenance :

```bash
cosign verify ghcr.io/racinedea/isomesh:latest \
  --certificate-identity-regexp '^https://github.com/RacineDeA/isomesh/\.github/workflows/docker\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://ghcr.io/racinedea/isomesh:latest -R RacineDeA/isomesh
```

**Les installeurs et les sources** (`install.sh`, `install.ps1`, `serveur-linux.sh`, archives `.tar.gz` et `.zip`) sont joints à chaque [release](https://github.com/RacineDeA/isomesh/releases), avec un fichier `SHA256SUMS` signé et un SBOM des sources :

```bash
cosign verify-blob SHA256SUMS --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github.com/RacineDeA/isomesh/\.github/workflows/docker\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
sha256sum -c SHA256SUMS --ignore-missing      # macOS : shasum -a 256 -c SHA256SUMS
gh attestation verify install.sh -R RacineDeA/isomesh
```

Sous Windows, `Get-FileHash install.ps1` donne l'empreinte à comparer à la ligne correspondante de `SHA256SUMS`.
</details>

<a id="serveur-en-ligne"></a>
<details>
<summary><b>🌍 Mettre Isomesh en ligne pour votre équipe (HTTPS, nom de domaine)</b></summary>

Sur un serveur Debian ou Ubuntu, avec un nom de domaine qui pointe vers lui (un sous-domaine DuckDNS gratuit suffit) :

```bash
git clone https://github.com/RacineDeA/isomesh && cd isomesh
sudo bash installation/serveur-linux.sh mon-equipe.duckdns.org
```

Le script installe Node.js et Caddy si besoin, crée un service systemd durci (utilisateur dédié, écriture limitée aux données), et obtient un certificat HTTPS Let's Encrypt automatiquement. **Relancer le script = mettre à jour**, sans perdre les comptes ni les schémas.

Avec Docker derrière un reverse proxy (Traefik, Caddy, nginx) : définissez `COOKIE_SECURE=1`, `TRUST_PROXY=1` et `PUBLIC_URL=https://votre-domaine`.
</details>

<details>
<summary><b>⚙️ Variables d'environnement</b></summary>

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `8080` | Port d'écoute |
| `HOST` | `0.0.0.0` | Adresse d'écoute (`127.0.0.1` derrière un reverse proxy) |
| `ISOMESH_DATA` | `server/data` | Dossier des comptes, schémas, versions et du journal d'audit |
| `PUBLIC_URL` | `http://localhost:PORT` | Adresse affichée dans le lien de première installation |
| `COOKIE_SECURE` | — | `1` derrière HTTPS : cookie `Secure` et en-tête HSTS |
| `TRUST_PROXY` | — | `1` pour lire l'IP réelle dans `X-Forwarded-For` (anti-bruteforce, audit, alerte de nouvelle adresse) |
| `OPEN_BROWSER` | — | `1` pour ouvrir le navigateur au démarrage |
| `TLS_CERT` / `TLS_KEY` | — | HTTPS direct, sans reverse proxy |

En ligne de commande : `node server/server.js adduser <login> [--admin|--viewer]`, `passwd <login>`, `users`.
</details>

---

## 🎞 Les fonctionnalités en images

📘 **Guide complet (PDF, 59 pages)** : chaque fonctionnalité expliquée avec des captures, à travers l'exemple d'une ESN fictive et de ses clients : dossiers réservés par client, droits, partage, import CSV et Nmap, journal d'audit, double authentification. → [docs/Guide-Isomesh.pdf](docs/Guide-Isomesh.pdf)

### 🗺 Vue ISO ou 2D
Le même schéma en isométrique pour présenter, ou **à plat** pour un plan réseau d'entreprise classique : un clic sur **ISO / 2D** (ou la touche `D`). Le choix est enregistré par page et partagé avec l'équipe ; on édite normalement dans les deux vues.

<p align="center"><img src="docs/gifs/vue-2d.gif" alt="Bascule d'un réseau d'entreprise de la vue isométrique à la vue 2D, déplacement d'un switch puis retour en ISO" width="88%"></p>

### 👥 Collaboration en temps réel
Chaque collègue a son curseur nommé et coloré, ses sélections apparaissent en pointillés, les modifications arrivent instantanément. Cliquez un avatar pour **suivre** sa vue.

<p align="center"><img src="docs/gifs/collab.gif" alt="Le curseur d'un collègue se déplace et déplace un équipement en direct" width="88%"></p>

### 🗄 Vue baies (rack elevation)
Rangez serveurs, switchs et onduleurs **au U près**. Glissez pour réorganiser, double-cliquez pour retrouver l'équipement sur le schéma. Les chevauchements et dépassements sont signalés par les contrôles automatiques.

Cliquez un switch pour voir **sa façade** : chaque port branché prend la couleur de sa liaison (cuivre, fibre), avec l'équipement et le port d'en face. Le nombre de ports (8, 16, 24, 48…) et les ports SFP se règlent dans la fiche, le port de chaque bout se choisit sur la liaison, et « Numéroter » attribue les ports libres d'un coup. Un port utilisé deux fois est signalé par les contrôles.

<p align="center"><img src="docs/gifs/racks.gif" alt="Élévation d'une baie 42U, puis façade des ports d'un switch" width="88%"></p>

### 📘 Documentation liée au schéma
Un runbook Markdown par schéma : procédures, accès, checklists. Tapez `[[Nom d'un équipement]]` : la référence affiche son statut et son IP, et un clic vous emmène dessus.

<p align="center"><img src="docs/gifs/documentation.gif" alt="Écriture d'un runbook avec références cliquables vers les équipements" width="88%"></p>

### 🧩 Icônes : Kubernetes, packs et import par lien
Pods, Deployments, Services, Ingress, volumes… dessinés dans le même style. Ajoutez vos propres icônes par glisser-déposer, **depuis un lien web**, ou partagez-les en **pack** avec vos collègues.

<p align="center"><img src="docs/gifs/icones.gif" alt="Placement d'icônes Kubernetes et import d'une icône depuis un lien" width="88%"></p>

### 🎬 Mode présentation
Écran titre, transitions entre scènes, lecture automatique, focus sur les éléments, pointeur laser (`L`). Idéal pour une soutenance, un comité d'architecture ou une démo client.

<p align="center"><img src="docs/gifs/presentation.gif" alt="Présentation scène par scène d'une architecture 3-tiers" width="88%"></p>

### 🔗 Intégration dans un wiki, Notion ou un site
Créez un **lien de consultation** (lecture seule, sans compte, avec expiration) et copiez le code `<iframe>` : le schéma s'affiche en plein cadre, toujours à jour.

<p align="center"><img src="docs/gifs/integration.gif" alt="Schéma intégré dans une page de wiki, navigable" width="88%"></p>

---

## 🧰 Tout ce qu'il y a dedans

<details open>
<summary><b>Dessin</b></summary>

- Vue isométrique 2:1, grille magnétique, zoom et déplacement fluides, mini-carte, plein écran
- Bibliothèque : réseau, calcul, données, postes, sécurité, services, cloud, campus, **Kubernetes** + vos icônes
- Liaisons typées (Ethernet, fibre, Wi-Fi, 4G/5G, VPN, WAN, série) avec débit, sens du flux et paquets animés
- Zones (VLAN, DMZ, sites), textes, couleurs, étiquettes à variables `{ip}` `{os}` `{vlan}`, pastilles d'état
- Pages multiples, calques, copier/coller, annuler/rétablir, palette de commandes `⌘K`
</details>

<details>
<summary><b>Documentation d'infrastructure</b></summary>

- Fiche technique par équipement : hostname, IP, VLAN, OS, rôle, responsable, modèle, champs libres
- **Vue baies** : position et hauteur en U, remplissage, rangement automatique des équipements reliés
- **Ports réseau** : nombre de ports et SFP par équipement, façade avec ce qui est branché sur chaque port, port choisi aux deux bouts d'une liaison, numérotation automatique, doublons détectés
- **Documentation Markdown** du schéma avec références `[[équipement]]`
- Inventaire, plan d'adressage IP, détection des conflits et sous-réseaux incohérents
- Analyse réseau : chemins, points uniques de défaillance, simulation de pannes
</details>

<details>
<summary><b>Collaboration et partage</b></summary>

- Comptes individuels, rôles **admin / membre / lecteur**, droits par schéma (lecture, modification, gestion)
- **Dossiers réservés** : un dossier d'équipe peut avoir ses propres membres (lecture, modification, gestion) ; lui, ses sous-dossiers et ses schémas sont invisibles des autres comptes, idéal pour gérer plusieurs parcs clients sur un même serveur
- Édition simultanée : curseurs, sélections, avatars, mode « suivre », commentaires épinglés, notifications
- Page d'accueil des projets : aperçus automatiques, recherche, filtres, favoris
- Historique des versions : instantanés automatiques, versions nommées, aperçu et restauration ; **« Comparer »** montre sur le schéma ce qui a changé depuis une version (ajouts en vert, modifications en orange, suppressions en rouge) et qui l'a fait
- Liens de consultation sans compte (expiration, révocation, compteur de vues) et **intégration iframe**
- **Double authentification** (code à 6 chiffres d'une application comme Google Authenticator) : facultative, ou exigée par l'administrateur pour les administrateurs ou pour tous
- **Clés d'accès (passkeys)** : connexion sans mot de passe avec l'empreinte, le visage ou le code PIN de l'appareil (HTTPS ou localhost)
- **Connexion d'entreprise (SSO OpenID Connect)** : création automatique des comptes, rôles tirés des groupes, liaison des comptes existants, comptes locaux de secours
- **Appareils connectés** dans « Mon compte » : chaque session avec son navigateur et son adresse, déconnexion à distance ; alerte quand le compte se connecte depuis une adresse inhabituelle
- **Journal d'audit** pour les administrateurs : connexions, échecs, comptes, droits, liens, suppressions (export CSV)
</details>

<details>
<summary><b>Import / export</b></summary>

- **Import** : JSON, CSV (inventaire), scan **Nmap**, dessin **Visio** (`.vsdx`), **configurations d'équipements** (Cisco, FortiGate, pfSense, OPNsense, Juniper, SonicWall, D-Link, HPE Aruba), texte « as code », modèles, icônes (fichier, lien, pack). Depuis l'accueil, un CSV ou un scan crée un schéma complet ; colonnes CSV en plus : `VLAN`, `Relié à`, `Liaison` (ethernet, fibre, wifi…)
- **Comparer avec un nouveau scan** : un scan Nmap ou un CSV réimporté sur un schéma existant montre les nouveaux équipements, ceux qui ont changé (IP, nom, OS…) et ceux qui ont disparu ; chaque ligne s'accepte ou se refuse avant d'être appliquée, et tout s'annule avec ⌘Z
- **Organisation** : arborescence jusqu'à 8 niveaux, panneau « Arborescence » à afficher ou masquer, dossiers et schémas déplaçables par glisser-déposer ; une branche peut passer de personnelle à équipe (et inversement) avec ses sous-dossiers, décision réservée aux administrateurs et aux membres qu'ils y autorisent (case « Partage des dossiers » dans l'administration des comptes) ; dossiers personnels (invisibles des collègues) et dossiers d'équipe (seul leur créateur ou un admin les modifie ; y ranger un schéma demande le droit de modification), corbeille de 30 jours
- **Export** : PNG, SVG, PDF multipage, dossier technique HTML, Markdown, **Mermaid**, **draw.io**, CSV, JSON
- Modèles prêts à l'emploi : home lab, lab Active Directory, 3-tiers, SOC, multi-sites VPN, cloud & Kubernetes
- Tutoriel interactif intégré
</details>

<details>
<summary><b>Raccourcis clavier</b></summary>

| Touche | Action | Touche | Action |
|---|---|---|---|
| `V` `H` | Sélection / main | `C` `Z` `T` | Connecteur / zone / texte |
| `F` | Ajuster à l'écran | `G` | Grille |
| `B` | Masquer / afficher la bibliothèque d'icônes | `D` | Vue ISO / 2D |
| `A` | Analyse réseau | `I` | Inventaire et plan IP |
| `L` | Calques (laser en présentation) | `M` | Commentaire |
| `P` | Présentation | `⌘K` | Palette de commandes |
| `⌘D` | Dupliquer | `⇧⌘H` | Accueil des projets |
</details>

---

## 📥 Importer un inventaire CSV

Partez du **[modèle vide](exemples/modele-inventaire.csv)** (les colonnes, rien d'autre), ou de l'[exemple rempli](exemples/inventaire-fictif.csv) pour voir le résultat. Le fichier s'ouvre dans Excel ; enregistrez-le en **CSV UTF-8** (séparateur `;`, `,` ou tabulation, détecté tout seul). Depuis l'accueil, **Importer › Inventaire CSV** crée un schéma complet.

Une ligne = un équipement. Seule une des trois premières colonnes d'identité est **obligatoire** ; les autres sont **conseillées** pour un plan complet, et toutes sont facultatives.

| Colonne | | Ce qu'elle apporte | Valeurs reconnues |
|---|---|---|---|
| `Nom` | obligatoire* | Le libellé affiché sous l'icône | texte libre |
| `Hostname` | obligatoire* | Nom DNS, repris dans la fiche | `dc01.domaine.local`… |
| `IP` | obligatoire* | Range l'équipement dans son sous-réseau et nourrit le plan d'adressage | `10.0.10.20` |
| `Type` | conseillée | Choisit l'icône (sinon : serveur) | `Pare-feu`, `Routeur`, `Switch`, `Point d'accès`, `Serveur`, `Machine virtuelle`, `Hyperviseur`, `Stockage`, `Base de données`, `Contrôleur de domaine`, `Poste`, `Portable`, `Imprimante`, `Smartphone`, `Tablette`, `Téléphone IP`, `Caméra`, `Box`, `Onduleur`, `Baie`… (nom d'une icône de la bibliothèque) |
| `VLAN` | conseillée | Une zone par VLAN, avec son switch ; sans VLAN, une zone par sous-réseau /24 | `10`, `20`… |
| `OS` | conseillée | Fiche technique | `Windows Server 2022`, `Debian 12`… |
| `Rôle` | conseillée | Fiche technique | `Active Directory, DNS`… |
| `Modèle` | facultative | Fiche technique (modèle, n° de série) | texte libre |
| `Responsable` | facultative | Fiche technique | une équipe ou une personne |
| `Statut` | facultative | Pastille de couleur | `En service`, `Dégradé`, `Hors service`, `Maintenance`, `Planifié` |
| `Relié à` | facultative | Relie l'équipement à un autre au lieu du switch de sa zone | le `Nom`, le `Hostname` ou l'`IP` d'une autre ligne |
| `Liaison` | facultative | Type du lien | `ethernet`, `fibre`, `wifi`, `4g`/`5g`, `vpn`, `wan`, `serie` |
| `Notes` | facultative | Description affichée au survol | texte libre |

\* au moins une des trois. Les noms de colonnes ne tiennent pas compte des majuscules ni des accents, et quelques synonymes sont acceptés (`Adresse IP`, `Système`, `Uplink`, `Câble`…). **Toute autre colonne** devient un champ personnalisé de la fiche (par exemple `Numéro d'inventaire` ou `Garantie`).

---

## ⇄ Garder le schéma à jour

Un plan réseau vieillit dès qu'on le dessine. Isomesh le confronte au réseau réel, sans agent ni connexion automatique : il suffit d'un nouveau fichier.

**Comparer avec un nouveau scan.** Dans un schéma, **Fichier › Importer › Comparer avec un nouveau scan**, puis choisissez un scan Nmap (`.xml`) ou un inventaire (`.csv`). Déposer le fichier sur une page déjà remplie fait la même chose. Un panneau liste les différences, et le schéma les montre en couleur :

| | Ce que c'est | Si vous acceptez |
|---|---|---|
| 🟢 **Nouveau** | dans le fichier, pas sur le schéma | ajouté dans la zone de son sous-réseau et relié à son switch |
| 🟠 **Changé** | IP, nom d'hôte, OS ou adresse MAC différents (pour un CSV : aussi VLAN, rôle, responsable, modèle, statut, nom) | la fiche est mise à jour, l'ancienne valeur est affichée barrée avant de valider |
| 🔴 **Disparu** | sur le schéma, absent du fichier | marqué « Hors service », ou retiré du schéma avec ses liaisons (au choix) |

- Un équipement est reconnu par son **adresse MAC**, sinon son **nom d'hôte**, sinon son **IP** (et son **nom** pour un CSV) : un serveur qui change d'adresse reste le même serveur.
- Seuls les **sous-réseaux présents dans le fichier** sont comparés : un scan partiel ne fait pas disparaître le reste du schéma. Les équipements déjà « Hors service » ou « Planifié » ne sont pas signalés.
- Chaque ligne se coche ou se décoche ; cliquer une ligne centre la vue sur l'équipement. **Appliquer** fait tout en une seule étape, annulable avec ⌘Z. **Nouvelle page** garde l'ancien comportement : un plan généré à côté.

**Comparer une version.** **Fichier › Historique des versions › Comparer** : le schéma passe en lecture seule et montre ce qui a changé depuis cette version, ajouts en vert, modifications en orange, suppressions en fantôme rouge. Le panneau détaille chaque changement (par exemple `IP : 10.0.0.10 → 10.0.0.20`) et indique **qui** l'a fait. Créez une version nommée avant des travaux (« Avant migration ») pour comparer ensuite.

**Importer un dossier client complet.** **Fichier › Importer › Dossier client complet** (ou plusieurs fichiers glissés d'un coup sur l'accueil ou sur le schéma) : choisissez ensemble tous les fichiers d'un client, configurations (`.exp`, `.bin`, `.conf`, `.txt`…), CSV AD / DHCP ou scan Nmap, tables MAC / LLDP / ARP et CSV de flux. Chaque fichier est reconnu d'après son contenu ; un récapitulatif les range par étape avant de valider, puis ils sont appliqués dans l'ordre configurations → postes et serveurs → tables MAC → flux (toutes les configurations sont lues ensemble : pas de zone en double). Un compte rendu suit ; un seul ⌘Z / Ctrl+Z annule l'import entier. Depuis l'accueil du serveur, un nouveau schéma est créé.

**Présentation propre, page par page.** Quand le dossier contient des configurations, la case « Présentation propre, page par page » du récapitulatif est cochée : le schéma est mis en page en 2D, prêt à imprimer.
- **Câblage physique** : un cadre par switch, avec ce qui est branché dessus et sur quel port. Les liaisons entre switchs et vers le pare-feu viennent des tables MAC (chaque switch voit l'adresse des autres sur le port qui y mène), des voisins LLDP / CDP et des descriptions de ports. Les hyperviseurs sont reconnus à leurs VM, les bornes Wi-Fi à leurs VLAN, les copieurs, téléphones et onduleurs au constructeur de leur carte réseau.
- **Réseaux et VLAN** : une zone par réseau avec ses serveurs et sa passerelle, le pare-feu et les accès Internet au centre.
- À partir de 6 postes, téléphones ou machines non identifiées dans un réseau (10 pour les copieurs et les caméras), un seul élément les représente et leur liste est dans sa fiche. Décochez la case pour garder une icône par machine, sur une seule page.
- Ce qui est supposé est marqué « Déduit, à confirmer » et repris dans la documentation du schéma. Sans table MAC, seules les liaisons écrites dans les configurations sont dessinées. Au-delà de cinq équipements qui routent sur un même site, la page des réseaux garde la disposition habituelle.
- **Plusieurs sites** : l'import les sépare seul (réseau Meraki, voisins LLDP, descriptions de ports, passerelle, réseau local commun, VPN entre pare-feu, dossier et nom des fichiers). Chaque site a ses deux pages, et une **vue d'ensemble** montre les sites, leurs accès Internet, ce qu'ils contiennent et les VPN qui les relient. Le plus sûr est de mettre les fichiers de chaque site dans un sous-dossier à son nom, puis de choisir le dossier du client avec « Un dossier… ».
- Les tunnels IPsec, les plages DHCP et la plage du VPN SSL sont lus dans les configurations (SonicWall, FortiGate, pfSense / OPNsense, Cisco, Juniper ; plage du VPN SSL : SonicWall). Les règles désactivées, et celles que le pare-feu SonicWall crée lui-même, ne vont pas dans la matrice des flux ; leur nombre est noté.
- **Documentation écrite à l'import** (bouton « Documentation ») : serveurs et administration du pare-feu ouverts à tout Internet, VLAN utilisé mais non transporté par la liaison du switch, réseaux VPN différents aux deux bouts, redirection sans règle, descriptions de ports dépassées, bornes vues par aucun switch, puis ce qui est supposé, ce qui n'est pas dessiné et les fichiers à ajouter. Ce sont des constats tirés des seuls fichiers importés, à vérifier.
- Ce que les configurations ne disent pas reste à compléter à la main : nom et plan des salles, équipements passifs, machines sans nom parlant, branchements sans LLDP, table MAC ni description.
- Exemples fictifs à essayer : `exemples/dossier-client-fictif` (un site), `exemples/dossier-multisite-fictif` (trois sites) et `exemples/dossier-aruba-fictif` (switchs HPE Aruba).

**Switchs et bornes Meraki.** Ces équipements n'ont pas de fichier de configuration : l'import lit les réponses de l'API Meraki enregistrées en `.json`, avec les autres fichiers du dossier client. Le bouton « Un dossier… » (ou un dossier glissé) prend aussi les sous-dossiers.
- Fichiers reconnus d'après leur contenu : inventaire (`/organizations/{id}/devices`), ports (`/devices/{série}/switch/ports`), voisins (`/devices/{série}/lldpCdp`), piles (`/networks/{id}/switch/stacks`) et agrégations (`/networks/{id}/switch/linkAggregations`). L'inventaire et les ports sont lus aussi en CSV. Le numéro de série doit figurer dans le nom des fichiers de ports et de voisins (`Ports-XXXX-XXXX-XXXX.json`).
- Les bornes de l'inventaire qu'aucun switch ne voit sont signalées. Meraki ne donne pas le masque de l'adresse des switchs : il est pris au pare-feu importé avec, sinon /24 est supposé et signalé.
- Exemple fictif à essayer : `exemples/dossier-meraki-fictif`.

**Lire les flux venant d'Internet.** La matrice ne connaît que des zones, des équipements et Internet. Quand une règle vise plus étroit (adresse publique d'un prestataire, plage, adresse MAC, nom de domaine), la justification commence par « limité à … ». Une règle qui autorise tous les services vers l'adresse publique n'ouvre que les ports redirigés par le NAT.

**Compacter une page.** Le bouton **Compacter** du panneau de la page (ou Ctrl+K › « Compacter la page ») range les équipements hors zone par étages en haut et les zones en grille serrée, au format d'une feuille paysage, pour imprimer ou tout voir d'un coup ; ⌘Z annule. Les schémas importés depuis des configurations sont rangés ainsi d'office.

**Importer des sorties d'équipements.** **Fichier › Importer › Sorties d'équipements**, puis collez ce qu'affiche l'équipement, ou choisissez un ou plusieurs fichiers texte (journal PuTTY, capture de session, `.txt`, `.log`, y compris en UTF-16), plusieurs commandes à la suite si besoin : `show cdp neighbors [detail]`, `show lldp neighbors [detail]`, `lldpctl`, `show ip arp`, `ip neigh`, `arp -a`, `show mac address-table`, ainsi que les syntaxes D-Link (`show mac-address-table`, `show fdb`, `show arp`, `show arpentry`, `show lldp remote_ports`), HPE/Aruba (`show mac-address`), Huawei/H3C (`display mac-address`) et Juniper (`show ethernet-switching table`). L'équipement d'origine est reconnu tout seul : invite (`SW-CORE#`), nom système, adresse du switch lui-même dans sa table ARP, ou **nom du fichier** (`SW-CORE_mac.txt`, ou seulement la fin du nom, `SWI-001.txt`) ; sinon, choisissez-le dans la liste. Plusieurs fichiers de switchs différents choisis d'un coup donnent une comparaison par switch, l'une après l'autre. Exemple : [sorties-equipements-fictives.txt](exemples/sorties-equipements-fictives.txt).

- **CDP et LLDP** donnent les voisins directs : chacun est relié à l'équipement avec ses deux ports (`Gi1/0/1 ↔ Gi0/49`), placés aussi sur la façade du switch ; son type (switch, routeur, borne Wi-Fi, téléphone, pare-feu) est deviné d'après les capacités annoncées.
- **ARP** donne les machines connues (IP et adresse MAC) ; celles qui manquent sont placées dans la zone de leur sous-réseau.
- **La table MAC** d'un switch dit sur quel port chaque machine est branchée. Un port qui porte plus de trois adresses est une liaison vers un autre switch : il est ignoré.
- Tout passe par le même panneau de comparaison que les scans : rien n'est ajouté sans validation, et ⌘Z annule. Aucune connexion aux équipements : Isomesh ne lit que le texte collé.

---

## 🧱 Matrice des flux entre zones

**Inventaire › Matrice des flux** (ou la palette de commandes). Elle croise les zones du schéma, plus Internet, rangées de la moins sûre à la plus sensible (Extérieur, Exposé, Interne, Sensible) : chaque case montre les services autorisés de la zone source vers la zone destination (HTTPS, SMB, RDP…). L'onglet **Liste** regroupe les flux par zone source (ou par destination) et se lit comme une phrase : « depuis Utilisateurs, vers Serveurs, en SMB, pour les partages de fichiers », avec le chiffrement, la justification, les alertes et des filtres « À vérifier » et « Interdits ».

Elle s'appuie sur trois références :
- le **guide de cartographie du système d'information de l'ANSSI** (vue de l'infrastructure logique : zones, sous-réseaux, flux) ;
- le **modèle de données de [Mercator](https://github.com/dbarzin/mercator)**, l'outil libre de cartographie aligné sur ce guide : source, destination, protocole, ports, action, équipement de filtrage, flux chiffré, flux bidirectionnel ;
- les **notes techniques de l'ANSSI sur la politique de filtrage des pare-feux** : seuls les flux légitimes et documentés sont autorisés, chacun justifié et revu, et une **règle finale interdit tout le reste**.

| Dans la matrice | Ce que c'est |
|---|---|
| 🟩 case verte | services autorisés, en pastilles (orange : flux à vérifier) |
| 🟥 case rouge | flux interdits explicitement (par exemple « la DMZ ne parle jamais à la base ») |
| pastilles en pointillé | ouvert par une règle « Tout » (listée au-dessus de la matrice) |
| 🟧 case hachurée « À documenter » | zones reliées sur le schéma, mais aucun flux documenté |
| • orange | un flux de la case est à vérifier |
| · | rien : interdit par la règle finale |

Un clic sur une case ouvre ses flux à droite (justification, responsable, date de revue, alertes) ; un double-clic sur une case vide en crée un. **Brouillon depuis le schéma** écrit une ligne par paire de zones reliées, avec le pare-feu trouvé sur le chemin : il reste à préciser les ports et la justification.

Les **contrôles** (repris dans les contrôles du schéma) signalent : un flux sans justification, ouvert sur tous les ports ou vers « Tout », un protocole en clair (Telnet, FTP, HTTP, SNMP v1/v2…), une date de revue dépassée, un service exposé à Internet hors DMZ, un flux sans chemin dessiné entre ses zones, et des zones reliées sur le schéma sans aucun flux. **Exporter CSV** reprend les noms de colonnes des flux logiques de Mercator (`source_ip_range`, `dest_port`, `action`…). **Importer un CSV…** fait l'inverse : il ajoute à la matrice les règles d'un tableur (colonnes en français ou en anglais : `Nom`, `Source`, `Destination`, `Protocole`, `Ports`, `Action`, `Pare-feu`, `Justification`, `Responsable`, `Revue`…, séparateur `;` ou `,`), sans doublon. La source et la destination peuvent être un nom de zone ou d'équipement, une adresse IP, un réseau (`10.0.20.0/24`), « Internet » ou « Tout » ; les lignes qui ne correspondent à rien du schéma sont signalées et laissées de côté. Un export de la matrice se réimporte tel quel. Exemple : [flux-fictifs.csv](exemples/flux-fictifs.csv). Le modèle « Application web 3-tiers » contient une matrice de démonstration.

---

## 💾 Sauvegardes chiffrées

**Équipe et droits › Sauvegardes** (administrateurs).

1. **Choisissez une phrase secrète** (12 caractères minimum, par exemple quatre mots au hasard) et notez-la hors du serveur : sans elle, aucune sauvegarde ne peut être restaurée.
2. **Planifiez** : chaque jour ou chaque semaine, à l'heure choisie, en gardant les N dernières. Une sauvegarde manquée (serveur éteint) est rattrapée au redémarrage. **Sauvegarder** en fait une tout de suite.
3. **Vérifiez** de temps en temps : Isomesh déchiffre la sauvegarde et compte ce qu'elle contient, sans rien changer.
4. **Restaurez** depuis la liste, ou depuis un fichier `.isobak` sur un serveur neuf après un sinistre. L'état actuel est d'abord mis de côté dans une sauvegarde « avant restauration ».

Une sauvegarde est un seul fichier qui contient les comptes, les réglages, les schémas et leur historique, les aperçus, la corbeille, les dossiers, les notifications et le journal d'audit (pas les sessions ouvertes). Il est compressé puis chiffré en **AES-256-GCM** avec une clé tirée de la phrase secrète (**scrypt**) : sans la phrase, le fichier est illisible, et un octet modifié le fait refuser. Le serveur garde la clé dérivée pour les sauvegardes planifiées, jamais la phrase. Les fichiers sont dans `data/sauvegardes`, ou dans le dossier indiqué par `ISOMESH_BACKUP_DIR` : **copiez-les régulièrement sur un autre support**, une sauvegarde restée sur le même disque ne protège pas d'une panne de ce disque.

**Testez la restauration** sans toucher au serveur de production : `node tests/restauration/test-restauration.js <fichier.isobak> [--docker]` restaure la sauvegarde sur un serveur jetable, compare chaque fichier, rouvre les schémas et vérifie le journal d'audit, puis efface tout ([procédure](docs/TEST-RESTAURATION.md)).

---

## 🏢 Connexion d'entreprise (SSO)

Vos collègues se connectent avec le compte de l'entreprise, par **OpenID Connect** : Microsoft Entra ID, Google Workspace, Keycloak, Authentik, Okta… Leur mot de passe d'entreprise ne passe jamais par Isomesh, et la double authentification de l'entreprise s'applique.

**Mise en place** (administrateur, **Équipe et droits › Connexion d'entreprise**) :

1. Chez le fournisseur, créez une application de type « Web » (client confidentiel) et déclarez l'**adresse de retour** affichée par Isomesh, par exemple `https://isomesh.exemple.fr/api/oidc/callback`.
2. Dans Isomesh, renseignez l'**adresse de l'émetteur** (issuer), l'**identifiant client** et le **secret client**, puis cliquez **Tester la configuration**.
3. Facultatif : pour que les **droits suivent les groupes**, indiquez le champ du jeton qui contient les groupes (`groups` par défaut, chemin pointé possible comme `realm_access.roles`) et les groupes administrateurs, membres et lecteurs. Choisissez ce qui arrive sans groupe reconnu : accès refusé, lecteur ou membre.
4. Cochez **Activer la connexion d'entreprise** : l'écran de connexion affiche « Se connecter avec… ».

| Fournisseur | Adresse de l'émetteur | Groupes dans le jeton |
|---|---|---|
| Microsoft Entra ID | `https://login.microsoftonline.com/<tenant>/v2.0` | « Configuration du jeton › Ajouter une revendication de groupes » (le jeton contient alors les identifiants des groupes) |
| Google Workspace | `https://accounts.google.com` | non fournis : laissez les groupes vides et choisissez le rôle par défaut |
| Keycloak | `https://<serveur>/realms/<royaume>` | mappeur « Group Membership » nommé `groups`, chemin complet désactivé |
| Authentik | `https://<serveur>/application/o/<application>/` | champ `groups`, présent par défaut |

**Comment se comportent les comptes :**
- **Première connexion** : le compte Isomesh est créé automatiquement (option), avec le rôle tiré des groupes. Il n'a pas de mot de passe Isomesh.
- **Compte existant** : chacun le lie depuis **Mon compte › Compte d'entreprise**. Isomesh ne rapproche jamais deux comptes par leur seul nom : un compte d'entreprise nommé `alex` ne peut pas prendre la place du compte local `alex`.
- **Rôles** : avec des groupes renseignés, le rôle est recalculé à chaque connexion ; le dernier administrateur n'est jamais rétrogradé.
- **Départ d'un salarié** : son compte est désactivé chez le fournisseur ; les sessions ouvertes par le SSO ne durent que **12 heures**, l'accès s'éteint donc de lui-même.
- **Secours** : les comptes locaux gardent leur mot de passe. Si le fournisseur est indisponible, un administrateur se connecte comme avant.

---

## 🔐 Sécurité

Isomesh est pensé pour être exposé sur Internet par une petite équipe :

- mots de passe **scrypt** (12 caractères minimum), sessions `HttpOnly` + `SameSite=Strict`, rotation à chaque changement de mot de passe ;
- **CSP stricte** par empreintes SHA-256 : aucun script injecté ne peut s'exécuter, même via un schéma piégé ;
- assainissement des documents côté serveur et client (couleurs, images, clés prototype) ;
- **double authentification** (TOTP, RFC 6238) avec 10 codes de secours à usage unique. Chacun l'active dans « Mon compte » ; l'administrateur choisit dans « Équipe et droits » si elle reste facultative ou devient obligatoire, et peut la réinitialiser pour un compte qui a perdu son téléphone ;
- protection CSRF, limitation des tentatives, temps de réponse constant (pas d'énumération des comptes) ;
- import d'icônes par lien protégé contre le SSRF (adresses internes refusées, taille et format vérifiés) ;
- **clés d'accès** (WebAuthn) vérifiées par le serveur sans dépendance : défi à usage unique, origine et site contrôlés, compteur de signatures ;
- **connexion d'entreprise OpenID Connect** sans dépendance : PKCE, état lié au navigateur, nonce, signature du jeton vérifiée (RS, PS, ES, EdDSA ; ni « none » ni secret partagé), émetteur, destinataire et expiration contrôlés, sessions SSO de 12 heures ;
- **appareils connectés** : déconnexion à distance (qui coupe aussi la collaboration en direct) et alerte en cas de connexion depuis une nouvelle adresse ;
- **journal d'audit** consultable par les administrateurs, **chaîné** : chaque ligne porte une empreinte HMAC-SHA256 de la précédente, et « Vérifier l'intégrité » détecte une ligne modifiée, supprimée, insérée ou une fin coupée ;
- **sauvegardes chiffrées** (AES-256-GCM, clé tirée d'une phrase secrète par scrypt), vérifiables et restaurables.

**Clés d'accès et appareils connectés.** Chacun ajoute ses clés d'accès dans **Mon compte › Clés d'accès** (Touch ID, Windows Hello, téléphone, clé de sécurité) ; l'écran de connexion propose alors « Se connecter avec une clé d'accès ». Les navigateurs l'exigent : le site doit être en **HTTPS** (ou ouvert sur `localhost`). Une clé d'accès vaut à elle seule deux facteurs, aucun code à 6 chiffres n'est demandé en plus. **Mon compte › Appareils connectés** liste les sessions ouvertes (navigateur, adresse, dernière activité) et permet d'en fermer une ou toutes les autres. Derrière un reverse proxy, réglez `TRUST_PROXY=1` : sans lui, toutes les connexions semblent venir du proxy et l'alerte de nouvelle adresse ne peut pas fonctionner.

**Pas d'API publique, par choix.** Les routes `/api/…` et le WebSocket ne servent qu'à l'application elle-même (session, anti-CSRF, droits vérifiés à chaque appel). Il n'y a ni jeton d'accès, ni webhook entrant, ni point d'entrée destiné à d'autres programmes : les échanges avec d'autres outils passent par des fichiers (import et export), ce qui garde la surface d'attaque minimale.

Le détail de l'audit et des corrections est dans [docs/SECURITE.md](docs/SECURITE.md). Une faille ? Signalez-la en privé via l’onglet « Security » du dépôt plutôt qu’en issue publique.

---

## 🏗 Architecture

```
app/            → l'application web : index.html (HTML + CSS + JS, aucun framework, aucun CDN) et la page 404 animée
server/         → server.js, serveur Node.js sans dépendance : API, WebSocket (RFC 6455), comptes, versions, audit
installation/   → installeurs en une ligne (macOS/Linux, Windows), lanceurs double-clic, serveur Linux HTTPS
bin/            → lanceur npx
exemples/       → schéma de démonstration, tutoriel, modèle d'inventaire CSV, inventaire, scan Nmap, dessin Visio et configurations d'équipements fictifs à importer
docs/           → sécurité, identité graphique, GIFs et bannière du README
tests/          → tests de non-régression : parcours dans Chromium headless (tests/e2e) et contrôle de l'image Docker (tests/docker)
Dockerfile, docker-compose.yml → image Docker (amd64 + arm64)
```

La synchronisation repose sur des opérations (`put`, `del`, `order`, `pages`…) diffusées par WebSocket, avec instantanés réguliers sur disque. Pas de base de données : de simples fichiers JSON, faciles à sauvegarder.

---

## 🤝 Contribuer

Les issues et pull requests sont les bienvenues : nouvelles icônes, traductions, intégrations. Gardez l'esprit du projet : **zéro dépendance** et **un seul fichier** pour l'app.

**Tests de non-régression.** Avant de proposer une modification, lancez :

```bash
npm install && npx playwright install chromium
npm test
```

Les tests ouvrent l'application dans Chromium headless et rejouent les parcours essentiels : édition en mode local (équipements, liaisons, zones, annuler/rétablir, vues ISO et 2D, export, sauvegarde automatique, contrôles), serveur (création, synchronisation, persistance), imports JSON, CSV, Nmap, Visio et configurations d'équipements par bouton et par glisser-déposer, collaboration à deux navigateurs, droits des comptes et liens de consultation. Chaque lancement démarre un serveur jetable avec des comptes fictifs, puis efface tout. `npm run test:docker` construit l'image et vérifie qu'elle tourne verrouillée (sonde de santé, aucun shell, système de fichiers en lecture seule). Ces tests ne servent qu'au développement : Playwright n'est jamais installé avec l'application. La CI les exécute à chaque push et pull request, et l'image Docker n'est publiée que s'ils passent.

## 💜 Soutenir le projet

Isomesh est gratuit, open source et le restera. Si l'outil vous fait gagner du temps, vous pouvez soutenir son développement via **[GitHub Sponsors](https://github.com/sponsors/RacineDeA)**, en un don ponctuel ou mensuel.

Vous pouvez aussi l'aider sans rien dépenser : une ⭐ sur le dépôt, un partage à un collègue, un retour ou une idée dans les [issues](../../issues).

## 📄 Licence

[MIT](LICENSE) — utilisez, modifiez, partagez.

<p align="center"><sub>Isomesh est un projet indépendant. Les icônes sont des dessins originaux ; les noms de produits cités dans les fiches d'exemple appartiennent à leurs propriétaires.</sub></p>
