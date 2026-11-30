#!/usr/bin/env bash
# adaptador-hermes.sh — conecta la base canónica a Hermes Agent.
#
# Hermes no lee un AGENTS.md global: cada perfil tiene su SOUL.md, que se carga en cada
# conversación. Este script mete en el SOUL.md de cada perfil un bloque corto generado desde
# la base (hermes/bloque-soul.md, entre marcadores) y copia las skills de la base.
#
# Uso:
#   adaptador-hermes.sh             en seco (por defecto): dice qué cambiaría, no escribe nada
#   adaptador-hermes.sh --aplicar   aplica
#
# Qué hace (idempotente: la segunda pasada no cambia nada y lo dice):
#   1. SOUL.md = rol propio del perfil + bloque generado. El rol propio:
#        - si existe BASE/hermes/soul/<perfil>.md, ese fichero MANDA y sustituye lo que haya
#          antes del bloque;
#        - si no, se conserva el texto que ya tenga el SOUL.md fuera de los marcadores.
#      Si existe BASE/hermes/<perfil>.extra.md, se añade dentro del bloque solo para ese perfil.
#      RUTA_BASE dentro del bloque se sustituye por la ruta absoluta de la base.
#      Backup SOUL.md.bak-<fecha> solo cuando el contenido cambia de verdad; escritura atómica
#      (temporal + mv) y comprobación del resultado antes de sustituir nada.
#   2. Copia cada BASE/skills/<skill>/ a <perfil>/skills/<HERMES_TAP>/<skill>/ (por defecto el
#      tap se llama «base»). Esa carpeta es de la base: lo que ya no está en la base se retira.
#
# Perfiles: el de por defecto (HERMES_HOME) y cada carpeta de HERMES_HOME/profiles/. Un perfil
# sin SOUL.md se salta con aviso. Variables: BASE_AGENTES (por defecto ~/agents-base),
# HERMES_HOME (~/.hermes), HERMES_TAP (base).
# No toca config.yaml, .env ni auth.json.

set -euo pipefail

BASE="${BASE_AGENTES:-$HOME/agents-base}"
HERMES="${HERMES_HOME:-$HOME/.hermes}"
TAP="${HERMES_TAP:-base}"
FECHA="$(date +%Y%m%d-%H%M%S)"

MARCA_INI="<!-- BASE-AGENTES:INICIO (generado por adaptador-hermes.sh; edita hermes/bloque-soul.md en la base) -->"
MARCA_FIN="<!-- BASE-AGENTES:FIN -->"

MODO="seco"
case "${1:-}" in
  "" | --dry-run) ;;
  --aplicar) MODO="aplicar" ;;
  -h | --help) sed -n '2,29p' "${BASH_SOURCE[0]}"; exit 0 ;;
  *) echo "ERROR: argumento desconocido '$1' (usa --aplicar o nada)" >&2; exit 2 ;;
esac

[[ -d "$BASE" ]] || { echo "ERROR: no existe la base $BASE (pasa BASE_AGENTES)" >&2; exit 2; }
BASE="$(cd "$BASE" && pwd)"
[[ -d "$HERMES" ]] || { echo "ERROR: no existe $HERMES (¿Hermes instalado? pasa HERMES_HOME)" >&2; exit 2; }

aplicando() { [[ "$MODO" == "aplicar" ]]; }
CAMBIOS=0
ERRORES=0

