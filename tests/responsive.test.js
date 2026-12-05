import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {prepareResponsiveTables,observeContentWidth} from '../public/responsive.js';
import {mountTable} from '../public/table.js';
import {chartView} from '../public/dashboard-view.js';

test('tabelas preservam dados, cabeçalhos e ações após busca e paginação',()=>{
  const dom=new JSDOM('<input id="search"><div class="table-wrap"><table><thead><tr><th>Projeto</th><th>Cliente</th><th>Ações</th></tr></thead><tbody></tbody></table></div>');
  const doc=dom.window.document,body=doc.querySelector('tbody'),search=doc.querySelector('input');
  let clicked;
  mountTable(body,Array.from({length:45},(_,i)=>({id:i,nome:'Projeto '+i})),{
    columns:3,pageSize:40,search,text:item=>item.nome,
    row:item=>`<tr><td>${item.nome}</td><td>Cliente &amp; Cia</td><td><button data-open="${item.id}">Abrir</button></td></tr>`,
    onRender:()=>body.querySelectorAll('button').forEach(b=>b.onclick=()=>{clicked=b.dataset.open;})
  });
  assert.equal(body.rows.length,40);
  assert.equal(body.rows[0].cells[1].dataset.label,'Cliente');
  assert.equal(body.rows[0].cells[1].textContent,'Cliente & Cia');
  assert.equal(doc.querySelector('th').scope,'col');
  doc.querySelector('[data-page=next]').click();assert.equal(body.rows.length,5);
  body.querySelector('button').click();assert.equal(clicked,'40');
  assert.equal(body.rows[0].cells[2].hasAttribute('data-cell-actions'),true);
  search.value='Projeto 44';search.dispatchEvent(new dom.window.Event('input'));
  assert.equal(body.rows.length,1);body.querySelector('button').click();assert.equal(clicked,'44');
  search.value='inexistente';search.dispatchEvent(new dom.window.Event('input'));
  assert.ok(body.rows[0].hasAttribute('data-mobile-empty'));
  assert.equal(body.rows[0].cells[0].colSpan,3);
  dom.window.close();
});

test('relatórios técnicos e tabela acessível do gráfico não viram cartões',()=>{
  const table='<div class="table-wrap"><table><thead><tr><th>Peça</th></tr></thead><tbody><tr><td>Porta</td></tr></tbody></table></div>';
  const dom=new JSDOM(`<section class="cut-report">${table}</section><section class="titanium-commands">${table}</section><div class="table-wrap"><table class="sr-only"><thead><tr><th>Dia</th></tr></thead></table></div>`);
  prepareResponsiveTables(dom.window.document.body);
  assert.equal(dom.window.document.querySelectorAll('.responsive-table').length,0);
  dom.window.close();
});

test('redimensionamento agrupa eventos por quadro e cancela pintura ao sair da tela',()=>{
  const dom=new JSDOM('<div id="chart"></div>'),view=dom.window,node=view.document.querySelector('div');
  let notify,disconnected=false,id=0;const frames=new Map(),widths=[];
  view.ResizeObserver=class{constructor(callback){notify=callback;}observe(target){assert.equal(target,node);}disconnect(){disconnected=true;}};
  view.requestAnimationFrame=callback=>{frames.set(++id,callback);return id;};
  view.cancelAnimationFrame=id=>frames.delete(id);
  const stop=observeContentWidth(node,width=>widths.push(width));
  const resize=width=>notify([{target:node,contentRect:{width}}]);
  resize(0);assert.equal(frames.size,0);
  resize(320);resize(375);assert.equal(frames.size,1);
  [...frames.values()][0]();frames.clear();assert.deepEqual(widths,[375]);
  resize(375);assert.equal(frames.size,0);
  resize(390);stop();assert.equal(frames.size,0);assert.equal(disconnected,true);
  resize(500);assert.deepEqual(widths,[375]);dom.window.close();
});

test('gráfico compacto preserva totais e todas as medidas na alternativa acessível',()=>{
  const scraps=Array.from({length:10},(_,i)=>({status:'disponivel',espessura:i+1,comprimento:1000,largura:1000}));
  const dom=new JSDOM(chartView([],scraps,'scraps',new Date(),320)),doc=dom.window.document;
  assert.equal(doc.querySelector('svg').getAttribute('viewBox'),'0 0 320 238');
  assert.match(doc.querySelector('svg').getAttribute('aria-label'),/Total: 10 m²/);
  assert.equal(doc.querySelectorAll('.chart-bar').length,6);
  assert.equal(doc.querySelectorAll('tbody tr').length,10);
  for(const bar of doc.querySelectorAll('.chart-bar'))assert.ok(+bar.getAttribute('x')+(+bar.getAttribute('width'))<=320);
  doc.body.innerHTML=chartView([{criadoEm:new Date().toISOString()}],[],'projects',new Date(),280);
  assert.equal(doc.querySelectorAll('.chart-bar').length,7);
  assert.equal(doc.querySelectorAll('tbody tr').length,7);
  dom.window.close();
});
