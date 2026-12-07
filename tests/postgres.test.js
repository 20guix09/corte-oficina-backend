import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { openPostgresStore, postgresConfig } from "../src/postgres.js";
import { createSystem } from "../src/app.js";
import { openStore } from "../src/db.js";
import { migrateSqlite } from "../scripts/migrate-sqlite.mjs";
import { hashPassword, tokenHash } from "../src/auth.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// PostgreSQL real em WebAssembly. O pool abaixo serializa as conexões da
// instância embarcada, sem substituir consultas ou resultados por mocks.
async function setup(t, options = {}) {
  const db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated;");
  for (const file of (await readdir(new URL("../supabase/migrations/",import.meta.url))).filter(f=>f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec("SET ROLE corte_backend");
  const queries = [];
  let tail = Promise.resolve();
  const query = async (sql, values) => {
    queries.push(sql);
    const r = await db.query(sql, values);
    return { rows:r.rows, rowCount:r.affectedRows ?? r.rows.length };
  };
  const pool = {
    async connect() {
      const before = tail;
      let release; tail = new Promise(done => release = done);
      await before;
      return {query,release};
    },
    async query(sql,values) { const c = await this.connect();try{return await c.query(sql,values);}finally{c.release();} },
    async end() {},
  };
  const store = await openPostgresStore("", {pool});
  const system = createSystem({store,...options});
  const server = system.app.listen(0,"127.0.0.1");
  await new Promise(done=>server.once("listening",done));
  const base = "http://127.0.0.1:"+server.address().port;
  t.after(async()=>{await new Promise(done=>server.close(done));await system.close();await db.close();});
  const client = () => {
    let cookie = "";
    return async(path,method="GET",body)=>{
      const r=await fetch(base+path,{method,headers:{Cookie:cookie,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});
      if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
      const data=r.status===204?{}:r.headers.get("content-type")?.includes("application/json")?await r.json():Buffer.from(await r.arrayBuffer());
      return {status:r.status,body:data};
    };
  };
  return {store,pool,client,queries};
}
const signup = email => ({nome:"Pessoa",empresa:"Oficina",email,senha:"senha-exemplo-123",confirmar:"senha-exemplo-123",termos:true});

test("PostgreSQL restringe a instalação Pontual e mantém os dados da conta existente",async t=>{
  const {store,client}=await setup(t,{installationCompanyId:"pontual",installationName:"Pontual"});
  const password=await hashPassword("senha-exemplo-123");
  await store.accounts.createCompany("pontual","Pontual");
  await store.accounts.createUser("admin","pontual","Admin","admin@example.test",password,"admin");
  await store.accounts.createCompany("outra","Outra");
  await store.accounts.createUser("foreign","outra","Pessoa","foreign@example.test",password,"admin");
  await store.accounts.addSession(tokenHash("antiga"),"foreign",Date.now()+60000);
  const project=await store.create("pontual","project",{nome:"Preservado"});
  const a=client(),b=client();
  assert.equal((await a("/api/auth/options")).body.registrationEnabled,false);
  assert.equal((await b("/api/auth/register","POST",signup("novo@example.test"))).status,403);
  assert.equal((await b("/api/auth/login","POST",signup("foreign@example.test"))).status,401);
  assert.equal((await a("/api/auth/login","POST",signup("admin@example.test"))).status,200);
  assert.equal((await a("/api/projetos/"+project.id)).body.dados.nome,"Preservado");
  assert.equal((await a("/api/equipe","POST",{nome:"Planejador",email:"p@example.test",senha:"senha-exemplo-123",perfil:"planejador",company_id:"outra"})).status,201);
  assert.equal((await store.accounts.findByEmail("p@example.test")).company_id,"pontual");
  await store.db.prepare("INSERT INTO recovery VALUES (?,?,?)").run("foreign",tokenHash("f".repeat(43)),Date.now()+60000);
  assert.equal((await a("/api/auth/reset","POST",{token:"f".repeat(43),senha:"nova-senha-123",confirmar:"nova-senha-123"})).status,400);
});

test("PostgreSQL executa login, XML, otimização, relatórios, aprovação e produção com isolamento",async t=>{
  const {client,store,pool}=await setup(t),a=client(),b=client();
  assert.equal((await a("/api/auth/register","POST",signup("a@example.test"))).status,201);
  assert.equal((await b("/api/auth/register","POST",signup("b@example.test"))).status,201);
  const company=(await a("/api/auth/me")).body.dados.company_id;
  const p=(await a("/api/projetos","POST",{nome:"Pedido PostgreSQL"})).body.dados,url="/api/projetos/"+p.id;
  assert.equal((await b(url)).status,404);
  const xml=await readFile(new URL("../exemplos/projeto-conferencia.xml",import.meta.url),"utf8");
  assert.equal((await a(url+"/importar","POST",{xml,versao:p.versao,substituir:true})).status,200);
  const pieces=(await a(url+"/pecas")).body.dados;
  assert.ok(pieces.length);
  const calculation=await a(url+"/otimizar","POST",{tentativas:4});
  assert.equal(calculation.status,201,JSON.stringify(calculation.body));
  const plan=calculation.body.dados;
  assert.equal((await a(url+"/planos")).body.dados.length,1);
  assert.equal((await a(url+"/planos/"+plan.id+"/relatorio.pdf")).body.subarray(0,4).toString(),"%PDF");
  assert.equal((await a(url+"/planos/"+plan.id+"/etiquetas.pdf")).status,200);
  assert.equal((await a(url+"/planos/"+plan.id+"/pacote.zip")).body.subarray(0,2).toString(),"PK");
  assert.equal((await b(url+"/planos/"+plan.id+"/pacote.zip")).status,404);
  assert.equal((await b(url+"/planos/"+plan.id+"/relatorio")).status,404);
  const approval=await a(url+"/planos/"+plan.id+"/aprovar","POST",{versao:plan.versao});
  assert.equal(approval.status,200,JSON.stringify(approval.body));
  const production=await a(url+"/planos/"+plan.id+"/retalhos","POST",{versao:approval.body.dados.versao,produzidos:true,local:"Estante A"});
  assert.equal(production.status,201,JSON.stringify(production.body));
  assert.equal((await a(url+"/planos/"+plan.id+"/retalhos","POST",{versao:approval.body.dados.versao,produzidos:true,local:"A"})).status,409);
  assert.equal((await a("/api/auth/logout","POST")).status,204);
  assert.equal((await a(url)).status,401);
  assert.equal((await a("/api/auth/login","POST",signup("a@example.test"))).status,200);
  assert.equal((await a(url)).body.dados.nome,"Pedido PostgreSQL");
  assert.ok((await store.list(company,"scrap")).length);
  // Fora da transação com empresa definida, a própria RLS não retorna registros.
  assert.equal((await pool.query("SELECT id FROM corte_oficina.records")).rows.length,0);
});

test("PostgreSQL reverte transação, detecta versões e evita cadastro duplicado concorrente",async t=>{
  const {store,client}=await setup(t),a=client(),b=client();
  const duplicates=await Promise.all([a("/api/auth/register","POST",signup("same@example.test")),b("/api/auth/register","POST",signup("same@example.test"))]);
  assert.deepEqual(duplicates.map(r=>r.status).sort(),[201,409]);
  await assert.rejects(store.transaction(async()=>{
    await store.accounts.createCompany("rollback","Teste");
    await store.create("rollback","project",{nome:"Rollback"});
    throw new Error("cancelar");
  }),/cancelar/);
  assert.equal(await store.db.prepare("SELECT id FROM companies WHERE id=?").get("rollback"),undefined);
  const admin=duplicates[0].status===201?a:b;
  const target=(await admin("/api/projetos","POST",{nome:"Limite concorrente"})).body.dados;
  const part={codigo:"Q",descricao:"Quantidade",material:"MDF",acabamento:"Branco",largura:100,comprimento:100,espessura:15,quantidade:251};
  const inserts=await Promise.all([admin("/api/projetos/"+target.id+"/pecas","POST",part),admin("/api/projetos/"+target.id+"/pecas","POST",{...part,codigo:"R"})]);
  assert.deepEqual(inserts.map(r=>r.status).sort(),[201,400]);
  assert.equal((await admin("/api/projetos/"+target.id+"/pecas")).body.dados.reduce((n,p)=>n+p.quantidade,0),251);
  const user=await store.accounts.findByEmail("same@example.test");
  const p=await store.create(user.company_id,"project",{nome:"Versões"});
  await store.update(user.company_id,"project",p.id,{nome:"Atualizado"},p.versao);
  await assert.rejects(store.update(user.company_id,"project",p.id,{nome:"Antigo"},p.versao),e=>e.status===409);
});

test("conexão remota exige TLS e não aceita desativar verificação pela URL",()=>{
  assert.throws(()=>postgresConfig("postgres://user:password@db.example.test/db",{PGSSL:"false"}),/TLS obrigatório/);
  const config=postgresConfig("postgres://user:password@db.example.test/db?sslmode=disable",{});
  assert.equal(config.ssl.rejectUnauthorized,true);
  assert.equal(new URL(config.connectionString).searchParams.has("sslmode"),false);
});

test("migração preserva IDs, contas e revisões do SQLite e recusa destino ocupado",async t=>{
  const folder=await mkdtemp(join(tmpdir(),"corte-migration-")),source=join(folder,"source.sqlite");
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const raw=openStore(source);
  raw.accounts.createCompany("company","Oficina antiga");
  raw.accounts.createUser("user","company","Pessoa","old@example.test","hash-preservado","admin");
  const original=raw.create("company","project",{nome:"Pedido preservado"});
  const piece=raw.create("company","piece",{projetoId:original.id,codigo:"P",largura:200,comprimento:300,quantidade:2},original.id);
  raw.update("company","piece",piece.id,{...piece,quantidade:3},piece.versao);
  raw.db.close();
  const {store,pool}=await setup(t),client=await pool.connect();
  try {
    const result=await migrateSqlite(source,client);
    assert.equal(result.records,2);
    await assert.rejects(migrateSqlite(source,client),/destino já possui/);
  } finally {client.release();}
  assert.equal((await store.accounts.findByEmail("old@example.test")).password,"hash-preservado");
  assert.equal((await store.get("company","project",original.id)).nome,"Pedido preservado");
  assert.equal((await store.get("company","piece",piece.id)).quantidade,3);
  assert.equal((await store.get("company","piece",piece.id)).versao,2);
});


test("abertura consolidada reduz consultas, mantém dados atuais e isola outra empresa",async t=>{
  const {store,client,queries}=await setup(t),a=client(),b=client();
  await a("/api/auth/register","POST",signup("workspace-a@example.test"));
  await b("/api/auth/register","POST",signup("workspace-b@example.test"));
  const project=(await a("/api/projetos","POST",{nome:"Projeto privado A"})).body.dados;
  const foreign=(await b("/api/projetos","POST",{nome:"Projeto privado B"})).body.dados;
  let start=queries.length;
  const me=await a("/api/auth/me"),materials=await a("/api/materiais"),scraps=await a("/api/retalhos"),machine=await a("/api/maquina"),projects=await a("/api/projetos");
  const before=queries.length-start;
  start=queries.length;
  const workspace=await a("/api/workspace"),after=queries.length-start,data=workspace.body.dados;
  assert.equal(workspace.status,200);
  assert.deepEqual(data.user,me.body.dados);
  assert.deepEqual(data.projects,projects.body.dados);
  assert.deepEqual(data.materials,materials.body.dados);
  assert.deepEqual(data.scraps,scraps.body.dados);
  assert.deepEqual(data.machine,machine.body.dados);
  assert.ok(after<=5,`Consultas consolidadas: ${after}`);
  assert.ok(after<before/2,`Antes ${before}, depois ${after}`);
  t.diagnostic(`Abertura: ${before} → ${after} consultas PostgreSQL; 5 → 1 chamadas HTTP.`);
  assert.doesNotMatch(JSON.stringify(data),/password|hash|Projeto privado B/);
  const view=await a("/api/workspace?projeto="+project.id);
  assert.equal(view.body.dados.project.id,project.id);
  assert.deepEqual(view.body.dados.pieces,[]);
  assert.equal((await a("/api/workspace?projeto="+foreign.id)).status,404);
  assert.equal((await client()("/api/workspace")).status,401);
  await a("/api/projetos/"+project.id,"PUT",{nome:"Atualizado",versao:project.versao});
  assert.equal((await a("/api/workspace")).body.dados.projects[0].nome,"Atualizado");
  // O contexto RLS continua restrito à transação, inclusive na leitura em lote.
  assert.deepEqual((await store.db.prepare("SELECT id FROM records").all()),[]);
});
