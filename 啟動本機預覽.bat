@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動專案即時同步檢視器...
echo 請在瀏覽器開啟：http://localhost:3000
echo 按 Ctrl+C 可停止伺服器
echo.
node server.mjs
pause
