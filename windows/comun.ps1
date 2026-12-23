# Lo que comparten los scripts del servidor de BetMind NBA. Todo con nombres propios: nada de esto toca la web de fútbol.
$Tarea  = 'BetMind NBA servidor'
$TareaS = 'BetMind NBA servidor sin sesion'      # la que arranca al prender la compu, aunque nadie entre a Windows (opcional, la pone el instalador)
$Repo   = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path.TrimEnd('\')
$TS     = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
# Los datos de la compu (la clave, los celulares, las apuestas) van junto a la copia del repo y en su mismo disco: D:\BetMind-NBA-datos.
# Hasta el 23-dic-2026 quedaban en C: la primera vez que corre un script (o el servidor, con servidor\mudanza.mjs) se mudan solos.
$Datos  = "$Repo-datos"
$Vieja  = Join-Path $env:LOCALAPPDATA 'BetMindNBA'
function Muda-Datos {
  if ((Test-Path (Join-Path $Datos 'clave.txt')) -or -not (Test-Path (Join-Path $Vieja 'clave.txt'))) { return $true }
  try {
    New-Item -ItemType Directory -Force -Path $Datos -ErrorAction Stop | Out-Null
    foreach ($f in 'config.json', 'push.json', 'push.json.tmp', 'mias.json', 'mias.json.tmp', 'estado.json', 'estado.json.tmp', 'clave.txt') {
      $a = Join-Path $Vieja $f; $b = Join-Path $Datos $f
      if (-not (Test-Path $a) -or (Test-Path $b)) { continue }
      Copy-Item -Path $a -Destination $b -ErrorAction Stop
      if ((Get-FileHash $a -ErrorAction Stop).Hash -ne (Get-FileHash $b -ErrorAction Stop).Hash) { throw "la copia de $f no quedó igual" }
      if ($f -match '^(clave|push|mias)\.') { & icacls $b /inheritance:r /grant:r "$($env:USERNAME):(M)" | Out-Null }
    }
    [IO.File]::WriteAllText((Join-Path $Datos 'mudanza.json'), (@{ de = $Vieja; t = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ') } | ConvertTo-Json -Compress))
    return $true
  } catch { return $false }
}
if (-not (Muda-Datos)) { $Datos = $Vieja }        # no se pudo: se sigue con la carpeta de antes, que no se toca
$ClaveF = Join-Path $Datos 'clave.txt'
$ConfF  = Join-Path $Datos 'config.json'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

function Paso($t)  { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t)    { Write-Host "   $t" -ForegroundColor Green }
function Aviso($t) { Write-Host "   $t" -ForegroundColor Yellow }
function Pregunta($t) { if ($Responde) { Write-Host "   $t $Responde"; return $Responde -eq 's' }; (Read-Host "   $t (s/n)") -match '^\s*(s|si|sí|y|yes)\s*$' }
function Refresca-Path { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
# en Windows PowerShell 5.1, con 'Stop' un programa que escribe en stderr redirigido corta el script: estos se corren con 'Continue'
function Corre([scriptblock]$b) { $prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'; try { & $b } finally { $ErrorActionPreference = $prev } }
function EstadoTS { $j = Corre { & $TS status --json 2>$null }; try { return ($j | Out-String | ConvertFrom-Json) } catch { return $null } }
# ¿contesta ahí el servidor de BetMind NBA (y no otro programa)?
function Salud($url) { try { return ((Invoke-RestMethod -TimeoutSec 8 -Uri "$url/api/salud").servidor -eq 'betmind-nba') } catch { return $false } }
function LeeConfig {
  $c = $null
  if (Test-Path $ConfF) { try { $c = Get-Content -Raw -Encoding UTF8 -Path $ConfF | ConvertFrom-Json } catch { $c = $null } }
  if (-not $c -or -not $c.puerto) { $c = [pscustomobject]@{ puerto = 8091; puertoHttps = 8443; url = $null } }
  return $c
}
function LeeClave { return (Get-Content -Raw -Path $ClaveF).Trim() }
# Deja libre el puerto: se lo pide por las buenas al servidor que esté corriendo y, si no hace caso, lo detiene.
function Pide-Relevo($local) {
  try { Invoke-RestMethod -Method Post -TimeoutSec 8 -Uri "$local/api/relevo" -Headers @{ Authorization = "Bearer $(LeeClave)" } -ContentType 'application/json' -Body '{}' | Out-Null } catch {}
  for ($i = 0; $i -lt 10 -and (Salud $local); $i++) { Start-Sleep -Seconds 1 }
  if (Salud $local) { Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*servidor\nba.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Seconds 1 }
}
# Cuando Windows se reinicia para actualizarse, ¿vuelve a entrar solo a la sesión (y la bloquea)? Viene prendido de fábrica. -> $true, $false o $null si no se sabe
function VuelveSolo {
  try {
    $p = (Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name DisableAutomaticRestartSignOn -ErrorAction SilentlyContinue).DisableAutomaticRestartSignOn
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $o = (Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon\UserARSO\$sid" -Name OptOut -ErrorAction SilentlyContinue).OptOut
    return (($p -ne 1) -and ($o -ne 1))
  } catch { return $null }
}
# pide un código para un celular y abre la página con su QR. La dirección y el código salen en pantalla; la clave larga no.
function Da-Codigo($local, $url, $clave) {
  $cuerpo = @{ url = $url } | ConvertTo-Json -Compress
  $r = Invoke-RestMethod -Method Post -TimeoutSec 15 -Uri "$local/api/codigo" -Headers @{ Authorization = "Bearer $clave" } -ContentType 'application/json' -Body $cuerpo
  $cod = "$($r.codigo)"; $bonito = $cod.Substring(0, 4) + ' ' + $cod.Substring(4)
  if ($r.qr) {
    $html = Join-Path $Datos 'alta.html'
    $pag = @"
<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>BetMind NBA: dar de alta un celular</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070a11;color:#f2f6fc;font:18px/1.5 system-ui,sans-serif}main{text-align:center;padding:24px;max-width:560px}
h1{font-size:26px;margin:0 0 6px}h1 span{color:#3df0b0}p{color:#9ba7bb;margin:8px 0}.qr{background:#fff;border-radius:16px;padding:8px;display:inline-block;margin:14px 0}.qr svg{display:block;width:300px;height:300px}
.cod{font:700 40px/1.2 ui-monospace,Consolas,monospace;letter-spacing:.12em;color:#3df0b0}code{color:#f2f6fc}</style></head><body><main>
<h1>Bet<span>Mind</span> NBA</h1><p>Abre la cámara de tu celular y apunta al código.</p><div class="qr">$($r.qr)</div>
<p>Se abre la página con el código ya escrito: toca <b>Entrar</b>.</p><p>Si no lee el código, abre en el celular <code>$url</code> y escribe:</p><div class="cod">$bonito</div>
<p>Vale $($r.minutos) minutos y sirve una sola vez. Para otro celular, doble clic en <b>codigo</b> (carpeta windows).</p></main></body></html>
"@
    Set-Content -Path $html -Value $pag -Encoding UTF8
    Start-Process $html
  }
  return $bonito
}
