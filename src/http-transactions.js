// Só responde ao navegador depois que a transação de gravação foi confirmada.
export function transactionalRoutes(app, store) {
  const routes = Object.create(app);
  for (const method of ["get", "post", "put", "delete", "patch"]) {
    routes[method] = (path, ...handlers) => {
      const handler = handlers.pop();
      const write = method !== "get" && !path.endsWith("/otimizar");
      const wrapped = !write ? handler : async (req, res, next) => {
        const send = res.send, end = res.end, headers = res.getHeaders();
        let pending;
        res.send = function (...args) {pending = {method:send,args};return this;};
        res.end = function (...args) {pending = {method:end,args};return this;};
        try {
          await store.transaction(() => handler(req,res,next),req.user?.company_id);
          res.send = send;res.end = end;
          if (pending) pending.method.apply(res,pending.args);
        } catch(error) {
          res.send = send;res.end = end;
          for (const key of res.getHeaderNames()) if (!(key in headers)) res.removeHeader(key);
          for (const [key,value] of Object.entries(headers)) res.setHeader(key,value);
          throw error;
        }
      };
      return app[method](path,...handlers,wrapped);
    };
  }
  routes.use = app.use.bind(app);
  return routes;
}
