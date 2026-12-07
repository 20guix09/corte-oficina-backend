import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { encryptBackup, decryptBackup, readSnapshot, restoreSnapshot, backupCounts } from "../scripts/backup.mjs";

const password="senha-de-backup-apenas-teste";
async function database(t) {
  const db=new PGlite(); t.after(()=>db.close());
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated;");
  for(const file of (await readdir(new URL("../supabase/migrations/",import.meta.url))).filter(f=>f.endsWith(".sql")).sort())
    await db.exec(await readFile(new URL("../supabase/migrations/"+file,import.meta.url),"utf8"));
  await db.exec("SET ROLE corte_backend");
  return db;
}
test("backup autenticado restaura empresas sob RLS, contas, planos e reservas; rejeita destino ocupado",async t=>{
  const source=await database(t),target=await database(t);
  for(const id of ["pontual","outra"]) {
    await source.query("INSERT INTO corte_oficina.companies VALUES ($1,$1)",[id]);
    await source.query("INSERT INTO corte_oficina.users VALUES ($1,$1,'Admin',$2,'hash-existente','admin')",[id,id+"@example.test"]);
    await source.query("INSERT INTO corte_oficina.sessions VALUES ($1,$1,9999999999999)",[id]);
    await source.query("INSERT INTO corte_oficina.recovery VALUES ($1,$1,9999999999999)",[id]);
    await source.query("INSERT INTO corte_oficina.google_accounts VALUES ($1,$1)",[id]);
    await source.query("INSERT INTO corte_oficina.onboarding VALUES ($1,'123','v1','2026-12-07')",[id]);
    await source.query("SELECT set_config('corte.company_id',$1,false)",[id]);
    await source.query("INSERT INTO corte_oficina.records VALUES ($1,$2,'project',NULL,$3::jsonb,3,'2026-12-07','2026-12-07')",[id+"-projeto",id,JSON.stringify({nome:"Pedido "+id})]);
    await source.query("INSERT INTO corte_oficina.records VALUES ($1,$2,'plan',$3,$4::jsonb,2,'2026-12-07','2026-12-07')",[id+"-plano",id,id+"-projeto",JSON.stringify({status:"aprovado",projectVersion:3})]);
    await source.query("INSERT INTO corte_oficina.records VALUES ($1,$2,'scrap',NULL,$3::jsonb,4,'2026-12-07','2026-12-07')",[id+"-sobra",id,JSON.stringify({status:"reservado",reservadoPor:id+"-plano"})]);
  }
  const snapshot=await readSnapshot(source), encrypted=await encryptBackup(snapshot,password);
  assert.equal(encrypted.includes(Buffer.from("hash-existente")),false);
  assert.equal(encrypted.equals(await encryptBackup(snapshot,password)),false);
  const restored=await decryptBackup(encrypted,password);
  assert.deepEqual(restored,snapshot);
  await assert.rejects(()=>restoreSnapshot(target,restored),/confirm-empty-target/);
  assert.deepEqual(await restoreSnapshot(target,restored,{confirmEmptyTarget:true}),backupCounts(snapshot));
  const actual=await readSnapshot(target);
  assert.deepEqual(actual.tables,snapshot.tables);
  assert.equal((await target.query("SELECT * FROM corte_oficina.sessions")).rows.length,0);
  assert.equal((await target.query("SELECT * FROM corte_oficina.recovery")).rows.length,0);
  await assert.rejects(()=>restoreSnapshot(target,restored,{confirmEmptyTarget:true}),/já contém dados/);
  assert.deepEqual((await readSnapshot(target)).tables,snapshot.tables);
  await assert.rejects(()=>decryptBackup(encrypted,"outra-senha-incorreta"),/senha incorreta/);
  const tampered=Buffer.from(encrypted);tampered[tampered.length-20]^=1;
  await assert.rejects(()=>decryptBackup(tampered,password),/danificado/);
  await assert.rejects(()=>encryptBackup(snapshot,"curta"),/12 a 1024/);
});

test("falha de restauração reverte todas as tabelas e vínculo entre empresas é rejeitado",async t=>{
  const db=await database(t);
  const snapshot={format:"pontual-postgres-backup-v1",tables:{companies:[{id:"p",name:"Pontual"}],
    users:[{id:"u",company_id:"p",name:"Nome",email:"a@test",password:"hash",role:"perfil-invalido"}],
    onboarding:[],google_accounts:[],records:[]}};
  await assert.rejects(()=>restoreSnapshot(db,snapshot,{confirmEmptyTarget:true}));
  assert.equal((await db.query("SELECT * FROM corte_oficina.companies")).rows.length,0);
  snapshot.tables.records.push({id:"r",company_id:"outra",kind:"project",project_id:null,data:{},version:1,created_at:"x",updated_at:"x"});
  await assert.rejects(()=>encryptBackup(snapshot,password),/fora da empresa/);
});
