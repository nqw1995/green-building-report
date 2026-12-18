@echo off
chcp 65001 >nul
cd /d "%~dp0desktop"
start "" "node_modules\electron\dist\electron.exe" .
