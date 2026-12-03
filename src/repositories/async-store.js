import { AsyncLocalStorage } from "node:async_hooks";

// A API usa operações assíncronas. O adaptador mantém transações SQLite
// isoladas entre requisições, inclusive quando o callback contém await.
export function asyncSqliteStore(raw) {
  const context = new AsyncLocalStorage();
  let tail = Promise.resolve();
  function run(action) {
    if (context.getStore()) return Promise.resolve().then(action);
    const pending = tail.then(() => context.run(true, action));
    tail = pending.catch(() => {});
    return pending;
  }
  const db = {
    prepare: sql => Object.fromEntries(["get", "all", "run"].map(method =>
      [method, (...values) => run(() => raw.db.prepare(sql)[method](...values))])),
    exec: sql => run(() => raw.db.exec(sql)),
    close: () => run(() => raw.db.close()),
  };
  return {
    kind: "sqlite", db,
    accounts: Object.fromEntries(Object.entries(raw.accounts).map(([name, fn]) =>
      [name, (...args) => run(() => fn(...args))])),
    ...Object.fromEntries(["get", "list", "create", "update", "remove", "touchProject"].map(name =>
      [name, (...args) => run(() => raw[name](...args))])),
    listGroups(company, kinds, projectId) {
      return run(() => Object.fromEntries(kinds.map(kind => [kind,
        projectId === undefined || ["material","scrap","machine"].includes(kind)
          ? raw.list(company,kind)
          : kind === "project" ? raw.list(company,kind).filter(row => row.id === projectId)
          : raw.list(company,kind,projectId),
      ])));
    },
    createMany(company, kind, rows, projectId = null) {
      return this.transaction(() => rows.map(row => raw.create(company,kind,row,projectId)));
    },
    removeProjectPieces(company, projectId) {
      return this.transaction(() => {
        for (const row of raw.list(company,"piece",projectId)) raw.remove(company,"piece",row.id,row.versao);
      });
    },
    transaction(action) {
      if (context.getStore()) return action();
      return run(async () => {
        raw.db.exec("BEGIN IMMEDIATE");
        try {
          const value = await action();
          raw.db.exec("COMMIT");
          return value;
        } catch (error) {
          raw.db.exec("ROLLBACK");
          throw error;
        }
      });
    },
  };
}
