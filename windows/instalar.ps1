#Requires -Version 5.1
<#
  Instala (o actualiza) el servidor de BetMind NBA en esta compu con Windows. Se puede volver a correr: no pierde nada.
  1. Revisa Node.js 22 o más nuevo y Git (ya están por la web de fútbol; si faltan, los instala con winget).
  2. Crea una clave al azar y la guarda solo en esta compu (D:\BetMind-NBA-datos\clave.txt, que solo tu usuario puede leer). Ahí mismo
     quedan los celulares y las apuestas: si estaban en C, de una instalación de antes, se mudan.
  3. Deja el servidor arrancando solo cada vez que entras a Windows (tarea programada "BetMind NBA servidor").
  4. Abre su dirección https con Tailscale Funnel en otro puerto (8443). La de fútbol sigue en la suya.
  5. Si quieres, deja que la página arranque también cuando la compu se prende y nadie ha entrado a Windows (pide permiso de administrador).
  6. Da un código de 8 dígitos y su QR para entrar desde el celular sin escribir la clave larga.
  No toca la web de fútbol: ni su tarea, ni su dirección, ni sus archivos. Tampoco guarda nada en GitHub.
  Uso: doble clic en instalar.cmd
#>
[CmdletBinding()]
param(
  [int]$Puerto = 0,          # 0 = el que ya tenía, o el primero libre desde 8091
  [int]$PuertoHttps = 0,     # 0 = el que ya tenía, o 8443 (si está ocupado, 10000)
  [switch]$SinTunel,         # solo en esta compu, sin dirección pública
  [switch]$NuevaClave,       # cambia la clave (cierra las sesiones abiertas en los celulares)
  [ValidateSet('s', 'n', '')][string]$Responde = ''      # contesta igual a todas las preguntas (para probar el instalador)
)
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\comun.ps1"
$Yo   = "$env:USERDOMAIN\$env:USERNAME"
function Instala($id, $nombre) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw "Falta $nombre y no hay winget para instalarlo. Instálalo a mano y vuelve a correr este script." }
  Aviso "Instalando $nombre con winget (puede pedir permiso de administrador)..."
  Corre { winget install --id $id -e --silent --accept-source-agreements --accept-package-agreements }
  Refresca-Path
}
function VersionNode {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $null }
  try { return [version]((& node -v).Trim().TrimStart('v')) } catch { return $null }
}
function PuertoLibre($p) { return -not (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }

Write-Host 'BetMind NBA: servidor en esta compu' -ForegroundColor White
Write-Host "Repo: $Repo"
if (-not (Test-Path (Join-Path $Repo 'servidor\nba.mjs'))) { throw "No encuentro servidor\nba.mjs en $Repo. Corre el script desde la copia del repo BetMind-NBA." }
$cfg = LeeConfig
if (-not $Puerto) { $Puerto = [int]$cfg.puerto }
if (-not $PuertoHttps) { $PuertoHttps = [int]$cfg.puertoHttps }

# ---- 1. Node y Git
Paso '1. Node.js y Git'
$v = VersionNode
if (-not $v -or $v -lt [version]'22.0.0') {
  if ($v) { Aviso "Tienes Node $v; hace falta 22 o más nuevo." }
  Instala 'OpenJS.NodeJS.LTS' 'Node.js'
  $v = VersionNode
  if (-not $v -or $v -lt [version]'22.0.0') { throw 'Node.js no quedó instalado. Cierra esta ventana, abre una nueva y vuelve a correr el script.' }
}
Ok "Node $v"
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Instala 'Git.Git' 'Git' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git no quedó instalado. Cierra esta ventana, abre una nueva y vuelve a correr el script.' }
Ok (& git --version)
if (Test-Path (Join-Path $Repo '.git')) { Ok 'El servidor revisa GitHub cada minuto y medio y baja lo nuevo solo (página, datos y su propio programa).' }
else { Aviso 'Esta carpeta no es un clon de git: la página y los datos no se actualizarán solos. Usa bajar-e-instalar.cmd.' }

# ---- 2. Clave y carpeta de datos (junto al repo, en su mismo disco)
Paso '2. Clave y datos'
New-Item -ItemType Directory -Force -Path $Datos | Out-Null
if (Test-Path (Join-Path $Datos 'mudanza.json')) { Ok 'Tus datos ya están en este disco: se mudaron desde C.' }
if ((Test-Path $ClaveF) -and -not $NuevaClave) {
  $clave = LeeClave
  Ok 'Ya había una clave: se queda la misma.'
} else {
  $b = New-Object byte[] 24
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($b); $rng.Dispose()
  $clave = [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_')
  Set-Content -Path $ClaveF -Value $clave -NoNewline -Encoding ASCII
  Ok 'Clave nueva creada (no se muestra: para entrar desde el celular se usa un código).'
}
& icacls $ClaveF /inheritance:r /grant:r "${Yo}:(M)" | Out-Null    # solo tu usuario puede leer la clave
Ok "Datos en $Datos"

# ---- 3. Servidor que arranca solo
Paso '3. Servidor (arranca solo al entrar a Windows)'
# por las buenas primero: el que arrancó sin sesión corre en otra sesión de Windows y no siempre se deja detener desde aquí
if ((Test-Path $ClaveF) -and (Salud "http://127.0.0.1:$($cfg.puerto)")) { Pide-Relevo "http://127.0.0.1:$($cfg.puerto)" }
& "$PSScriptRoot\parar.ps1" -Callado
Start-Sleep -Milliseconds 800
$n = 0; while (-not (PuertoLibre $Puerto) -and $n -lt 9) { $Puerto++; $n++ }     # otro programa usa ese puerto: se toma el siguiente libre
if (-not (PuertoLibre $Puerto)) { throw 'No encontré un puerto libre entre 8091 y 8100.' }
$cfg = [pscustomobject]@{ puerto = $Puerto; puertoHttps = $PuertoHttps; url = $cfg.url }
Set-Content -Path $ConfF -Value ($cfg | ConvertTo-Json -Compress) -Encoding UTF8
$ps  = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$arg = "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\mantener-nba.ps1`""
# En Windows 11, un powershell con -WindowStyle Hidden lanzado por la tarea se le pasa a Windows Terminal y se queda colgado
# sin correr el script. conhost --headless lo corre sin ventana y sin pasar por Terminal (así corre también la de fútbol).
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
if (Test-Path $conhost) { $accion = New-ScheduledTaskAction -Execute $conhost -Argument "--headless `"$ps`" $arg" -WorkingDirectory $Repo }
else { $accion = New-ScheduledTaskAction -Execute $ps -Argument "-WindowStyle Hidden $arg" -WorkingDirectory $Repo }
$disparo = New-ScheduledTaskTrigger -AtLogOn -User $Yo
$conf    = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
$quien   = New-ScheduledTaskPrincipal -UserId $Yo -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $Tarea -Action $accion -Trigger $disparo -Settings $conf -Principal $quien -Description 'Servidor de BetMind NBA (windows\mantener-nba.ps1)' -Force | Out-Null
Start-ScheduledTask -TaskName $Tarea
$local = "http://127.0.0.1:$Puerto"
$listo = $false
for ($i = 0; $i -lt 40 -and -not $listo; $i++) { Start-Sleep -Seconds 1; $listo = Salud $local }
if (-not $listo) { throw "El servidor no respondió en $local. Mira $Datos\servidor-errores.log y $Datos\arranque.log" }
Ok "Corriendo en $local"

# ---- 4. Dirección https con Tailscale Funnel (otro puerto; la de fútbol no se toca)
$url = $null
if ($SinTunel) {
  Paso '4. Túnel: no (-SinTunel). Solo se abre en esta compu.'
} else {
  Paso '4. Dirección https (Tailscale Funnel)'
  if (-not (Test-Path $TS)) { Instala 'Tailscale.Tailscale' 'Tailscale' }
  if (-not (Test-Path $TS)) { throw 'Tailscale no quedó instalado. Instálalo desde tailscale.com y vuelve a correr el script.' }
  $st = $null
  for ($i = 0; $i -lt 10 -and -not $st; $i++) { $st = EstadoTS; if (-not $st) { Start-Sleep -Seconds 2 } }
  if (-not $st -or $st.BackendState -ne 'Running') {
    Aviso 'Entra a Tailscale en el navegador que se va a abrir.'
    Corre { & $TS up }
    $st = EstadoTS
    if (-not $st -or $st.BackendState -ne 'Running') { throw 'Tailscale no quedó conectado. Ábrelo desde el menú de inicio, entra y vuelve a correr el script.' }
  }
  $dns = ($st.Self.DNSName).TrimEnd('.')
  Ok "Tailscale conectado como $($st.Self.HostName)"
  # ¿ese puerto https ya lo usa otra cosa en esta compu? (por ejemplo otro programa tuyo). Entonces se usa 10000.
  function UsaOtro($p) {
    try {
      $s = (Corre { & $TS serve status --json 2>$null } | Out-String | ConvertFrom-Json)
      if (-not $s -or -not $s.Web) { return $false }
      foreach ($w in $s.Web.PSObject.Properties) {
        if ($w.Name -notlike "*:$p") { continue }
        foreach ($h in $w.Value.Handlers.PSObject.Properties) { if ($h.Value.Proxy -and $h.Value.Proxy -notlike 'http://127.0.0.1:809*') { return $true } }
      }
    } catch {}
    return $false
  }
  if (UsaOtro $PuertoHttps) { Aviso "El puerto https $PuertoHttps ya lo usa otro programa en Tailscale: uso 10000."; $PuertoHttps = 10000 }
  if (UsaOtro $PuertoHttps) { throw 'Los puertos https 8443 y 10000 de Tailscale ya están ocupados por otros programas.' }
  Corre { & $TS funnel --bg "--https=$PuertoHttps" "$Puerto" }
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo abrir Funnel. Revisa en login.tailscale.com que estén activos MagicDNS, HTTPS y Funnel, y vuelve a correr el script.' }
  $url = "https://${dns}:$PuertoHttps"
  Aviso 'Esperando a que responda la dirección https...'
  $ok = $false
  for ($i = 0; $i -lt 24 -and -not $ok; $i++) { $ok = Salud $url; if (-not $ok) { Start-Sleep -Seconds 5 } }
  if ($ok) { Ok "Abierta en $url" } else { Aviso "Todavía no responde $url; puede tardar un poco más. Revisa luego con estado.cmd." }
}
$cfg = [pscustomobject]@{ puerto = $Puerto; puertoHttps = $PuertoHttps; url = $url }
Set-Content -Path $ConfF -Value ($cfg | ConvertTo-Json -Compress) -Encoding UTF8

# ---- 5. Que no se duerma
Paso '5. Que la compu no se duerma'
$nunca = $false
try { $h = @(& powercfg /query SCHEME_CURRENT SUB_SLEEP STANDBYIDLE | Select-String '0x[0-9a-fA-F]{8}\s*$'); if ($h.Count -ge 2 -and $h[$h.Count - 2].Line -match '0x0{8}\s*$') { $nunca = $true } } catch {}
if ($nunca) { Ok 'Conectada a la corriente ya no se suspende.' }
else {
  Aviso 'Si la compu se suspende, no hay página ni avisos hasta que despierte.'
  if (Pregunta '¿Quitar la suspensión mientras esté conectada a la corriente? (la pantalla sí se puede apagar)') { & powercfg /change standby-timeout-ac 0; Ok 'Listo: conectada a la corriente ya no se suspende.' }
  else { Aviso 'No se cambió. Lo puedes cambiar en Configuración > Sistema > Inicio/apagado y suspensión.' }
}

# ---- 6. Si la compu se reinicia o se va la luz
Paso '6. Si la compu se reinicia'
$solo = VuelveSolo
if ($solo) { Ok 'Cuando Windows se reinicia para actualizarse, vuelve a entrar solo a tu sesión (bloqueada) y todo arranca.' }
elseif ($solo -eq $false) { Aviso 'Windows no vuelve a entrar solo después de actualizarse. Préndelo en Configuración > Cuentas > Opciones de inicio de sesión > "Usar mi información de inicio de sesión para terminar de configurar...".' }
if ($SinTunel) { Aviso 'Sin túnel no hace falta arrancar antes de entrar a la sesión.' }
elseif (Get-ScheduledTask -TaskName $TareaS -ErrorAction SilentlyContinue) { Ok 'La página ya arranca al prender la compu, aunque nadie entre a la sesión.' }
elseif (Pregunta '¿Que la página arranque también al prender la compu, aunque nadie entre a la sesión? (Windows te va a pedir permiso)') {
  try {
    $h = Start-Process -FilePath $ps -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\arranque-sin-sesion.ps1`" -Usuario `"$Yo`"" -Verb RunAs -WindowStyle Hidden -Wait -PassThru
    if ($h.ExitCode -eq 0) { Ok 'Listo. Mientras nadie entre a la sesión la página se ve igual, pero los datos se actualizan más lento.' } else { Aviso "No se pudo. Todo lo demás quedó igual (el motivo está en $Datos\arranque.log)." }
  } catch { Aviso 'Windows no dio el permiso: se queda como estaba, arranca cuando entras a tu sesión.' }
} else { Aviso 'Se queda como estaba: arranca cuando entras a tu sesión de Windows.' }

# ---- 7. GitHub: para pedirle la actualización en cuanto termina un partido
Paso '7. GitHub'
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh -and (Test-Path (Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'))) { $gh = $true }
if ($gh) { Ok 'Con gh: al terminar cada partido la compu pide sola la actualización, para anotar el resultado al momento.' }
else { Aviso 'No encontré gh: los resultados se anotan en la siguiente vuelta del reloj (cada 20 minutos), como hasta ahora.' }

# ---- listo: el código para el celular
Paso 'Listo'
if ($url) {
  try {
    $cod = Da-Codigo $local $url $clave
    Ok 'Se abrió una página con un código QR: apunta la cámara de tu celular y toca Entrar.'
    Write-Host "   Si no lo lee: en el celular abre $url y escribe el código $cod (vale 15 minutos)."
    Write-Host '   Ya dentro: Historial > Avisos > Activar avisos en este celular.'
  } catch { Aviso "No pude pedir el código ($($_.Exception.Message)). Dale doble clic a codigo.cmd." }
} else { Ok "En esta compu abre $local y entra con la clave: notepad `"$ClaveF`"" }
Write-Host "   Ver cómo va:        doble clic en estado.cmd"
Write-Host "   Otro celular:       doble clic en codigo.cmd"
Write-Host "   Quitarlo:           powershell -ExecutionPolicy Bypass -File `"$PSScriptRoot\desinstalar.ps1`""
