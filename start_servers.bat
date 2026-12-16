@echo off
echo Iniciando Servidores LUSTI Legal...

cd /d "C:\Users\bauti\Downloads\Legal\Legal\backend"
start "Lusti-Backend" /min "C:\Users\bauti\Downloads\Legal\Legal\backend\.venv\Scripts\python.exe" -m uvicorn main:app --host 127.0.0.1 --port 8000 --app-dir "C:\Users\bauti\Downloads\Legal\Legal\backend"

cd /d "C:\Users\bauti\Downloads\Legal\Legal"
set CI=true
start "Lusti-Frontend" /min cmd /c "npx vite --host 0.0.0.0 --port 5173"

echo Servidores lanzados en procesos independientes de Windows.
