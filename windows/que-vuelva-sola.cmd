@echo off
rem Doble clic para que la pagina de BetMind NBA vuelva sola cuando la compu prende, aunque nadie entre a Windows.
rem Pone una tarea de Windows (windows\arranque.xml). Para quitarla: que-vuelva-sola.cmd --quitar
where node >nul 2>nul
if errorlevel 1 (
  echo Falta Node.js. Corre primero instalar.cmd, que lo pone.
  pause
  exit /b 1
)
node "%~dp0..\servidor\vuelve-sola.mjs" %*
if "%~1"=="" pause
