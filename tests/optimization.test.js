import test from 'node:test';
import assert from 'node:assert/strict';
import {optimize,validatePlan} from '../src/engine.js';
import {comparePlans} from '../src/optimization-objective.js';
import {awaitOptimization,optimizationSummary} from '../public/optimization-view.js';
const machine={serra:5,fases:6,corteMaximo:2800,minimoRetalhoLargura:100,minimoRetalhoComprimento:200};
const stock={id:'small',source:'material',material:'MDF',acabamento:'Branco',espessura:15,comprimento:600,largura:600,custo:100,refilos:{esquerda:0,direita:0,superior:0,inferior:0}};
const piece={id:'p',codigo:'P',descricao:'Porta',material:'MDF',acabamento:'Branco',espessura:15,largura:500,comprimento:500,quantidade:2,giroPermitido:false};
const input={lines:[piece],materials:[stock,{...stock,id:'big',comprimento:1200,custo:300}],scraps:[],machine,attempts:32};
test('custo de compra tem prioridade sobre quantidade de chapas',()=>{
  const p=optimize(input);
  assert.equal(p.metrics.chapasNovas,2);assert.equal(p.metrics.custoChapas,200);
  assert.ok(p.analysis.limiteInferiorCusto<=200);
  assert.equal(p.search.otimoGlobalComprovado,false);
  validatePlan(p,input.lines);
});
test('alternativas por preço por área encontram uma chapa grande mais econômica',()=>{
  const p=optimize({...input,materials:[stock,{...input.materials[1],custo:150}]});
  assert.equal(p.metrics.chapasNovas,1);assert.equal(p.metrics.custoChapas,150);
  assert.ok(p.search.melhorias>0);
});
test('limite inferior inteiro prova custo apenas quando atingido',()=>{
  const p=optimize({...input,lines:[{...piece,quantidade:1}],materials:[stock]});
  assert.equal(p.analysis.limiteInferiorCusto,100);
  assert.equal(p.analysis.menorCustoComprovado,true);
  assert.equal(p.search.otimoGlobalComprovado,false);
  assert.match(optimizationSummary(p),/não comprova as melhores sobras/);
});
test('preço ausente não cria garantia de economia nem trata compra como grátis',()=>{
  const p=optimize({...input,materials:input.materials.map(s=>({...s,custo:0}))});
  assert.equal(p.metrics.chapasNovas,1);
  assert.equal(p.analysis.precosCompletos,false);
  assert.equal(p.analysis.limiteInferiorCusto,null);
  assert.equal(p.analysis.menorCustoComprovado,false);
});
test('interromper depois do primeiro plano preserva todos os materiais e unidades',()=>{
  let cancel=false,checkpoint;
  const lines=[piece,{...piece,id:'rosa',acabamento:'Rosa',quantidade:3}];
  const p=optimize({...input,lines,materials:[stock,{...stock,id:'rosa',acabamento:'Rosa'}],
    shouldStop:()=>cancel,onProgress:(_,plan)=>{checkpoint=plan;cancel=true;}});
  assert.equal(p.search.interrompido,true);
  assert.equal(p.boards.flatMap(b=>b.pieces).length,5);
  assert.deepEqual(p.metrics,checkpoint.metrics);
  validatePlan(p,lines);
});
test('busca retém o melhor entre planos anteriores mesmo com ordem inversa',()=>{
  const cheap=optimize(input),expensive=optimize({...input,materials:[input.materials[1]]});
  let cancel=false;
  const p=optimize({...input,baselinePlans:[cheap,expensive],shouldStop:()=>cancel,onProgress:()=>{cancel=true;}});
  assert.equal(p.metrics.custoChapas,200);
  assert.ok(comparePlans(p,cheap)<=0);assert.ok(p.search.planoBaseConsiderado);
});
test('consumir uma sobra intacta não é contabilizado como ganho de estoque',()=>{
  const base=optimize({...input,lines:[{...piece,quantidade:1}],materials:[stock]});
  const scrap={...stock,id:'scrap',source:'scrap'};
  const consumes={...base,boards:[...base.boards,{stock:scrap,pieces:[]}],metrics:{...base.metrics,areaRetalhos:base.metrics.areaRetalhos+300000,maiorRetalho:300000}};
  // Mesmo que apareçam mais retalhos no resultado, a sobra original de 360000 mm² foi consumida.
  assert.ok(comparePlans(consumes,base,true,[scrap])>0);
});
test('20 pedidos variados preservam unidades, serra, veio, materiais e árvore passante',()=>{
  let seed=42;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let n=0;n<20;n++){
    const lines=Array.from({length:8},(_,i)=>({...piece,id:`p${i}`,quantidade:1+Math.floor(random()*3),largura:50+Math.floor(random()*400),comprimento:50+Math.floor(random()*400),giroPermitido:i%2===0}));
    const p=optimize({...input,lines,attempts:12});
    validatePlan(p,lines);
    assert.equal(p.boards.flatMap(b=>b.pieces).length,lines.reduce((n,l)=>n+l.quantidade,0));
    assert.ok(p.analysis.limiteInferiorCusto<=p.metrics.custoChapas);
    assert.ok(p.steps.every(s=>s.fase<=machine.fases));
  }
});
test('cliente acompanha tarefa e parar não descarta o plano salvo',async()=>{
  let stop,calls=[];const plan={id:'saved'};let polls=0;
  const api=async(url,method)=>{calls.push([url,method]);if(method==='POST')return {};
    if(url.endsWith('/planos'))return {dados:[plan]};
    return ++polls===1?{status:'calculando'}:{status:'concluido',planoId:'saved'};};
  const result=await awaitOptimization(api,'/api/projetos/p',{tarefa:'job'},{onReady:f=>{stop=f;},wait:async()=>{await stop();}});
  assert.equal(result,plan);assert.ok(calls.some(([u,m])=>u.endsWith('/job/parar')&&m==='POST'));
});
test('cliente apresenta erro da tarefa e mantém compatibilidade com resultado síncrono',async()=>{
  await assert.rejects(awaitOptimization(async()=>({status:'erro',erro:'Peças alteradas durante o cálculo.'}),'/p',{tarefa:'j'}),/Peças alteradas/);
  const p={id:'p'};assert.equal(await awaitOptimization(()=>assert.fail(),'/',{dados:p}),p);
});
