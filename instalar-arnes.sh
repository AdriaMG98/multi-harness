#!/usr/bin/env bash
# instalar-arnes.sh — un solo AGENTS.md (y unas skills) para varios arneses de agentes.
#
# Enlaza una carpeta canónica («la base») a la configuración global de cada arnés con
# enlaces simbólicos absolutos: lo editas en un sitio y todos lo leen en su siguiente sesión.
#
#   Claude Code  ~/.claude/CLAUDE.md          → BASE/claude-code/CLAUDE.md (importa BASE/AGENTS.md)
#                ~/.claude/skills/<skill>     → BASE/skills/<skill>
#                ~/.claude/agents/<x>.md      → BASE/agents/<x>.md
#                ~/.claude/commands/<x>       → BASE/commands/<x>
#                ~/.claude/hooks/<x>          → BASE/hooks/<x>
#   Codex CLI    ~/.codex/AGENTS.md           → BASE/AGENTS.md
#                ~/.codex/skills/<skill>      → BASE/skills/<skill>
#   OpenCode     ~/.config/opencode/AGENTS.md → BASE/AGENTS.md
#                ~/.config/opencode/skills/<skill> → BASE/skills/<skill>
#
# Hermes Agent no lee AGENTS.md global: para él está adaptador-hermes.sh.
#
# Uso:
#   instalar-arnes.sh --iniciar DIR [--idioma en|es]   crea la base desde la plantilla
#   instalar-arnes.sh [--comprobar | --aplicar] [--arneses claude,codex,opencode]
#     --comprobar  (por defecto) solo lista el estado de cada pieza; sale 1 si alguna no está bien
#     --aplicar    crea los enlaces que faltan, arregla los rotos, cambia por enlace una copia
#                  IDÉNTICA y retira los enlaces huérfanos que apuntan dentro de la base. Una copia
#                  que difiere o un enlace a otro sitio NO se tocan: se listan y sale 1.
#
# Estados: OK, FALTA, ROTO (enlace colgante), DESVIADO (enlace vivo a otro sitio), COPIA-IGUAL,
# COPIA-DIFIERE, HUERFANO (enlace a algo de la base que ya no existe), IMPORT-MAL (el CLAUDE.md
# de la base no importa el AGENTS.md de la base). Un arnés cuya carpeta no existe se salta; si no
# existe ninguno, no hay nada que enlazar y sale 1.
#
# Variables: BASE_AGENTES (por defecto ~/agents-base), CLAUDE_HOME (~/.claude),
# CODEX_HOME (~/.codex), OPENCODE_HOME (~/.config/opencode).
# Nunca toca settings.json, config.toml ni opencode.json: ahí viven tus permisos y credenciales.
set -uo pipefail
shopt -s nullglob

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
modo=comprobar
arneses="claude,codex,opencode"
iniciar=""
idioma=en

uso() {
  echo "uso: $0 [--comprobar | --aplicar] [--arneses claude,codex,opencode]" >&2
  echo "     $0 --iniciar DIR [--idioma en|es]" >&2
  exit 2
}

