// Tests de codex-confiar-hooks.mjs. Trabajan sobre un hooks.json y un config.toml temporales.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashes, confiados } from "../codex-confiar-hooks.mjs";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "codex-confiar-hooks.mjs");
const G = "node $HOME/.agent-guards/guards/guard-consecuencia.mjs --arnes codex";
const hooksJson = {
  hooks: {
    PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: G, timeout: 10 }] }],
    SessionEnd: [{ hooks: [{ type: "command", command: "echo adios" }] }],
    Stop: [{ hooks: [{ type: "command", command: "bash ~/hooks/al-parar.sh", timeout: 30 }] }],
  },
};
const RUTA = "/srv/u/.codex/hooks.json";
const sha = (s) => "sha256:" + crypto.createHash("sha256").update(s).digest("hex");

const escenario = (hooks = hooksJson) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ccf-"));
  const rutaHooks = path.join(dir, "hooks.json");
  const cfg = path.join(dir, "config.toml");
  fs.writeFileSync(rutaHooks, JSON.stringify(hooks));
  const correr = (...a) =>
    spawnSync(process.execPath, [SCRIPT, "--hooks", rutaHooks, "--config", cfg, ...a], { encoding: "utf8" });
  return { dir, rutaHooks, cfg, correr, limpiar: () => fs.rmSync(dir, { recursive: true, force: true }) };
};

test("el hash es el sha256 del JSON compacto con claves ordenadas y timeouts normalizados", () => {
  const h = Object.fromEntries(hashes(hooksJson, RUTA).map((x) => [x.clave, x.hash]));
  // Lo que Codex 0.171 firma, escrito a mano: claves en orden, async:false explícito.
  assert.equal(h[`${RUTA}:pre_tool_use:0:0`],
    sha(`{"event_name":"pre_tool_use","hooks":[{"async":false,"command":${JSON.stringify(G)},"timeout":10,"type":"command"}],"matcher":"Bash"}`));
  // SessionEnd sin timeout → 1 s por defecto; sin matcher → la clave no aparece.
  assert.equal(h[`${RUTA}:session_end:0:0`],
    sha('{"event_name":"session_end","hooks":[{"async":false,"command":"echo adios","timeout":1,"type":"command"}]}'));
  // Valores fijados para detectar cualquier cambio accidental del algoritmo.
  assert.equal(h[`${RUTA}:stop:0:0`], "sha256:3fa13197c676dc37875d43dfd5fcbc2fcce51248b45f17450766ec0fe2eb9d13");
  assert.equal(Object.keys(h).length, 3);
});

test("SessionEnd tiene un tope de 3 s y el resto 600 s por defecto", () => {
  const [fin, otro] = hashes({ hooks: {
    SessionEnd: [{ hooks: [{ type: "command", command: "x", timeout: 99 }] }],
    PostToolUse: [{ hooks: [{ type: "command", command: "x" }] }],
  } }, RUTA);
  assert.equal(fin.hash, sha('{"event_name":"session_end","hooks":[{"async":false,"command":"x","timeout":3,"type":"command"}]}'));
  assert.equal(otro.hash, sha('{"event_name":"post_tool_use","hooks":[{"async":false,"command":"x","timeout":600,"type":"command"}]}'));
});

test("sin --aplicar informa y sale 1; con --aplicar añade los que faltan, conserva el resto y es idempotente", () => {
  const e = escenario();
  const ok = hashes({ hooks: { PreToolUse: hooksJson.hooks.PreToolUse } }, e.rutaHooks);
  fs.writeFileSync(e.cfg, 'model = "x"\n\n' + ok.map((o) => `[hooks.state."${o.clave}"]\ntrusted_hash = "${o.hash}"\n`).join("\n"));
  const seco = e.correr();
  assert.equal(seco.status, 1);
  assert.match(seco.stdout, /^ok +pre_tool_use:0:0/m);
  assert.match(seco.stdout, /^SIN CONFIANZA +session_end:0:0/m);
  assert.match(seco.stdout, /2 sin confianza/);
  assert.equal(e.correr("--aplicar").status, 0);
  const texto = fs.readFileSync(e.cfg, "utf8");
  const tras = confiados(texto);
  for (const h of hashes(hooksJson, e.rutaHooks)) assert.equal(tras.get(h.clave), h.hash);
  assert.match(texto, /^model = "x"/);
  assert.ok(fs.readdirSync(e.dir).some((f) => f.startsWith("config.toml.bak-confiar-")), "copia de seguridad");
  assert.equal(e.correr().status, 0);
  e.limpiar();
});

test("un hook cambiado en hooks.json caduca su confianza y --aplicar la renueva en su sitio", () => {
  const e = escenario();
  fs.writeFileSync(e.cfg, "");
  assert.equal(e.correr("--aplicar").status, 0);
  const cambiado = structuredClone(hooksJson);
  cambiado.hooks.Stop[0].hooks[0].timeout = 60;
  fs.writeFileSync(e.rutaHooks, JSON.stringify(cambiado));
  const seco = e.correr();
  assert.equal(seco.status, 1);
  assert.match(seco.stdout, /^CADUCADO +stop:0:0/m);
  assert.equal(e.correr("--aplicar").status, 0);
  const texto = fs.readFileSync(e.cfg, "utf8");
  assert.equal((texto.match(/:stop:0:0"\]/g) || []).length, 1, "sin entradas duplicadas");
  assert.equal(e.correr().status, 0);
  e.limpiar();
});

test("si ningún hash existente coincide no escribe nada, salvo con --forzar", () => {
  const e = escenario();
  const toml = `[hooks.state."${e.rutaHooks}:pre_tool_use:0:0"]\ntrusted_hash = "sha256:otro"\n`;
  fs.writeFileSync(e.cfg, toml);
  const r = e.correr("--aplicar");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /el algoritmo de Codex ha\s+cambiado/);
  assert.equal(fs.readFileSync(e.cfg, "utf8"), toml);
  // --forzar: «los he cambiado yo» → escribe los tres.
  const f = e.correr("--aplicar", "--forzar");
  assert.equal(f.status, 0, f.stderr);
  assert.match(f.stdout, /^CADUCADO +pre_tool_use:0:0/m);
  const tras = confiados(fs.readFileSync(e.cfg, "utf8"));
  for (const h of hashes(hooksJson, e.rutaHooks)) assert.equal(tras.get(h.clave), h.hash);
  e.limpiar();
});

test("sin config.toml lo crea; sin hooks.json sale 2", () => {
  const e = escenario();
  const r = e.correr("--aplicar");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /sin hashes previos/);
  assert.equal(confiados(fs.readFileSync(e.cfg, "utf8")).size, 3);
  fs.rmSync(e.rutaHooks);
  const sin = e.correr();
  assert.equal(sin.status, 2);
  assert.match(sin.stderr, /no existe .*hooks\.json: no hay hooks que confiar/);
  e.limpiar();
});
