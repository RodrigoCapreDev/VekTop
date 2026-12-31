#!/usr/bin/env bash
# Prueba aislada con un remoto local y Docker simulado.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export HOME="$tmp" GIT_CONFIG_NOSYSTEM=1
mkdir -p "$tmp/source/deploy" "$tmp/bin"
cp deploy/update.sh "$tmp/source/deploy/"
cd "$tmp/source"
git init -q -b main
git config user.name Test
git config user.email test@example.invalid
echo base > Caddyfile
git add .
git commit -qm inicial
git clone -q . "$tmp/server"
echo nuevo > cambio
git add cambio
git commit -qm nuevo
cd "$tmp/server"
touch .env.prod
echo local > Caddyfile
cat > "$tmp/bin/docker" <<'MOCK'
#!/usr/bin/env bash
echo "$*" >> "$HOME/commands"
if [[ -n $FAIL && "$*" == *"$FAIL"* ]]; then exit 5; fi
case "$*" in
  *pg_dump*) echo dump ;;
  *pg_restore*) grep -q dump ;;
esac
MOCK
chmod +x "$tmp/bin/docker"
export PATH="$tmp/bin:$PATH"
if ! command -v flock >/dev/null; then
  flock() { return 0; }
  export -f flock
fi
for FAIL in pg_dump pg_restore 'migrate --noinput' 'migrate --check' 'check --database' ''; do
  export FAIL
  : > "$HOME/commands"
  if bash deploy/update.sh > "$HOME/log" 2>&1; then
    [[ -z $FAIL ]]
    grep -q 'inspect ping' "$HOME/commands"
    grep -q 'completada' "$HOME/log"
  else
    [[ -n $FAIL ]] || { cat "$HOME/log"; exit 1; }
    [[ $(tail -1 "$HOME/commands") == *"$FAIL"* ]] || { cat "$HOME/log"; exit 1; }
  fi
  echo "OK ${FAIL:-actualización completa}"
done
[[ -f cambio && $(cat Caddyfile) == local ]]
