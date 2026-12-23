@echo off
rem Doble clic para dar de alta otro celular: da un codigo nuevo y su QR (vale 15 minutos).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0codigo.ps1"
pause
