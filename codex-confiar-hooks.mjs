#!/usr/bin/env node
// codex-confiar-hooks.mjs — calcula el `trusted_hash` de cada hook de un hooks.json de Codex y,
// con --aplicar, escribe en config.toml los que falten o hayan caducado.
//
// Por qué existe: Codex no ejecuta un hook que no esté marcado como confiable, y no avisa. La
// confianza se da a mano en `/hooks` de la TUI, y cualquier cambio en hooks.json la caduca en
// silencio: tus guardias dejan de correr y nadie se entera. El hash es reproducible; es el de
// codex-rs/hooks/src/engine/discovery.rs `hook_hash` (Codex 0.171) →
//   sha256 de JSON compacto con claves ordenadas de
//   {event_name: "pre_tool_use", matcher?, hooks: [{type:"command", command, timeout, async:false, …}]}
// Clave en config.toml: [hooks.state."<ruta de hooks.json tal cual>:<event_name>:<grupo>:<hook>"].
// Se valida contra los hashes que la TUI ya escribió: si ninguno de los existentes coincide, puede
// que el algoritmo haya cambiado y el script NO escribe nada (sale 2). Si sabes que lo que pasa es
// que has cambiado TODOS tus hooks confiados (con uno solo es lo normal), repite con --forzar.
//
// Uso: node codex-confiar-hooks.mjs [--hooks RUTA] [--config RUTA] [--aplicar [--forzar]]
//   Por defecto $CODEX_HOME/hooks.json y $CODEX_HOME/config.toml (CODEX_HOME = ~/.codex).
//   Sin --aplicar solo informa. Con --aplicar guarda antes config.toml.bak-confiar-<fecha>.
// Exit: 0 todo confiado (o escrito), 1 faltan (sin --aplicar), 2 error.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const arg = (n, def) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : def;
};
const CODEX = process.env.CODEX_HOME || path.join(os.homedir(), ".codex");
const HOOKS = path.resolve(arg("--hooks", path.join(CODEX, "hooks.json")));
const CONFIG = path.resolve(arg("--config", path.join(CODEX, "config.toml")));
const APLICAR = process.argv.includes("--aplicar");
const FORZAR = process.argv.includes("--forzar");

const ordenar = (v) =>
  Array.isArray(v) ? v.map(ordenar)
    : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenar(v[k])]))
      : v;
const sha = (o) => "sha256:" + crypto.createHash("sha256").update(JSON.stringify(ordenar(o))).digest("hex");
const snake = (e) => e.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();

// Timeout normalizado (discovery.rs normalize_command_hook): SessionEnd/Interrupt 1 s por defecto
// y tope 3 s; el resto, 600 s por defecto.
function timeoutDe(evento, t) {
  if (evento === "SessionEnd" || evento === "Interrupt") return Math.min(t ?? 1, 3);
  return t ?? 600;
}

export function hashes(hooksJson, rutaHooks) {
  const out = [];
  for (const [evento, grupos] of Object.entries(hooksJson.hooks || {})) {
    grupos.forEach((g, gi) => {
      (g.hooks || []).forEach((h, hi) => {
        if (h.type !== "command") return;
        const handler = { type: "command", command: h.command, timeout: timeoutDe(evento, h.timeout), async: !!h.async };
        if (h.commandWindows ?? h.command_windows) handler.commandWindows = h.commandWindows ?? h.command_windows;
        if (h.statusMessage) handler.statusMessage = h.statusMessage;
        if (h.additionalContextLimit != null) handler.additionalContextLimit = h.additionalContextLimit;
        const ident = { event_name: snake(evento), hooks: [handler] };
        if (g.matcher != null) ident.matcher = g.matcher;
        out.push({ clave: `${rutaHooks}:${snake(evento)}:${gi}:${hi}`, hash: sha(ident), command: h.command });
      });
    });
  }
  return out;
}

