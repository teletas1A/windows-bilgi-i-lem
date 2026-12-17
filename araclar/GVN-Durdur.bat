@echo off
chcp 65001 >nul
title GVN - Durdur
echo ============================================
echo   GVN Ajani Durdurma
echo ============================================
echo.
set "EXE=%LOCALAPPDATA%\Programs\GVN\GVN.exe"
if not exist "%EXE%" set "EXE=%ProgramFiles%\GVN\GVN.exe"
if not exist "%EXE%" set "EXE=%ProgramFiles(x86)%\GVN\GVN.exe"
if not exist "%EXE%" (
  echo GVN kurulu degil veya bulunamadi.
  pause
  exit /b
)
set /p PASS=Yonetici sifresini girin: 
"%EXE%" --stop --pass=%PASS%
echo.
echo Dogru sifre girildiyse GVN durduruldu ve otomatik baslatma kapatildi.
echo (Yanlis sifrede hicbir sey degismez.)
timeout /t 3 >nul
