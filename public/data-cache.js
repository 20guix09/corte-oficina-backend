// Somente na memória da sessão. Nenhum dado da oficina vai para armazenamento local.
export function createDataCache(load, {maxAge = 30000, now = Date.now} = {}) {
  let value, expires = 0, pending, generation = 0;
  return {
    peek: () => value,
    fresh: () => value !== undefined && now() < expires,
    clear() { value = undefined; expires = 0; pending = undefined; generation++; },
    read({force = false} = {}) {
      if (pending) return pending;
      if (!force && this.fresh()) return Promise.resolve(value);
      const current = generation;
      const task = Promise.resolve().then(load).then(result => {
        if (generation === current) { value = result; expires = now() + maxAge; }
        return result;
      }).finally(() => { if (pending === task) pending = undefined; });
      pending = task;
      return task;
    },
  };
}
