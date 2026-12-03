# Isomesh sous Windows : démarre le serveur en arrière-plan (sans fenêtre) ou l'arrête.
#   powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File isomesh-windows.ps1 [start|stop]
# « start » : si Isomesh tourne déjà, ouvre simplement le navigateur ; sinon lance le serveur caché puis ouvre le navigateur.
# « stop »  : arrête le serveur lancé depuis ce dossier.
# Journal du serveur : server\data\isomesh.log
param([string]$Action = 'start')
$ErrorActionPreference = 'Stop'
$Dir    = Split-Path -Parent $PSScriptRoot
$Server = Join-Path $Dir 'server\server.js'
$Port   = if ($env:PORT) { $env:PORT } else { '8080' }
$Url    = "http://localhost:$Port"

function Show-Message($text, $icon = 'Information') {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.MessageBox]::Show($text, 'Isomesh', 'OK', $icon) | Out-Null
}
function Test-Running {
  try { (Invoke-WebRequest "$Url/healthz" -UseBasicParsing -TimeoutSec 2).Content -match 'ok' } catch { $false }
}
function Get-ServerProcess {
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$Server*" }
}

if ($Action -eq 'stop') {
  $p = @(Get-ServerProcess)
  if ($p.Count) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Show-Message 'Isomesh est arrêté. Vos schémas sont enregistrés.' }
  else { Show-Message "Isomesh n'était pas lancé." }
  exit
}

if (Test-Running) { Start-Process $Url; exit }

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { $node = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
if (-not (Test-Path $node)) {
  Start-Process 'https://nodejs.org'
  Show-Message "Node.js est introuvable. Installez la version LTS depuis https://nodejs.org puis relancez Isomesh." 'Warning'
  exit 1
}

$data = Join-Path $Dir 'server\data'
New-Item -ItemType Directory -Force $data | Out-Null
$log = Join-Path $data 'isomesh.log'
# Lancement sans aucune console (CREATE_NO_WINDOW) : le serveur ne dépend d'aucune fenêtre,
# même quand Windows Terminal est le terminal par défaut. cmd ne sert qu'à rediriger le journal.
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = Join-Path $env:SystemRoot 'System32\cmd.exe'
$psi.Arguments = "/d /c `"`"$node`" `"$Server`" > `"$log`" 2>&1`""
$psi.WorkingDirectory = $Dir
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.EnvironmentVariables['OPEN_BROWSER'] = '1'
[System.Diagnostics.Process]::Start($psi) | Out-Null

# Le serveur ouvre lui-même le navigateur ; on vérifie seulement qu'il a bien démarré.
for ($i = 0; $i -lt 20 -and -not (Test-Running); $i++) { Start-Sleep -Milliseconds 500 }
if (-not (Test-Running)) {
  Show-Message "Isomesh n'a pas pu démarrer. Détails dans :`n$log" 'Error'
  exit 1
}
