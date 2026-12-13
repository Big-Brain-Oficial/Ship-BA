@echo off
rem Abre "Hablar con los ojos" como programa: servidor minimizado + ventana a pantalla completa.
rem Sin acentos a proposito: cmd no los muestra bien. El titulo de estas ventanas no puede empezar
rem con el nombre de la app: el servidor busca la ventana del comunicador por titulo para volver a ella.
setlocal
title Iniciando el comunicador
cd /d "%~dp0..\.."
set "SYS=%SystemRoot%\System32"
if not defined HABLAR_PUERTO set "HABLAR_PUERTO=8787"
set "API_PORT=%HABLAR_PUERTO%"
set "URL=http://127.0.0.1:%HABLAR_PUERTO%"
if not defined HABLAR_PERFIL set "HABLAR_PERFIL=%LOCALAPPDATA%\HablarConLosOjos"

set "NODO=node"
"%SYS%\where.exe" node >nul 2>nul || set "NODO=%ProgramFiles%\nodejs\node.exe"
"%NODO%" --version >nul 2>nul || (call :error "Falta Node.js. Instalalo desde nodejs.org" & exit /b 1)

"%NODO%" scripts\start.mjs --compilar || (call :error "No se pudo preparar. Corre npm install en la carpeta del proyecto" & exit /b 1)

call :listo && goto abrir
start "Servidor del comunicador" /min "%NODO%" scripts\start.mjs
for /l %%i in (1,1,60) do (
  call :listo && goto abrir
  "%SYS%\ping.exe" -n 2 127.0.0.1 >nul
)
call :error "El servidor no respondio. Mira la ventana Servidor del comunicador"
exit /b 1

:abrir
set "NAV="
for %%b in (
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
) do if not defined NAV if exist %%b set "NAV=%%~b"
if not defined NAV (call :error "Falta Chrome o Edge" & exit /b 1)
rem autoplay-policy: sin esto el navegador no deja hablar hasta que alguien haga clic o toque una tecla.
start "" "%NAV%" --app=%URL% --start-fullscreen --user-data-dir="%HABLAR_PERFIL%" --no-first-run --no-default-browser-check --autoplay-policy=no-user-gesture-required %HABLAR_EXTRA%
exit /b 0

:listo
"%SYS%\curl.exe" -fs -m 2 -o nul %URL%/api/health && "%SYS%\curl.exe" -fs -m 2 -o nul %URL%/
exit /b %errorlevel%

:error
start "Comunicador: no se pudo abrir" "%SYS%\cmd.exe" /k echo %~1
exit /b 1
