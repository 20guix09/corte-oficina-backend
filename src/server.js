import { createSystem } from "./app.js";
import { openPostgresStore } from "./postgres.js";
const portIndex = process.argv.indexOf("--port");
const port = Number(
  portIndex >= 0 ? process.argv[portIndex + 1] : process.env.PORT || 3000,
);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT inválida.");
const installationCompanyId = (process.env.INSTALLATION_COMPANY_ID || "").trim();
const installationName = (process.env.INSTALLATION_NAME || "Pontual").trim();
if (process.env.NODE_ENV === "production" &&
  (!process.env.DATABASE_URL || !process.env.APP_ORIGIN || !process.env.PROXY_TOKEN || !installationCompanyId || process.env.COOKIE_SECURE !== "true"))
  throw new Error("Produção exige DATABASE_URL, APP_ORIGIN, PROXY_TOKEN, INSTALLATION_COMPANY_ID e COOKIE_SECURE=true.");
const store = process.env.DATABASE_URL ? await openPostgresStore(process.env.DATABASE_URL) : undefined;
const system = createSystem({
  store,
  installationCompanyId,
  installationName,
  registrationToken: process.env.REGISTRATION_TOKEN || "",
  proxyToken: process.env.PROXY_TOKEN || "",
  trustProxy: process.env.TRUST_PROXY === "1" ? 1 : false,
  dbPath: process.env.DB_PATH || "./data/corte.sqlite",
  secureCookie: process.env.COOKIE_SECURE === "true",
  appOrigin: process.env.APP_ORIGIN || "",
  providers: {googleId:process.env.GOOGLE_CLIENT_ID, googleSecret:process.env.GOOGLE_CLIENT_SECRET,
    mailKey:process.env.RESEND_API_KEY, mailFrom:process.env.EMAIL_FROM},
});
if (installationCompanyId) {
  const company = await system.store.db.prepare("SELECT id FROM companies WHERE id=?").get(installationCompanyId);
  const people = await system.store.accounts.listUsers(installationCompanyId);
  if (!company || !people.some(person => person.role === "admin")) {
    await system.close();
    throw new Error("A instalação precisa de uma empresa existente e de um administrador cadastrado.");
  }
}
const server = system.app.listen(port, "0.0.0.0", () =>
  console.log(
    `Corte Oficina em http://localhost:${port} — ${store ? "PostgreSQL" : "SQLite"} persistente.`,
  ),
);
server.on("error", (error) => {
  console.error(error.message);
  system.close();
  process.exitCode = 1;
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () =>
    server.close(async () => {
      await system.close();
      process.exit(0);
    }),
  );
