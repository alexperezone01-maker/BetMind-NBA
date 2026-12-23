#Requires -Version 5.1
<#
  Quita el servidor de BetMind NBA de esta compu: lo detiene, borra su tarea programada y cierra SU dirección de Funnel
  (solo su puerto: la de fútbol sigue abierta). Tus apuestas, los celulares y la clave se QUEDAN en
  %LOCALAPPDATA%\BetMindNBA, salvo que pases -BorrarDatos. La página de GitHub sigue funcionando.
#>
param([switch]$BorrarDatos)
. "$PSScriptRoot\comun.ps1"
$cfg = LeeConfig
& "$PSScriptRoot\parar.ps1" -Callado
Unregister-ScheduledTask -TaskName $Tarea -Confirm:$false -ErrorAction SilentlyContinue
Write-Host 'Tarea programada quitada.'
if ((Test-Path $TS) -and $cfg.url) { Corre { & $TS funnel "--https=$($cfg.puertoHttps)" off *> $null }; Write-Host "Funnel cerrado en el puerto $($cfg.puertoHttps): esa dirección ya no responde. La de fútbol no se tocó." }
if ($BorrarDatos) {
  $r = Read-Host "Se borra $Datos con tus apuestas, los celulares y la clave. Escribe BORRAR para seguir"
  if ($r -ceq 'BORRAR') { Remove-Item -Recurse -Force $Datos; Write-Host 'Datos borrados.' } else { Write-Host 'No se borró nada.' }
} else { Write-Host "Tus apuestas, los celulares y la clave siguen en $Datos." }
