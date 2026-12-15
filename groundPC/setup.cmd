@echo off
cd /d "%~dp0"
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)"
if errorlevel 1 (
  echo Python 3.11 or newer is required. Install it with the Python launcher enabled.
  pause
  exit /b 1
)
py -3 -m venv .venv
if errorlevel 1 (
  echo Install Python 3.11 or newer from python.org with the Python launcher enabled.
  pause
  exit /b 1
)
echo Setup complete. No third-party packages are needed. Run run.cmd next.
pause
