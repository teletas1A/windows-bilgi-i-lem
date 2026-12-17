@echo off
chcp 65001 >nul
title GVN - Kaldir
echo ============================================
echo   GVN Ajani Tamamen Kaldirma
echo ============================================
echo.
set "DIR=%LOCALAPPDATA%\Programs\GVN"
if not exist "%DIR%\GVN.exe" set "DIR=%ProgramFiles%\GVN"
if not exist "%DIR%\GVN.exe" set "DIR=%ProgramFiles(x86)%\GVN"
if not exist "%DIR%\GVN.exe" (
  echo GVN kurulu degil veya bulunamadi.
  pause
  exit /b
)
set /p PASS=Yonetici sifresini girin: 
"%DIR%\GVN.exe" --uninstall --pass=%PASS%
echo.
echo Otomatik baslatma ve kayit temizlendi (dogru sifre girildiyse).
echo Program dosyalarini da silmek icin kaldirma sihirbazi aciliyor...
timeout /t 2 >nul
if exist "%DIR%\Uninstall GVN.exe" start "" "%DIR%\Uninstall GVN.exe"
