import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { readFile, writeFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { postgresConfig } from "../src/postgres.js";

const derive = promisify(scrypt), magic = Buffer.from("PONTUAL-BACKUP-1\n"), maxBytes = 100 * 1024 * 1024;
const columns = {
  companies: ["id", "name"],
  users: ["id", "company_id", "name", "email", "password", "role"],
  onboarding: ["company_id", "phone", "notice_version", "accepted_at"],
  google_accounts: ["subject", "user_id"],
  records: ["id", "company_id", "kind", "project_id", "data", "version", "created_at", "updated_at"],
};
const tables = Object.keys(columns);
function requirePassword(password) {
  if (typeof password !== "string" || password.trim().length < 12 || password.length > 1024)
    throw new Error("Use BACKUP_PASSPHRASE com 12 a 1024 caracteres; guarde essa senha separadamente do backup.");
}
export async function encryptBackup(snapshot, password) {
  requirePassword(password);
  validateSnapshot(snapshot);
  const plain = Buffer.from(JSON.stringify(snapshot));
  if (plain.length > maxBytes) throw new Error("Backup excede 100 MB. Use o backup nativo do PostgreSQL.");
  const salt = randomBytes(16), iv = randomBytes(12), key = await derive(password, salt, 32);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(magic);
    return Buffer.concat([magic, salt, iv, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  } finally { key.fill(0); plain.fill(0); }
}
export async function decryptBackup(bytes, password) {
  requirePassword(password);
  if (bytes.length < magic.length + 44 || bytes.length > maxBytes + 128 || !bytes.subarray(0, magic.length).equals(magic))
    throw new Error("Formato de backup inválido.");
  const start = magic.length, salt = bytes.subarray(start, start + 16), iv = bytes.subarray(start + 16, start + 28);
  const key = await derive(password, salt, 32);
  let plain;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(magic); decipher.setAuthTag(bytes.subarray(-16));
    plain = Buffer.concat([decipher.update(bytes.subarray(start + 28, -16)), decipher.final()]);
    const snapshot = JSON.parse(plain.toString("utf8"));
    validateSnapshot(snapshot);
    return snapshot;
  } catch { throw new Error("Não foi possível abrir o backup: senha incorreta, arquivo danificado ou formato incompatível."); }
  finally { key.fill(0); plain?.fill(0); }
}
function validateSnapshot(snapshot) {
  if (snapshot?.format !== "pontual-postgres-backup-v1" || !snapshot.tables ||
      tables.some(table => !Array.isArray(snapshot.tables[table]) || snapshot.tables[table].some(row =>
        !row || typeof row !== "object" || columns[table].some(column => !Object.hasOwn(row, column)))))
    throw new Error("Backup incompatível com o esquema atual.");
  const companies = new Set(snapshot.tables.companies.map(row => row.id));
  const projects = new Map(snapshot.tables.records.filter(row => row.kind === "project").map(row => [row.id, row.company_id]));
  if (snapshot.tables.records.some(row => !companies.has(row.company_id) ||
      (row.project_id !== null && projects.get(row.project_id) !== row.company_id)))
    throw new Error("Backup contém registros fora da empresa ou do projeto.");
}
export function backupCounts(snapshot) {
  return Object.fromEntries(tables.map(table => [table, snapshot.tables[table].length]));
}
export async function readSnapshot(client) {
  await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const data = {};
    for (const table of tables.filter(name => name !== "records"))
      data[table] = (await client.query(`SELECT ${columns[table].join(",")} FROM corte_oficina.${table}`)).rows;
    data.records = [];
    for (const company of data.companies) {
      await client.query("SELECT set_config('corte.company_id',$1,true)", [company.id]);
      data.records.push(...(await client.query("SELECT * FROM corte_oficina.records WHERE company_id=$1 ORDER BY created_at,id", [company.id])).rows);
    }
    const snapshot = { format: "pontual-postgres-backup-v1", createdAt: new Date().toISOString(), tables: data };
    validateSnapshot(snapshot);
    await client.query("COMMIT");
    return snapshot;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}
export async function restoreSnapshot(client, snapshot, { confirmEmptyTarget = false } = {}) {
  if (!confirmEmptyTarget) throw new Error("A restauração exige --confirm-empty-target e um banco separado, vazio e com as migrações aplicadas.");
  validateSnapshot(snapshot);
  await client.query("BEGIN");
  try {
    await client.query(`LOCK TABLE ${[...tables, "sessions", "recovery"].map(name => "corte_oficina." + name).join(",")} IN SHARE ROW EXCLUSIVE MODE`);
    // As demais tabelas têm FK para companies/users. Não substituir uma instalação existente.
    if ((await client.query("SELECT id FROM corte_oficina.companies LIMIT 1")).rows.length)
      throw new Error("Destino já contém dados. Nenhum registro foi substituído.");
    for (const table of tables) {
      const rows = table === "records" ? [...snapshot.tables[table]].sort((a, b) => Number(Boolean(a.project_id)) - Number(Boolean(b.project_id))) : snapshot.tables[table];
      for (const row of rows) {
        if (table === "records") await client.query("SELECT set_config('corte.company_id',$1,true)", [row.company_id]);
        const keys = columns[table];
        await client.query(`INSERT INTO corte_oficina.${table} (${keys.join(",")}) VALUES (${keys.map((key, i) => "$" + (i + 1) + (key === "data" ? "::jsonb" : "")).join(",")})`,
          keys.map(key => key === "data" ? JSON.stringify(row[key]) : row[key]));
      }
    }
    await client.query("COMMIT");
    return backupCounts(snapshot);
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, file] = process.argv.slice(2);
  let client;
  try {
    if (!["create", "verify", "restore"].includes(command) || !file)
      throw new Error("Uso: npm run backup -- create|verify|restore caminho.pontual-backup [--confirm-empty-target]");
    requirePassword(process.env.BACKUP_PASSPHRASE);
    if (command !== "verify") {
      if (!process.env.DATABASE_URL) throw new Error("Configure DATABASE_URL em um ambiente privado.");
      if (command === "restore" && !process.argv.includes("--confirm-empty-target"))
        throw new Error("Restauração exige --confirm-empty-target. Use um banco separado e vazio.");
      client = new pg.Client(postgresConfig(process.env.DATABASE_URL));
      await client.connect();
    }
    let snapshot;
    if (command === "create") {
      snapshot = await readSnapshot(client);
      await writeFile(resolve(file), await encryptBackup(snapshot, process.env.BACKUP_PASSPHRASE), { flag: "wx", mode: 0o600 });
    } else {
      if ((await stat(file)).size > maxBytes + 128) throw new Error("Backup excede 100 MB.");
      snapshot = await decryptBackup(await readFile(file), process.env.BACKUP_PASSPHRASE);
      if (command === "restore") await restoreSnapshot(client, snapshot, { confirmEmptyTarget: true });
    }
    console.log(JSON.stringify({ operation: command, counts: backupCounts(snapshot), sessionsRestored: false }, null, 2));
  } catch (error) {
    // Nunca imprimir a URL, a senha, consultas com valores ou o conteúdo do arquivo.
    console.error(error.code ? `Operação não concluída (${error.code}). Confira conexão, permissões e destino.` : error.message);
    process.exitCode = 1;
  } finally { if (client) await client.end(); }
}
