# Lo que comparten los scripts del servidor de BetMind NBA. Todo con nombres propios: nada de esto toca la web de fútbol.
$Tarea  = 'BetMind NBA servidor'
$Datos  = Join-Path $env:LOCALAPPDATA 'BetMindNBA'
$ClaveF = Join-Path $Datos 'clave.txt'
$ConfF  = Join-Path $Datos 'config.json'
$TS     = Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}

function Paso($t)  { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function Ok($t)    { Write-Host "   $t" -ForegroundColor Green }
function Aviso($t) { Write-Host "   $t" -ForegroundColor Yellow }
function Pregunta($t) { (Read-Host "   $t (s/n)") -match '^\s*(s|si|sí|y|yes)\s*$' }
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
