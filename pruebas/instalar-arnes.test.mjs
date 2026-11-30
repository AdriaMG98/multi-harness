// Tests de instalar-arnes.sh con una base y unos arneses falsos en una carpeta temporal:
// nunca toca tu ~/.claude, ~/.codex ni ~/.config/opencode. node:test, sin dependencias.

import { test } from "node:test";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "instalar-arnes.sh");

const escenario = ({ arneses = ["claude", "codex", "opencode"] } = {}) => {
  const raiz = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "multi-harness-")));
  const hogar = join(raiz, "hogar");
  const base = join(raiz, "base");
  const homes = {
    claude: join(hogar, ".claude"),
    codex: join(hogar, ".codex"),
    opencode: join(hogar, ".config", "opencode"),
  };
  for (const a of arneses) fs.mkdirSync(homes[a], { recursive: true });
  const correr = (...args) => {
    const r = spawnSync("bash", [SCRIPT, ...args], {
      env: { PATH: process.env.PATH, HOME: hogar, BASE_AGENTES: base },
      encoding: "utf8",
    });
    return { codigo: r.status, salida: r.stdout, error: r.stderr };
  };
  const iniciar = () => {
    const r = correr("--iniciar", base);
    assert.equal(r.codigo, 0, r.error);
  };
  return { raiz, hogar, base, homes, correr, iniciar, limpiar: () => fs.rmSync(raiz, { recursive: true, force: true }) };
};

const estadoDe = (salida, trozo) => {
  const linea = salida.split("\n").find((l) => l.includes(trozo));
  return linea ? linea.trim().split(/\s+/)[0] : null;
};

test("--iniciar crea la base desde la plantilla con el import absoluto y no pisa una carpeta con cosas", () => {
  const e = escenario();
  e.iniciar();
  for (const f of ["AGENTS.md", "claude-code/CLAUDE.md", "hermes/bloque-soul.md", "skills/ejemplo/SKILL.md"]) {
    assert.ok(fs.existsSync(join(e.base, f)), f);
  }
  const claude = fs.readFileSync(join(e.base, "claude-code/CLAUDE.md"), "utf8");
  assert.ok(claude.split("\n").includes(`@${e.base}/AGENTS.md`));
  assert.ok(!claude.includes("RUTA_BASE"));
  const otra = e.correr("--iniciar", e.base);
  assert.equal(otra.codigo, 2);
  assert.match(otra.error, /no está vacía/);
  assert.equal(e.correr("--iniciar", join(e.raiz, "x"), "--idioma", "fr").codigo, 2);
  const es = e.correr("--iniciar", join(e.raiz, "base-es"), "--idioma", "es");
  assert.equal(es.codigo, 0);
  assert.match(fs.readFileSync(join(e.raiz, "base-es", "AGENTS.md"), "utf8"), /Quién soy/);
  e.limpiar();
});

test("--comprobar (por defecto) lista los estados, no toca nada y sale 1", () => {
  const e = escenario();
  e.iniciar();
  fs.mkdirSync(join(e.base, "agents"));
  fs.writeFileSync(join(e.base, "agents", "revisor.md"), "revisor\n");
  fs.mkdirSync(join(e.homes.claude, "agents"));
  fs.mkdirSync(join(e.homes.claude, "skills"));
  fs.symlinkSync(join(e.base, "agents", "revisor.md"), join(e.homes.claude, "agents", "revisor.md"));
  fs.symlinkSync(join(e.raiz, "no-existe"), join(e.homes.claude, "skills", "ejemplo"));
  fs.writeFileSync(join(e.homes.claude, "CLAUDE.md"), "mi copia distinta\n");
  fs.writeFileSync(join(e.raiz, "otro.md"), "otro\n");
  fs.symlinkSync(join(e.raiz, "otro.md"), join(e.homes.codex, "AGENTS.md"));
  const r = e.correr();
  assert.equal(r.codigo, 1);
  assert.equal(estadoDe(r.salida, "/.claude/agents/revisor.md"), "OK");
  assert.equal(estadoDe(r.salida, "/.claude/skills/ejemplo"), "ROTO");
  assert.equal(estadoDe(r.salida, "/.claude/CLAUDE.md"), "COPIA-DIFIERE");
  assert.equal(estadoDe(r.salida, "/.codex/AGENTS.md"), "DESVIADO");
  assert.equal(estadoDe(r.salida, "/opencode/AGENTS.md"), "FALTA");
  assert.equal(estadoDe(r.salida, "importa"), "OK");
  assert.equal(fs.readFileSync(join(e.homes.claude, "CLAUDE.md"), "utf8"), "mi copia distinta\n");
  assert.ok(!fs.existsSync(join(e.homes.opencode, "AGENTS.md")));
  e.limpiar();
});

