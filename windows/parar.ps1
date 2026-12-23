#Requires -Version 5.1
# Detiene el servidor de BetMind NBA (sus tareas y su proceso de Node). Vuelve a arrancar solo la próxima vez que entres a Windows,
# o ya mismo con: Start-ScheduledTask -TaskName 'BetMind NBA servidor'. No toca el servidor de fútbol.
param([switch]$Callado)
. "$PSScriptRoot\comun.ps1"
# si está puesta la tarea que la levanta sola, que no lo haga mientras trabaja el instalador (vale 10 minutos). Para quitarla: que-vuelva-sola.cmd --quitar
try { Set-Content -Path (Join-Path $Datos 'en-pausa.txt') -Value (Get-Date -Format s) -ErrorAction Stop } catch {}
Stop-ScheduledTask -TaskName $Tarea -ErrorAction SilentlyContinue
Stop-ScheduledTask -TaskName $TareaS -ErrorAction SilentlyContinue
# primero el bucle de mantener-nba.ps1 (si no, vuelve a arrancar Node) y el conhost con que lo lanza la tarea
Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='conhost.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*mantener-nba.ps1*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
# lo mismo con el que lo cuida cuando nadie ha entrado a Windows (servidor\arranque.mjs)
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*servidor\arranque.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$p = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*servidor\nba.mjs*' }
foreach ($x in $p) { Stop-Process -Id $x.ProcessId -Force -ErrorAction SilentlyContinue }
if (-not $Callado) { Write-Host ("Servidor de BetMind NBA detenido" + $(if ($p) { '.' } else { ' (no estaba corriendo).' })) }
