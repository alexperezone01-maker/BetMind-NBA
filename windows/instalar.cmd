@echo off
rem Doble clic para instalar o actualizar el servidor de BetMind NBA en esta compu.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalar.ps1" %*
pause
