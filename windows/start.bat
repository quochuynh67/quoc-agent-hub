@echo off
rem Chạy Agent Hub trên máy này. Mở http://127.0.0.1:8788 rồi bấm "Kết nối host trên máy này".
cd /d "%~dp0\.."
where node >nul 2>nul || (echo Chưa cài Node.js 20+. Xem README mục Windows. & pause & exit /b 1)
node start_local.mjs
pause
