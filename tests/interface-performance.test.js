import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountTable} from '../public/table.js';
import {createUnitIndex,createReportMemo} from '../public/performance.js';
import {showLoading,taskLoading} from '../public/loading.js';

test('tabela mantém 1000 registros pesquisáveis sem criar 1000 linhas no DOM',()=>{
  const dom=new JSDOM('<input id="search"><div class="table-wrap"><table><tbody></tbody></table></div>');
  const doc=dom.window.document,items=Array.from({length:1000},(_,id)=>({id,nome:'Peça '+id}));
  let binds=0;
  mountTable(doc.querySelector('tbody'),items,{columns:1,search:doc.querySelector('input'),text:p=>p.nome,row:p=>`<tr><td>${p.nome}</td></tr>`,onRender:()=>{binds++;}});
  assert.equal(doc.querySelectorAll('tbody tr').length,40);
  assert.match(doc.querySelector('.table-pagination').textContent,/1–40 de 1000/);
  doc.querySelector('[data-page=next]').click();assert.match(doc.querySelector('tbody').textContent,/Peça 40/);
  doc.querySelector('input').value='Peça 999';doc.querySelector('input').dispatchEvent(new dom.window.Event('input'));
  assert.equal(doc.querySelectorAll('tbody tr').length,1);assert.match(doc.querySelector('tbody').textContent,/Peça 999/);
  assert.equal(doc.querySelector('[data-page=next]').disabled,true);assert.equal(binds,3);dom.window.close();
});

test('relatório e índice são reutilizados na seleção, e mudanças reais invalidam o relatório',()=>{
  const index=createUnitIndex(),lines=[{id:'porta',quantidade:200}];
  const first=index(lines);assert.equal(first.byId.get('porta:200').unitId,'porta:200');
  for(let i=0;i<100;i++)assert.equal(index(lines),first);
  assert.equal(index([...lines]).units.length,200);
  let builds=0;const memo=createReportMemo(plan=>{builds++;return {x:plan.x};}),plan={x:10},project={};
  const report=memo(plan,0,project,lines,'Pontual');
  for(let i=0;i<100;i++)assert.equal(memo(plan,0,project,lines,'Pontual'),report);
  assert.equal(builds,1);plan.x=20;assert.equal(memo(plan,1,project,lines,'Pontual').x,20);assert.equal(builds,2);
});

test('carregamento muda apenas na etapa informada, e uma tarefa antiga não esconde a atual',()=>{
  const dom=new JSDOM('<main></main>'),saved=globalThis.window;globalThis.window=dom.window;
  try {
    const stage=showLoading(dom.window.document.querySelector('main'),'Verificando seu acesso…');
    assert.match(dom.window.document.body.textContent,/Verificando seu acesso/);
    stage('Carregando catálogo…');assert.match(dom.window.document.body.textContent,/Carregando catálogo/);
    assert.doesNotMatch(dom.window.document.body.textContent,/\d+%|Ajustando medidas/);
    const a=taskLoading('Primeira tarefa'),b=taskLoading('Segunda tarefa');a();
    assert.equal(dom.window.document.querySelector('#task-loading').hidden,false);b();
    assert.equal(dom.window.document.querySelector('#task-loading').hidden,true);
  } finally {globalThis.window=saved;dom.window.close();}
});

test('arrastar agrupa movimentos por quadro e preserva posição final e cancelamento',async()=>{
  const {setupDrag}=await import('../public/editor.js');
  const dom=new JSDOM('<svg><g><rect data-unit="porta:1"/></g></svg>');
  const svg=dom.window.document.querySelector('svg'),part=svg.querySelector('rect'),group=part.parentElement;
  const saved=globalThis.DOMPoint;
  globalThis.DOMPoint=class {constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
  try {
    let matrices=0,moves=[];const frames=[];
    svg.getScreenCTM=()=>{matrices++;return {inverse:()=>({})};};svg.setPointerCapture=()=>{};
    dom.window.requestAnimationFrame=callback=>{frames.push(callback);return frames.length;};
    dom.window.cancelAnimationFrame=()=>{};
    setupDrag(svg,{pieces:[{unitId:'porta:1',x:0,y:0}]},()=>{},(...args)=>moves.push(args));
    const fire=(el,type,x,y)=>el.dispatchEvent(new dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y}));
    fire(part,'pointerdown',0,0);
    for(let i=1;i<=100;i++)fire(svg,'pointermove',i,i*2);
    assert.equal(frames.length,1);assert.equal(matrices,1);frames[0]();assert.equal(group.getAttribute('transform'),'translate(100 200)');
    fire(svg,'pointerup',100.125,200.125);assert.deepEqual(moves,[['porta:1',100.13,200.13]]);
    assert.equal(group.hasAttribute('transform'),false);
    fire(part,'pointerdown',0,0);fire(svg,'pointermove',40,40);fire(svg,'pointercancel',40,40);
    assert.equal(moves.length,1);assert.equal(group.hasAttribute('transform'),false);
  } finally {globalThis.DOMPoint=saved;dom.window.close();}
});
