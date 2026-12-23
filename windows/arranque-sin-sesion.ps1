#Requires -Version 5.1
<#
  Lo corre el instalador como administrador (Windows pide permiso) para que la página arranque al prender la compu aunque nadie entre a la sesión:
  una segunda tarea programada, sin guardar tu contraseña, y Tailscale en modo "Run unattended" para que la dirección responda desde el arranque.
  Con -Quitar borra esa tarea. No toca la web de fútbol: el modo de Tailscale solo hace que siga conectado, las direcciones no cambian.
#>
param([Parameter(Mandatory = $true)][string]$Usuario, [switch]$Quitar)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\comun.ps1"
try {
  if ($Quitar) { Unregister-ScheduledTask -TaskName $TareaS -Confirm:$false -ErrorAction SilentlyContinue; exit 0 }
  $ps      = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $accion  = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$PSScriptRoot\mantener-nba.ps1`" -SinSesion" -WorkingDirectory $Repo
  $disparo = New-ScheduledTaskTrigger -AtStartup; $disparo.Delay = 'PT30S'
  $conf    = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero)
  $quien   = New-ScheduledTaskPrincipal -UserId $Usuario -LogonType S4U -RunLevel Limited      # S4U: corre como tú sin guardar tu contraseña
  Register-ScheduledTask -TaskName $TareaS -Action $accion -Trigger $disparo -Settings $conf -Principal $quien -Description 'Servidor de BetMind NBA desde que prende la compu (windows\mantener-nba.ps1 -SinSesion)' -Force | Out-Null
  if (Test-Path $TS) { Corre { & $TS set --unattended=true 2>&1 } | Out-Null }
  exit 0
} catch {
  try { Add-Content -Path (Join-Path $Datos 'arranque.log') -Value "$(Get-Date -Format s) arranque-sin-sesion.ps1 falló: $($_.Exception.Message)" -Encoding UTF8 } catch {}
  exit 1
}
