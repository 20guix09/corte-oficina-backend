import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { postgresConfig } from "../src/postgres.js";

const tables = ["companies", "users", "onboarding", "google_accounts", "records"];
export async function migrateSqlite(source, client) {
  const db = new DatabaseSync(source, {readOnly:true});
  try {
    const rows = Object.fromEntries(tables.map(table=>[table,db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").get(table) ? db.prepare(`SELECT * FROM ${table}`).all() : []]));
    for (const table of ["companies", "users", "records"]) if (!db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name=?").get(table)) throw new Error("O arquivo não contém um banco Corte Oficina compatível.");
    const integrity = db.prepare("PRAGMA integrity_check").get();
    if (integrity.integrity_check !== "ok") throw new Error("O SQLite não passou na verificação de integridade.");
    await client.query("BEGIN");
    try {
      await client.query("LOCK TABLE corte_oficina.companies, corte_oficina.records IN SHARE ROW EXCLUSIVE MODE");
      if (Number((await client.query("SELECT count(*) AS n FROM corte_oficina.companies")).rows[0].n))
        throw new Error("O destino já possui empresas. Migração cancelada para preservar os dados.");
      for (const table of tables) {
        const ordered = table === "records" ? [...rows[table]].sort((a,b)=>Number(Boolean(a.project_id))-Number(Boolean(b.project_id))) : rows[table];
        for (const row of ordered) {
          const keys = Object.keys(row);
          if (table === "records") await client.query("SELECT set_config('corte.company_id',$1,true)",[row.company_id]);
          await client.query(`INSERT INTO corte_oficina.${table} (${keys.map(key=>'"'+key.replaceAll('"','""')+'"').join(",")}) VALUES (${keys.map((key,i)=>"$"+(i+1)+(table==="records"&&key==="data"?"::jsonb":"")).join(",")})`,keys.map(key=>row[key]));
        }
      }
      await client.query("COMMIT");
      return Object.fromEntries(tables.map(table=>[table,rows[table].length]));
    } catch(error) {await client.query("ROLLBACK");throw error;}
  } finally {db.close();}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!process.argv[2] || !process.argv.includes("--confirm-empty-target") || !process.env.DATABASE_URL)
    throw new Error("Informe o SQLite, --confirm-empty-target e DATABASE_URL. Pare o servidor e faça uma cópia privada do banco antes de executar.");
  const client = new pg.Client(postgresConfig(process.env.DATABASE_URL));
  try {await client.connect();console.log(JSON.stringify(await migrateSqlite(resolve(process.argv[2]),client),null,2));}
  finally {await client.end();}
}
