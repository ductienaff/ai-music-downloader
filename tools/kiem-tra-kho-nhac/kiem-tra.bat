@echo off
chcp 65001 >nul
rem Keo tha thu muc nhac len file nay de kiem tra kho: dem file, tim trung,
rem file thieu lyric/cover, file nghi loi. Chi doc, khong sua/xoa file nao.
cd /d "%~dp0"
if "%~1"=="" (
  echo Anh keo tha thu muc chua nhac len file kiem-tra.bat nay nhe.
  pause
  exit /b 1
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 "%~dp0kiem_tra_kho_nhac.py" %*
) else (
  python "%~dp0kiem_tra_kho_nhac.py" %*
)
echo.
pause
