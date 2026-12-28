@echo off
rem Lance le back-office Pass Concours : PostgreSQL, l'API (port 3000) et l'admin (port 5173).
rem Double-clique sur ce fichier. Pour tout arreter : ferme les deux fenetres noires.
chcp 65001 >nul
cd /d "%~dp0"

set "PGBIN=%USERPROFILE%\pgsql\bin"
set "PGDATA=%USERPROFILE%\pgdata"

if exist "%PGBIN%\pg_ctl.exe" (
  "%PGBIN%\pg_ctl.exe" -D "%PGDATA%" status >nul 2>&1
  if errorlevel 1 (
    echo Demarrage de PostgreSQL...
    "%PGBIN%\pg_ctl.exe" -D "%PGDATA%" -l "%USERPROFILE%\postgres.log" -w start >nul
    if errorlevel 1 (
      echo PostgreSQL ne demarre pas. Regarde le fichier %USERPROFILE%\postgres.log
      pause
      exit /b 1
    )
  )
  echo PostgreSQL tourne.
) else (
  echo PostgreSQL n'est pas dans %PGBIN% : on suppose qu'il tourne deja ^(service Windows^).
)

if not exist "api\.env" (
  echo Le fichier api\.env manque : copie api\.env.example et mets-y ton mot de passe postgres.
  pause
  exit /b 1
)

echo Lancement de l'API et de l'admin...
start "Pass Concours - API (port 3000)" cmd /k npm run api
start "Pass Concours - Admin (port 5173)" cmd /k npm run admin

rem Laisse le temps aux serveurs de demarrer, puis ouvre le navigateur.
timeout /t 5 /nobreak >nul
start "" http://localhost:5173
echo C'est parti. Tu peux fermer cette fenetre.
timeout /t 3 >nul
