@echo off
title Block Tank Wars - LAN Server
cd /d "%~dp0"
echo ==========================================================
echo   BLOCK TANK WARS - LAN MULTIPLAYER SERVER
echo ==========================================================
echo.
set "NODE_BIN=..\node-v20.18.0-win-x64\node.exe"

if exist "%NODE_BIN%" (
    echo Starting server with Node.js...
    "%NODE_BIN%" server.js
) else (
    where node >nul 2>nul
    if %errorlevel% equ 0 (
        echo Starting server with system Node.js...
        node server.js
    ) else (
        echo Node.js not found, falling back to PowerShell server...
        powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
    )
)
pause