componer_soul() {
  local soul="$1" perfil="$2"
  [[ -f "$soul" ]] || { echo "  AVISO: no existe $soul — perfil saltado"; return 0; }

  # Sin el bloque canónico no hay nada que componer: se para ANTES de tocar nada.
  if [[ ! -r "$BASE/hermes/bloque-soul.md" ]]; then
    echo "  ERROR: falta $BASE/hermes/bloque-soul.md — $soul se deja INTACTO" >&2
    return 1
  fi

  local tmp bloque origen_rol
  tmp="$(mktemp)"
  bloque="$(mktemp)"
  sed "s#RUTA_BASE#$BASE#g" "$BASE/hermes/bloque-soul.md" > "$bloque"
  local rol_repo="$BASE/hermes/soul/$perfil.md"
  if [[ -r "$rol_repo" ]]; then
    cat "$rol_repo" > "$tmp"
    origen_rol="base (hermes/soul/$perfil.md)"
  else
    # Quita un bloque generado previo (idempotencia) y conserva el rol propio.
    awk -v ini="BASE-AGENTES:INICIO" -v fin="BASE-AGENTES:FIN" '
      index($0, ini) { dentro=1; next }
      index($0, fin) { dentro=0; next }
      !dentro { print }
    ' "$soul" > "$tmp"
    origen_rol="conservado"
  fi
  # Recorta las líneas en blanco finales del rol.
  awk '{ l[NR] = $0 } NF { u = NR } END { for (i = 1; i <= u; i++) print l[i] }' "$tmp" > "$tmp.r" && mv "$tmp.r" "$tmp"

  local extra="$BASE/hermes/$perfil.extra.md"
  local nuevo ancla
  nuevo="$(mktemp)"
  # Se compone en un temporal: con `{ ...; } > "$soul"` la redirección truncaría el SOUL.md
  # ANTES de escribir, y un fallo a mitad dejaría el perfil sin reglas.
  {
    cat "$tmp"
    echo
    echo "$MARCA_INI"
    echo
    cat "$bloque"
    if [[ -f "$extra" ]]; then
      echo
      cat "$extra"
    fi
    echo
    echo "$MARCA_FIN"
  } > "$nuevo" || true
  # La comprobación de verdad es sobre el resultado (set -e no salta dentro de un grupo
  # redirigido): marcas presentes y el bloque realmente dentro.
  ancla="$(grep -m1 -v '^[[:space:]]*$' "$bloque" || true)"
  if ! grep -q "BASE-AGENTES:FIN" "$nuevo" || ! grep -q "BASE-AGENTES:INICIO" "$nuevo" ||
    [[ -z "$ancla" ]] || ! grep -qF -- "$ancla" "$nuevo" ||
    [[ $(wc -c < "$nuevo") -lt $(wc -c < "$bloque") ]]; then
    rm -f "$tmp" "$bloque" "$nuevo"
    echo "  ERROR: composición incompleta de $soul — se deja el original INTACTO" >&2
    return 1
  fi
  rm -f "$tmp" "$bloque"

  if cmp -s "$nuevo" "$soul"; then
    rm -f "$nuevo"
    echo "  SOUL sin cambios: $soul (rol: $origen_rol)"
    return 0
  fi
  CAMBIOS=$((CAMBIOS + 1))
  if aplicando; then
    cp -p "$soul" "$soul.bak-$FECHA"
    # Conserva los permisos del original al sustituirlo.
    chmod --reference="$soul" "$nuevo" 2>/dev/null || true
    mv "$nuevo" "$soul"
    echo "  SOUL compuesto: $soul ($(wc -c < "$soul") B, rol: $origen_rol; backup .bak-$FECHA)"
  else
    echo "  [plan] SOUL cambiaría: $soul ($(wc -c < "$soul") B → $(wc -c < "$nuevo") B, rol: $origen_rol)"
    diff -u "$soul" "$nuevo" | sed -n '3,40p' | sed 's/^/         /' || true
    rm -f "$nuevo"
  fi
}

# Copia un directorio de la base a su destino solo si difiere.
# Devuelve 0 si había cambio, 1 si estaba al día.
sincronizar_dir() {
  local origen="$1" destino="$2" etiqueta="$3"
  if [[ -d "$destino" ]] && diff -rq "$origen" "$destino" >/dev/null 2>&1; then
    return 1
  fi
  CAMBIOS=$((CAMBIOS + 1))
  if aplicando; then
    rm -rf "${destino:?}"
    mkdir -p "$(dirname "$destino")"
    cp -R "$origen" "$destino"
    echo "  $etiqueta instalada: $destino"
  else
    echo "  [plan] $etiqueta cambiaría: $destino$([[ -d "$destino" ]] || echo ' (nueva)')"
  fi
  return 0
}

instalar_skills() {
  local destino="$1/$TAP" al_dia=0 s nombre
  # Retira lo que ya no está en la base (la carpeta del tap es de la base).
  for s in "$destino"/*/; do
    [[ -d "$s" ]] || continue
    nombre="$(basename "$s")"
    [[ -f "$BASE/skills/$nombre/SKILL.md" ]] && continue
    CAMBIOS=$((CAMBIOS + 1))
    if aplicando; then
      rm -rf "${s:?}"
      echo "  skill retirada: $TAP/$nombre (ya no está en la base)"
    else
      echo "  [plan] skill se retiraría: $TAP/$nombre (ya no está en la base)"
    fi
  done
  for s in "$BASE"/skills/*/; do
    [[ -f "${s}SKILL.md" ]] || continue
    nombre="$(basename "$s")"
    sincronizar_dir "${s%/}" "$destino/$nombre" "skill $TAP/$nombre" || al_dia=$((al_dia + 1))
  done
  [[ $al_dia -gt 0 ]] && echo "  skills al día: $al_dia en $destino/"
  return 0
}

shopt -s nullglob
echo "Modo: $MODO (BASE=$BASE, HERMES_HOME=$HERMES)"
perfiles=(default)
for d in "$HERMES"/profiles/*/; do perfiles+=("$(basename "$d")"); done
for p in "${perfiles[@]}"; do
  echo "== Perfil: $p =="
  if [[ "$p" == "default" ]]; then raiz="$HERMES"; else raiz="$HERMES/profiles/$p"; fi
  componer_soul "$raiz/SOUL.md" "$p" || ERRORES=$((ERRORES + 1))
  [[ -f "$raiz/SOUL.md" ]] && instalar_skills "$raiz/skills"
done

echo
if aplicando; then
  echo "Hecho: $CAMBIOS cambio(s) aplicado(s), $ERRORES error(es)."
  echo "Abre una conversación nueva en Hermes para que cargue el SOUL.md nuevo."
else
  echo "En seco: $CAMBIOS cambio(s) pendiente(s), $ERRORES error(es). Nada escrito. Aplica con: $0 --aplicar"
fi
((ERRORES == 0))
