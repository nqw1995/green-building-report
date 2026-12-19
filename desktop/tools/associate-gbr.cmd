@echo off
chcp 65001 >nul
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0associate-gbr.ps1" %*
if errorlevel 1 (
  echo.
  echo 操作失败，请查看上面的错误信息。
) else (
  echo.
  echo 操作完成。
)
pause