import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {machineView,bindMachineHelp} from '../public/machine-view.js';
const machine={nome:'SCM Titanium — conferir parâmetros',perfilCadastros:'pontual',serra:5,corteMaximo:2800,fases:6,minimoRetalhoLargura:200,minimoRetalhoComprimento:400};

test('ajuda funciona por foco, teclado e toque sem enviar o formulário',()=>{
  const dom=new JSDOM(machineView(machine,true)),doc=dom.window.document,form=doc.querySelector('form');
  bindMachineHelp(form);let submissions=0;form.addEventListener('submit',e=>{e.preventDefault();submissions++;});
  const buttons=[...form.querySelectorAll('.help-toggle')],tip=button=>doc.getElementById(button.getAttribute('aria-controls'));
  buttons[0].focus();assert.equal(buttons[0].getAttribute('aria-expanded'),'true');assert.equal(tip(buttons[0]).hidden,false);
  buttons[0].dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(tip(buttons[0]).hidden,true);
  buttons[1].click();assert.equal(tip(buttons[1]).hidden,false);buttons[1].click();assert.equal(tip(buttons[1]).hidden,true);
  buttons[0].click();buttons[2].click();assert.equal(tip(buttons[0]).hidden,true);assert.equal(tip(buttons[2]).hidden,false);
  doc.querySelector('input').click();assert.equal(tip(buttons[2]).hidden,true);assert.equal(submissions,0);
  assert.match(doc.querySelector('#help-convention').textContent,/inferida.*conferência do operador/);
  assert.match(doc.querySelector('.machine-validation-note details').textContent,/pinças.*não são simulados/);
  dom.window.close();
});

test('formulário preserva parâmetros de corte e controlador e leitura de unidades sem liberar edição a outro perfil',()=>{
  const dom=new JSDOM(machineView({...machine,nome:'Perfil <teste>'},true)),form=dom.window.document.querySelector('form');
  const data=Object.fromEntries(new dom.window.FormData(form));
  for(const [key,value] of Object.entries(machine))assert.equal(data[key],key==='nome'?'Perfil <teste>':String(value));
  assert.equal(form.querySelectorAll('input[type=number]').length,9);
  assert.equal(data.refiloInterno,'5');assert.equal(data.restoFase,'2.1');assert.equal(data.fasesMaquina,'6');assert.equal(data.empilhamentoMaximo,'60');
  assert.equal(form.querySelectorAll('.input-unit').length,7);
  form.querySelectorAll('input[type=number]').forEach(input=>{
    assert.ok(input.labels.length);
    if(!['fases','fasesMaquina'].includes(input.name))assert.equal(dom.window.document.getElementById(input.getAttribute('aria-describedby')).textContent,'mm');
  });
  dom.window.close();
  const readonly=new JSDOM(machineView(machine,false)),doc=readonly.window.document;
  assert.equal(doc.querySelector('#save-machine'),null);
  assert.equal(doc.querySelector('select').disabled,true);
  assert.ok([...doc.querySelectorAll('input')].every(input=>input.readOnly));
  assert.ok([...doc.querySelectorAll('.help-toggle')].every(button=>!button.disabled));readonly.window.close();
});
