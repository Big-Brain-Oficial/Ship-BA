# Crea el acceso directo "Hablar con los ojos" en el escritorio y en el inicio de Windows.
# Para sacarlo: desinstalar-inicio.ps1. Sin acentos: PowerShell 5.1 los lee mal sin BOM.
$ErrorActionPreference = "Stop"
$bat = Join-Path $PSScriptRoot "Iniciar.bat"
$shell = New-Object -ComObject WScript.Shell
foreach ($carpeta in [Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Startup")) {
  $ruta = Join-Path $carpeta "Hablar con los ojos.lnk"
  $acceso = $shell.CreateShortcut($ruta)
  $acceso.TargetPath = $bat
  $acceso.WorkingDirectory = Split-Path (Split-Path $PSScriptRoot)
  $acceso.IconLocation = "$(Join-Path $PSScriptRoot 'icono.ico'),0"
  $acceso.Description = "Comunicador por mirada"
  $acceso.WindowStyle = 7 # minimizada: solo se ve la app
  $acceso.Save()
  Write-Output "Creado: $ruta"
}
