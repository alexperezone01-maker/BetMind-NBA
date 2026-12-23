#Requires -Version 5.1
# Da un código nuevo (8 dígitos, 15 minutos, un solo uso) y abre su QR, para dar de alta otro celular o volver a entrar.
$ErrorActionPreference = 'Stop'
. "$PSScriptRoot\comun.ps1"
$cfg = LeeConfig
$local = "http://127.0.0.1:$($cfg.puerto)"
if (-not (Salud $local)) { Write-Host 'El servidor no responde. Doble clic en estado.cmd para ver por qué, o en instalar.cmd para levantarlo.' -ForegroundColor Yellow; exit 1 }
if (-not $cfg.url) { Write-Host 'No hay dirección pública (se instaló sin túnel). Doble clic en instalar.cmd.' -ForegroundColor Yellow; exit 1 }
$cod = Da-Codigo $local $cfg.url (LeeClave)
Write-Host "En el celular: apunta la cámara al código QR que se abrió, o abre $($cfg.url) y escribe:" -ForegroundColor Cyan
Write-Host "   $cod" -ForegroundColor Green
Write-Host 'Vale 15 minutos y sirve una sola vez.'
