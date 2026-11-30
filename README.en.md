# multi-harness — one AGENTS.md for every coding agent

[Castellano](README.md) · **English**

> **Using Codex hooks?** Codex doesn't run a hook you haven't trusted, and it doesn't tell
> you. Change one character in `hooks.json` and the trust expires, silently: your guard stops
> running and nothing says so. `codex-confiar-hooks.mjs` computes the same hash Codex does,
> tells you which hooks are untrusted or expired, and writes the trust for you.
> [Jump to it](#codex-hooks-trust-them-from-the-command-line).

## The problem

You use more than one coding agent: Claude Code at work, Codex for a second opinion,
OpenCode or Hermes for something else. Each one wants its instructions in a different place:
`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.config/opencode/AGENTS.md`, the `SOUL.md`
of every Hermes profile. Skills too: `~/.claude/skills`, `~/.codex/skills`…

So you copy. A month later you fix a rule in one of them and forget the other three. Each
agent works with a different version of your rules, and when one behaves worse you can't
tell whether it's the model or the instructions.

## The solution

One folder, **the base**, with one `AGENTS.md` and your skills. Every harness reads it
through a symlink, so you edit in one place and all of them see the change in their next
session. Three small scripts, no dependencies:

| Script | What it does |
|---|---|
| `instalar-arnes.sh` | Creates the base from a template (`--iniciar`) and links it into Claude Code, Codex and OpenCode. Checks by default; only `--aplicar` writes. Never overwrites a file that differs from the base: it lists it and lets you decide. |
| `adaptador-hermes.sh` | Hermes doesn't read a global `AGENTS.md`: this script keeps a short block generated from the base inside every profile's `SOUL.md` (between markers, keeping each profile's own role) and copies the skills. Dry run by default. |
| `codex-confiar-hooks.mjs` | Trusts the hooks in your Codex `hooks.json` from the command line, and tells you when a change has expired that trust. |

What each harness ends up reading:

| Harness | Instructions | Skills |
|---|---|---|
| Claude Code | `~/.claude/CLAUDE.md` → `base/claude-code/CLAUDE.md`, which imports `base/AGENTS.md` and adds what only applies to Claude Code | `~/.claude/skills/<skill>` (also `agents/`, `commands/`, `hooks/` if the base has them) |
| Codex CLI | `~/.codex/AGENTS.md` → `base/AGENTS.md` | `~/.codex/skills/<skill>` |
| OpenCode | `~/.config/opencode/AGENTS.md` → `base/AGENTS.md` | `~/.config/opencode/skills/<skill>` |
| Hermes Agent | a generated block in each profile's `SOUL.md` that points to `base/AGENTS.md` | copied to `<profile>/skills/base/<skill>` |

What it doesn't do: it never touches `settings.json`, `config.toml` (except the trust
entries, and only with `--aplicar`), `opencode.json` or Hermes' `config.yaml`. Permissions,
MCP servers and credentials stay where they are. And it doesn't write your rules: the
template is a starting point.

The scripts' messages and comments are in Spanish; the template comes in English and Spanish.

## How it works

- **Links, not copies.** Each piece is an absolute symlink to the base. The installer
  reports one state per piece: `OK`, `FALTA` (missing), `ROTO` (dangling link),
  `DESVIADO` (a live link somewhere else), `COPIA-IGUAL` (a copy identical to the base),
  `COPIA-DIFIERE` (a copy that differs), `HUERFANO` (a link to something that's no longer
  in the base) and `IMPORT-MAL` (see below). `--aplicar` creates what's missing, fixes
  dangling links, swaps an identical copy for a link and removes orphans. A copy that
  differs or a link that points elsewhere is yours: it's listed and the script exits 1.
- **A harness you don't have is skipped.** If `~/.codex` doesn't exist, nothing is created
  there. `--arneses claude,codex` picks which ones. If it finds none, it says so and exits 1:
  it doesn't answer "0 of 0" as if all were well.
- **Claude Code imports with an absolute path.** Claude Code reads `CLAUDE.md`, not
  `AGENTS.md`. The base's `claude-code/CLAUDE.md` has a line `@/absolute/path/AGENTS.md`;
  `--iniciar` writes it. If you move the base, that line keeps pointing to the old place and
  Claude Code silently stops seeing your rules: `--comprobar` reports it as `IMPORT-MAL`.
- **Hermes: a block, not the whole manual.** `SOUL.md` is loaded in every conversation, so
  only `hermes/bloque-soul.md` goes in (keep it short and point to `AGENTS.md`). The
  profile's own text outside the markers is kept; `hermes/soul/<profile>.md` in the base, if
  present, replaces it. Backup before each change, atomic write, and a check of the result
  before replacing anything. Running it twice changes nothing.

## Installation

You need `bash` 4.4 or later (on macOS, `brew install bash`), `node` 18 or later and `git`.

```bash
git clone https://github.com/AdriaMG98/multi-harness ~/.multi-harness
cd ~/.multi-harness && npm test 2>&1 | grep -E '^# (pass|fail)'   # pass 19, fail 0
```

### 1. Create the base

```bash
~/.multi-harness/instalar-arnes.sh --iniciar ~/agents-base             # or: --idioma es
```

It creates `~/agents-base` with `AGENTS.md`, `claude-code/CLAUDE.md`,
`hermes/bloque-soul.md` and an example skill. Write your rules in `AGENTS.md`. If you
already have a good `CLAUDE.md` or `AGENTS.md`, paste it there and move what only applies to
Claude Code into `claude-code/CLAUDE.md`, under the `@` line. A base in git is a good idea:
it gives you history for your rules.

`~/agents-base` is the default. If you put it elsewhere, export `BASE_AGENTES=/your/path`
for the next commands.

### 2. Link Claude Code, Codex and OpenCode

```bash
~/.multi-harness/instalar-arnes.sh             # check: what's there and what would change
~/.multi-harness/instalar-arnes.sh --aplicar   # create the links
```

If it lists a `COPIA-DIFIERE` (for instance, the `~/.claude/CLAUDE.md` you already had),
merge what you want to keep into the base, delete or rename the copy and run `--aplicar`
again. Start a new session in each agent to pick up the change.

### 3. Hermes (if you use it)

```bash
~/.multi-harness/adaptador-hermes.sh             # dry run: shows the diff of each SOUL.md
~/.multi-harness/adaptador-hermes.sh --aplicar
```

It goes through the default profile (`~/.hermes`) and every folder in `~/.hermes/profiles/`.
Re-run it whenever you change `hermes/bloque-soul.md` or the skills.

### Codex hooks: trust them from the command line

Codex records the trust of each hook in `config.toml` as a hash of its definition. If the
hash is missing or doesn't match (because you changed the command, the timeout or the
matcher), Codex skips the hook without a word. In Codex 0.171 the only built-in way to trust
them is the `/hooks` screen of the interactive interface, hook by hook, every time.

