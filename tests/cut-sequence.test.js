import test from "node:test";
import assert from "node:assert/strict";
import { optimize } from "../src/engine.js";
import { buildCutSequence, sequenceCsv } from "../src/services/cut-sequence.js";
import { machine as validateMachine } from "../src/validation.js";

const machine = { nome:"Pontual", perfilCadastros:"pontual", serra:5, corteMaximo:2800, fases:6,
  fasesMaquina:6, refiloInterno:5, restoFase:2.1, empilhamentoMaximo:60,
  minimoRetalhoLargura:200, minimoRetalhoComprimento:400 };
const line = { id:"p",codigo:"P",descricao:"Peça",largura:400,comprimento:300,quantidade:2,
  espessura:15,material:"MDF",acabamento:"Branco",giroPermitido:false };
const stock = { id:"m",material:"MDF",acabamento:"Branco",comprimento:1000,largura:800,
  espessura:15,custo:100,refilos:{esquerda:15,direita:10,superior:10,inferior:10} };
function sample() {
  return { ...optimize({lines:[line],materials:[stock],scraps:[],machine,attempts:2}),
    id:"teste",versao:1,projectVersion:1,status:"aprovado",pecasSnapshot:[line],projetoSnapshot:{nome:"Teste"} };
}

test("sequência consome apenas blocos disponíveis, atravessa cada bloco e conserva área com os refilos",()=>{
  const p=sample(),before=structuredClone(p),packet=buildCutSequence(p);
  assert.deepEqual(p,before);
  const available=new Map(),completed=new Set();
  for(const b of packet.boards) available.set(b.blocoInicial,{w:b.stock.comprimento,h:b.stock.largura});
  for(const op of packet.operacoes) {
    assert.ok(available.has(op.bloco),op.bloco);
    assert.ok(op.dependeDe===null || completed.has(op.dependeDe));
    const b=available.get(op.bloco);
    assert.equal(op.percurso,op.eixoDesenho==="x"?b.h:b.w);
    assert.ok(op.percurso<=machine.corteMaximo);
    const dim=op.eixoDesenho==="x"?"w":"h";
    assert.ok(Math.abs(op.saidas[0][dim]+op.serra+op.saidas[1][dim]-b[dim])<1e-6);
    available.delete(op.bloco);completed.add(op.id);
    op.saidas.forEach(s=>{assert.ok(!available.has(s.bloco));available.set(s.bloco,s);});
  }
  for(const b of packet.boards) {
    assert.equal(b.preparacaoExternaIncluida,true);
    assert.ok(Math.abs(b.areaEntrada-b.areaFolhas-b.areaSerra)<1e-6);
    assert.equal(b.empilhamento.chapasPorPacote,1);
    assert.deepEqual(b.folhas.filter(l=>l.tipo==="peca").map(l=>l.unidade).sort(),["p:1","p:2"]);
  }
  assert.equal(packet.operacoes.filter(o=>o.operacao==="refilo-externo").length,4);
  assert.equal(packet.liberadoParaMaquina,false);
  assert.ok(packet.pendencias.some(p=>p.codigo==="SOBREMETAL_DE_FASE"));
  assert.ok(packet.pendencias.some(p=>p.codigo==="PROTOCOLO_TITANIUM"));
  assert.equal(packet.integridade.sha256,buildCutSequence(p).integridade.sha256);
  const copy=structuredClone(p);copy.projetoSnapshot.nome="Outro trabalho";
  assert.notEqual(packet.integridade.sha256,buildCutSequence(copy).integridade.sha256);
});

test("exportação rejeita adulteração, peças duplicadas, material e giro incompatíveis",()=>{
  const p=sample();
  const badTree=structuredClone(p);badTree.boards[0].tree.posicao+=1;
  assert.throws(()=>buildCutSequence(badTree),/árvore salva/);
  const dup=structuredClone(p);dup.boards[0].pieces[1].unitId="p:1";
  assert.throws(()=>buildCutSequence(dup));
  const material=structuredClone(p);material.boards[0].stock.acabamento="Rosa";
  assert.throws(()=>buildCutSequence(material),/incompatível/);
  const rotation=structuredClone(p);rotation.pecasSnapshot[0].rotacaoFixa=90;
  assert.throws(()=>buildCutSequence(rotation),/giro/);
  delete p.pecasSnapshot;
  assert.throws(()=>buildCutSequence(p),/preservou/);
});

test("preparação externa não é dada como válida quando a chapa bruta excede o alcance",()=>{
  const huge={...stock,comprimento:3000,largura:3000,refilos:{esquerda:200,direita:200,superior:200,inferior:200}};
  const p={...optimize({lines:[line],materials:[huge],scraps:[],machine,attempts:2}),pecasSnapshot:[line]};
  const packet=buildCutSequence(p);
  assert.equal(packet.boards[0].preparacaoExternaIncluida,false);
  assert.equal(packet.boards[0].entrada,"area-util-preparada");
  assert.ok(packet.pendencias.some(i=>i.codigo==="PREPARACAO_EXTERNA"));
});

test("limites do controlador, refilos opostos e plano antigo ficam explícitos",()=>{
  assert.throws(()=>validateMachine({...machine,fases:7}),/Fases/);
  const p=sample();p.machine.empilhamentoMaximo=10;
  assert.ok(buildCutSequence(p).pendencias.some(i=>i.codigo==="ESPESSURA_MAIOR_QUE_EMPILHAMENTO"));
  const asymmetric={...stock,refilos:{esquerda:15,direita:0,superior:10,inferior:10}};
  const a={...optimize({lines:[line],materials:[asymmetric],scraps:[],machine,attempts:2}),pecasSnapshot:[line]};
  assert.ok(buildCutSequence(a).pendencias.some(i=>i.codigo==="REFILOS_OPOSTOS"));
  for(const k of ["refiloInterno","restoFase","fasesMaquina","empilhamentoMaximo"])delete p.machine[k];
  const legacy=buildCutSequence(p);
  assert.ok(legacy.pendencias.some(i=>i.codigo==="PARAMETROS_NAO_REGISTRADOS"));
  assert.equal(legacy.parametrosControlador.refiloInterno,null);
});

test("CSV identifica conferência, usa cotas locais e neutraliza fórmulas",()=>{
  const packet=buildCutSequence(sample());packet.operacoes[0].chapa='=HYPERLINK("x")';
  const csv=sequenceCsv(packet);
  assert.match(csv,/NAO EXECUTAR NA TITANIUM/);
  assert.match(csv,/Cota local mm/);
  assert.match(csv,/"'=HYPERLINK\(""x""\)"/);
});
