<p align="center">
  <img src="docs/banner.svg" alt="Isomesh — isometric, collaborative, self-hosted infrastructure diagrams" width="100%">
</p>

<p align="center">
  🇬🇧 English · <a href="README.md">🇫🇷 Français</a>
</p>

<p align="center">
  <a href="#-whats-new-in-22"><img alt="Version 2.2" src="https://img.shields.io/badge/version-2.2-F59E0B?style=for-the-badge"></a>
  <a href="https://github.com/RacineDeA/isomesh/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/RacineDeA/isomesh?style=for-the-badge&logo=github&logoColor=white&label=stars&color=FACC15&cacheSeconds=3600"></a>
  <a href="https://github.com/RacineDeA/isomesh/releases"><img alt="Downloads" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FRacineDeA%2Fisomesh%2Fcompteurs%2Ftelechargements.json&style=for-the-badge&logo=github&logoColor=white&label=downloads&color=22C55E&cacheSeconds=3600"></a>
  <a href="https://github.com/RacineDeA/isomesh/pkgs/container/isomesh"><img alt="Docker image downloads" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FRacineDeA%2Fisomesh%2Fcompteurs%2Fdocker.json&style=for-the-badge&logo=docker&logoColor=white&cacheSeconds=3600&label=docker%20pulls"></a>
  <a href="#-install"><img alt="Install" src="https://img.shields.io/badge/install-30_seconds-22D3EE?style=for-the-badge"></a>
  <img alt="Zero dependencies" src="https://img.shields.io/badge/dependencies-0-4F6EF7?style=for-the-badge">
  <img alt="Docker" src="https://img.shields.io/badge/Docker-amd64_%7C_arm64-2496ED?style=for-the-badge&logo=docker&logoColor=white">
  <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-A78BFA?style=for-the-badge">
  <a href="https://github.com/sponsors/RacineDeA"><img alt="Support the project" src="https://img.shields.io/badge/support-GitHub_Sponsors-EA4AAA?style=for-the-badge&logo=githubsponsors&logoColor=white"></a>
</p>

<p align="center">
  <b>Draw your infrastructure in isometric 3D, together, in real time.</b><br>
  Network, servers, racks, cloud, Kubernetes: a diagram that looks good <i>and</i> is useful — device sheets, IP plan, failure analysis, runbook.<br>
  One HTML file, a small dependency-free Node.js server, and your data stays with you.
</p>

<p align="center">
  <img src="docs/gifs/hero.gif" alt="Projects home, opening a diagram and moving between pages" width="92%">
</p>

> The interface is available in **English and French**. It follows your browser's language, and the 🌐 button switches between them. The screenshots and GIFs below show the French interface.

---

## 🆕 What's new in 2.2

