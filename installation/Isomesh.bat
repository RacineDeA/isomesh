@echo off
chcp 65001 >nul
title Isomesh
cd /d "%~dp0.."
echo.
echo     ^<^>   Isomesh - schemas d'infrastructure isometriques
echo.
where node >nul 2>nul
if errorlevel 1 goto nonode
goto run
:nonode
echo   Node.js n'est pas installe : installation automatique...
where winget >nul 2>nul
if errorlevel 1 goto manual
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where node >nul 2>nul
if errorlevel 1 goto manual
goto run
:manual
echo   Installez Node.js (version LTS) depuis https://nodejs.org puis relancez ce fichier.
start https://nodejs.org
pause
exit /b 1
:run
echo   Isomesh tourne tant que cette fenetre reste ouverte.
echo   Pour le garder en arriere-plan sans fenetre : utilisez le raccourci cree par l'installeur.
echo.
set OPEN_BROWSER=1
node server\server.js
pause
