@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if errorlevel 1 (
  echo Python Launcher nao encontrado. Solicite um ambiente corporativo autorizado com Python 3.11.
  pause
  exit /b 1
)
py -3.11 "%~dp0launcher.py"
set "rc=%errorlevel%"
pause
exit /b %rc%
