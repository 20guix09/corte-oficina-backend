// Uma resposta de infraestrutura nunca deve aparecer como erro de JSON na tela.
export class ApiRequestError extends Error {
  constructor(message, status = 0, retryable = false) {
    super(message); this.status = status; this.retryable = retryable;
  }
}
const unavailable = "O servidor está iniciando ou temporariamente indisponível. Aguarde alguns instantes e tente novamente.";
export async function readJson(response) {
  if (response.status === 204) return {};
  const text = await response.text();
  let result;
  try { result = JSON.parse(text); } catch {
    throw new ApiRequestError(unavailable, response.status, true);
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new ApiRequestError("Não foi possível confirmar a resposta do servidor. Tente novamente.", response.status, true);
  if (!response.ok) throw new ApiRequestError(typeof result.erro === "string" ? result.erro : "Não foi possível concluir a operação.", response.status, result.retryable === true || [502,503,504].includes(response.status));
  return result;
}
export async function requestJson(url, method = "GET", body, {send = fetch, wait = ms => new Promise(resolve => setTimeout(resolve,ms))} = {}) {
  // Apenas consultas de disponibilidade podem repetir. Senhas e alterações são enviadas uma única vez.
  const attempts = method === "GET" && url === "/api/auth/options" ? 4 : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await send(url, {
        method, credentials:"same-origin", cache:"no-store",
        headers:{Accept:"application/json", ...(body !== undefined ? {"Content-Type":"application/json"} : {})},
        body:body !== undefined ? JSON.stringify(body) : undefined,
        signal:url.startsWith("/api/auth/") ? AbortSignal.timeout(20000) : undefined,
      });
      return await readJson(response);
    } catch (cause) {
      const error = cause instanceof ApiRequestError ? cause : new ApiRequestError("Não foi possível conectar ao servidor. Confira sua conexão e tente novamente.",0,true);
      if (!error.retryable || attempt === attempts - 1) throw error;
      await wait(2500);
    }
  }
}
