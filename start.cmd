@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo   CodeValley local preview
echo   http://127.0.0.1:8788/
echo.
start "" http://127.0.0.1:8788/
node server.mjs
pause
