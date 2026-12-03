import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { ensure } from "./errors.js";
import { postgresAccounts } from "./repositories/postgres-accounts.js";

const tables = "companies|users|sessions|records|recovery|google_accounts|onboarding";
export function postgresConfig(connectionString, env = process.env) {
  const url = new URL(connectionString);
  ensure(["postgres:", "postgresql:"].includes(url.protocol), "DATABASE_URL inválida.");
  // A configuração TLS fica explícita para parâmetros da URL não a substituírem.
  for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) url.searchParams.delete(key);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  ensure(env.PGSSL !== "false" || local, "TLS obrigatório para banco remoto.");
  return {
    connectionString: url.href,
    ssl: local && env.PGSSL !== "true" ? false : {
      rejectUnauthorized: true,
      ...(env.PGSSLROOTCERT ? { ca: readFileSync(env.PGSSLROOTCERT, "utf8") } : {}),
    },
    max: 5, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000,
    application_name: "corte-oficina",
  };
}

export async function openPostgresStore(connectionString, { pool: suppliedPool, env } = {}) {
  const pool = suppliedPool || new pg.Pool(postgresConfig(connectionString, env));
  const context = new AsyncLocalStorage();
  const tenants = new WeakMap();
  const raw = (sql, values = []) => (context.getStore() || pool).query(sql, values);
  async function transaction(action, companyId) {
    if (context.getStore()) return action();
    const client = await pool.connect();
    tenants.delete(client);
    try {
      await client.query("BEGIN");
      return await context.run(client, async () => {
        try {
          if (companyId) await raw("SELECT id FROM corte_oficina.companies WHERE id=$1 FOR UPDATE",[companyId]);
          const result = await action();
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      });
    } finally { tenants.delete(client); client.release(); }
  }
  function prepare(sql) {
    let n = 0;
    const query = sql.replace(/\?/g, () => "$" + (++n))
      .replace(new RegExp("\\b(FROM|JOIN|INTO|UPDATE)\\s+(" + tables + ")\\b", "gi"), "$1 corte_oficina.$2");
    return {
      get: async (...values) => (await raw(query, values)).rows[0],
      all: async (...values) => (await raw(query, values)).rows,
      run: async (...values) => ({ changes: (await raw(query, values)).rowCount }),
    };
  }
  const db = { prepare, close: () => pool.end() };
  async function scoped(company, action) {
    return transaction(async () => {
      const client = context.getStore();
      if (tenants.get(client) !== company) {
        await raw("SELECT set_config('corte.company_id', $1, true)", [company]);
        tenants.set(client, company);
      }
      return action();
    });
  }
  const decode = row => row && ({ ...row.data, id: row.id, versao: row.version, criadoEm: row.created_at, atualizadoEm: row.updated_at });
  const version = v => ensure(Number.isSafeInteger(v) && v > 0, "Informe a versão atual do registro.");
  const store = {
    kind: "postgres", db, accounts: postgresAccounts(db), transaction,
    get(company, kind, id) {
      return scoped(company, async () => {
        const record = decode((await raw("SELECT * FROM corte_oficina.records WHERE company_id=$1 AND kind=$2 AND id=$3", [company, kind, id])).rows[0]);
        ensure(record, "Registro não encontrado.", 404);
        return record;
      });
    },
    list(company, kind, projectId) {
      return scoped(company, async () => (await raw(
        "SELECT * FROM corte_oficina.records WHERE company_id=$1 AND kind=$2" + (projectId === undefined ? "" : " AND project_id=$3") + " ORDER BY created_at,id",
        projectId === undefined ? [company, kind] : [company, kind, projectId],
      )).rows.map(decode));
    },
    listGroups(company, kinds, projectId) {
      return scoped(company, async () => {
        const rows = (await raw(
          "SELECT * FROM corte_oficina.records WHERE company_id=$1 AND kind=ANY($2::text[])" +
          (projectId === undefined ? "" : " AND (kind=ANY($4::text[]) OR project_id=$3 OR (kind='project' AND id=$3))") +
          " ORDER BY created_at,id",
          projectId === undefined ? [company,kinds] : [company,kinds,projectId,["material","scrap","machine"]],
        )).rows;
        return Object.fromEntries(kinds.map(kind => [kind, rows.filter(row => row.kind === kind).map(decode)]));
      });
    },
    create(company, kind, data, projectId = null) {
      return scoped(company, async () => {
        const id = randomUUID(), now = new Date().toISOString();
        return decode((await raw("INSERT INTO corte_oficina.records(id,company_id,kind,project_id,data,version,created_at,updated_at) VALUES($1,$2,$3,$4,$5::jsonb,1,$6,$6) RETURNING *", [id, company, kind, projectId, JSON.stringify(data), now])).rows[0]);
      });
    },
    createMany(company, kind, data, projectId = null) {
      if (!data.length) return Promise.resolve([]);
      return scoped(company, async () => {
        const rows = data.map(value => ({ id:randomUUID(), data:value })), now = new Date().toISOString();
        const result = await raw("INSERT INTO corte_oficina.records(id,company_id,kind,project_id,data,version,created_at,updated_at) SELECT r.id,$1,$2,$3,r.data,1,$4,$4 FROM jsonb_to_recordset($5::jsonb) AS r(id text,data jsonb) RETURNING *", [company, kind, projectId, now, JSON.stringify(rows)]);
        const byId = new Map(result.rows.map(row => [row.id,decode(row)]));
        return rows.map(row => byId.get(row.id));
      });
    },
    removeProjectPieces(company, projectId) {
      return scoped(company, () => raw("DELETE FROM corte_oficina.records WHERE company_id=$1 AND kind='piece' AND project_id=$2",[company,projectId]));
    },
    update(company, kind, id, data, revision) {
      version(revision);
      return scoped(company, async () => {
        const result = await raw("UPDATE corte_oficina.records SET data=$1::jsonb,version=version+1,updated_at=$2 WHERE company_id=$3 AND kind=$4 AND id=$5 AND version=$6 RETURNING *", [JSON.stringify(data), new Date().toISOString(), company, kind, id, revision]);
        ensure(result.rowCount === 1, "O registro mudou. Recarregue antes de salvar.", 409);
        return decode(result.rows[0]);
      });
    },
    remove(company, kind, id, revision) {
      version(revision);
      return scoped(company, async () => {
        const result = await raw("DELETE FROM corte_oficina.records WHERE company_id=$1 AND kind=$2 AND id=$3 AND version=$4", [company, kind, id, revision]);
        ensure(result.rowCount === 1, "O registro mudou ou foi excluído. Recarregue.", 409);
      });
    },
    async touchProject(company, id) {
      const p = await store.get(company, "project", id);
      return store.update(company, "project", id, { ...p, status: "rascunho" }, p.versao);
    },
  };
  try { await raw("SELECT id FROM corte_oficina.records LIMIT 1"); }
  catch (error) { await pool.end(); throw error; }
  return store;
}
