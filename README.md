# multi-harness — un solo AGENTS.md para todos tus agentes de código

**Castellano** · [English](README.en.md)

> **¿Usas hooks en Codex?** Codex no ejecuta un hook que no hayas marcado como confiable, y
> no avisa. Cambia un carácter de `hooks.json` y la confianza caduca, en silencio: tu guardia
> deja de correr y nada lo dice. `codex-confiar-hooks.mjs` calcula el mismo hash que Codex,
> te dice qué hooks están sin confianza o caducados y la escribe por ti.
> [Ir a esa parte](#hooks-de-codex-confiarlos-desde-la-línea-de-órdenes).

## El problema

Usas más de un agente de código: Claude Code para el día a día, Codex para una segunda
opinión, OpenCode o Hermes para otra cosa. Cada uno quiere sus instrucciones en un sitio:
`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.config/opencode/AGENTS.md`, el `SOUL.md` de
cada perfil de Hermes. Y las skills igual: `~/.claude/skills`, `~/.codex/skills`…

Así que copias. Al mes corriges una regla en uno y te olvidas de los otros tres. Cada agente
trabaja con una versión distinta de tus reglas, y cuando uno lo hace peor no sabes si es el
modelo o las instrucciones.

## La solución

Una carpeta, **la base**, con un `AGENTS.md` y tus skills. Cada arnés la lee a través de un
enlace simbólico: editas en un sitio y todos ven el cambio en su siguiente sesión. Tres
scripts pequeños, sin dependencias:

| Script | Qué hace |
|---|---|
| `instalar-arnes.sh` | Crea la base desde una plantilla (`--iniciar`) y la enlaza a Claude Code, Codex y OpenCode. Por defecto solo comprueba; solo `--aplicar` escribe. Nunca pisa un fichero que difiere de la base: lo lista y decides tú. |
| `adaptador-hermes.sh` | Hermes no lee un `AGENTS.md` global: este script mantiene un bloque corto generado desde la base dentro del `SOUL.md` de cada perfil (entre marcadores, conservando el rol propio de cada uno) y copia las skills. En seco por defecto. |
| `codex-confiar-hooks.mjs` | Da la confianza a los hooks de tu `hooks.json` de Codex desde la línea de órdenes y te avisa cuando un cambio la ha caducado. |

Lo que acaba leyendo cada arnés:

| Arnés | Instrucciones | Skills |
|---|---|---|
| Claude Code | `~/.claude/CLAUDE.md` → `base/claude-code/CLAUDE.md`, que importa `base/AGENTS.md` y añade lo que solo vale para Claude Code | `~/.claude/skills/<skill>` (y `agents/`, `commands/`, `hooks/` si la base los tiene) |
| Codex CLI | `~/.codex/AGENTS.md` → `base/AGENTS.md` | `~/.codex/skills/<skill>` |
| OpenCode | `~/.config/opencode/AGENTS.md` → `base/AGENTS.md` | `~/.config/opencode/skills/<skill>` |
| Hermes Agent | un bloque generado en el `SOUL.md` de cada perfil que apunta a `base/AGENTS.md` | copiadas a `<perfil>/skills/base/<skill>` |

Lo que no hace: nunca toca `settings.json`, `config.toml` (salvo las entradas de confianza,
y solo con `--aplicar`), `opencode.json` ni el `config.yaml` de Hermes. Permisos, servidores
MCP y credenciales se quedan donde están. Y no escribe tus reglas: la plantilla es un punto
de partida.

Los mensajes y comentarios de los scripts están en castellano; la plantilla viene en inglés y
en castellano.

## Cómo funciona

- **Enlaces, no copias.** Cada pieza es un enlace simbólico absoluto a la base. El
  instalador da un estado por pieza: `OK`, `FALTA`, `ROTO` (enlace colgante), `DESVIADO`
  (enlace vivo a otro sitio), `COPIA-IGUAL` (copia idéntica a la base), `COPIA-DIFIERE`
  (copia distinta), `HUERFANO` (enlace a algo que ya no está en la base) e `IMPORT-MAL`
  (abajo). `--aplicar` crea lo que falta, arregla los enlaces colgantes, cambia una copia
  idéntica por un enlace y retira los huérfanos. Una copia distinta o un enlace a otro sitio
  son tuyos: se listan y el script sale con 1.
- **Un arnés que no tienes se salta.** Si no existe `~/.codex`, no se crea nada ahí.
  `--arneses claude,codex` elige cuáles. Si no encuentra ninguno, lo dice y sale con 1: no
  responde «0 de 0» como si todo estuviera bien.
- **Claude Code importa con ruta absoluta.** Claude Code lee `CLAUDE.md`, no `AGENTS.md`. El
  `claude-code/CLAUDE.md` de la base lleva una línea `@/ruta/absoluta/AGENTS.md`, que escribe
  `--iniciar`. Si mueves la base, esa línea sigue apuntando al sitio viejo y Claude Code deja
  de ver tus reglas sin avisar: `--comprobar` lo marca como `IMPORT-MAL`.
- **Hermes: un bloque, no el manual entero.** El `SOUL.md` se carga en cada conversación, así
  que solo entra `hermes/bloque-soul.md` (que sea corto y apunte a `AGENTS.md`). El texto
  propio del perfil fuera de los marcadores se conserva; si la base tiene
  `hermes/soul/<perfil>.md`, ese manda. Copia de seguridad antes de cada cambio, escritura
  atómica y comprobación del resultado antes de sustituir nada. Pasarlo dos veces no cambia
  nada.

## Instalación

Necesitas `bash` 4.4 o posterior (en macOS, `brew install bash`), `node` 18 o posterior y `git`.

```bash
git clone https://github.com/AdriaMG98/multi-harness ~/.multi-harness
cd ~/.multi-harness && npm test 2>&1 | grep -E '^# (pass|fail)'   # pass 19, fail 0
```

### 1. Crea la base

```bash
~/.multi-harness/instalar-arnes.sh --iniciar ~/agents-base --idioma es
```

Crea `~/agents-base` con `AGENTS.md`, `claude-code/CLAUDE.md`, `hermes/bloque-soul.md` y una
skill de ejemplo. Escribe tus reglas en `AGENTS.md`. Si ya tienes un buen `CLAUDE.md` o
`AGENTS.md`, pégalo ahí y pasa lo que solo vale para Claude Code a `claude-code/CLAUDE.md`,
debajo de la línea `@`. Tener la base en git es buena idea: te da historial de tus reglas.

`~/agents-base` es la ruta por defecto. Si la pones en otro sitio, exporta
`BASE_AGENTES=/tu/ruta` para las órdenes siguientes.

### 2. Enlaza Claude Code, Codex y OpenCode

```bash
~/.multi-harness/instalar-arnes.sh             # comprueba: qué hay y qué cambiaría
~/.multi-harness/instalar-arnes.sh --aplicar   # crea los enlaces
```

Si lista un `COPIA-DIFIERE` (por ejemplo, el `~/.claude/CLAUDE.md` que ya tenías), pasa a la
base lo que quieras conservar, borra o renombra la copia y repite `--aplicar`. Abre una
sesión nueva en cada agente para que cargue el cambio.

### 3. Hermes (si lo usas)

```bash
~/.multi-harness/adaptador-hermes.sh             # en seco: enseña el diff de cada SOUL.md
~/.multi-harness/adaptador-hermes.sh --aplicar
```

Recorre el perfil por defecto (`~/.hermes`) y cada carpeta de `~/.hermes/profiles/`. Vuelve a
pasarlo cada vez que cambies `hermes/bloque-soul.md` o las skills.

### Hooks de Codex: confiarlos desde la línea de órdenes

Codex guarda la confianza de cada hook en `config.toml` como un hash de su definición. Si el
hash falta o no coincide (porque cambiaste el comando, el timeout o el matcher), Codex se
salta el hook sin decir nada. En Codex 0.171 la única forma integrada de dar la confianza es
la pantalla `/hooks` de la interfaz interactiva, hook a hook, cada vez.

```bash
node ~/.multi-harness/codex-confiar-hooks.mjs             # lista: ok / SIN CONFIANZA / CADUCADO
node ~/.multi-harness/codex-confiar-hooks.mjs --aplicar   # escribe los hashes que faltan
```

- El hash es el de `hook_hash` de Codex (`codex-rs/hooks/src/engine/discovery.rs`): sha256 del
  JSON canónico del hook. Reprodujo los hashes que la pantalla `/hooks` de Codex 0.171
  escribió en una máquina real (11 de 11).
- **Se comprueba a sí mismo antes de escribir:** si `config.toml` ya tiene hashes de hooks que
  siguen en `hooks.json` y no coincide ninguno, puede que Codex haya cambiado el algoritmo, así
  que no escribe nada y sale con 2. Con un solo hook confiado que acabas de editar, eso es lo
  normal: repite con `--forzar` y abre `/hooks` en Codex para confirmarlo.
- `--aplicar` guarda antes una copia `config.toml.bak-confiar-<fecha>` y solo toca las
  entradas `[hooks.state."…"]`. Se puede pasar tras cada cambio de `hooks.json`.
- `--hooks` y `--config` aceptan otras rutas (el `.codex/hooks.json` de un proyecto, por
  ejemplo).

Códigos de salida: 0 todo confiado (o escrito), 1 hay hooks sin confianza (sin `--aplicar`),
2 error.

## Uso

En el día a día solo editas la base: `AGENTS.md` para todos, `claude-code/CLAUDE.md` para lo
que solo necesita Claude Code, `hermes/bloque-soul.md` para Hermes y `skills/` para las
skills. Codex, OpenCode y Claude Code ven el cambio en su siguiente sesión. Repite
`instalar-arnes.sh --aplicar` cuando añadas o renombres una skill (enlaza la nueva y retira la
huérfana), `adaptador-hermes.sh --aplicar` cuando cambies algo que lee Hermes y
`codex-confiar-hooks.mjs --aplicar` cada vez que toques `hooks.json`.

Para compartir hooks entre arneses, cada uno quiere una respuesta distinta del hook (`ask` en
Claude Code, `deny` en Codex, `approve` en Hermes): mira
[agent-guards](https://github.com/AdriaMG98/agent-guards), cuyos hooks hablan los tres.

## Demostración

`bash demo/demo.sh` lo hace todo en una carpeta temporal con un `HOME` vacío: crea la base, la
enlaza, añade una regla y la lee a través de Codex y OpenCode, conecta Hermes y da la
confianza a dos hooks de Codex; luego edita uno y enseña cómo caduca. Salida real (la carpeta
temporal se muestra como `~`; en el `CLAUDE.md` real la línea `@` lleva la ruta absoluta. El tamaño
de cada `SOUL.md` y la fecha del backup cambian en cada pasada y salen como `<n> B` y `<fecha>`):

```text
$ ./instalar-arnes.sh --iniciar ~/agents-base
Base creada en ~/agents-base
  1. Escribe tus reglas en ~/agents-base/AGENTS.md
  2. Revisa: BASE_AGENTES=~/agents-base ./instalar-arnes.sh --comprobar
  3. Enlaza: BASE_AGENTES=~/agents-base ./instalar-arnes.sh --aplicar

$ ./instalar-arnes.sh --comprobar
FALTA          ~/.claude/CLAUDE.md
FALTA          ~/.claude/skills/ejemplo
FALTA          ~/.codex/AGENTS.md
FALTA          ~/.codex/skills/ejemplo
FALTA          ~/.config/opencode/AGENTS.md
FALTA          ~/.config/opencode/skills/ejemplo
OK             ~/agents-base/claude-code/CLAUDE.md importa ~/agents-base/AGENTS.md
6 de 7 piezas sin enlazar bien (comprobar, BASE=~/agents-base)

$ ./instalar-arnes.sh --aplicar
OK             ~/.claude/CLAUDE.md (enlazado)
OK             ~/.claude/skills/ejemplo (enlazado)
OK             ~/.codex/AGENTS.md (enlazado)
OK             ~/.codex/skills/ejemplo (enlazado)
OK             ~/.config/opencode/AGENTS.md (enlazado)
OK             ~/.config/opencode/skills/ejemplo (enlazado)
OK             ~/agents-base/claude-code/CLAUDE.md importa ~/agents-base/AGENTS.md
0 de 7 piezas sin enlazar bien (aplicar, BASE=~/agents-base)

$ echo "- Run the tests before saying done." >> ~/agents-base/AGENTS.md

$ tail -n 1 ~/.codex/AGENTS.md ~/.config/opencode/AGENTS.md
==> ~/.codex/AGENTS.md <==
- Run the tests before saying done.

==> ~/.config/opencode/AGENTS.md <==
- Run the tests before saying done.

$ head -n 3 ~/.claude/CLAUDE.md
# Shared base (the same rules every harness reads)

@~/agents-base/AGENTS.md

$ ./adaptador-hermes.sh --aplicar | grep -v "^ *$"
Modo: aplicar (BASE=~/agents-base, HERMES_HOME=~/.hermes)
== Perfil: default ==
  SOUL compuesto: ~/.hermes/SOUL.md (<n> B, rol: conservado; backup .bak-<fecha>)
  skill base/ejemplo instalada: ~/.hermes/skills/base/ejemplo
== Perfil: coder ==
  SOUL compuesto: ~/.hermes/profiles/coder/SOUL.md (<n> B, rol: conservado; backup .bak-<fecha>)
  skill base/ejemplo instalada: ~/.hermes/profiles/coder/skills/base/ejemplo
Hecho: 4 cambio(s) aplicado(s), 0 error(es).
Abre una conversación nueva en Hermes para que cargue el SOUL.md nuevo.

$ grep -v "^$" ~/.hermes/profiles/coder/SOUL.md | head -n 4
You are the coding agent.
<!-- BASE-AGENTES:INICIO (generado por adaptador-hermes.sh; edita hermes/bloque-soul.md en la base) -->
## Shared rules (generated from the base; edit hermes/bloque-soul.md, not this block)
- The full rules are in `~/agents-base/AGENTS.md`: read them before any non-trivial task.

$ node ./codex-confiar-hooks.mjs
(sin hashes previos en config.toml con que validar el algoritmo; probado con Codex 0.171)
SIN CONFIANZA pre_tool_use:0:0     node $HOME/guards/no-push-main.mjs
SIN CONFIANZA stop:0:0             bash $HOME/guards/run-tests.sh

2 sin confianza. Repite con --aplicar para escribirlos en ~/.codex/config.toml.

$ node ./codex-confiar-hooks.mjs --aplicar
(sin hashes previos en config.toml con que validar el algoritmo; probado con Codex 0.171)
SIN CONFIANZA pre_tool_use:0:0     node $HOME/guards/no-push-main.mjs
SIN CONFIANZA stop:0:0             bash $HOME/guards/run-tests.sh

Escritos 2 trusted_hash en ~/.codex/config.toml.

(editas ~/.codex/hooks.json: el timeout del hook Stop pasa de 120 a 300)

$ node ./codex-confiar-hooks.mjs; echo "exit $?"
ok            pre_tool_use:0:0     node $HOME/guards/no-push-main.mjs
CADUCADO      stop:0:0             bash $HOME/guards/run-tests.sh

1 sin confianza. Repite con --aplicar para escribirlos en ~/.codex/config.toml.
exit 1

$ node ./codex-confiar-hooks.mjs --aplicar | tail -n 1
Escritos 1 trusted_hash en ~/.codex/config.toml.
```

La última parte es la razón de ser de este repo: tras cambiar un timeout, Codex se habría
saltado el hook `Stop` sin ningún aviso.

## Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `BASE_AGENTES` | `~/agents-base` | Dónde vive la base. |
| `CLAUDE_HOME` | `~/.claude` | Carpeta de Claude Code. |
| `CODEX_HOME` | `~/.codex` | Carpeta de Codex (también la lee `codex-confiar-hooks.mjs`). |
| `OPENCODE_HOME` | `~/.config/opencode` | Carpeta global de OpenCode. |
| `HERMES_HOME` | `~/.hermes` | Carpeta de Hermes. |
| `HERMES_TAP` | `base` | Nombre de la carpeta, dentro de `skills/` de cada perfil, donde se copian las skills de la base. Esa carpeta es de la base: las skills que salen de la base salen de ella. |

## Tests

`npm test` pasa 19 casos con `node:test`, todos en carpetas temporales con un `HOME` falso:
cada estado del instalador, el arnés que se salta, la máquina sin ningún arnés, los huérfanos, `IMPORT-MAL`, la composición
de Hermes (rol conservado o sustituido, extra por perfil, idempotencia, sin bloque el
`SOUL.md` queda intacto, skills que salen de la base) y el hash de Codex: el JSON canónico
escrito a mano, los timeouts por defecto, la confianza caducada renovada en su sitio sin
duplicados, la negativa a escribir si no coincide ningún hash, `--forzar` y un `config.toml`
que no existe.

## Comprobar la instalación

```bash
cd ~/.multi-harness && npm test 2>&1 | grep -E '^# (pass|fail)'
# # pass 19
# # fail 0

~/.multi-harness/instalar-arnes.sh | tail -n 1
# 0 de N piezas sin enlazar bien (comprobar, BASE=/home/tu/agents-base)

readlink ~/.codex/AGENTS.md          # solo si usas Codex
# /home/tu/agents-base/AGENTS.md

node ~/.multi-harness/codex-confiar-hooks.mjs >/dev/null; echo "exit $?"   # Codex con hooks
# exit 0
```

La última línea solo tiene sentido si usas hooks en Codex: sin `~/.codex/hooks.json` sale con
`exit 2` y el aviso `no existe …/hooks.json: no hay hooks que confiar`.

`N` es el número de piezas: depende de tus arneses y tus skills. Lo que importa es el 0.

¿Prefieres que lo instale tu agente? En [adriamartinez.es](https://adriamartinez.es) hay una guía paso a paso para Claude Code, Codex y otros agentes (próximamente).

## Desinstalar

```bash
B=~/agents-base   # tu base
find ~/.claude ~/.codex ~/.config/opencode -maxdepth 2 -lname "$B/*" -print -delete 2>/dev/null
for s in ~/.hermes/SOUL.md ~/.hermes/profiles/*/SOUL.md; do
  [ -f "$s" ] || continue
  cp "$s" "$s.bak"
  awk '/BASE-AGENTES:INICIO/ { f = 1 }
       !f { l[++n] = $0; if (NF) u = n }
       /BASE-AGENTES:FIN/ { f = 0 }
       END { for (i = 1; i <= u; i++) print l[i] }' "$s.bak" > "$s"
done
rm -rf ~/.hermes/skills/base ~/.hermes/profiles/*/skills/base
```

Solo quita los enlaces que apuntan a la base y el bloque generado de Hermes (con las líneas en
blanco que lo rodeaban: el `SOUL.md` vuelve a quedar como estaba; la copia previa queda en
`SOUL.md.bak`). Tu base se queda
donde está; las entradas de confianza de Codex no molestan (o restaura un
`config.toml.bak-confiar-*`). Después, `rm -r ~/.multi-harness`.

## Licencia

MIT. Ver [LICENSE](LICENSE). Hecho por Adrià Martínez.
