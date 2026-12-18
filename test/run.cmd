@echo off
chcp 65001 >nul
cd /d "%~dp0.."
set "LOG=%~dp0last-run.log"
desktop\node_modules\electron\dist\electron.exe --disable-error-dialogs test\regress.js > "%LOG%" 2>&1
set "RC=%ERRORLEVEL%"
type "%LOG%"
echo.
echo EXIT=%RC%
pause
exit /b %RC%