```bash
node ~/.multi-harness/codex-confiar-hooks.mjs             # lists: ok / SIN CONFIANZA / CADUCADO
node ~/.multi-harness/codex-confiar-hooks.mjs --aplicar   # writes the missing hashes
```

- The hash is the one in Codex's `hook_hash` (`codex-rs/hooks/src/engine/discovery.rs`):
  sha256 of the hook's canonical JSON. It reproduced the hashes written by Codex 0.171's
  `/hooks` screen on a real machine (11 of 11).
- **It checks itself before writing:** if `config.toml` already has hashes for hooks that
  are still in `hooks.json` and none of them match, it may be that Codex changed its
  algorithm, so it writes nothing and exits 2. With a single trusted hook that you have just
  edited, that's normal: repeat with `--forzar`, then open `/hooks` in Codex to confirm.
- `--aplicar` saves a copy as `config.toml.bak-confiar-<date>` first and only touches the
  `[hooks.state."…"]` entries. It's safe to run after every change to `hooks.json`.
- `--hooks` and `--config` take other paths (a project's `.codex/hooks.json`, for instance).

Exit codes: 0 all trusted (or written), 1 some untrusted (without `--aplicar`), 2 error.

## Usage

Day to day you only edit the base: `AGENTS.md` for everyone, `claude-code/CLAUDE.md` for
what only Claude Code needs, `hermes/bloque-soul.md` for Hermes, and `skills/` for skills.
Codex, OpenCode and Claude Code see the change in their next session. Re-run
`instalar-arnes.sh --aplicar` when you add or rename a skill (it links the new one and
removes the orphan), `adaptador-hermes.sh --aplicar` when you change something Hermes reads,
and `codex-confiar-hooks.mjs --aplicar` whenever you touch `hooks.json`.

To share hooks across harnesses, each harness wants a different answer from the hook
(`ask` in Claude Code, `deny` in Codex, `approve` in Hermes): see
[agent-guards](https://github.com/AdriaMG98/agent-guards), whose hooks speak all three.

## Demo

`bash demo/demo.sh` does everything in a temp folder with an empty `HOME`: creates the base,
links it, adds a rule and reads it back through Codex and OpenCode, connects Hermes and
trusts two Codex hooks, then edits one and shows the trust expire. Real output (the temp
folder is shown as `~`; in the real `CLAUDE.md` the `@` line is an absolute path; each `SOUL.md` size and the
backup date change on every run and show as `<n> B` and `<fecha>`. `FALTA` =
missing, `enlazado` = linked, `SIN CONFIANZA` = untrusted, `CADUCADO` = expired):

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

The last part is the reason this repo exists: after changing a timeout, Codex would have
skipped the `Stop` hook with no warning at all.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `BASE_AGENTES` | `~/agents-base` | Where the base lives. |
| `CLAUDE_HOME` | `~/.claude` | Claude Code's folder. |
| `CODEX_HOME` | `~/.codex` | Codex's folder (also read by `codex-confiar-hooks.mjs`). |
| `OPENCODE_HOME` | `~/.config/opencode` | OpenCode's global folder. |
| `HERMES_HOME` | `~/.hermes` | Hermes' folder. |
| `HERMES_TAP` | `base` | Name of the folder inside each profile's `skills/` where the base's skills are copied. That folder belongs to the base: skills removed from the base are removed from it. |

## Tests

`npm test` runs 19 cases with `node:test`, all in temp folders with a fake `HOME`: every
installer state, the harness skip, a machine with no harness at all, orphans, `IMPORT-MAL`, the Hermes composition (role kept
or replaced, per-profile extra, idempotence, a missing block leaves `SOUL.md` untouched,
skills removed from the base), and the Codex hash: the canonical JSON written by hand,
timeout defaults, expired trust renewed in place without duplicates, the refusal to write
when no hash matches, `--forzar` and a missing `config.toml`.

## Verify the install

```bash
cd ~/.multi-harness && npm test 2>&1 | grep -E '^# (pass|fail)'
# # pass 19
# # fail 0

~/.multi-harness/instalar-arnes.sh | tail -n 1
# 0 de N piezas sin enlazar bien (comprobar, BASE=/home/you/agents-base)

readlink ~/.codex/AGENTS.md          # only if you use Codex
# /home/you/agents-base/AGENTS.md

node ~/.multi-harness/codex-confiar-hooks.mjs >/dev/null; echo "exit $?"   # Codex with hooks
# exit 0
```

The last line only makes sense if you use hooks in Codex: without `~/.codex/hooks.json` it
prints `exit 2` and the notice `no existe …/hooks.json: no hay hooks que confiar` (no
hooks.json: nothing to trust).

`N` is the number of pieces: it depends on your harnesses and skills. What matters is the 0.

Rather have your agent install it? A step-by-step guide for Claude Code, Codex and other agents is coming soon at [adriamartinez.es](https://adriamartinez.es).

## Uninstall

```bash
B=~/agents-base   # your base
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

That removes only the links that point into the base and the generated Hermes block (with the
blank lines around it: `SOUL.md` is left as it was; the previous copy stays in `SOUL.md.bak`). Your
base stays where it is; the Codex trust entries are harmless (or restore a
`config.toml.bak-confiar-*`). Then `rm -r ~/.multi-harness`.

## License

MIT. See [LICENSE](LICENSE). Made by Adrià Martínez.
