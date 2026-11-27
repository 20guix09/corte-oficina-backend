import test from "node:test";
import assert from "node:assert/strict";
import { createSystem } from "../src/app.js";
import { hashPassword, tokenHash } from "../src/auth.js";
import { spawnSync } from "node:child_process";

const password = "senha-pontual-123";
async function setup(t, providers = {}) {
  const system = createSystem({installationCompanyId:"pontual",installationName:"Pontual",registrationToken:"convite-antigo",appOrigin:"https://pontual.example",providers});
  const {store} = system, hash = await hashPassword(password);
  for (const [company,user,email] of [["pontual","admin","admin@example.test"],["outra","foreign","outra@example.test"]]) {
    store.accounts.createCompany(company,company === "pontual" ? "Pontual" : "Outra");
    store.accounts.createUser(user,company,user,email,hash,"admin");
  }
  const saved = store.create("pontual","project",{nome:"Pedido anterior"});
  const server = system.app.listen(0,"127.0.0.1");
  await new Promise(done=>server.once("listening",done));
  t.after(async()=>{await new Promise(done=>server.close(done));await system.close();});
  const client = (initialCookie="") => {
    const cookies=new Map(initialCookie ? [initialCookie.split("=")] : []);
    return async (path,method="GET",body) => {
      const r=await fetch("http://127.0.0.1:"+server.address().port+path,{method,
        redirect:"manual",
        headers:{Cookie:[...cookies].map(([k,v])=>k+"="+v).join("; "),Origin:"https://pontual.example",...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
      for(const line of r.headers.getSetCookie()) {const [key,value]=line.split(";")[0].split("=");cookies.set(key,value);}
      return {status:r.status,headers:r.headers,body:r.headers.get("content-type")?.includes("application/json")?await r.json():{}};
    };
  };
  return {store,client,saved};
}

test("instalação Pontual preserva login e projetos e fecha cadastro de empresas e sessões externas",async t=>{
  const {store,client,saved}=await setup(t),admin=client(),foreign=client();
  const options=(await admin("/api/auth/options")).body;
  assert.equal(options.registrationEnabled,false);
  assert.equal(options.registrationRestricted,false);
  assert.deepEqual(options.installation,{name:"Pontual",mode:"single-company"});
  assert.doesNotMatch(JSON.stringify(options),/convite-antigo|company_id|password/);
  const rejected=await admin("/api/auth/register","POST",{convite:"convite-antigo",empresa:"Nova",nome:"Intruso",email:"nova@example.test",senha:password,confirmar:password,termos:true});
  assert.equal(rejected.status,403);
  assert.equal(store.db.prepare("SELECT count(*) AS n FROM companies").get().n,2);
  assert.equal((await admin("/api/equipe")).status,401);
  assert.equal((await foreign("/api/auth/login","POST",{email:"outra@example.test",senha:password})).status,401);
  assert.equal((await admin("/api/auth/login","POST",{email:"admin@example.test",senha:password})).status,200);
  assert.equal((await admin("/api/auth/me")).body.dados.company,"Pontual");
  assert.equal((await admin("/api/projetos/"+saved.id)).body.dados.nome,"Pedido anterior");
  const oldToken="sessao-antiga-outra";
  store.accounts.addSession(tokenHash(oldToken),"foreign",Date.now()+60000);
  assert.equal((await client("session="+oldToken)("/api/projetos")).status,401);
  assert.equal((await admin("/api/equipe","POST",{nome:"Operador",email:"operador@example.test",senha:password,perfil:"operador",company_id:"outra"})).status,201);
  assert.equal(store.accounts.findByEmail("operador@example.test").company_id,"pontual");
  const operator=client();
  assert.equal((await operator("/api/auth/login","POST",{email:"operador@example.test",senha:password})).status,200);
  assert.equal((await operator("/api/projetos")).status,200);
  assert.equal((await operator("/api/equipe","POST",{nome:"Pessoa",email:"x@example.test",senha:password,perfil:"admin"})).status,403);
  assert.equal((await operator("/api/projetos","POST",{nome:"Sem permissão"})).status,403);
  assert.equal((await admin("/api/equipe","POST",{nome:"Admin reserva",email:"reserva@example.test",senha:password,perfil:"admin"})).status,201);
  assert.equal((await admin("/api/auth/logout","POST")).status,204);
  assert.equal((await admin("/api/auth/me")).status,401);
});

test("produção exige vínculo explícito e não reabre cadastro com convite legado",()=>{
  const result=spawnSync(process.execPath,["src/server.js"],{cwd:new URL("../",import.meta.url),encoding:"utf8",
    env:{...process.env,NODE_ENV:"production",DATABASE_URL:"postgres://unused@localhost/db",APP_ORIGIN:"https://pontual.example",PROXY_TOKEN:"test",COOKIE_SECURE:"true",REGISTRATION_TOKEN:"antigo",INSTALLATION_COMPANY_ID:""}});
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/INSTALLATION_COMPANY_ID/);
});

test("Google na Pontual só autentica e vincula usuários existentes da própria instalação",async t=>{
  let address="outra@example.test",subject="google-foreign";
  const {store,client}=await setup(t,{googleId:"id",googleSecret:"test",request:async url=>
    Response.json(url.endsWith("/token")?{access_token:"token"}:{sub:subject,email:address,email_verified:true})});
  store.db.prepare("INSERT INTO google_accounts VALUES (?,?)").run(subject,"foreign");
  const c=client();
  const google=async()=>{
    const start=await c("/api/auth/google/start"),state=new URL(start.headers.get("location")).searchParams.get("state");
    return c("/api/auth/google/callback?code=teste&state="+state);
  };
  assert.equal((await google()).headers.get("location"),"/#google-erro");
  subject="unknown";address="ausente@example.test";
  assert.equal((await google()).headers.get("location"),"/#google-erro");
  assert.equal((await c("/api/auth/me")).status,401);
  subject="google-admin";address="admin@example.test";
  assert.equal((await google()).headers.get("location"),"/#google");
  assert.equal((await c("/api/auth/options")).body.pending.existing,true);
  assert.equal((await c("/api/auth/login","POST",{email:address,senha:password,vincularGoogle:true})).status,200);
  await c("/api/auth/logout","POST");
  assert.equal((await google()).headers.get("location"),"/");
  assert.equal((await c("/api/auth/me")).body.dados.company_id,"pontual");
});

test("recuperação Pontual não envia nem consome tokens de outra instalação",async t=>{
  const sent=[];
  const {store,client}=await setup(t,{mailKey:"teste",mailFrom:"teste@example.test",request:async (_url,req)=>{sent.push(JSON.parse(req.body));return Response.json({id:"ok"});}});
  const c=client(),token="f".repeat(43);
  store.db.prepare("INSERT INTO recovery VALUES (?,?,?)").run("foreign",tokenHash(token),Date.now()+60000);
  assert.equal((await c("/api/auth/reset","POST",{token,senha:password,confirmar:password})).status,400);
  assert.equal((await c("/api/auth/forgot","POST",{email:"outra@example.test"})).status,200);
  assert.equal(sent.length,0);
  assert.equal((await c("/api/auth/forgot","POST",{email:"admin@example.test"})).status,200);
  assert.equal(sent.length,1);
  const ownToken=sent[0].text.match(/#redefinir=([\w-]+)/)[1];
  const body={token:ownToken,senha:"nova-senha-pontual",confirmar:"nova-senha-pontual"};
  assert.equal((await c("/api/auth/reset","POST",body)).status,200);
  assert.equal((await c("/api/auth/reset","POST",body)).status,400);
  assert.equal((await c("/api/auth/login","POST",{email:"admin@example.test",senha:body.senha})).status,200);
});
