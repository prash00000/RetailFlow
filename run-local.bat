@echo off
title RetailFlow ERP Launcher
echo ===================================================
echo   Starting RetailFlow (SHOP-ERP) Local Server...
echo ===================================================
echo.

:: 1. Check if Node.js is installed
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not found on your system!
    echo Please install Node.js from https://nodejs.org/ and run this script again.
    echo.
    pause
    exit /b 1
)

:: 2. Check if node_modules exists, otherwise install dependencies
if not exist "node_modules\" (
    echo [INFO] First time setup detected. Installing dependencies...
    call npm install
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] npm install failed. Please check your internet connection.
        pause
        exit /b 1
    )
)

:: 3. Launch default browser after 3 seconds in background
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:5173/"

:: 4. Start Vite development server
echo [INFO] Starting local server at http://localhost:5173/ ...
echo Press Ctrl+C anytime to stop the server.
echo.
call npm run dev