while (($#)); do
  case "$1" in
    --comprobar) modo=comprobar ;;
    --aplicar) modo=aplicar ;;
    --arneses) [[ $# -ge 2 ]] || uso; arneses="$2"; shift ;;
    --iniciar) [[ $# -ge 2 ]] || uso; iniciar="$2"; shift ;;
    --idioma) [[ $# -ge 2 ]] || uso; idioma="$2"; shift ;;
    -h | --help) sed -n '2,34p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) uso ;;
  esac
  shift
done

# ── --iniciar: copia la plantilla y fija la ruta absoluta del import de Claude Code ──
if [[ -n "$iniciar" ]]; then
  plantilla="$AQUI/plantilla/$idioma"
  [[ -d "$plantilla" ]] || { echo "instalar-arnes: no hay plantilla para el idioma '$idioma' (en, es)" >&2; exit 2; }
  if [[ -e "$iniciar" ]] && [[ -n "$(ls -A "$iniciar" 2>/dev/null)" ]]; then
    echo "instalar-arnes: $iniciar ya existe y no está vacía; no la toco." >&2
    exit 2
  fi
  mkdir -p "$iniciar" && cp -R "$plantilla/." "$iniciar/" || exit 2
  dir="$(cd "$iniciar" && pwd)"
  # Claude Code resuelve un import relativo desde el fichero que lo contiene, y ese fichero
  # será el enlace ~/.claude/CLAUDE.md: por eso el import va con ruta absoluta.
  tmp="$(mktemp)"
  sed "s#@RUTA_BASE/AGENTS.md#@$dir/AGENTS.md#" "$dir/claude-code/CLAUDE.md" > "$tmp" && mv "$tmp" "$dir/claude-code/CLAUDE.md"
  echo "Base creada en $dir"
  echo "  1. Escribe tus reglas en $dir/AGENTS.md"
  echo "  2. Revisa: BASE_AGENTES=$dir $0 --comprobar"
  echo "  3. Enlaza: BASE_AGENTES=$dir $0 --aplicar"
  exit 0
fi

BASE="${BASE_AGENTES:-$HOME/agents-base}"
[[ -d "$BASE" ]] || { echo "instalar-arnes: no existe la base $BASE (créala con --iniciar o pasa BASE_AGENTES)" >&2; exit 2; }
BASE="$(cd "$BASE" && pwd)"
[[ -f "$BASE/AGENTS.md" ]] || { echo "instalar-arnes: falta $BASE/AGENTS.md" >&2; exit 2; }
case "$BASE" in
  */worktrees/*) echo "AVISO: la base ($BASE) parece un worktree; si alguien lo borra, todos los enlaces quedan rotos." >&2 ;;
esac

declare -A RAIZ=(
  [claude]="${CLAUDE_HOME:-$HOME/.claude}"
  [codex]="${CODEX_HOME:-$HOME/.codex}"
  [opencode]="${OPENCODE_HOME:-$HOME/.config/opencode}"
)

origenes=()
destinos=()
anadir() {
  origenes+=("$1")
  destinos+=("$2")
}
anadir_skills() {
  local d
  for d in "$BASE"/skills/*/; do
    [[ -f "${d}SKILL.md" ]] && anadir "${d%/}" "$1/skills/$(basename "$d")"
  done
}

activos=()
IFS=',' read -r -a pedidos <<< "$arneses"
for a in "${pedidos[@]}"; do
  [[ -n "${RAIZ[$a]:-}" ]] || { echo "instalar-arnes: arnés desconocido '$a' (claude, codex, opencode)" >&2; exit 2; }
  raiz="${RAIZ[$a]}"
  if [[ ! -d "$raiz" ]]; then
    printf '%-14s %s (no existe %s)\n' SALTADO "$a" "$raiz"
    continue
  fi
  activos+=("$a")
  case "$a" in
    claude)
      anadir "$BASE/claude-code/CLAUDE.md" "$raiz/CLAUDE.md"
      anadir_skills "$raiz"
      for f in "$BASE"/agents/*.md; do anadir "$f" "$raiz/agents/$(basename "$f")"; done
      for f in "$BASE"/commands/*; do anadir "$f" "$raiz/commands/$(basename "$f")"; done
      for f in "$BASE"/hooks/*; do anadir "$f" "$raiz/hooks/$(basename "$f")"; done
      ;;
    codex | opencode)
      anadir "$BASE/AGENTS.md" "$raiz/AGENTS.md"
      anadir_skills "$raiz"
      ;;
  esac
done

# Sin ningún arnés no hay nada que enlazar: no se responde «0 de 0» como si todo estuviera bien.
if ((${#activos[@]} == 0)); then
  echo "instalar-arnes: no hay ningún arnés instalado ($arneses): no he enlazado nada." >&2
  echo "  Instala uno o, si su carpeta está en otro sitio, define CLAUDE_HOME, CODEX_HOME u OPENCODE_HOME." >&2
  exit 1
fi

estado_de() {
  local origen=$1 destino=$2
  if [[ ! -e "$origen" ]]; then
    echo SIN-CANONICO
  elif [[ -L "$destino" ]]; then
    if [[ "$(readlink "$destino")" == "$origen" ]] ||
      { [[ -e "$destino" ]] && [[ "$(realpath "$destino")" == "$(realpath "$origen")" ]]; }; then
      echo OK
    elif [[ -e "$destino" ]]; then
      echo DESVIADO
    else
      echo ROTO
    fi
  elif [[ -e "$destino" ]]; then
    if diff -rq "$origen" "$destino" >/dev/null 2>&1; then echo COPIA-IGUAL; else echo COPIA-DIFIERE; fi
  else
    echo FALTA
  fi
}

enlazar() {
  mkdir -p "$(dirname "$2")" && ln -sfn "$1" "$2"
}

pendientes=0
total=0
informar() {
  total=$((total + 1))
  [[ "$1" == OK ]] || pendientes=$((pendientes + 1))
  printf '%-14s %s%s\n' "$1" "$2" "${3:-}"
}

for i in "${!origenes[@]}"; do
  origen="${origenes[$i]}"
  destino="${destinos[$i]}"
  estado="$(estado_de "$origen" "$destino")"
  accion=""
  if [[ "$modo" == aplicar ]]; then
    case "$estado" in
      FALTA | ROTO)
        enlazar "$origen" "$destino" && estado=OK accion=" (enlazado)"
        ;;
      COPIA-IGUAL)
        rm -rf "${destino:?}" && enlazar "$origen" "$destino" && estado=OK accion=" (copia cambiada por enlace)"
        ;;
    esac
  fi
  informar "$estado" "$destino" "$accion"
done

# Huérfanos: enlaces en las carpetas que gestiona este script que apuntan DENTRO de la base a
# algo que ya no existe (una skill borrada o renombrada). Solo esos: lo demás no es nuestro.
for a in "${activos[@]}"; do
  raiz="${RAIZ[$a]}"
  carpetas=(skills)
  [[ "$a" == claude ]] && carpetas+=(agents commands hooks)
  for c in "${carpetas[@]}"; do
    for enlace in "$raiz/$c"/*; do
      [[ -L "$enlace" && ! -e "$enlace" ]] || continue
      [[ " ${destinos[*]} " == *" $enlace "* ]] && continue # ya listado arriba como ROTO
      case "$(readlink "$enlace")" in
        "$BASE"/*)
          if [[ "$modo" == aplicar ]]; then
            rm -f "$enlace"
            printf '%-14s %s (retirado)\n' RETIRADO "$enlace"
          else
            informar HUERFANO "$enlace"
          fi
          ;;
      esac
    done
  done
done

# El CLAUDE.md de la base tiene que importar el AGENTS.md de ESTA base (si la mueves, el import
# absoluto se queda apuntando a la ruta vieja y Claude Code deja de ver tus reglas sin avisar).
for a in "${activos[@]}"; do
  [[ "$a" == claude && -f "$BASE/claude-code/CLAUDE.md" ]] || continue
  if grep -qxF "@$BASE/AGENTS.md" "$BASE/claude-code/CLAUDE.md"; then
    informar OK "$BASE/claude-code/CLAUDE.md importa $BASE/AGENTS.md"
  else
    informar IMPORT-MAL "$BASE/claude-code/CLAUDE.md no tiene la línea @$BASE/AGENTS.md"
  fi
done

echo "$pendientes de $total piezas sin enlazar bien ($modo, BASE=$BASE)"
((pendientes == 0))
