// Tests de adaptador-hermes.sh con un HERMES_HOME falso en una carpeta temporal.

import { test } from "node:test";
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(AQUI, "..", "adaptador-hermes.sh");
const PLANTILLA = join(AQUI, "..", "plantilla", "en");

const escenario = () => {
  const raiz = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "multi-harness-hermes-")));
  const base = join(raiz, "base");
  const hermes = join(raiz, ".hermes");
  fs.cpSync(PLANTILLA, base, { recursive: true });
  fs.mkdirSync(join(hermes, "profiles", "coder"), { recursive: true });
  fs.mkdirSync(join(hermes, "profiles", "vacio"), { recursive: true });
  fs.writeFileSync(join(hermes, "SOUL.md"), "Eres el asistente general.\n");
  fs.writeFileSync(join(hermes, "profiles", "coder", "SOUL.md"), "Eres el programador.\n\n\n");
  const correr = (...args) => {
    const r = spawnSync("bash", [SCRIPT, ...args], {
      env: { PATH: process.env.PATH, HOME: raiz, BASE_AGENTES: base, HERMES_HOME: hermes },
      encoding: "utf8",
    });
    return { codigo: r.status, salida: r.stdout, error: r.stderr };
  };
  const leer = (p) => fs.readFileSync(join(hermes, p), "utf8");
  return { raiz, base, hermes, correr, leer, limpiar: () => fs.rmSync(raiz, { recursive: true, force: true }) };
};

test("en seco por defecto: cuenta los cambios y no escribe nada", () => {
  const e = escenario();
  const r = e.correr();
  assert.equal(r.codigo, 0, r.error);
  assert.match(r.salida, /\[plan\] SOUL cambiaría/);
  assert.match(r.salida, /En seco: 4 cambio\(s\) pendiente\(s\)/);
  assert.equal(e.leer("SOUL.md"), "Eres el asistente general.\n");
  assert.ok(!fs.existsSync(join(e.hermes, "skills")));
  e.limpiar();
});

test("--aplicar compone el SOUL.md, conserva el rol, copia las skills y es idempotente", () => {
  const e = escenario();
  const r = e.correr("--aplicar");
  assert.equal(r.codigo, 0, r.error);
  const soul = e.leer("profiles/coder/SOUL.md");
  assert.ok(soul.startsWith("Eres el programador.\n\n<!-- BASE-AGENTES:INICIO"));
  assert.ok(soul.includes(`\`${e.base}/AGENTS.md\``), "RUTA_BASE sustituida");
  assert.ok(!soul.includes("RUTA_BASE"));
  assert.ok(soul.trimEnd().endsWith("<!-- BASE-AGENTES:FIN -->"));
  assert.ok(fs.readdirSync(join(e.hermes, "profiles", "coder")).some((f) => f.startsWith("SOUL.md.bak-")));
  assert.ok(fs.existsSync(join(e.hermes, "skills", "base", "ejemplo", "SKILL.md")));
  assert.match(r.salida, /no existe .*vacio\/SOUL\.md — perfil saltado/);
  assert.ok(!fs.existsSync(join(e.hermes, "profiles", "vacio", "skills")));
  const otra = e.correr("--aplicar");
  assert.equal(otra.codigo, 0);
  assert.match(otra.salida, /Hecho: 0 cambio\(s\)/);
  assert.equal(e.leer("profiles/coder/SOUL.md"), soul);
  // Cambiar el bloque en la base cambia el bloque, no el rol.
  fs.appendFileSync(join(e.base, "hermes", "bloque-soul.md"), "- Regla nueva.\n");
  e.correr("--aplicar");
  const tras = e.leer("profiles/coder/SOUL.md");
  assert.ok(tras.startsWith("Eres el programador.\n"));
  assert.equal(tras.match(/BASE-AGENTES:INICIO/g).length, 1);
  assert.match(tras, /- Regla nueva\.\n\n<!-- BASE-AGENTES:FIN -->/);
  e.limpiar();
});

test("hermes/soul/<perfil>.md manda sobre el rol y <perfil>.extra.md solo entra en su perfil", () => {
  const e = escenario();
  fs.mkdirSync(join(e.base, "hermes", "soul"));
  fs.writeFileSync(join(e.base, "hermes", "soul", "coder.md"), "Rol escrito en la base.\n");
  fs.writeFileSync(join(e.base, "hermes", "coder.extra.md"), "- Solo para coder.\n");
  assert.equal(e.correr("--aplicar").codigo, 0);
  const coder = e.leer("profiles/coder/SOUL.md");
  assert.ok(coder.startsWith("Rol escrito en la base.\n"));
  assert.ok(!coder.includes("Eres el programador"));
  assert.match(coder, /Solo para coder/);
  assert.doesNotMatch(e.leer("SOUL.md"), /Solo para coder/);
  e.limpiar();
});

test("sin bloque-soul.md deja los SOUL.md intactos y sale con error", () => {
  const e = escenario();
  fs.rmSync(join(e.base, "hermes", "bloque-soul.md"));
  const r = e.correr("--aplicar");
  assert.equal(r.codigo, 1);
  assert.match(r.error, /se deja INTACTO/);
  assert.equal(e.leer("SOUL.md"), "Eres el asistente general.\n");
  e.limpiar();
});

test("una skill que sale de la base se retira del tap; lo que hay fuera del tap no se toca", () => {
  const e = escenario();
  fs.mkdirSync(join(e.hermes, "skills", "mias", "propia"), { recursive: true });
  fs.writeFileSync(join(e.hermes, "skills", "mias", "propia", "SKILL.md"), "mía\n");
  assert.equal(e.correr("--aplicar").codigo, 0);
  fs.renameSync(join(e.base, "skills", "ejemplo"), join(e.base, "skills", "release"));
  const r = e.correr("--aplicar");
  assert.match(r.salida, /skill retirada: base\/ejemplo/);
  assert.ok(!fs.existsSync(join(e.hermes, "skills", "base", "ejemplo")));
  assert.ok(fs.existsSync(join(e.hermes, "skills", "base", "release", "SKILL.md")));
  assert.ok(fs.existsSync(join(e.hermes, "skills", "mias", "propia", "SKILL.md")));
  e.limpiar();
});
