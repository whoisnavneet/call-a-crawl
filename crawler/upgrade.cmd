@echo off
setlocal
set "runtime=node"
if exist "%~dp0bin\node.exe" set "runtime=%~dp0bin\node.exe"
"%runtime%" "%~dp0upgrade.mjs" %*
exit /b %errorlevel%