test("--aplicar enlaza lo que falta, arregla lo roto, cambia copias iguales y respeta lo ajeno", () => {
  const e = escenario();
  e.iniciar();
  fs.mkdirSync(join(e.homes.claude, "skills"));
  fs.symlinkSync(join(e.raiz, "no-existe"), join(e.homes.claude, "skills", "ejemplo"));
  fs.copyFileSync(join(e.base, "AGENTS.md"), join(e.homes.opencode, "AGENTS.md")); // copia idéntica
  fs.writeFileSync(join(e.homes.codex, "AGENTS.md"), "reglas viejas de codex\n"); // copia distinta
  const r = e.correr("--aplicar");
  assert.equal(r.codigo, 1, "queda la copia distinta de Codex");
  assert.match(r.salida, /OK +\S+\/\.claude\/CLAUDE\.md \(enlazado\)/);
  assert.match(r.salida, /OK +\S+\/\.claude\/skills\/ejemplo \(enlazado\)/);
  assert.match(r.salida, /OK +\S+\/opencode\/AGENTS\.md \(copia cambiada por enlace\)/);
  assert.equal(estadoDe(r.salida, "/.codex/AGENTS.md"), "COPIA-DIFIERE");
  assert.equal(fs.readFileSync(join(e.homes.codex, "AGENTS.md"), "utf8"), "reglas viejas de codex\n");
  assert.equal(fs.readlinkSync(join(e.homes.claude, "CLAUDE.md")), join(e.base, "claude-code", "CLAUDE.md"));
  // Quitada la copia ajena, la segunda pasada lo deja todo bien y la tercera no cambia nada.
  fs.rmSync(join(e.homes.codex, "AGENTS.md"));
  assert.equal(e.correr("--aplicar").codigo, 0);
  const tercera = e.correr("--aplicar");
  assert.equal(tercera.codigo, 0);
  assert.doesNotMatch(tercera.salida, /enlazado|cambiada/);
  // Un cambio en la base lo ven los tres arneses.
  fs.appendFileSync(join(e.base, "AGENTS.md"), "\n- regla nueva\n");
  for (const f of [join(e.homes.codex, "AGENTS.md"), join(e.homes.opencode, "AGENTS.md")]) {
    assert.match(fs.readFileSync(f, "utf8"), /regla nueva/);
  }
  for (const a of ["claude", "codex", "opencode"]) {
    assert.ok(fs.existsSync(join(e.homes[a], "skills", "ejemplo", "SKILL.md")), a);
  }
  e.limpiar();
});

test("un arnés sin carpeta se salta y --arneses elige cuáles", () => {
  const e = escenario({ arneses: ["claude"] });
  e.iniciar();
  const r = e.correr("--aplicar");
  assert.equal(r.codigo, 0, r.salida);
  assert.match(r.salida, /SALTADO +codex/);
  assert.match(r.salida, /SALTADO +opencode/);
  assert.ok(!fs.existsSync(join(e.hogar, ".codex")), "no crea la carpeta de un arnés que no tienes");
  const solo = e.correr("--comprobar", "--arneses", "claude");
  assert.doesNotMatch(solo.salida, /codex|opencode/);
  assert.equal(e.correr("--arneses", "cursor").codigo, 2);
  e.limpiar();
});

test("sin ningún arnés instalado no responde «0 de 0»: avisa y sale 1", () => {
  const e = escenario({ arneses: [] });
  e.iniciar();
  for (const modo of ["--comprobar", "--aplicar"]) {
    const r = e.correr(modo);
    assert.equal(r.codigo, 1, r.salida);
    assert.match(r.error, /no hay ningún arnés instalado/);
    assert.doesNotMatch(r.salida, /0 de 0/);
  }
  e.limpiar();
});

test("detecta y retira enlaces huérfanos a la base, pero no los ajenos", () => {
  const e = escenario();
  e.iniciar();
  assert.equal(e.correr("--aplicar").codigo, 0);
  // Se renombra la skill: los enlaces viejos apuntan a algo de la base que ya no existe.
  fs.renameSync(join(e.base, "skills", "ejemplo"), join(e.base, "skills", "release"));
  fs.symlinkSync(join(e.raiz, "fuera"), join(e.homes.claude, "skills", "ajena"));
  const c = e.correr();
  assert.equal(c.codigo, 1);
  assert.equal(estadoDe(c.salida, "/.claude/skills/ejemplo"), "HUERFANO");
  assert.equal(estadoDe(c.salida, "/.claude/skills/release"), "FALTA");
  const a = e.correr("--aplicar");
  assert.equal(a.codigo, 0, a.salida);
  assert.match(a.salida, /RETIRADO +\S+\/\.codex\/skills\/ejemplo/);
  assert.equal(fs.lstatSync(join(e.homes.claude, "skills", "ejemplo"), { throwIfNoEntry: false }), undefined);
  assert.ok(fs.existsSync(join(e.homes.claude, "skills", "release", "SKILL.md")));
  assert.ok(fs.lstatSync(join(e.homes.claude, "skills", "ajena")).isSymbolicLink(), "el enlace ajeno sigue");
  e.limpiar();
});

test("IMPORT-MAL si el CLAUDE.md de la base no importa el AGENTS.md de esa base", () => {
  const e = escenario({ arneses: ["claude"] });
  e.iniciar();
  const f = join(e.base, "claude-code", "CLAUDE.md");
  fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(`@${e.base}/AGENTS.md`, "@/ruta/vieja/AGENTS.md"));
  const r = e.correr("--aplicar");
  assert.equal(r.codigo, 1);
  assert.equal(estadoDe(r.salida, "no tiene la línea"), "IMPORT-MAL");
  e.limpiar();
});

test("sin base o sin AGENTS.md sale 2 sin tocar nada", () => {
  const e = escenario();
  const r = e.correr();
  assert.equal(r.codigo, 2);
  assert.match(r.error, /no existe la base/);
  fs.mkdirSync(e.base);
  assert.equal(e.correr().codigo, 2);
  assert.deepEqual(fs.readdirSync(e.homes.claude), []);
  e.limpiar();
});
