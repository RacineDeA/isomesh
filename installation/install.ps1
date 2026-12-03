# Isomesh — installation en une ligne (Windows 10/11, PowerShell)
#   irm https://raw.githubusercontent.com/RacineDeA/isomesh/main/installation/install.ps1 | iex
# Télécharge Isomesh, installe Node.js si besoin (winget), crée un raccourci sur le Bureau et lance l'app.
$ErrorActionPreference = 'Stop'
$Repo = if ($env:ISOMESH_REPO) { $env:ISOMESH_REPO } else { 'RacineDeA/isomesh' }
$Dir  = Join-Path $env:LOCALAPPDATA 'Isomesh'
function Step($t) { Write-Host "`n▸ $t" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "  ✓ $t" -ForegroundColor Green }
Write-Host @"

        ◆          Isomesh
      ◆   ◆        Schémas d'infrastructure isométriques
    ◆   ◆   ◆      collaboratifs · auto-hébergés
"@ -ForegroundColor Magenta

Step 'Node.js'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Start-Process 'https://nodejs.org'; throw 'Installez Node.js (version LTS) depuis https://nodejs.org puis relancez cette commande.' }
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
}
Ok ("Node.js " + (node -v))

# Mise à jour : copie de sécurité des comptes et schémas avant de toucher aux fichiers (5 dernières gardées)
$data = Join-Path $Dir 'server\data'
if ((Test-Path $data) -and (Get-ChildItem $data -Filter *.json -Recurse -ErrorAction SilentlyContinue)) {
  Step 'Sauvegarde de vos données'
  $saves = Join-Path $Dir 'sauvegardes'
  $dest  = Join-Path $saves ('avant-maj-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
  try {
    New-Item -ItemType Directory -Force $dest | Out-Null
    Copy-Item (Join-Path $data '*') $dest -Recurse -Force -Exclude '*.log','*.pid','*.tmp'
    Get-ChildItem $saves -Directory | Sort-Object Name -Descending | Select-Object -Skip 5 | Remove-Item -Recurse -Force
    Ok "Copie de sécurité : $dest"
  } catch { Write-Host "  Copie de sécurité impossible ($($_.Exception.Message)), vos données restent en place." -ForegroundColor Yellow }
}

Step "Téléchargement dans $Dir"
$Files = 'app/index.html','app/404.html','server/server.js','package.json','installation/Isomesh.bat','installation/isomesh-windows.ps1', 'installation/icones/isomesh.ico', 'installation/icones/isomesh-stop.ico','LICENSE','README.md'
$zip = Join-Path $env:TEMP 'isomesh.zip'; $tmp = Join-Path $env:TEMP 'isomesh-src'
New-Item -ItemType Directory -Force $Dir | Out-Null
try {
  Invoke-WebRequest "https://codeload.github.com/$Repo/zip/refs/heads/main" -OutFile $zip -UseBasicParsing
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive $zip $tmp -Force
  $src = Get-ChildItem $tmp | Select-Object -First 1
  Get-ChildItem $src.FullName | Where-Object { $_.Name -ne 'server' } | Copy-Item -Destination $Dir -Recurse -Force
  New-Item -ItemType Directory -Force (Join-Path $Dir 'server') | Out-Null
  Copy-Item (Join-Path $src.FullName 'server\server.js') (Join-Path $Dir 'server\server.js') -Force
  Remove-Item $zip, $tmp -Recurse -Force
} catch {
  # Archive inaccessible (réseau ou DNS filtrant) : fichiers essentiels un par un, par la même adresse que ce script
  Write-Host "  Archive ZIP inaccessible, téléchargement fichier par fichier…" -ForegroundColor Yellow
  foreach ($f in $Files) {
    $out = Join-Path $Dir ($f -replace '/', '\')
    New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
    Invoke-WebRequest "https://raw.githubusercontent.com/$Repo/main/$f" -OutFile $out -UseBasicParsing
  }
}
Ok 'Fichiers à jour (vos comptes et schémas sont conservés)'

Step 'Raccourcis'
# Le serveur tourne en arrière-plan, sans fenêtre : fermer le navigateur ne l'arrête pas.
$ps  = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$ctl = Join-Path $Dir 'installation\isomesh-windows.ps1'
$icons = Join-Path $Dir 'installation\icones'
function New-Shortcut($path, $action, $desc, $icon) {
  $l = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  $l.TargetPath = $ps; $l.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ctl`" $action"
  $l.WorkingDirectory = $Dir; $l.Description = $desc; $l.IconLocation = "$(Join-Path $icons $icon),0"; $l.WindowStyle = 7; $l.Save()
}
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Isomesh'
New-Item -ItemType Directory -Force $menu | Out-Null
New-Shortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Isomesh.lnk') 'start' 'Ouvrir Isomesh (le démarre en arrière-plan si besoin)' 'isomesh.ico'
New-Shortcut (Join-Path $menu 'Isomesh.lnk') 'start' 'Ouvrir Isomesh (le démarre en arrière-plan si besoin)' 'isomesh.ico'
New-Shortcut (Join-Path $menu 'Arrêter Isomesh.lnk') 'stop' 'Arrêter le serveur Isomesh' 'isomesh-stop.ico'
$u = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $menu 'Mettre à jour Isomesh.lnk'))
$u.TargetPath = $ps
# -NoExit : la fenêtre reste ouverte pour lire le résultat (ou une éventuelle erreur)
$u.Arguments = "-NoExit -NoProfile -ExecutionPolicy Bypass -Command `"`$env:ISOMESH_REPO='$Repo'; irm https://raw.githubusercontent.com/$Repo/main/installation/install.ps1 | iex`""
$u.WorkingDirectory = $Dir; $u.Description = 'Télécharger la dernière version (comptes et schémas conservés)'
$u.IconLocation = "$(Join-Path $icons 'isomesh.ico'),0"; $u.Save()
Ok 'Raccourci « Isomesh » sur le Bureau ; « Arrêter » et « Mettre à jour » dans le menu Démarrer › Isomesh'

Step 'Lancement'
# Serveur Isomesh déjà lancé depuis ce dossier : on l'arrête pour repartir sur les fichiers à jour
$srv = Join-Path $Dir 'server\server.js'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$srv*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
& $ps -NoProfile -ExecutionPolicy Bypass -File $ctl start
Ok "Isomesh tourne en arrière-plan : vous pouvez fermer cette fenêtre."
Write-Host "    Pour l'arrêter : menu Démarrer › Isomesh › Arrêter Isomesh" -ForegroundColor DarkGray
Write-Host "    Si une ancienne fenêtre noire « Isomesh » est encore ouverte, fermez-la." -ForegroundColor DarkGray
