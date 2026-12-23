#Requires -Version 5.1
<#
  Lo corre la tarea programada "BetMind NBA servidor" al entrar a Windows: arranca el servidor y lo vuelve a arrancar si se cae
  (o cuando él mismo se cierra porque bajó un programa nuevo del repo). Si se cayó, primero baja lo último de GitHub: así, si subió una
  versión con falla, el arreglo entra solo.
  Con -SinSesion lo corre la otra tarea, al prender la compu: sirve la página aunque nadie haya entrado a Windows y, en cuanto alguien
  entra, le deja el lugar al de la sesión (el único que puede pedirle actualizaciones a GitHub, porque la llave de gh es de la sesión).
  La clave se lee de la carpeta de datos (D:\BetMind-NBA-datos\clave.txt) y solo vive en el entorno de este proceso.
#>
param([switch]$SinSesion)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\comun.ps1"
New-Item -ItemType Directory -Force -Path $Datos | Out-Null
$traza = Join-Path $Datos 'arranque.log'   # cada paso del arranque, para ver dónde se queda si no responde
function Anota($t) { try { Add-Content -Path $traza -Value "$(Get-Date -Format s) [$PID$(if ($SinSesion) { ', sin sesión' })] $t" -Encoding UTF8 } catch {} }
trap { Anota "ERROR: $($_.Exception.Message) (línea $($_.InvocationInfo.ScriptLineNumber))"; Add-Content -Path (Join-Path $Datos 'reinicios.log') -Value "$(Get-Date -Format s) mantener-nba.ps1 falló: $($_.Exception.Message)" -Encoding UTF8 -ErrorAction SilentlyContinue; exit 1 }
if ((Test-Path $traza) -and (Get-Item $traza).Length -gt 1MB) { Move-Item -Force $traza "$traza.1" }
Anota "mantener-nba.ps1 empieza como $env:USERDOMAIN\$env:USERNAME en $PSScriptRoot"
$cfg   = LeeConfig
$local = "http://127.0.0.1:$($cfg.puerto)"
if ($SinSesion) {
  if (Salud $local) { Anota 'ya hay un servidor: no hago falta'; exit 0 }
  $env:NBA_SIN_SESION = '1'
} elseif (Salud $local) { Anota 'ya hay un servidor (el que arrancó sin sesión): le pido el lugar'; Pide-Relevo $local }
$env:NBA_CLAVE  = LeeClave
$env:NBA_DATOS  = $Datos
$env:NBA_PUERTO = "$($cfg.puerto)"
$env:NBA_HOST   = '127.0.0.1'   # solo la propia compu; afuera se llega por el túnel de Tailscale
$env:NBA_HTTPS  = '1'
$env:GIT_TERMINAL_PROMPT = '0'
Anota "clave leída; puerto $($cfg.puerto); datos en $Datos"
$log = Join-Path $Datos 'servidor.log'; $err = Join-Path $Datos 'servidor-errores.log'
$caidas = 0
while ($true) {
  Refresca-Path
  foreach ($f in @($log, $err)) { if ((Test-Path $f) -and (Get-Item $f).Length) { Move-Item -Force $f "$f.1" } }      # lo que dijo la vez pasada se queda al lado
  $node = @(Get-Command node -CommandType Application)[0].Source
  # gh, para pedirle a GitHub la actualización al terminar un partido; y de qué repo (el de esta copia)
  $gh = ''; $c = Get-Command gh -CommandType Application -ErrorAction SilentlyContinue
  if ($c) { $gh = @($c)[0].Source } elseif (Test-Path (Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe')) { $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe' }
  $env:NBA_GH = $gh
  try { $o = (Corre { & git -C $Repo remote get-url origin 2>$null } | Out-String).Trim(); if ($o -match 'github\.com[:/]([\w.-]+/[\w.-]+?)(\.git)?/?$') { $env:NBA_REPO = $Matches[1] } } catch {}
  Anota "arranco $node $Repo\servidor\nba.mjs"
  $t0 = Get-Date
  $p = Start-Process -FilePath $node -ArgumentList "`"$Repo\servidor\nba.mjs`"" -WorkingDirectory $Repo -NoNewWindow -PassThru -Wait -RedirectStandardOutput $log -RedirectStandardError $err
  $cod = $p.ExitCode; $duro = ((Get-Date) - $t0).TotalSeconds
  Anota "el servidor terminó (código $cod)"
  if ($cod -eq 7) { Anota 'le dejé el lugar al servidor de la sesión'; exit 0 }
  if ($cod -eq 0) { $caidas = 0; Add-Content -Path (Join-Path $Datos 'reinicios.log') -Value "$(Get-Date -Format s) versión nueva: se vuelve a arrancar" -Encoding UTF8; Start-Sleep -Seconds 2; continue }
  $caidas = if ($duro -lt 60) { $caidas + 1 } else { 1 }
  $espera = [Math]::Min(120, 15 * $caidas)
  Add-Content -Path (Join-Path $Datos 'reinicios.log') -Value "$(Get-Date -Format s) el servidor se cayó (código $cod); bajo lo último de GitHub y se vuelve a arrancar en $espera s" -Encoding UTF8
  try { $g = Corre { & git -C $Repo -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 pull --ff-only -q 2>&1 } | Out-String; if ($g.Trim()) { Anota "git pull: $($g.Trim().Split("`n")[0])" } } catch { Anota "git pull: $($_.Exception.Message)" }
  Start-Sleep -Seconds $espera
  if ($SinSesion -and (Salud $local)) { Anota 'ya hay otro servidor: termino'; exit 0 }
}