- ⇄ **Compare with a new scan**: re-import an Nmap scan or a CSV inventory onto an existing diagram; the new devices, the ones that changed (IP, name, OS…) and the ones that disappeared are shown in colour, to accept or reject one by one ([how it works](#-keeping-the-diagram-up-to-date))
- 🕓 **Compare a version**: from the history, the diagram shows what changed since a version (green, orange, red) and **who did it**
- 🔑 **Passkeys**: password-free sign-in with the device's fingerprint, face or PIN, immune to phishing
- 💻 **Signed-in devices**: every session listed in "My account", remote sign-out, an alert when the account signs in from an unusual address
- 🏢 **Company sign-in (SSO OpenID Connect)**: Microsoft Entra ID, Google Workspace, Keycloak, Authentik… with permissions that follow groups ([setup](#-company-sign-in-sso))
- 🧱 **Flow matrix between zones**: who talks to whom, on which ports and why, checked against ANSSI recommendations and against the diagram ([details](#-flow-matrix-between-zones))
- 🔌 **Device output import**: paste (or choose as a file) a `show cdp neighbors`, a `show lldp neighbors`, an ARP table or a MAC table, neighbours and links are deduced, ports included
- 💾 **Encrypted backups**, scheduled, checkable and restorable in one click, including on a fresh server ([details](#-encrypted-backups))
- 🔗 **Tamper-evident audit log**: each line is sealed with the fingerprint of the previous one, a button checks the chain
- 🔏 **Signed distribution**: Docker image signed with cosign, with its SBOM; installers published with signed SHA-256 checksums ([verify](#verify))
- 🧪 **Imports tested with booby-trapped files**: thousands of damaged CSV, XML, JSON and device outputs on every release

## 🆕 What's new in 2.1

- 👥 **Livelier collaboration**: when someone moves an element, everyone else sees it move during the drag, and its sheet says "… is editing this element"
- 🔎 **Readable overviews**: zone titles always readable, IP addresses hidden from afar and shown again as you zoom in, tooltips no longer pop up on a simple hover
- 🛰 **More compact generated plans** from an Nmap scan or a CSV inventory
- 🧰 **Tools at hand** in the right panel: inventory, IP plan, racks, documentation, scenes, network analysis; the checks button shows the real count
- 🗄 **Richer demo** with a rack and linked documentation

## 🆕 What's new in 2.0

- 🛰 **Plan generated automatically** from an Nmap scan or a CSV inventory
- 🗂 **Microsoft Visio import** (`.vsdx`): the diagram is redrawn in isometric view, one page per Visio page
- 🧾 **Device configuration import** (Cisco, FortiGate, pfSense, OPNsense, Juniper, SonicWall, D-Link, HPE Aruba): the infrastructure drawn in one go, firewall rules included in the flow matrix
- 🗺 **Flat 2D view**, on top of the isometric view
- 📁 **Folders and subfolders**, personal or shared with the team, and **restricted folders** visible only to their members
- 👥 **"Team and permissions"** page to manage roles and access; a new diagram is private by default
- 🔑 **Two-factor authentication** (TOTP and backup codes), optional or required by the administrator
- 📜 Clearer **audit log**, **notifications** that say what changed
- 🗑 30-day **trash**
- 📘 **[Full PDF guide](docs/Guide-Isomesh-en.pdf)** (55 pages) · [version française](docs/Guide-Isomesh.pdf)
- 🧹 About thirty fixes after a complete test run with a fictional IT services company

Already installed? See [Updating](#-updating): your accounts and diagrams are kept.

---

## ✨ At a glance

| | |
|---|---|
| 🧊 **Isometric and alive** | Nearly 70 3D icons (network, servers, cloud, security, Kubernetes…), VLAN/DMZ zones, typed links (fiber, Ethernet, Wi-Fi, VPN, 4G/5G) with animated packets. |
| 👥 **Real-time collaboration** | Colleagues' named cursors, shared selections, "follow" mode, avatars, notifications, comments. |
| 🗺 **ISO or 2D view** | Each page shows in isometric or flat (classic network plan), with one click on **ISO / 2D** or the `D` key. |
| 📁 **Folders and trash** | A tree of folders and subfolders (panel shown or hidden as you like), personal or team, switchable at any time by authorized accounts, organized by drag and drop. **Restricted folders** (one per customer, for example): visible only to their members, whose permissions apply to everything inside. A deleted diagram stays 30 days in the trash, restorable in one click. |
| 🛰 **Plan generated automatically** | Import an **Nmap** scan or a **CSV** inventory: zones per VLAN or subnet, switches, gateways and links are inferred. To try it: fictional [CSV inventory](exemples/inventaire-fictif.csv) and [Nmap scan](exemples/scan-nmap-fictif.xml). |
| 🗂 **Visio import** | Import a **Microsoft Visio** drawing (`.vsdx`): each Visio page becomes an Isomesh page and the layout is kept. Network shapes become devices (icon from the shape and its text; IP, name, OS and vendor taken from the shape data), connectors become links (fiber, Wi-Fi, WAN… guessed from their text), containers and large frames become zones. To try it: fictional [Visio drawing](exemples/schema-visio-fictif.vsdx). An old `.vsd` must first be saved again as `.vsdx` in Visio. |
| 🧾 **Configuration import** | Choose your devices' configurations (one per file, several at once, or dropped on the home page): **Cisco** IOS / IOS-XE / NX-OS / ASA, **Fortinet** FortiOS, **pfSense** and **OPNsense** (`config.xml`), **Juniper** Junos (braces or `display set`), **SonicWall** SonicOS (`show current-config` or `.exp` backup), **D-Link** (DES / DGS, old and new syntax), **HPE Aruba** (ArubaOS-Switch / ProCurve and AOS-CX, `show running-config`). The diagram is drawn in tiers (Internet, firewalls, routers, core, access): one zone per network or VLAN, known hosts (address objects, DHCP reservations) in their zone, links deduced from interface descriptions (with the ports on both ends), shared subnets and carried VLANs. **Static routes** draw the remote networks (zone and cloud linked to their gateway: an imported device, an inferred router shown dashed, or a VPN tunnel); **NAT** (port forwards, virtual IPs, 1:1 and outbound NAT) is listed in the device sheet, and flows to a translated public address point to the internal server, with the translation written in their justification. Firewall policies and ACLs applied to interfaces fill the **flow matrix**; the matrix's "Import firewall rules…" button also adds them to an existing diagram, without duplicates. Parsing happens in the browser: nothing is sent anywhere, and passwords, keys, shared secrets and SNMP communities are never kept. To try it: [fictional configurations](exemples/configs-fictives/). |
| 🗄 **Rack view** | Rack elevation down to the U: drag and drop, fill rate, overlap detection. |
| 🔌 **Switch ports** | 8 to 96 ports + SFP, a front panel showing what is plugged into each port, duplicate ports flagged. |
| 📘 **Linked documentation** | One Markdown runbook per diagram, with clickable `[[references]]` to devices. |
| 🔎 **Actually useful** | CMDB sheets, IP addressing plan, automatic checks, single-point-of-failure analysis and failure simulation. |
| 🎬 **Presentable** | Scenes, cinematic presentation mode, laser pointer, view links without an account, iframe embedding. |
| 🔐 **Serious about security** | Strict CSP, scrypt, CSRF, audit log, per-diagram permissions, anti-SSRF. See [docs/SECURITE.md](docs/SECURITE.md) (in French). |
| 🌐 **English or French** | The whole interface, the templates and the tutorial, in the language of your browser. |
| 📦 **Zero dependencies** | No `npm install`. Even works without a server: open `app/index.html`. |

---

## 🚀 Install

### Which method?

| Your situation | Method | Time |
|---|---|---|
| A server (or a PC) with **Docker**, for a whole team | [🐳 Docker](#-docker-recommended) | 2 min |
| Just **try it on your computer** (Windows, Mac or Linux) without Docker | [🪟 Windows](#-windows) · [🍎 🐧 macOS · Linux](#--macos--linux) | 1 min |
| A Linux server **online, over HTTPS** with a domain name, without Docker | [🌍 Online server](#online-server) | 5 min |
| **Install nothing** at all | [📦 Local mode](#-without-installing-anything) | 0 min |

Whatever the method, the first start prints a **first-install link**: open it to create the administrator account.

<p align="center"><img src="docs/gifs/installation.gif" alt="Verifying the image signature (cosign, SHA-256 digest), docker run, then the first-install link" width="78%"></p>

### 🐳 Docker <sub>(recommended)</sub>

You need **Docker**: [Docker Desktop](https://www.docker.com/products/docker-desktop/) on Windows and macOS (started before you type the commands), or Docker Engine on Linux. No need to download the code: the image is ready at `ghcr.io/racinedea/isomesh` (Intel/AMD and ARM), rebuilt on every change.

**1. Start Isomesh**

Linux, macOS (Terminal):

```bash
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 \
  --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

Windows (PowerShell): the same command, but lines are continued with a backtick `` ` ``, not a backslash `\`. The simplest is to type it on one line:

```powershell
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

| Option | Why |
|---|---|
| `--name isomesh` | the container's name, used by every command below |
| `--restart unless-stopped` | starts again by itself with the machine (and with Docker Desktop) |
| `-p 8080:8080` | Isomesh answers on port 8080 of the machine. Port already taken? Use `-p 8090:8080` and open port 8090 |
| `-v isomesh-data:/data` | **your data** (accounts, diagrams, backups) goes into the `isomesh-data` volume, never into the container: the container can be deleted and recreated without losing anything |
| `--read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges` | hardening: only `/data` is writable, no system privileges (keep them) |

**2. Create the administrator account**

```bash
docker logs isomesh
```

Open the link printed after "➜ Première installation / First install" (or open `http://localhost:8080` and enter the code shown). The other addresses listed (`172.17…`) are internal to Docker: ignore them.

**3. Open Isomesh**

- on the machine itself: `http://localhost:8080`
- from another computer: `http://<machine-IP-address>:8080` (allow port 8080 in the machine's firewall if needed)

To have the first-install link show the right address straight away, add `-e PUBLIC_URL=http://<address-or-name>:8080` to the `docker run` command.

<details>
<summary><b>With Docker Compose, or building the image yourself from the code</b></summary>

**Docker Compose**: the repository's [`docker-compose.yml`](docker-compose.yml) has all the options above (and caps memory at 512 MB). It builds the image from the code:

```bash
git clone https://github.com/RacineDeA/isomesh
cd isomesh
docker compose up -d --build
docker compose logs isomesh
```

**Building the image without Compose** (for example to test a change):

```bash
git clone https://github.com/RacineDeA/isomesh
cd isomesh
docker build -t isomesh .
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data isomesh
```

Careful: the last line runs the **local** image `isomesh`, not `ghcr.io/racinedea/isomesh`. To update it you will have to rebuild it (see below): `docker pull` does not change it.
</details>

### 🪟 Windows

In **PowerShell**:

```powershell
irm https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.ps1 | iex
```

Installs Node.js if needed (winget), creates an **Isomesh** shortcut (with its logo) on the Desktop and opens the browser. Isomesh then runs **in the background, with no window**: closing the browser does not stop it, and the shortcut simply reopens the app. To stop it: Start menu › Isomesh › **Arrêter Isomesh** (Stop Isomesh).

### 🍎 🐧 macOS · Linux

```bash
curl -fsSL https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.sh | bash
```

Also creates the icons: **Isomesh** and **Arrêter Isomesh** (Stop Isomesh) apps in `~/Applications` on macOS (Launchpad, Spotlight, Dock), an **Isomesh** entry in the applications menu on Linux.

Isomesh then runs **in the background**: you can close the terminal. Useful commands:

| Command | Effect |
|---|---|
| `isomesh` | opens Isomesh (starts it if needed) |
| `isomesh stop` | stops it |
| `isomesh status` | tells whether it is running |
| `isomesh logs` | shows the log |
| `isomesh update` | updates it |

### 📦 Without installing anything

- **Local mode**: download the ZIP and open `app/index.html`. Everything is saved in the browser (no collaboration).
- **Double-click**: `installation/Isomesh.command` (macOS, runs in the background) or `installation/Isomesh.bat` (Windows, runs as long as its window stays open; prefer the PowerShell command above to run in the background).
- **npx**: `npx github:RacineDeA/isomesh`

### 🔄 Updating

An update replaces Isomesh's **code**, never **your data**: accounts and diagrams stay in the Docker volume or the data folder. Still, to be safe, make a backup right before (**Team and permissions › Backups › Back up**, see [Encrypted backups](#-encrypted-backups)).

#### 🐳 Docker, with the ready-made image (`ghcr.io/racinedea/isomesh`)

Three commands, the same on Windows, macOS and Linux:

```bash
docker pull ghcr.io/racinedea/isomesh
docker rm -f isomesh
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data ghcr.io/racinedea/isomesh
```

1. `docker pull` downloads the new version of the image;
2. `docker rm -f` deletes the old container (the `isomesh-data` volume is **not** touched);
3. `docker run` recreates the container with the new image, **exactly as at install time** (same volume name, same `-e` options if you added any).

Then reload the page bypassing the browser cache: **Ctrl+F5** (Windows, Linux) or **⌘⇧R** (macOS). No need to recreate the account: the first-install link no longer appears.

#### 🐳 Docker, with an image built from the code

```bash
cd isomesh                       # the cloned folder
git pull
docker build --no-cache -t isomesh .
docker rm -f isomesh
docker run -d --name isomesh --restart unless-stopped -p 8080:8080 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -v isomesh-data:/data isomesh
```

With Compose: `git pull`, then `docker compose up -d --build`.

<details>
<summary><b>Docker: checking which version is running, and troubleshooting</b></summary>

- **Which image is running?** `docker ps --format "{{.Names}}  {{.Image}}  {{.Status}}"`. If the image column shows `isomesh` rather than `ghcr.io/racinedea/isomesh`, it is a locally built image: `docker pull` does not update it, you have to rebuild it.
- **Which commit is the ready-made image from?** `docker inspect --format "{{index .Config.Labels \"org.opencontainers.image.revision\"}}" ghcr.io/racinedea/isomesh` gives the commit, to compare with the [latest commit on `main`](https://github.com/RacineDeA/isomesh/commits/main).
- **The code changed but the app looks the same**: it is almost always a cache. Rebuild with `--no-cache`, check that `docker rm -f` then `docker run` were really done (a plain `docker restart` keeps the old image), then Ctrl+F5.
- **Empty editor after a build on Windows** (Windows line endings in the clone): fixed since 15/12/2026, run `git pull` and rebuild with `--no-cache`.
- **"name is already in use"** on `docker run`: the old container still exists, run `docker rm -f isomesh` first.
- **"port is already allocated"**: another program uses port 8080, change `-p 8080:8080` to `-p 8090:8080`.
- **Password blocked by a browser extension** when creating the account: the extension refuses to send a password over HTTP. Open the page in a private window (without extensions), or turn the extension off for this site. Beyond the machine itself, prefer HTTPS.
- **My diagrams are gone**: the container was recreated with another volume (`-v` forgotten or a different name). `docker volume ls` lists the volumes: recreate the container with the right name after `-v`.
- **Raw copy of the volume**, on top of the encrypted backups (the image has no shell, so a small `alpine` image is used):
  ```bash
  docker run --rm -v isomesh-data:/data:ro -v "${PWD}:/copie" alpine tar czf /copie/isomesh-data.tar.gz -C /data .
  ```
  creates `isomesh-data.tar.gz` in the current folder (works in PowerShell too).
</details>

#### Other installs

| Installation | To update |
|---|---|
| 🪟 Windows | Start menu › Isomesh › **Mettre à jour Isomesh** (Update Isomesh), or run the PowerShell install command again. A copy of the data is made first (`sauvegardes` folder, the last 5 are kept). |
| 🍎 🐧 macOS · Linux | `isomesh update`, with the same copy of the data first. |
| 🌍 Online server | in the cloned folder: `git pull`, then `sudo bash installation/serveur-linux.sh your-domain` (see below) |
| 📦 Without installing anything | replace the files **in the same place**: diagrams live in the browser, tied to the location of `app/index.html`. To be safe, export them first (File › Export). |

<a id="verify"></a>
<details>
<summary><b>🔏 Verify what you install (signatures, SBOM, checksums)</b></summary>

Everything distributed is signed by the GitHub workflow that built it, with [Sigstore](https://www.sigstore.dev/): no secret key to keep, the signature proves the file comes from this repository, from this workflow, and has not been changed since.

**The Docker image** is signed with cosign, and carries the list of its components (SBOM, SPDX format) and its provenance:

```bash
cosign verify ghcr.io/racinedea/isomesh:latest \
  --certificate-identity-regexp '^https://github.com/RacineDeA/isomesh/\.github/workflows/docker\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
gh attestation verify oci://ghcr.io/racinedea/isomesh:latest -R RacineDeA/isomesh
```

**The installers and sources** (`install.sh`, `install.ps1`, `serveur-linux.sh`, `.tar.gz` and `.zip` archives) are attached to each [release](https://github.com/RacineDeA/isomesh/releases), with a signed `SHA256SUMS` file and an SBOM of the sources:

```bash
cosign verify-blob SHA256SUMS --bundle SHA256SUMS.sigstore.json \
  --certificate-identity-regexp '^https://github.com/RacineDeA/isomesh/\.github/workflows/docker\.yml@' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com
sha256sum -c SHA256SUMS --ignore-missing      # macOS: shasum -a 256 -c SHA256SUMS
gh attestation verify install.sh -R RacineDeA/isomesh
```

On Windows, `Get-FileHash install.ps1` gives the checksum to compare with the matching line of `SHA256SUMS`.
</details>

<a id="online-server"></a>
<details>
<summary><b>🌍 Put Isomesh online for your team (HTTPS, domain name)</b></summary>

On a Debian or Ubuntu server, with a domain name pointing to it (a free DuckDNS subdomain is enough):

```bash
git clone https://github.com/RacineDeA/isomesh && cd isomesh
sudo bash installation/serveur-linux.sh my-team.duckdns.org
```

The script installs Node.js and Caddy if needed, creates a hardened systemd service (dedicated user, writes limited to the data), and gets a Let's Encrypt HTTPS certificate automatically. **Running the script again = updating**, without losing accounts or diagrams.

With Docker behind a reverse proxy (Traefik, Caddy, nginx): set `COOKIE_SECURE=1`, `TRUST_PROXY=1` and `PUBLIC_URL=https://your-domain`.
</details>

<details>
<summary><b>⚙️ Environment variables</b></summary>

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Listening port |
| `HOST` | `0.0.0.0` | Listening address (`127.0.0.1` behind a reverse proxy) |
| `ISOMESH_DATA` | `server/data` | Folder for accounts, diagrams, versions and the audit log |
| `PUBLIC_URL` | `http://localhost:PORT` | Address shown in the first-install link |
| `COOKIE_SECURE` | — | `1` behind HTTPS: `Secure` cookie and HSTS header |
| `TRUST_PROXY` | — | `1` to read the real IP from `X-Forwarded-For` (anti-bruteforce, audit, new-address alert) |
| `OPEN_BROWSER` | — | `1` to open the browser at startup |
| `TLS_CERT` / `TLS_KEY` | — | Direct HTTPS, without a reverse proxy |

Command line: `node server/server.js adduser <login> [--admin|--viewer]`, `passwd <login>`, `users`.
</details>

---

## 🎞 Features in pictures

📘 **Full guide (PDF, 55 pages)**: every feature explained with screenshots, through the example of a fictional IT services company and its customers: restricted folders per customer, permissions, sharing, CSV and Nmap import, audit log, two-factor authentication. → [docs/Guide-Isomesh-en.pdf](docs/Guide-Isomesh-en.pdf) (French version: [docs/Guide-Isomesh.pdf](docs/Guide-Isomesh.pdf))

### 🗺 ISO or 2D view
The same diagram in isometric to present, or **flat** for a classic corporate network plan: one click on **ISO / 2D** (or the `D` key). The choice is saved per page and shared with the team; you edit normally in both views.

<p align="center"><img src="docs/gifs/vue-2d.gif" alt="A corporate network switching from isometric to 2D, moving a switch, then back to ISO" width="88%"></p>

### 👥 Real-time collaboration
Each colleague has a named, colored cursor, their selections appear dotted, and changes arrive instantly. Click an avatar to **follow** their view.

<p align="center"><img src="docs/gifs/collab.gif" alt="A colleague's cursor moves a device live" width="88%"></p>

### 🗄 Rack elevation
Place servers, switches and UPSs **down to the U**. Drag to rearrange, double-click to find the device on the diagram. Overlaps and overflows are flagged by the automatic checks.

Click a switch to see **its front panel**: each connected port takes the color of its link (copper, fiber), with the device and port on the other end. The number of ports (8, 16, 24, 48…) and the SFP ports are set in the sheet, the port at each end is picked on the link, and "Number" assigns the free ports in one go. A port used twice is flagged by the checks.

<p align="center"><img src="docs/gifs/racks.gif" alt="Elevation of a 42U rack, then a switch's port panel" width="88%"></p>

### 📘 Documentation linked to the diagram
One Markdown runbook per diagram: procedures, access, checklists. Type `[[Device name]]`: the reference shows its status and IP, and a click takes you to it.

<p align="center"><img src="docs/gifs/documentation.gif" alt="Writing a runbook with clickable references to devices" width="88%"></p>

### 🧩 Icons: Kubernetes, packs and import from a link
Pods, Deployments, Services, Ingress, volumes… drawn in the same style. Add your own icons by drag and drop, **from a web link**, or share them as a **pack** with your colleagues.

<p align="center"><img src="docs/gifs/icones.gif" alt="Placing Kubernetes icons and importing an icon from a link" width="88%"></p>

### 🎬 Presentation mode
Title screen, transitions between scenes, autoplay, focus on elements, laser pointer (`L`). Great for a thesis defense, an architecture review or a customer demo.

<p align="center"><img src="docs/gifs/presentation.gif" alt="Scene-by-scene presentation of a 3-tier architecture" width="88%"></p>

### 🔗 Embed in a wiki, Notion or a website
Create a **view link** (read-only, no account needed, with expiry) and copy the `<iframe>` code: the diagram shows full-frame, always up to date.

<p align="center"><img src="docs/gifs/integration.gif" alt="A diagram embedded in a wiki page, navigable" width="88%"></p>

---

## 🧰 Everything inside

<details open>
<summary><b>Drawing</b></summary>

- 2:1 isometric view, snapping grid, smooth zoom and pan, minimap, full screen
- Library: network, compute, data, workstations, security, services, cloud, campus, **Kubernetes** + your own icons
- Typed links (Ethernet, fiber, Wi-Fi, 4G/5G, VPN, WAN, serial) with speed, flow direction and animated packets
- Zones (VLAN, DMZ, sites), texts, colors, labels with `{ip}` `{os}` `{vlan}` variables, status dots
- Multiple pages, layers, copy/paste, undo/redo, `⌘K` command palette
</details>

<details>
<summary><b>Infrastructure documentation</b></summary>

- A device sheet per device: hostname, IP, VLAN, OS, role, owner, model, free fields
- **Rack view**: position and height in U, fill rate, automatic placement of connected devices
- **Network ports**: number of ports and SFP per device, a front panel with what is plugged into each port, port picked at both ends of a link, automatic numbering, duplicates detected
- **Markdown documentation** for the diagram with `[[device]]` references
- Inventory, IP addressing plan, detection of conflicts and inconsistent subnets
- Network analysis: paths, single points of failure, failure simulation
</details>

<details>
<summary><b>Collaboration and sharing</b></summary>

- Individual accounts, **admin / member / viewer** roles, per-diagram permissions (view, edit, manage)
- **Restricted folders**: a team folder can have its own members (view, edit, manage); it, its subfolders and its diagrams are invisible to other accounts, ideal to manage several customer estates on one server
- Simultaneous editing: cursors, selections, avatars, "follow" mode, pinned comments, notifications
- Projects home page: automatic previews, search, filters, favorites
- Version history: automatic snapshots, named versions, preview and restore; **"Compare"** shows on the diagram what changed since a version (added in green, changed in orange, removed in red) and who did it
- View links without an account (expiry, revocation, view counter) and **iframe embedding**
- **Two-factor authentication** (6-digit code from an app like Google Authenticator): optional, or required by the administrator for administrators or for everyone
- **Passkeys**: password-free sign-in with the device's fingerprint, face or PIN (HTTPS or localhost)
- **Company sign-in (SSO OpenID Connect)**: automatic account creation, roles taken from groups, linking of existing accounts, local fallback accounts
- **Signed-in devices** in "My account": every session with its browser and address, remote sign-out; an alert when the account signs in from an unusual address
- **Audit log** for administrators: sign-ins, failures, accounts, permissions, links, deletions (CSV export)
</details>

<details>
<summary><b>Import / export</b></summary>

- **Import**: JSON, CSV (inventory), **Nmap** scan, **Visio** drawing (`.vsdx`), **device configurations** (Cisco, FortiGate, pfSense, OPNsense, Juniper, SonicWall, D-Link, HPE Aruba), text "as code", templates, icons (file, link, pack). From the home page, a CSV or a scan creates a complete diagram; extra CSV columns: `VLAN`, `Linked to`, `Link` (ethernet, fiber, wifi…)
- **Compare with a new scan**: an Nmap scan or a CSV re-imported onto an existing diagram shows the new devices, the ones that changed (IP, name, OS…) and the ones that disappeared; each line is accepted or rejected before it is applied, and everything can be undone with ⌘Z
- **Organization**: a tree up to 8 levels deep, a "Tree" panel to show or hide, folders and diagrams movable by drag and drop; a branch can switch from personal to team (and back) with its subfolders, a decision reserved for administrators and the members they allow ("Can organize team folders" box in "Team & permissions"); personal folders (invisible to colleagues) and team folders (only their creator or an admin edits them; filing a diagram there requires edit permission), 30-day trash
- **Export**: PNG, SVG, multi-page PDF, HTML technical report, Markdown, **Mermaid**, **draw.io**, CSV, JSON
- Ready-made templates: home lab, Active Directory lab, 3-tier, SOC, multi-site VPN, cloud & Kubernetes
- Built-in interactive tutorial
</details>

<details>
<summary><b>Keyboard shortcuts</b></summary>

| Key | Action | Key | Action |
|---|---|---|---|
| `V` `H` | Select / hand | `C` `Z` `T` | Connector / zone / text |
| `F` | Fit to screen | `G` | Grid |
| `B` | Hide / show the icon library | `D` | ISO / 2D view |
| `A` | Network analysis | `I` | Inventory and IP plan |
| `L` | Layers (laser in presentation) | `M` | Comment |
| `P` | Presentation | `⌘K` | Command palette |
| `⌘D` | Duplicate | `⇧⌘H` | Projects home |
</details>

---

## 📥 Importing a CSV inventory

Start from the **[empty template](exemples/modele-inventaire.csv)** (the columns, nothing else), or from the [filled example](exemples/inventaire-fictif.csv) to see the result. Both use French column names, but English ones work just as well. The file opens in Excel; save it as **CSV UTF-8** (separator `;`, `,` or tab, detected automatically). From the home page, **Import › CSV inventory** creates a complete diagram.

One row = one device. Only one of the first three identity columns is **required**; the others are **recommended** for a complete plan, and all are optional.

| Column | | What it brings | Recognized values |
|---|---|---|---|
| `Name` | required* | The label shown under the icon | free text |
| `Hostname` | required* | DNS name, copied into the sheet | `dc01.domain.local`… |
| `IP` | required* | Places the device in its subnet and feeds the addressing plan | `10.0.10.20` |
| `Type` | recommended | Picks the icon (otherwise: server) | `Firewall`, `Router`, `Switch`, `Access point`, `Server`, `Virtual machine`, `Hypervisor`, `Storage`, `Database`, `Domain controller`, `Workstation`, `Laptop`, `Printer`, `Smartphone`, `Tablet`, `IP phone`, `Camera`, `UPS`, `Rack`… (name of a library icon) |
| `VLAN` | recommended | One zone per VLAN, with its switch; without a VLAN, one zone per /24 subnet | `10`, `20`… |
| `OS` | recommended | Device sheet | `Windows Server 2022`, `Debian 12`… |
| `Role` | recommended | Device sheet | `Active Directory, DNS`… |
| `Model` | optional | Device sheet (model, serial number) | free text |
| `Owner` | optional | Device sheet | a team or a person |
| `Status` | optional | Colored dot | `In service`, `Degraded`, `Out of service`, `Maintenance`, `Planned` |
| `Linked to` | optional | Connects the device to another one instead of its zone's switch | the `Name`, `Hostname` or `IP` of another row |
| `Link` | optional | Link type | `ethernet`, `fiber`, `wifi`, `4g`/`5g`, `vpn`, `wan`, `serial` |
| `Notes` | optional | Description shown on hover | free text |

\* at least one of the three. Column names ignore case and accents, and a few synonyms are accepted (`IP address`, `System`, `Uplink`, `Connected to`…). **Any other column** becomes a custom field of the sheet (for example `Asset number` or `Warranty`). An inventory exported from the English interface uses English headers and imports back as is.

---

## ⇄ Keeping the diagram up to date

A network plan starts ageing the moment it is drawn. Isomesh checks it against the real network with no agent and no automatic connection: all it takes is a new file.

**Compare with a new scan.** In a diagram, **File › Import › Compare with a new scan**, then pick an Nmap scan (`.xml`) or an inventory (`.csv`). Dropping the file onto a page that already has devices does the same. A panel lists the differences and the diagram shows them in colour:

| | What it is | If you accept |
|---|---|---|
| 🟢 **New** | in the file, not on the diagram | added to its subnet's zone and linked to its switch |
| 🟠 **Changed** | different IP, hostname, OS or MAC address (for a CSV: also VLAN, role, owner, model, status, name) | the sheet is updated; the old value is shown struck through before you apply |
| 🔴 **Missing** | on the diagram, absent from the file | marked "Out of service", or removed from the diagram with its links (your choice) |

- A device is recognised by its **MAC address**, otherwise its **hostname**, otherwise its **IP** (and its **name** for a CSV): a server that changes address is still the same server.
- Only the **subnets present in the file** are compared: a partial scan does not make the rest of the diagram disappear. Devices already "Out of service" or "Planned" are not reported.
- Each line can be ticked or unticked; clicking a line centres the view on the device. **Apply** does everything in one step that ⌘Z undoes. **New page** keeps the previous behaviour: a plan generated alongside.

**Compare a version.** **File › Version history › Compare**: the diagram switches to read-only and shows what changed since that version, additions in green, changes in orange, removals as red ghosts. The panel details each change (for example `IP: 10.0.0.10 → 10.0.0.20`) and says **who** made it. Create a named version before any work ("Before migration") to compare afterwards.

**Importing a whole customer folder.** **File › Import › Whole customer folder** (or several files dropped at once on the home page or on the diagram): choose all of a customer's files together, configurations (`.exp`, `.bin`, `.conf`, `.txt`…), AD / DHCP CSV or Nmap scan, MAC / LLDP / ARP tables and flow CSV. Each file is recognised from its content; a summary sorts them by step before you confirm, then they are applied in the order configurations → hosts and servers → MAC tables → flows (all configurations are read together: no duplicate zone). A report follows; a single ⌘Z / Ctrl+Z undoes the whole import. From the server's home page, a new diagram is created.

**Clean layout, page by page.** When the folder holds configurations, the "Clean layout, page by page" box of the summary is ticked: the diagram is laid out in 2D, ready to print.
- **Physical wiring**: one frame per switch, with what is plugged into it and on which port. Links between switches and to the firewall come from the MAC tables (each switch sees the others' address on the port leading to them), LLDP / CDP neighbours and port descriptions. Hypervisors are recognised by their VMs, access points by their VLANs, printers, phones and UPSs by the vendor of their network card.
- **Networks and VLANs**: one zone per network with its servers and gateway, the firewall and Internet accesses in the centre.
- From 6 workstations, phones or unidentified hosts in a network (10 for printers and cameras), a single item stands for them and their list is in its details. Untick the box to keep one icon per host, on a single page.
- Anything assumed is marked "Inferred, to be confirmed" and listed in the diagram's documentation. Without a MAC table, only the links written in the configurations are drawn. Beyond five routing devices on one site, the networks page keeps the usual layout.
- **Several sites**: the import separates them on its own (Meraki network, LLDP neighbours, port descriptions, gateway, shared local network, VPNs between firewalls, folder and file names). Each site gets its two pages, and an **overview** shows the sites, their Internet accesses, what they contain and the VPNs between them. The safest way is to put each site's files in a sub-folder with its name, then pick the customer folder with "A folder…".
- IPsec tunnels, DHCP ranges and the SSL VPN range are read from the configurations (SonicWall, FortiGate, pfSense / OPNsense, Cisco, Juniper; SSL VPN range: SonicWall). Disabled rules, and those a SonicWall firewall creates itself, are left out of the flow matrix; their number is noted.
- **Documentation written at import** ("Documentation" button): servers and firewall management open to the whole Internet, VLAN used but not carried by the switch uplink, VPN networks that differ at both ends, port forwards without a rule, outdated port descriptions, access points seen by no switch, then what is assumed, what is not drawn and which files to add. These findings come from the imported files only and must be checked.
- What configurations do not say is still to be completed by hand: room names and plans, passive equipment, hosts without a meaningful name, connections without LLDP, MAC table or description.
- Fictitious examples to try: `exemples/dossier-client-fictif` (one site), `exemples/dossier-multisite-fictif` (three sites) and `exemples/dossier-aruba-fictif` (HPE Aruba switches).

**Meraki switches and access points.** These devices have no configuration file: the import reads Meraki API responses saved as `.json`, along with the other files of the customer folder. The "A folder…" button (or a dropped folder) includes subfolders.
- Files recognised from their content: inventory (`/organizations/{id}/devices`), ports (`/devices/{serial}/switch/ports`), neighbours (`/devices/{serial}/lldpCdp`), stacks (`/networks/{id}/switch/stacks`) and aggregations (`/networks/{id}/switch/linkAggregations`). Inventory and ports are also read as CSV. The serial number must be in the name of the port and neighbour files (`Ports-XXXX-XXXX-XXXX.json`).
- Access points in the inventory that no switch sees are reported. Meraki does not give the mask of the switches' address: it is taken from the firewall imported with them, otherwise /24 is assumed and reported.
- Fictitious example to try: `exemples/dossier-meraki-fictif`.

**Reading flows from the Internet.** The matrix only knows zones, devices and the Internet. When a rule targets something narrower (a provider's public address, a range, a MAC address, a domain name), the justification starts with "limited to …". A rule allowing every service to the public address only opens the ports forwarded by NAT.

**Compacting a page.** The **Compact** button of the page panel (or Ctrl+K › « Compact the page ») places devices outside zones in tiers at the top and zones in a tight grid, shaped like a landscape sheet, to print or see everything at once; ⌘Z undoes it. Diagrams imported from configurations are laid out this way automatically.

**Importing device outputs.** **File › Import › Device outputs**, then paste what the device displays, or choose one or more text files (PuTTY log, session capture, `.txt`, `.log`, UTF-16 included), several commands one after the other if needed: `show cdp neighbors [detail]`, `show lldp neighbors [detail]`, `lldpctl`, `show ip arp`, `ip neigh`, `arp -a`, `show mac address-table`, as well as D-Link (`show mac-address-table`, `show fdb`, `show arp`, `show arpentry`, `show lldp remote_ports`), HPE/Aruba (`show mac-address`), Huawei/H3C (`display mac-address`) and Juniper (`show ethernet-switching table`) syntaxes. The source device is recognised on its own: prompt (`SW-CORE#`), system name, the switch's own address in its ARP table, or the **file name** (`SW-CORE_mac.txt`, or just the end of the name, `SWI-001.txt`); otherwise, pick it from the list. Several files from different switches chosen at once give one comparison per switch, one after the other. Example: [sorties-equipements-fictives.txt](exemples/sorties-equipements-fictives.txt).

- **CDP and LLDP** give the direct neighbours: each is linked to the device with both ports (`Gi1/0/1 ↔ Gi0/49`), also placed on the switch front panel; its type (switch, router, Wi-Fi access point, phone, firewall) is guessed from the advertised capabilities.
- **ARP** gives the known hosts (IP and MAC address); missing ones are placed in their subnet's zone.
- **A switch's MAC table** tells which port each host is plugged into. A port carrying more than three addresses is a link to another switch: it is ignored.
- Everything goes through the same comparison panel as scans: nothing is added without validation, and ⌘Z undoes it. No connection to the devices: Isomesh only reads the pasted text.

---

## 🧱 Flow matrix between zones

**Inventory › Flow matrix** (or the command palette). It crosses the diagram's zones, plus the Internet, ordered from the least trusted to the most sensitive (Outside, Exposed, Internal, Sensitive): each cell shows the services allowed from the source zone to the destination zone (HTTPS, SMB, RDP…). The **List** tab groups the flows by source zone (or by destination) and reads like a sentence: "from Users, to Servers, over SMB, for file shares", with encryption, justification, alerts and "To check" and "Denied" filters.

It relies on three references:
- the **ANSSI information system mapping guide** (logical infrastructure view: zones, subnets, flows);
- the **data model of [Mercator](https://github.com/dbarzin/mercator)**, the open-source mapping tool aligned with that guide: source, destination, protocol, ports, action, filtering device, encrypted flow, bidirectional flow;
- the **ANSSI technical notes on firewall filtering policy**: only legitimate, documented flows are allowed, each justified and reviewed, and a **final rule denies everything else**.

| In the matrix | What it is |
|---|---|
| 🟩 green cell | allowed services, as tags (orange: flow to check) |
| 🟥 red cell | explicitly denied flows (for example "the DMZ never talks to the database") |
| dashed tags | opened by an "Any" rule (listed above the matrix) |
| 🟧 hatched "To document" cell | zones linked on the diagram, but no documented flow |
| orange • | a flow in the cell needs checking |
| · | nothing: denied by the final rule |

Clicking a cell opens its flows on the right (justification, owner, review date, alerts); double-clicking an empty cell creates one. **Draft from the diagram** writes one line per pair of linked zones, with the firewall found on the path: only the ports and the justification remain to be filled in.

The **checks** (also shown in the diagram checks) report: a flow with no justification, open on all ports or to "Any", a clear-text protocol (Telnet, FTP, HTTP, SNMP v1/v2…), a review date passed, a service exposed to the Internet outside a DMZ, a flow with no drawn path between its zones, and zones linked on the diagram with no flow at all. **Export CSV** uses the column names of Mercator's logical flows (`source_ip_range`, `dest_port`, `action`…). **Import a CSV…** does the reverse: it adds rules from a spreadsheet to the matrix (French or English columns: `Name`, `Source`, `Destination`, `Protocol`, `Ports`, `Action`, `Firewall`, `Justification`, `Owner`, `Review`…, `;` or `,` separator), without duplicates. Source and destination can be a zone or device name, an IP address, a network (`10.0.20.0/24`), "Internet" or "Any"; lines that match nothing on the diagram are reported and left out. A matrix export can be imported back as is. Example: [flux-fictifs.csv](exemples/flux-fictifs.csv). The "3-tier web application" template contains a demo matrix.

---

## 💾 Encrypted backups

**Team and permissions › Backups** (administrators).

1. **Choose a passphrase** (12 characters minimum, for example four random words) and write it down away from the server: without it, no backup can be restored.
2. **Schedule**: every day or every week, at the chosen hour, keeping the last N. A missed backup (server off) is caught up at restart. **Back up** makes one right away.
3. **Check** from time to time: Isomesh decrypts the backup and counts what it contains, without changing anything.
4. **Restore** from the list, or from an `.isobak` file on a fresh server after a disaster. The current state is first kept aside in a "before restore" backup.

A backup is a single file holding the accounts, settings, diagrams and their history, thumbnails, trash, folders, notifications and audit log (not open sessions). It is compressed then encrypted with **AES-256-GCM** using a key derived from the passphrase (**scrypt**): without the passphrase the file is unreadable, and a single changed byte makes it rejected. The server keeps the derived key for scheduled backups, never the passphrase. Files are in `data/sauvegardes`, or in the folder set by `ISOMESH_BACKUP_DIR`: **copy them regularly to another medium**, a backup left on the same disk does not protect against that disk failing.

**Test the restore** without touching the production server: `node tests/restauration/test-restauration.js <file.isobak> [--docker]` restores the backup on a throwaway server, compares every file, reopens the diagrams and checks the audit log, then wipes everything ([procedure, in French](docs/TEST-RESTAURATION.md)).

---

## 🏢 Company sign-in (SSO)

Your colleagues sign in with the company account, through **OpenID Connect**: Microsoft Entra ID, Google Workspace, Keycloak, Authentik, Okta… Their company password never goes through Isomesh, and the company's two-factor authentication applies.

**Setup** (administrator, **Team and permissions › Company sign-in**):

1. With the provider, create a "Web" application (confidential client) and register the **redirect URI** shown by Isomesh, for example `https://isomesh.example.com/api/oidc/callback`.
2. In Isomesh, fill in the **issuer URL**, the **client ID** and the **client secret**, then click **Test the configuration**.
3. Optional: for **permissions to follow groups**, give the token claim that holds the groups (`groups` by default, a dotted path such as `realm_access.roles` works) and the administrator, member and viewer groups. Choose what happens with no matching group: access denied, viewer or member.
4. Tick **Turn on company sign-in**: the sign-in screen shows "Sign in with…".

| Provider | Issuer URL | Groups in the token |
|---|---|---|
| Microsoft Entra ID | `https://login.microsoftonline.com/<tenant>/v2.0` | "Token configuration › Add groups claim" (the token then holds the group IDs) |
| Google Workspace | `https://accounts.google.com` | not provided: leave the groups empty and pick the default role |
| Keycloak | `https://<server>/realms/<realm>` | "Group Membership" mapper named `groups`, full path off |
| Authentik | `https://<server>/application/o/<application>/` | `groups` claim, present by default |

**How accounts behave:**
- **First sign-in**: the Isomesh account is created automatically (option), with the role taken from the groups. It has no Isomesh password.
- **Existing account**: everyone links it from **My account › Company account**. Isomesh never matches two accounts by name alone: a company account called `alex` cannot take over the local `alex` account.
- **Roles**: with groups filled in, the role is recalculated at each sign-in; the last administrator is never demoted.
- **Leavers**: their account is disabled at the provider; sessions opened through SSO only last **12 hours**, so access ends on its own.
- **Fallback**: local accounts keep their password. If the provider is down, an administrator signs in as before.

---

## 🔐 Security

Isomesh is designed to be exposed on the Internet by a small team:

- **scrypt** passwords (12 characters minimum), `HttpOnly` + `SameSite=Strict` sessions, rotated on every password change;
- **strict CSP** with SHA-256 hashes: no injected script can run, even through a booby-trapped diagram;
- document sanitization on the server and the client (colors, images, prototype keys);
- **two-factor authentication** (TOTP, RFC 6238) with 10 single-use backup codes. Everyone turns it on in "My account"; the administrator decides in "Team and permissions" whether it stays optional or becomes required, and can reset it for an account that lost its phone;
- CSRF protection, rate limiting, constant response time (no account enumeration);
- icon import from a link protected against SSRF (internal addresses refused, size and format checked);
- **passkeys** (WebAuthn) verified by the server with no dependency: single-use challenge, origin and site checked, signature counter;
- **OpenID Connect company sign-in** with no dependency: PKCE, state bound to the browser, nonce, token signature checked (RS, PS, ES, EdDSA; neither "none" nor a shared secret), issuer, audience and expiry checked, 12-hour SSO sessions;
- **signed-in devices**: remote sign-out (which also cuts live collaboration) and an alert on sign-in from a new address;
- **audit log** available to administrators, **chained**: each line carries an HMAC-SHA256 fingerprint of the previous one, and "Check integrity" detects a line changed, deleted, inserted or a cut end;
- **encrypted backups** (AES-256-GCM, key derived from a passphrase with scrypt), checkable and restorable.

**Passkeys and signed-in devices.** Everyone adds their passkeys in **My account › Passkeys** (Touch ID, Windows Hello, phone, security key); the sign-in screen then offers "Sign in with a passkey". Browsers require it: the site must be served over **HTTPS** (or opened on `localhost`). A passkey counts as two factors on its own, so no 6-digit code is asked on top. **My account › Signed-in devices** lists the open sessions (browser, address, last activity) and lets you close one or all the others. Behind a reverse proxy, set `TRUST_PROXY=1`: without it, every sign-in seems to come from the proxy and the new-address alert cannot work.

**No public API, by design.** The `/api/…` routes and the WebSocket only serve the application itself (session, anti-CSRF, permissions checked on every call). There is no access token, no incoming webhook and no entry point for other programs: exchanges with other tools go through files (import and export), which keeps the attack surface minimal.

The details of the audit and fixes are in [docs/SECURITE.md](docs/SECURITE.md) (in French). Found a vulnerability? Report it privately through the repository's "Security" tab rather than in a public issue.

---

## 🏗 Architecture

```
app/            → the web app: index.html (HTML + CSS + JS, no framework, no CDN) and the animated 404 page
server/         → server.js, dependency-free Node.js server: API, WebSocket (RFC 6455), accounts, versions, audit
installation/   → one-line installers (macOS/Linux, Windows), double-click launchers, HTTPS Linux server
bin/            → npx launcher
exemples/       → demo diagram, tutorial, CSV inventory template, fictional inventory, Nmap scan, Visio drawing and device configurations to import
docs/           → security, visual identity, README GIFs and banner
tests/          → regression tests: journeys in headless Chromium (tests/e2e) and a check of the Docker image (tests/docker)
Dockerfile, docker-compose.yml → Docker image (amd64 + arm64)
```

Sync relies on operations (`put`, `del`, `order`, `pages`…) broadcast over WebSocket, with regular snapshots on disk. No database: plain JSON files, easy to back up.

---

## 🤝 Contributing

Issues and pull requests are welcome: new icons, translations, integrations. Keep the spirit of the project: **zero dependencies** and **a single file** for the app. The code and its comments are written in French; the English interface is a translation layer on top of it.

**Regression tests.** Before proposing a change, run:

```bash
npm install && npx playwright install chromium
npm test
```

The tests open the app in headless Chromium and replay the essential journeys: editing in local mode (devices, links, zones, undo/redo, ISO and 2D views, export, autosave, checks), server (creation, sync, persistence), JSON, CSV, Nmap, Visio and device configuration imports by button and by drag and drop, two-browser collaboration, account permissions, view links, and the English interface. Each run starts a throwaway server with fictional accounts, then wipes everything. `npm run test:docker` builds the image and checks that it runs locked down (health check, no shell, read-only file system). These tests are for development only: Playwright is never installed with the app. CI runs them on every push and pull request, and the Docker image is only published if they pass.

## 💜 Support the project

Isomesh is free, open source and will stay that way. If the tool saves you time, you can support its development through **[GitHub Sponsors](https://github.com/sponsors/RacineDeA)**, with a one-time or monthly donation.

You can also help without spending anything: a ⭐ on the repository, sharing it with a colleague, feedback or an idea in the [issues](../../issues).

## 📄 License

[MIT](LICENSE) — use, modify, share.

<p align="center"><sub>Isomesh is an independent project. The icons are original drawings; product names mentioned in the example sheets belong to their owners.</sub></p>
