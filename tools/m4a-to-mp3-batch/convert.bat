@echo off
chcp 65001 >nul
rem Keo tha thu muc (hoac nhieu file M4A) len file nay de convert hang loat sang MP3.
rem MP3 se nam trong thu muc mp3-converted canh file nay. File goc khong bi xoa.
cd /d "%~dp0"
if "%~1"=="" (
  echo Anh keo tha thu muc chua file M4A len file convert.bat nay nhe.
  pause
  exit /b 1
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 "%~dp0convert_m4a_to_mp3.py" %*
) else (
  python "%~dp0convert_m4a_to_mp3.py" %*
)
echo.
pause
