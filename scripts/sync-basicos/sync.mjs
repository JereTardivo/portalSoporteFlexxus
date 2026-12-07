// Sincroniza el listado de clientes de Soporte Básico desde Firebird (SAR)
// hacia el portal. Solo lee de Firebird (transacción read-only).
//
// Uso:
//   node sync.mjs set-password   Guarda la clave de Firebird cifrada (DPAPI)
//   node sync.mjs new-token      Genera el token del portal, lo guarda cifrado
//                                y lo copia al portapapeles para cargarlo en
//                                Vercel como BASICOS_SYNC_TOKEN
//   node sync.mjs --dry-run      Muestra qué cambiaría, sin aplicar nada
//   node sync.mjs                Sincroniza (reemplaza el listado del portal)
//   node sync.mjs --force        Sincroniza aunque elimine más del 50%
//
// Los secretos se cifran con DPAPI: solo el mismo usuario de Windows, en esta
// misma PC, puede descifrarlos.

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import Firebird from "node-firebird";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(DIR, "config.json");
const SECRETS_PATH = path.join(DIR, "secrets.json");
const QUERY_PATH = path.join(DIR, "query.sql");
const LOG_PATH = path.join(DIR, "sync.log");

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  fs.appendFileSync(LOG_PATH, line + os.EOL);
}

function powershell(script, input) {
  return execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    input,
    encoding: "utf8",
  }).trim();
}

function dpapiEncrypt(plain) {
  return powershell(
    "$t = [Console]::In.ReadToEnd(); ConvertTo-SecureString $t -AsPlainText -Force | ConvertFrom-SecureString",
    plain
  );
}

function dpapiDecrypt(blob) {
  return powershell(
    "$s = ConvertTo-SecureString ([Console]::In.ReadToEnd().Trim()); " +
      "[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))",
    blob
  );
}

function readSecrets() {
  return fs.existsSync(SECRETS_PATH) ? JSON.parse(fs.readFileSync(SECRETS_PATH, "utf8")) : {};
}

function writeSecrets(secrets) {
  fs.writeFileSync(SECRETS_PATH, JSON.stringify(secrets, null, 2));
}

function setPassword() {
  const tmp = path.join(os.tmpdir(), `sync-basicos-${crypto.randomUUID()}.txt`);
  try {
    execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `Read-Host 'Clave de Firebird' -AsSecureString | ConvertFrom-SecureString | Set-Content -NoNewline -Path '${tmp}'`,
      ],
      { stdio: "inherit" }
    );
    writeSecrets({ ...readSecrets(), firebirdPassword: fs.readFileSync(tmp, "utf8").trim() });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  console.log("Clave de Firebird guardada cifrada en secrets.json");
}

function newToken() {
  const token = crypto.randomBytes(32).toString("hex");
  writeSecrets({ ...readSecrets(), syncToken: dpapiEncrypt(token) });
  execFileSync("clip.exe", { input: token });
  console.log("Token generado, guardado cifrado y copiado al portapapeles.");
  console.log("Cargalo en Vercel → Settings → Environment Variables como BASICOS_SYNC_TOKEN y redeployá.");
}

function queryFirebird(options, sql) {
  return new Promise((resolve, reject) => {
    Firebird.attach(options, (err, db) => {
      if (err) return reject(err);
      db.transaction(Firebird.ISOLATION_READ_COMMITTED_READ_ONLY, (err, tx) => {
        if (err) return db.detach(() => reject(err));
        tx.query(sql, [], (err, rows) => {
          tx.commit(() => db.detach(() => (err ? reject(err) : resolve(rows))));
        });
      });
    });
  });
}

async function sync({ dryRun, force }) {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const secrets = readSecrets();
  if (!secrets.firebirdPassword) throw new Error("Falta la clave de Firebird: corré `node sync.mjs set-password`");
  if (!secrets.syncToken) throw new Error("Falta el token del portal: corré `node sync.mjs new-token`");

  const rows = await queryFirebird(
    { ...config.firebird, password: dpapiDecrypt(secrets.firebirdPassword) },
    fs.readFileSync(QUERY_PATH, "utf8")
  );

  const clientes = rows
    .map((r) => ({ empresa: String(r.RAZONSOCIAL ?? "").trim(), equipo: String(r.NOMBRE ?? "").trim() }))
    .filter((c) => c.empresa && c.equipo);
  log(`Firebird devolvió ${rows.length} filas, ${clientes.length} válidas`);
  if (clientes.length === 0) throw new Error("El SQL no devolvió clientes; no se envía nada al portal");

  const res = await fetch(`${config.portalUrl.replace(/\/$/, "")}/api/basicos/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${dpapiDecrypt(secrets.syncToken)}` },
    body: JSON.stringify({ clientes, dryRun, force }),
  });
  const data = await res.json().catch(() => ({}));

  const lista = (items) => items.map((i) => `    - ${i.empresa} (${i.equipo}${i.llamadas !== undefined ? `, ${i.llamadas} llamadas` : ""})`).join(os.EOL);
  if (data.detalleAgregadas?.length) log(`Nuevas:${os.EOL}${lista(data.detalleAgregadas)}`);
  if (data.detalleEliminadas?.length) log(`${dryRun ? "Se eliminarían" : "Eliminadas"}:${os.EOL}${lista(data.detalleEliminadas)}`);

  if (!res.ok) throw new Error(`Portal respondió ${res.status}: ${data.error ?? "error desconocido"}`);
  log(
    `${dryRun ? "[DRY RUN] " : ""}OK: ${data.total} clientes · ${data.agregadas} nuevas · ` +
      `${data.actualizadas} cambiaron de equipo · ${data.eliminadas} eliminadas`
  );
}

const args = process.argv.slice(2);
try {
  if (args[0] === "set-password") setPassword();
  else if (args[0] === "new-token") newToken();
  else await sync({ dryRun: args.includes("--dry-run"), force: args.includes("--force") });
} catch (e) {
  log(`ERROR: ${e.message}`);
  process.exit(1);
}
