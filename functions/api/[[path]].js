export async function proxyApi(request, env, send = fetch) {
  let target;
  try {
    target = new URL(env.BACKEND_ORIGIN);
    if (target.protocol !== "https:" || target.username || target.password || target.pathname !== "/" || target.search || target.hash || !env.PROXY_TOKEN)
      throw new Error();
  } catch {
    return Response.json({ erro: "A conexão com o servidor ainda precisa ser configurada." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const incoming = new URL(request.url);
  target.pathname = incoming.pathname;
  target.search = incoming.search;
  const headers = new Headers(request.headers);
  for (const key of ["host", "forwarded", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-for", "x-corte-proxy-token"])
    headers.delete(key);
  headers.set("x-corte-proxy-token", env.PROXY_TOKEN);
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) headers.set("x-forwarded-for", ip);
  try {
    const upstream = await send(new Request(target, {
      method: request.method, headers, redirect: "manual",
      ...(!["GET", "HEAD"].includes(request.method) ? { body: request.body, duplex: "half" } : {}),
      signal: AbortSignal.timeout(60000),
    }));
    // O Render gratuito pode devolver uma página de inicialização em HTML.
    // Não repita POST: uma operação pode já ter sido recebida pelo servidor.
    if (upstream.headers.get("Content-Type")?.includes("text/html") && !(upstream.status >= 300 && upstream.status < 400)) {
      await upstream.body?.cancel();
      return Response.json({ erro: "O servidor está iniciando ou temporariamente indisponível. Aguarde alguns instantes e tente novamente.", retryable: true },
        {status:503,headers:{"Cache-Control":"no-store","Retry-After":"3"}});
    }
    const response = new Response(upstream.body, upstream);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch {
    return Response.json({ erro: "O servidor está iniciando ou indisponível. Tente novamente em alguns instantes.", retryable: true }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

export const onRequest = ({ request, env }) => proxyApi(request, env);
