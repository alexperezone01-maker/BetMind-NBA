#Requires -Version 5.1
<#
  Quita el servidor de BetMind NBA de esta compu: lo detiene, borra su tarea programada y cierra SU dirección de Funnel
  (solo su puerto: la de fútbol sigue abierta). Tus apuestas, los celulares y la clave se QUEDAN en
  D:\BetMind-NBA-datos, salvo que pases -BorrarDatos. Los picks se siguen calculando y anotando en GitHub.
#>
param([switch]$BorrarDatos)
. "$PSScriptRoot\comun.ps1"
$cfg = LeeConfig
& "$PSScriptRoot\parar.ps1" -Callado
Unregister-ScheduledTask -TaskName $Tarea -Confirm:$false -ErrorAction SilentlyContinue
if (Get-ScheduledTask -TaskName $TareaS -ErrorAction SilentlyContinue) {      # esta la puso un administrador: Windows pide permiso para quitarla
  Corre { & node (Join-Path $Repo 'servidor\vuelve-sola.mjs') --quitar }
}
Write-Host 'Tarea programada quitada.'
if ((Test-Path $TS) -and $cfg.url) { Corre { & $TS funnel "--https=$($cfg.puertoHttps)" off *> $null }; Write-Host "Funnel cerrado en el puerto $($cfg.puertoHttps): esa dirección ya no responde. La de fútbol no se tocó." }
if ($BorrarDatos) {
  $r = Read-Host "Se borra $Datos con tus apuestas, los celulares y la clave. Escribe BORRAR para seguir"
  if ($r -ceq 'BORRAR') { Remove-Item -Recurse -Force $Datos; if (Test-Path $Vieja) { Remove-Item -Recurse -Force $Vieja }; Write-Host 'Datos borrados.' } else { Write-Host 'No se borró nada.' }
} else { Write-Host "Tus apuestas, los celulares y la clave siguen en $Datos." }
