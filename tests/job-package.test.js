import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { optimize } from "../src/engine.js";
import { buildJobPackage, zipFiles } from "../src/services/job-package.js";

test("pacote abre com ZIP padrão, verifica CRC e preserva a revisão e os hashes de todos os arquivos", async t => {
  const line = { id:"p",codigo:"P",descricao:"Peça",largura:400,comprimento:300,quantidade:2,
    espessura:15,material:"MDF",acabamento:"Branco",giroPermitido:false };
  const stock = { id:"m",material:"MDF",acabamento:"Branco",comprimento:1000,largura:800,
    espessura:15,custo:100,refilos:{esquerda:15,direita:10,superior:10,inferior:10} };
  const machine = { nome:"Pontual",perfilCadastros:"pontual",serra:5,corteMaximo:2800,fases:6,
    fasesMaquina:6,refiloInterno:5,restoFase:2.1,empilhamentoMaximo:60,minimoRetalhoLargura:200,minimoRetalhoComprimento:400 };
  const record = {...optimize({lines:[line],materials:[stock],scraps:[],machine,attempts:2}),id:"plano",
    versao:2,projectVersion:3,status:"aprovado",pecasSnapshot:[line],projetoSnapshot:{nome:"Pedido"}};
  const before=structuredClone(record), bytes=await buildJobPackage(record,"Pontual");
  assert.deepEqual(record,before);
  const dir=mkdtempSync(join(tmpdir(),"pontual-pacote-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"pacote.zip");writeFileSync(file,bytes);
  const extracted=JSON.parse(execFileSync("python",["-c",`import zipfile,json,base64,sys
with zipfile.ZipFile(sys.argv[1]) as z:
 assert z.testzip() is None
 print(json.dumps({n:base64.b64encode(z.read(n)).decode() for n in z.namelist()}))`,file],{encoding:"utf8"}));
  const files=Object.fromEntries(Object.entries(extracted).map(([name,data])=>[name,Buffer.from(data,"base64")]));
  assert.equal(Object.keys(files).length,6);
  assert.equal(files["plano.pdf"].subarray(0,4).toString(),"%PDF");
  assert.equal(files["etiquetas.pdf"].subarray(0,4).toString(),"%PDF");
  const manifest=JSON.parse(files["manifesto.json"]);
  assert.equal(manifest.versao,2); assert.equal(manifest.revisaoProjeto,3);
  assert.equal(manifest.liberadoParaMaquina,false);
  for(const item of manifest.arquivos) {
    assert.equal(files[item.nome].length,item.bytes);
    assert.equal(createHash("sha256").update(files[item.nome]).digest("hex"),item.sha256);
  }
  assert.equal(JSON.parse(files["sequencia-conferencia.json"]).liberadoParaMaquina,false);
  assert.match(files["LEIA-ME.txt"].toString(),/NÃO CONTÉM UM PROGRAMA TITANIUM/);
  await assert.rejects(()=>buildJobPackage({...record,pecasSnapshot:undefined},"Pontual"),/ficha completa/);
});

test("ZIP rejeita caminhos e nomes duplicados",()=>{
  assert.throws(()=>zipFiles([{name:"../env.txt",bytes:"x"}]),/Nome/);
  assert.throws(()=>zipFiles([{name:"a.txt",bytes:"x"},{name:"a.txt",bytes:"y"}]),/Nome/);
});