export function confiados(toml) {
  const m = new Map();
  const re = /^\[hooks\.state\."([^"]+)"\]\s*\n(?:[^\[\n].*\n)*?trusted_hash\s*=\s*"([^"]+)"/gm;
  for (const x of toml.matchAll(re)) m.set(x[1], x[2]);
  return m;
}

function main() {
  if (!fs.existsSync(HOOKS)) {
    console.error(`codex-confiar-hooks: no existe ${HOOKS}: no hay hooks que confiar (pasa otra ruta con --hooks).`);
    process.exit(2);
  }
  const hooksJson = JSON.parse(fs.readFileSync(HOOKS, "utf8"));
  // Sin config.toml todavía: se parte de vacío y --aplicar lo crea.
  const habiaConfig = fs.existsSync(CONFIG);
  let toml = habiaConfig ? fs.readFileSync(CONFIG, "utf8") : "";
  const ya = confiados(toml);
  const calc = hashes(hooksJson, HOOKS);
  // Validación del algoritmo: los existentes que siguen en hooks.json con el mismo comando deben
  // coincidir. Un desajuste solo es legítimo si el hook cambió; lo distinguimos por mayoría: si
  // ninguno coincide, el algoritmo cambió.
  const comparables = calc.filter((c) => ya.has(c.clave));
  const coinciden = comparables.filter((c) => ya.get(c.clave) === c.hash);
  if (comparables.length && !coinciden.length && !FORZAR) {
    console.error(`codex-confiar-hooks: ninguno de los ${comparables.length} hashes existentes coincide. ` +
      "O has cambiado todos tus hooks confiados (con uno solo es lo normal) o el algoritmo de Codex ha " +
      "cambiado. No escribo nada. Si los has cambiado tú, repite con --forzar y comprueba en /hooks de " +
      "Codex que salen como confiables; si no, da la confianza a mano en /hooks.");
    process.exit(2);
  }
  if (!comparables.length && calc.length) {
    console.log("(sin hashes previos en config.toml con que validar el algoritmo; probado con Codex 0.171)");
  }
  const pendientes = calc.filter((c) => ya.get(c.clave) !== c.hash);
  for (const c of calc) {
    const est = !ya.has(c.clave) ? "SIN CONFIANZA" : ya.get(c.clave) === c.hash ? "ok" : "CADUCADO";
    console.log(`${est.padEnd(13)} ${c.clave.split(":").slice(-3).join(":").padEnd(20)} ${c.command}`);
  }
  if (!pendientes.length) return process.exit(0);
  if (!APLICAR) {
    console.log(`\n${pendientes.length} sin confianza. Repite con --aplicar para escribirlos en ${CONFIG}.`);
    return process.exit(1);
  }
  if (habiaConfig) fs.copyFileSync(CONFIG, `${CONFIG}.bak-confiar-${new Date().toISOString().replace(/[:.]/g, "")}`);
  for (const p of pendientes) {
    const cab = `[hooks.state."${p.clave}"]`;
    const i = toml.indexOf(cab);
    if (i >= 0) {
      const fin = toml.indexOf("\n[", i + cab.length);
      const bloque = toml.slice(i, fin < 0 ? toml.length : fin);
      const nuevo = bloque.replace(/trusted_hash\s*=\s*"[^"]*"/, `trusted_hash = "${p.hash}"`);
      toml = toml.slice(0, i) + nuevo + toml.slice(i + bloque.length);
    } else {
      toml = toml.replace(/\n*$/, "\n") + `\n${cab}\ntrusted_hash = "${p.hash}"\n`;
    }
  }
  fs.writeFileSync(CONFIG, toml);
  const tras = confiados(fs.readFileSync(CONFIG, "utf8"));
  const mal = calc.filter((c) => tras.get(c.clave) !== c.hash);
  if (mal.length) {
    console.error(`codex-confiar-hooks: tras escribir siguen sin confianza: ${mal.map((m) => m.clave).join(", ")}`);
    process.exit(2);
  }
  console.log(`\nEscritos ${pendientes.length} trusted_hash en ${CONFIG}.`);
}

import { fileURLToPath } from "node:url";
let esPrincipal = false;
try {
  esPrincipal = fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
} catch {}
if (esPrincipal) {
  try {
    main();
  } catch (e) {
    console.error(`codex-confiar-hooks: ${e.message}`);
    process.exit(2);
  }
}
