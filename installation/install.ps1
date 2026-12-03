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

Step "Téléchargement dans $Dir"
$Files = 'app/index.html','app/404.html','server/server.js','package.json','installation/Isomesh.bat','LICENSE','README.md'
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

Step 'Raccourci sur le Bureau'
$lnk = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Isomesh.lnk'))
$lnk.TargetPath = Join-Path $Dir 'installation\Isomesh.bat'; $lnk.WorkingDirectory = $Dir; $lnk.Description = 'Lancer Isomesh'; $lnk.Save()
Ok 'Raccourci « Isomesh » créé sur le Bureau'

Step 'Lancement'
Start-Process (Join-Path $Dir 'installation\Isomesh.bat') -WorkingDirectory $Dir
Ok "Isomesh démarre dans une nouvelle fenêtre, le navigateur va s'ouvrir."
