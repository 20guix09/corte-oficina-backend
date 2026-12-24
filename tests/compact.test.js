import {test} from 'node:test';
import assert from 'node:assert/strict';
import {optimize,validatePlan} from '../src/engine.js';
import {materialKey} from '../public/domain.js';
import {planCost,optimizationSummary} from '../public/optimization-view.js';
import {projectionBound} from '../src/bounds.js';
const machine={serra:5,fases:6,corteMaximo:3000,minimoRetalhoLargura:200,minimoRetalhoComprimento:400};
const sheet={id:'s',material:'MDF',acabamento:'A',espessura:12,comprimento:2750,largura:1830,
  refilos:{esquerda:15,direita:15,superior:10,inferior:10},custo:0};
const line=([largura,comprimento,quantidade],i)=>({material:'MDF',acabamento:'A',espessura:12,
  id:'p'+i,codigo:'P'+i,descricao:'Exemplo',largura,comprimento,quantidade,giroPermitido:false});
test('qualidade importa também para as sobras e o custo desconhecido não vira zero',()=>{
  assert.equal(new Set(['Primeira','PD','LD',''].map(classificacao=>materialKey({...sheet,classificacao}))).size,4);
  const p=optimize({lines:[[200,100,1]].map(line),materials:[sheet],scraps:[],machine,attempts:1});
  assert.equal(planCost(p),'Falta preço');
  assert.match(optimizationSummary(p),/Faltam preços/);
  assert.doesNotMatch(optimizationSummary(p),/R\$/);
});
test('agrupa tiras e preenche as laterais em ambos os eixos, sem mudar o veio',()=>{
  const sizes=[[60,390,9],[50,390,9],[2600,60,7],[2600,30,5],[1050,50,4],[2600,120,3],
    [1020,50,2],[335,570,2],[30,500,2],[60,500,2],[500,50,2],[630,30,2],[50,400,2],[60,400,2],
    [600,50,2],[60,250,2],[50,250,2],[2660,30,1],[670,570,1]];
  for(const flipped of [false,true]){
    const lines=sizes.map(line).map(p=>({...p,rotacaoFixa:flipped?90:0})).reverse();
    const stock=flipped?{...sheet,comprimento:1830,largura:2750,refilos:{esquerda:10,direita:10,superior:15,inferior:15}}:sheet;
    const p=optimize({lines,materials:[stock],machine,scraps:[],attempts:1});
    assert.equal(p.boards.length,1);
    assert.equal(p.boards[0].pieces.length,61);
    assert.ok(validatePlan(p,lines,{improveCuts:false}));
  }
});
test('prova por faixas com serra e limites conservadores quando há giro',()=>{
  const lines=[[2550,456,6],[1050,450,6],[660,457,1]].map(line);
  assert.equal(projectionBound(lines,[sheet],5,3,4),4);
  assert.equal(projectionBound(lines.map(p=>({...p,giroPermitido:true})),[sheet],5,3,4),3);
  assert.equal(projectionBound(lines,[sheet],5,3,4,()=>true),3);
  assert.equal(projectionBound(lines,[{...sheet,largura:2000}],5,3,4),3);
});
test('um formato sem preço não ganha de um formato cotado em empate de quantidade',()=>{
  const priced={...sheet,id:'b',custo:300};
  const p=optimize({lines:[[200,100,1]].map(line),materials:[sheet,priced],machine,scraps:[],attempts:10});
  assert.equal(p.boards[0].stock.id,'b');
  assert.equal(p.analysis.menorCustoComprovado,false);
});
