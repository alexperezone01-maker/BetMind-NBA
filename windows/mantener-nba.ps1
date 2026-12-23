#Requires -Version 5.1
<#
  Lo corre la tarea programada "BetMind NBA servidor" al entrar a Windows: arranca el servidor y lo vuelve a arrancar si se cae
  (o cuando él mismo se cierra porque bajó un programa nuevo del repo).
  La clave se lee de %LOCALAPPDATA%\BetMindNBA\clave.txt y solo vive en el entorno de este proceso.
#>
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\comun.ps1"
$traza = Join-Path $Datos 'arranque.log'   # cada paso del arranque, para ver dónde se queda si no responde
function Anota($t) { try { Add-Content -Path $traza -Value "$(Get-Date -Format s) [$PID] $t" } catch {} }
trap { Anota "ERROR: $($_.Exception.Message) (línea $($_.InvocationInfo.ScriptLineNumber))"; Add-Content -Path (Join-Path $Datos 'reinicios.log') -Value "$(Get-Date -Format s) mantener-nba.ps1 falló: $($_.Exception.Message)" -ErrorAction SilentlyContinue; exit 1 }
if ((Test-Path $traza) -and (Get-Item $traza).Length -gt 1MB) { Move-Item -Force $traza "$traza.1" }
Anota "mantener-nba.ps1 empieza como $env:USERDOMAIN\$env:USERNAME en $PSScriptRoot"
$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$cfg  = LeeConfig
$env:NBA_CLAVE  = LeeClave
$env:NBA_DATOS  = $Datos
$env:NBA_PUERTO = "$($cfg.puerto)"
$env:NBA_HOST   = '127.0.0.1'   # solo la propia compu; afuera se llega por el túnel de Tailscale
$env:NBA_HTTPS  = '1'
Anota "clave leída; puerto $($cfg.puerto)"
$log = Join-Path $Datos 'servidor.log'; $err = Join-Path $Datos 'servidor-errores.log'
while ($true) {
  Refresca-Path
  foreach ($f in @($log, $err)) { if ((Test-Path $f) -and (Get-Item $f).Length -gt 5MB) { Move-Item -Force $f "$f.1" } }
  $node = @(Get-Command node -CommandType Application)[0].Source
  # gh, para pedirle a GitHub la actualización al terminar un partido; y de qué repo (el de esta copia)
  $gh = ''; $c = Get-Command gh -CommandType Application -ErrorAction SilentlyContinue
  if ($c) { $gh = @($c)[0].Source } elseif (Test-Path (Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe')) { $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe' }
  $env:NBA_GH = $gh
  try { $o = (Corre { & git -C $Repo remote get-url origin 2>$null } | Out-String).Trim(); if ($o -match 'github\.com[:/]([\w.-]+/[\w.-]+?)(\.git)?/?$') { $env:NBA_REPO = $Matches[1] } } catch {}
  Anota "arranco $node $Repo\servidor\nba.mjs"
  $p = Start-Process -FilePath $node -ArgumentList "`"$Repo\servidor\nba.mjs`"" -WorkingDirectory $Repo -NoNewWindow -PassThru -Wait -RedirectStandardOutput $log -RedirectStandardError $err
  Anota "el servidor terminó (código $($p.ExitCode))"
  Add-Content -Path (Join-Path $Datos 'reinicios.log') -Value "$(Get-Date -Format s) el servidor terminó (código $($p.ExitCode)); se vuelve a arrancar en 15 s"
  Start-Sleep -Seconds 15
}
