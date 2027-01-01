@echo off
REM Start a local server for the offline browser app on Windows.
cd /d "%~dp0"
echo Open http://127.0.0.1:8765 in your browser.
echo Close this window to stop.
where py >nul 2>nul
if %ERRORLEVEL%==0 (
  py -3 -m http.server 8765 --bind 127.0.0.1
  goto :eof
)
where python >nul 2>nul
if %ERRORLEVEL%==0 (
  python -m http.server 8765 --bind 127.0.0.1
  goto :eof
)
echo Python 3 is required to start the local server.
pause
