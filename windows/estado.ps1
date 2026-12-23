#Requires -Version 5.1
# Cómo va el servidor de BetMind NBA en esta compu: la tarea, el servidor, el túnel, los celulares y lo último del registro.
. "$PSScriptRoot\comun.ps1"
$cfg = LeeConfig
# las horas del servidor vienen en hora universal: se enseñan en la hora de esta compu
function Hora($t) { if (-not $t) { return 'nunca' }; try { return ([datetime]$t).ToLocalTime().ToString('d MMM, HH:mm') } catch { return "$t" } }
$local = "http://127.0.0.1:$($cfg.puerto)"
$t = Get-ScheduledTask -TaskName $Tarea -ErrorAction SilentlyContinue
Write-Host ("Tarea:     " + $(if ($t) { $t.State } else { 'no está instalada (doble clic en instalar.cmd)' }))
if ($t) { $i = Get-ScheduledTaskInfo -TaskName $Tarea -ErrorAction SilentlyContinue; if ($i) { Write-Host ("           última vez: $($i.LastRunTime), resultado 0x{0:X}" -f $i.LastTaskResult) } }
$s = Get-ScheduledTask -TaskName $TareaS -ErrorAction SilentlyContinue
Write-Host ("           " + $(if ($s) { 'también arranca al prender la compu, sin entrar a la sesión' } else { 'arranca al entrar a la sesión de Windows' }))
Write-Host "Datos:     $Datos"
$vivo = Salud $local
Write-Host ("Servidor:  " + $(if ($vivo) { "responde en $local" } else { 'NO responde' }))
if ($cfg.url) { Write-Host ("Dirección: " + $(if (Salud $cfg.url) { "abierta en $($cfg.url)" } else { "NO responde $($cfg.url) (doble clic en instalar.cmd otra vez)" })) }
else { Write-Host 'Dirección: sin túnel (solo en esta compu)' }
if (Test-Path $TS) { try { Write-Host ("Tailscale: " + (& $TS status --json | ConvertFrom-Json).BackendState) } catch { Write-Host 'Tailscale: no contesta' } } else { Write-Host 'Tailscale: no está instalado' }
if ($vivo) {
  try {
    $y = Invoke-RestMethod -TimeoutSec 8 -Uri "$local/api/yo" -Headers @{ Authorization = "Bearer $(LeeClave)" }
    $n = @($y.push.celulares).Count
    Write-Host ("Celulares: $n con avisos" + $(if ($n) { ' (' + ((@($y.push.celulares) | ForEach-Object { "$($_.n), último aviso: $(Hora $_.ok)" }) -join '; ') + ')' } else { '' }))
    $g = if (-not $y.repo.baja) { 'esta copia no se actualiza sola (no es un clon de git)' } elseif ($y.repo.error) { "no pudo revisar ($($y.repo.error))" } elseif (-not $y.repo.visto) { 'todavía no revisa (acaba de arrancar)' } else { "revisado $(Hora $y.repo.visto); versión $($y.repo.rev)" }
    Write-Host ("GitHub:    $g" + $(if ($y.vivo.github) { '; pide la actualización al terminar cada partido' } else { '; sin gh, los resultados llegan con el reloj de cada 20 minutos' }))
    if ($y.repo.mala) { Write-Host "Versión:   la última no pasó su prueba, sigue la de antes ($($y.repo.mala))" -ForegroundColor Yellow }
    if ($y.sinSesion) { Write-Host 'Sesión:    arrancó sin sesión de Windows: no puede pedirle actualizaciones a GitHub hasta que entres' -ForegroundColor Yellow }
    if ($y.push.falla -or $y.apuestas.falla) { Write-Host "Disco:     no pudo guardar ($($y.push.falla)$($y.apuestas.falla)) en $Datos" -ForegroundColor Yellow }
    try { $m = Invoke-RestMethod -TimeoutSec 8 -Uri "$local/api/gasto" -Headers @{ Authorization = "Bearer $(LeeClave)" }; if ($m.mes) { Write-Host ("Minutos:   unos $($m.usados) de $($m.tope) de GitHub este mes" + $(if ($m.acaba) { "; a este ritmo se acaban el $(Hora $m.acaba)" } else { '' })) } } catch {}
    Write-Host ("En vivo:   " + $(if ($y.vivo.partidos) { "vigila $($y.vivo.partidos) partido(s)" } else { 'sin partidos en juego con picks' }))
  } catch { Write-Host "Estado:    no se pudo leer ($($_.Exception.Message))" }
}
foreach ($f in 'arranque.log', 'servidor.log', 'servidor-errores.log', 'reinicios.log') {
  $r = Join-Path $Datos $f
  if ((Test-Path $r) -and (Get-Item $r).Length) { Write-Host ''; Write-Host "-- $f (lo último)"; Get-Content -Tail 8 -Encoding UTF8 -Path $r }
}
