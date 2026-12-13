# Saca los accesos directos que crea instalar-inicio.ps1. No toca nada mas.
$ErrorActionPreference = "Stop"
foreach ($carpeta in [Environment]::GetFolderPath("Desktop"), [Environment]::GetFolderPath("Startup")) {
  $ruta = Join-Path $carpeta "Hablar con los ojos.lnk"
  if (Test-Path -LiteralPath $ruta) {
    Remove-Item -LiteralPath $ruta
    Write-Output "Borrado: $ruta"
  }
}
