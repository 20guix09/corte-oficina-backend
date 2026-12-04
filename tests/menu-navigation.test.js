import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {readFileSync} from 'node:fs';

test('menu troca sem nova consulta, ignora resposta atrasada e recarrega após salvar',async t=>{
  const dom=new JSDOM(readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),{url:'http://localhost'});
  const original={window:globalThis.window,document:globalThis.document,FormData:globalThis.FormData,fetch:globalThis.fetch,confirm:globalThis.confirm};
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,FormData:dom.window.FormData,confirm:()=>true});
  dom.window.matchMedia=()=>({matches:true});
  const clock=Date.now;let time=clock();Date.now=()=>time;
  const calls=[];let teamReply,workspaceReply,holdWorkspace=false;
  const data={user:{id:'a',name:'Admin',company:'Pontual',role:'admin'},projects:[],materials:[],scraps:[],machine:{id:'m',nome:'Perfil inicial',serra:5,corteMaximo:2800,fases:6,minimoRetalhoLargura:200,minimoRetalhoComprimento:400,versao:1}};
  const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
  globalThis.fetch=async(url,options={})=>{
    calls.push([url,options.method]);
    if(url==='/api/workspace') {
      if(holdWorkspace)return new Promise(resolve=>{workspaceReply=()=>resolve(json({dados:structuredClone(data)}));});
      return json({dados:structuredClone(data)});
    }
    if(url==='/api/equipe')return new Promise(resolve=>{teamReply=()=>resolve(json({dados:[{name:'Admin',email:'a@example.test',role:'admin'}]}));});
    if(url==='/api/maquina' && options.method==='PUT') {data.machine={...JSON.parse(options.body),versao:2};return json({dados:data.machine});}
    if(url==='/api/auth/logout')return new Response(null,{status:204});
    if(url==='/api/auth/options')return json({registrationEnabled:false});
    throw new Error('Consulta inesperada '+url);
  };
  const el=s=>document.querySelector(s),next=()=>new Promise(resolve=>setImmediate(resolve));
  const until=async check=>{for(let i=0;i<100;i++){if(check())return;await next();}throw new Error('Estado esperado não apareceu');};
  t.after(()=>{Date.now=clock;dom.window.close();Object.assign(globalThis,original);});
  await import('../public/app.js?menu-navigation');
  for(const view of ['materiais','retalhos','maquina','projetos','conta','maquina']) {
    el(`[data-nav=${view}]`).click();
    assert.equal(el('[data-nav].active').dataset.nav,view,'A tela muda no próprio clique');
  }
  assert.equal(calls.filter(([u])=>u==='/api/workspace').length,1);
  assert.equal(document.querySelector('#task-loading')?.hidden ?? true,true);
  el('[data-nav=equipe]').click();await until(()=>teamReply);
  el('[data-nav=maquina]').click();teamReply();await next();await next();
  assert.ok(el('#machine-form'));assert.equal(el('[data-nav].active').dataset.nav,'maquina');
  el('[data-nav=equipe]').click();assert.equal(el('[data-nav].active').dataset.nav,'equipe');
  assert.equal(calls.filter(([u])=>u==='/api/equipe').length,1);
  el('[data-nav=maquina]').click();
  el('[name=nome]').value='Perfil atualizado';
  el('#machine-form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  await until(()=>calls.some(([u,m])=>u==='/api/maquina'&&m==='PUT'));
  await until(()=>el('[name=nome]')?.value==='Perfil atualizado' && calls.filter(([u])=>u==='/api/workspace').length===2);
  el('[data-nav=projetos]').click();el('[data-nav=maquina]').click();
  assert.equal(el('[name=nome]').value,'Perfil atualizado');
  time+=31000;holdWorkspace=true;
  el('[data-nav=maquina]').click();await until(()=>workspaceReply);
  el('[name=nome]').value='Edição ainda não salva';
  el('[name=nome]').dispatchEvent(new dom.window.Event('input',{bubbles:true}));
  data.machine.nome='Alterado por outra pessoa';workspaceReply();await next();await next();
  assert.equal(el('[name=nome]').value,'Edição ainda não salva','Atualização em segundo plano preserva a digitação');
  el('[data-nav=projetos]').click();el('[data-nav=maquina]').click();
  assert.equal(el('[name=nome]').value,'Alterado por outra pessoa');
  workspaceReply=undefined;
  holdWorkspace=true;el('#refresh-view').click();await until(()=>workspaceReply);
  el('[data-nav=conta]').click();
  assert.ok(el('#password-form'));assert.equal(el('[data-nav].active').dataset.nav,'conta');
  el('#account-logout').click();await until(()=>el('#auth-form'));
  workspaceReply();await next();await next();assert.ok(el('#auth-form'),'Resposta anterior não reabre dados depois de sair');
});
