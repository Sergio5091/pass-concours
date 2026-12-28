#!/usr/bin/env bash
# Lance le back-office Pass Concours dans CE terminal Git Bash :
# PostgreSQL, puis l'API (port 3000) et l'admin (port 5173) côte à côte.
#   ./lancer-admin.sh      Ctrl+C arrête l'API et l'admin (PostgreSQL continue de tourner).
cd "$(dirname "$0")" || exit 1

PGBIN="$USERPROFILE/pgsql/bin"
PGDATA="$USERPROFILE/pgdata"

if [ -x "$PGBIN/pg_ctl.exe" ]; then
  if ! "$PGBIN/pg_ctl.exe" -D "$PGDATA" status >/dev/null 2>&1; then
    echo "Démarrage de PostgreSQL..."
    if ! "$PGBIN/pg_ctl.exe" -D "$PGDATA" -l "$USERPROFILE/postgres.log" -w start >/dev/null 2>&1; then
      echo "PostgreSQL ne démarre pas : regarde $USERPROFILE/postgres.log"
      exit 1
    fi
  fi
  echo "PostgreSQL tourne."
else
  echo "PostgreSQL n'est pas dans $PGBIN : on suppose qu'il tourne déjà (service Windows)."
fi

if [ ! -f api/.env ]; then
  echo "Le fichier api/.env manque : copie api/.env.example et mets-y ton mot de passe postgres."
  exit 1
fi

port_pris() { netstat -ano | grep -qE "[:.]$1 +[^ ]+ +LISTENING"; }
for p in 3000 5173; do
  if port_pris "$p"; then
    echo "Le port $p est déjà pris : l'API ou l'admin tourne déjà quelque part. Arrête-le d'abord."
    exit 1
  fi
done

pids=()
arreter() {
  trap - INT TERM EXIT
  echo
  echo "Arrêt de l'API et de l'admin..."
  for pid in "${pids[@]}"; do
    winpid=$(cat "/proc/$pid/winpid" 2>/dev/null)
    [ -n "$winpid" ] && taskkill //F //T //PID "$winpid" >/dev/null 2>&1
    kill "$pid" 2>/dev/null
  done
  wait 2>/dev/null
  echo "Arrêté."
}
trap arreter INT TERM EXIT

echo "Lancement de l'API et de l'admin (Ctrl+C pour arrêter)..."
npm run -s api   > >(sed -u 's/^/[api]   /') 2>&1 &
pids+=($!)
npm run -s admin > >(sed -u 's/^/[admin] /') 2>&1 &
pids+=($!)

# Ouvre le navigateur quand l'admin répond.
(
  for _ in $(seq 1 30); do
    if port_pris 5173; then cmd //c start "" http://localhost:5173; exit; fi
    sleep 1
  done
) &

wait "${pids[@]}"
