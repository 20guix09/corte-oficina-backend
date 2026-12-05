import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {chartData,chartView,overviewPanels} from '../public/dashboard-view.js';

test('painel usa datas reais de criação e não transforma atualização em novo projeto',()=>{
  const now=new Date(2026,11,5,13),stamp=days=>new Date(2026,11,5-days,9).toISOString();
  const projects=[{criadoEm:stamp(0)},{criadoEm:stamp(0)},{criadoEm:stamp(6)},
    {criadoEm:stamp(7)},{criadoEm:stamp(-1)},{atualizadoEm:stamp(0)},{criadoEm:'inválido'}];
  const before=structuredClone(projects),data=chartData(projects,[],'projects',now);
  assert.equal(data.values.length,7);assert.equal(data.total,3);
  assert.equal(data.values[0].value,1);assert.equal(data.values.at(-1).value,2);
  assert.deepEqual(projects,before);
});

test('gráfico de sobras converte mm² em m² e soma apenas material disponível válido',()=>{
  const scraps=[{status:'disponivel',espessura:15,comprimento:1000,largura:500},
    {status:'disponivel',espessura:15,comprimento:1000,largura:1000},
    {status:'reservado',espessura:15,comprimento:2000,largura:1000},
    {status:'utilizado',espessura:18,comprimento:2000,largura:1000},
    {status:'disponivel',espessura:18,comprimento:-1,largura:1000}];
  assert.deepEqual(chartData([],scraps,'scraps').values,[{label:'15 mm',value:1.5}]);
  const many=Array.from({length:20},(_,i)=>({status:'disponivel',espessura:i+1,comprimento:1000,largura:1000}));
  const data=chartData([],many,'scraps');assert.equal(data.total,20);
  assert.equal(data.values.at(-1).label,'Outras');assert.equal(data.values.at(-1).value,8);
});

test('estados vazios não fabricam produtividade e o resumo escapa conteúdo dos projetos',()=>{
  const empty=chartView([],[],'scraps');assert.match(empty,/Nenhuma sobra disponível/);
  const dom=new JSDOM(overviewPanels({projects:[{id:'x" onmouseover="alert(1)',nome:'<img src=x onerror=alert(1)>',atualizadoEm:new Date().toISOString()}],scraps:[],canEdit:false}));
  assert.equal(dom.window.document.querySelectorAll('img,[onerror],[onmouseover]').length,0);
  assert.equal(dom.window.document.querySelector('#quick-project'),null);
  assert.equal(dom.window.document.querySelector('.availability-ring strong').textContent,'—');
  assert.match(dom.window.document.body.textContent,/<img/);dom.window.close();
});

test('busca do cabeçalho e abas do gráfico preservam filtros e reaproveitam os dados carregados',async t=>{
  const dom=new JSDOM(readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),{url:'http://localhost'});
  const originals={window:globalThis.window,document:globalThis.document,FormData:globalThis.FormData,fetch:globalThis.fetch,confirm:globalThis.confirm};
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,FormData:dom.window.FormData,confirm:()=>true});
  dom.window.matchMedia=()=>({matches:true});
  const stamp=new Date().toISOString(),calls=[];
  const data={user:{id:'u',name:'Admin',company:'Pontual',role:'admin'},machine:{},materials:[],scraps:[],
    projects:[{id:'a',nome:'Cozinha Alpha',cliente:'Cliente A',criadoEm:stamp,atualizadoEm:stamp},
      {id:'b',nome:'Quarto Beta',cliente:'Cliente B',criadoEm:stamp,atualizadoEm:stamp}]};
  globalThis.fetch=async url=>{calls.push(url);assert.equal(url,'/api/workspace');return new Response(JSON.stringify({dados:data}),{headers:{'content-type':'application/json'}});};
  t.after(()=>{dom.window.close();Object.assign(globalThis,originals);});
  await import('../public/app.js?dashboard-interactions');
  const $=s=>document.querySelector(s);
  document.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));
  assert.equal(document.activeElement.id,'workspace-search-input');
  $('#workspace-search-input').value='Alpha';
  await $('#workspace-search').onsubmit(new dom.window.Event('submit',{cancelable:true}));
  assert.equal(document.querySelectorAll('#project-rows tr').length,1);
  assert.match($('#project-rows').textContent,/Alpha/);
  $('[data-chart-metric=scraps]').click();assert.match($('#dashboard-chart').textContent,/Área disponível/);
  assert.equal($('#search-project').value,'Alpha');assert.equal(calls.length,1);
  $('#dashboard-scraps').click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok($('#stock-rows'));
  $('#workspace-search-input').value='Beta';
  await $('#workspace-search').onsubmit(new dom.window.Event('submit',{cancelable:true}));
  assert.match($('#project-rows').textContent,/Beta/);assert.doesNotMatch($('#project-rows').textContent,/Alpha/);
  assert.equal(calls.length,1);
});
