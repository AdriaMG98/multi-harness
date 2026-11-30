#!/usr/bin/env bash
# Demostración reproducible: crea una base, la enlaza a Claude Code, Codex y OpenCode, la
# conecta a Hermes y da la confianza a los hooks de Codex. Todo en una carpeta temporal con un
# HOME y una configuración de git vacíos: no toca tu configuración real.
#
# Uso:  bash demo/demo.sh
# En la salida, la carpeta temporal se muestra como «~». El tamaño de cada SOUL.md (lleva dentro la
# ruta de la base, que cambia con la carpeta temporal) y la fecha del backup varían de una pasada a
# otra: se muestran como «<n> B» y «<fecha>».
set -u
cd "$(dirname "$0")/.." || exit 1
D=$(mktemp -d)
trap 'rm -rf "$D"' EXIT
export HOME="$D" GIT_CONFIG_GLOBAL="$D/gitconfig" GIT_CONFIG_NOSYSTEM=1
unset BASE_AGENTES CLAUDE_HOME CODEX_HOME OPENCODE_HOME HERMES_HOME HERMES_TAP
: > "$GIT_CONFIG_GLOBAL"
# Los tres arneses «instalados»: solo sus carpetas. Hermes con un perfil propio.
mkdir -p ~/.claude ~/.codex ~/.config/opencode ~/.hermes/profiles/coder
echo "You are a general assistant." > ~/.hermes/SOUL.md
echo "You are the coding agent." > ~/.hermes/profiles/coder/SOUL.md
export BASE_AGENTES=~/agents-base

limpio() { sed -E "s#$D#~#g; s#\([0-9]+ B, #(<n> B, #; s#bak-[0-9]{8}-[0-9]{6}#bak-<fecha>#g"; }
p() { echo; echo "\$ $*"; eval "$@" 2>&1 | limpio; }

p './instalar-arnes.sh --iniciar ~/agents-base'
p './instalar-arnes.sh --comprobar'
p './instalar-arnes.sh --aplicar'
p 'echo "- Run the tests before saying done." >> ~/agents-base/AGENTS.md'
p 'tail -n 1 ~/.codex/AGENTS.md ~/.config/opencode/AGENTS.md'
p 'head -n 3 ~/.claude/CLAUDE.md'
p './adaptador-hermes.sh --aplicar | grep -v "^ *$"'
p 'grep -v "^$" ~/.hermes/profiles/coder/SOUL.md | head -n 4'

cat > ~/.codex/hooks.json <<'JSON'
{ "hooks": {
  "PreToolUse": [ { "matcher": "Bash", "hooks": [
    { "type": "command", "command": "node $HOME/guards/no-push-main.mjs", "timeout": 10 } ] } ],
  "Stop": [ { "hooks": [
    { "type": "command", "command": "bash $HOME/guards/run-tests.sh", "timeout": 120 } ] } ] } }
JSON
p 'node ./codex-confiar-hooks.mjs'
p 'node ./codex-confiar-hooks.mjs --aplicar'
# Cambias un hook (aquí, su timeout): Codex lo deja de ejecutar sin decir nada.
echo; echo "(editas ~/.codex/hooks.json: el timeout del hook Stop pasa de 120 a 300)"
node -e 'f=process.argv[1]; fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace("120", "300"))' ~/.codex/hooks.json
p 'node ./codex-confiar-hooks.mjs; echo "exit $?"'
p 'node ./codex-confiar-hooks.mjs --aplicar | tail -n 1'
