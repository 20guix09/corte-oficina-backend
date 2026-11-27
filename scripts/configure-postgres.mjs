// Executado uma vez com credencial administrativa local. Não faz parte do servidor.
import pg from "pg";
import { randomBytes, pbkdf2Sync, createHmac, createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { postgresConfig } from "../src/postgres.js";

const companyId = (process.env.INSTALLATION_COMPANY_ID || "").trim();
if (!process.env.MIGRATION_DATABASE_URL || !process.env.APP_ORIGIN || !companyId)
  throw new Error("Configure MIGRATION_DATABASE_URL, APP_ORIGIN e INSTALLATION_COMPANY_ID em um arquivo privado.");
const client = new pg.Client(postgresConfig(process.env.MIGRATION_DATABASE_URL));
const password = randomBytes(40).toString("base64url"), salt = randomBytes(16);
const salted = pbkdf2Sync(password,salt,4096,32,"sha256");
const hmac = text => createHmac("sha256",salted).update(text).digest();
const verifier = "SCRAM-SHA-256$4096:"+salt.toString("base64")+"$"+createHash("sha256").update(hmac("Client Key")).digest("base64")+":"+hmac("Server Key").toString("base64");
const url = new URL(process.env.MIGRATION_DATABASE_URL);
url.username = url.username.startsWith("postgres.") ? "corte_backend."+url.username.slice("postgres.".length) : "corte_backend";
url.password = password;
const file = process.argv[2] || ".env.production.local";
const content = ["DATABASE_URL="+url.href,"APP_ORIGIN="+new URL(process.env.APP_ORIGIN).origin,"COOKIE_SECURE=true","TRUST_PROXY=1","PROXY_TOKEN="+randomBytes(32).toString("hex"),"INSTALLATION_COMPANY_ID="+companyId,"INSTALLATION_NAME=Pontual",...(process.env.PGSSLROOTCERT?["PGSSLROOTCERT="+process.env.PGSSLROOTCERT]:[])].join("\n")+"\n";
// Não substitui configuração existente nem imprime segredos no terminal.
await writeFile(file,content,{mode:0o600,flag:"wx"});
try {
  await client.connect();
  const installed = await client.query("SELECT u.id FROM corte_oficina.users u WHERE u.company_id=$1 AND u.role='admin' LIMIT 1",[companyId]);
  if (!installed.rowCount) throw new Error("Cadastre a empresa e sua administração antes de configurar a credencial de execução.");
  await client.query("ALTER ROLE corte_backend LOGIN PASSWORD '"+verifier+"'");
  const runtime = new pg.Client(postgresConfig(url.href));
  try {await runtime.connect();await runtime.query("SELECT id FROM corte_oficina.records LIMIT 1");}
  finally {await runtime.end();}
  console.log("Conexão do servidor validada. Configuração privada salva em "+file);
} finally {await client.end();}
