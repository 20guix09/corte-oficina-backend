import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {enhancePasswords} from '../public/password-visibility.js';

test('cada senha alterna de forma independente sem alterar valor, seleção, validação ou envio',()=>{
  const dom=new JSDOM('<form><label>Senha atual<input name="atual" type="password" required autocomplete="current-password"></label><label>Nova senha<input name="nova" type="password" minlength="10" autocomplete="new-password"></label></form>');
  const {document,FormData}=dom.window,form=document.querySelector('form');
  const [current,next]=form.querySelectorAll('input');
  current.value='  Senha atual!  ';next.value='Outra senha!';current.setSelectionRange(2,7);
  const values=[...new FormData(form)];let submitted=0;
  form.addEventListener('submit',e=>{e.preventDefault();submitted++;});
  enhancePasswords(form);
  const [a,b]=form.querySelectorAll('[data-password-toggle]');
  assert.equal(a.getAttribute('aria-label'),'Mostrar senha atual');
  assert.equal(a.getAttribute('aria-controls'),current.id);
  a.click();
  assert.equal(current.type,'text');assert.equal(next.type,'password');
  assert.equal(current.selectionStart,2);assert.equal(current.selectionEnd,7);
  assert.equal(a.getAttribute('aria-pressed'),'true');assert.equal(a.getAttribute('aria-label'),'Ocultar senha atual');
  enhancePasswords(form);assert.equal(form.querySelectorAll('button').length,2);
  b.click();a.click();
  assert.equal(current.type,'password');assert.equal(next.type,'text');
  assert.equal(submitted,0);assert.deepEqual([...new FormData(form)],values);
  assert.equal(current.autocomplete,'current-password');assert.equal(current.required,true);
  assert.equal(next.minLength,10);
  assert.equal(document.querySelector('[value]'),null,'nenhuma senha foi copiada para atributos HTML');
  dom.window.close();
});

test('adota o botão do login e respeita campos desabilitados',()=>{
  const dom=new JSDOM('<label for="login">Senha</label><div class="input-line"><input id="login" name="senha" type="password"><button data-eye="senha">Ver</button></div><label>Convite<input type="password" disabled></label>');
  const root=dom.window.document.body,button=root.querySelector('button');
  enhancePasswords(root);enhancePasswords(root);
  assert.equal(root.querySelectorAll('button').length,2);
  assert.equal(root.querySelector('button'),button);
  assert.equal(button.type,'button');
  assert.equal(root.querySelector('.password-control button').disabled,true);
  button.click();assert.equal(root.querySelector('#login').type,'text');
  dom.window.close();
});

test('Minha conta e cadastro de equipe oferecem alternância sem chamar a API',async t=>{
  const dom=new JSDOM(readFileSync(new URL('../public/index.html',import.meta.url),'utf8'),{url:'http://localhost'});
  const saved={window:globalThis.window,document:globalThis.document,FormData:globalThis.FormData,fetch:globalThis.fetch,confirm:globalThis.confirm};
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,FormData:dom.window.FormData,confirm:()=>true});
  dom.window.matchMedia=()=>({matches:true});
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const calls=[],user={id:'u',name:'Equipe Pontual',email:'equipe@example.test',company:'Pontual',role:'admin'};
  globalThis.fetch=async (url,options={})=>{
    calls.push({url,method:options.method||'GET'});
    if(url==='/api/workspace')return Response.json({dados:{user,projects:[],materials:[],scraps:[],machine:{}}});
    if(url==='/api/equipe')return Response.json({dados:[user]});
    throw Error('API inesperada '+url);
  };
  t.after(()=>{dom.window.close();Object.assign(globalThis,saved);});
  await import('../public/app.js?password-visibility');
  const $=selector=>document.querySelector(selector);
  $('[data-nav=conta]').click();
  assert.equal(document.querySelectorAll('#password-form [data-password-toggle]').length,2);
  const initialCalls=calls.length;
  for(const name of ['atual','nova']){
    const input=$(`[name=${name}]`),button=input.parentElement.querySelector('button');
    input.value='Senha apenas do teste';button.click();assert.equal(input.type,'text');
    button.click();assert.equal(input.type,'password');
  }
  assert.equal(calls.length,initialCalls);
  $('[data-nav=equipe]').click();await new Promise(resolve=>setImmediate(resolve));
  $('#add-user').click();
  const input=$('#modal [name=senha]'),button=$('#modal [data-password-toggle]');
  assert.ok(button);input.value='Senha inicial do teste';
  button.click();assert.equal(input.type,'text');assert.equal(input.minLength,10);
  button.click();assert.equal(input.type,'password');
  assert.ok(calls.every(call=>call.method==='GET'),'revelar senha não cadastra usuário');
});
