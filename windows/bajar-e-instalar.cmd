@echo off
setlocal
rem Baja BetMind NBA a esta compu (o lo actualiza) y corre su instalador. Es lo unico que hay que tener a mano la primera vez.
set "DEST=D:\BetMind-NBA"
if not exist D:\ set "DEST=%USERPROFILE%\BetMind-NBA"
where git >nul 2>nul
if errorlevel 1 (
  echo Falta Git. Instalalo desde https://git-scm.com y vuelve a dar doble clic.
  pause
  exit /b 1
)
if exist "%DEST%\.git" goto actualizar
echo Bajando BetMind NBA a %DEST% ...
git clone --depth 1 https://github.com/alexperezone01-maker/BetMind-NBA.git "%DEST%"
if errorlevel 1 (
  echo.
  echo No se pudo bajar. Si arriba dice que la carpeta ya existe, cambiale el nombre y vuelve a intentar. Si no, revisa tu conexion.
  pause
  exit /b 1
)
goto instalar
:actualizar
echo Actualizando %DEST% ...
git -C "%DEST%" pull --ff-only
if errorlevel 1 echo No se pudo actualizar ahora. Sigo con la copia que ya esta en la compu.
:instalar
call "%DEST%\windows\instalar.cmd"
