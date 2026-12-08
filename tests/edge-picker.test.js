import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {mountEdgePicker} from '../public/edge-picker.js';
import {edgeLegend} from '../public/piece-details.js';

function setup(fitas = {}) {
  const dom = new JSDOM('<form><input name="largura" value="600"><input name="comprimento" value="400"><select name="rotacaoFixa"><option>0</option><option>90</option></select><fieldset></fieldset><button type="submit">Salvar</button></form>');
  const doc = dom.window.document, form = doc.querySelector('form');
  mountEdgePicker(doc.querySelector('fieldset'), form, {fitas, pieces:[{fitas:{superior:'Carvalho',direita:'Branco'}}]});
  const q = s => doc.querySelector(s);
  const change = (s, value) => { q(s).value=value; q(s).dispatchEvent(new dom.window.Event('change')); };
  const data = () => Object.fromEntries(new dom.window.FormData(form));
  return {dom,doc,form,q,change,data};
}

test('seleção visual preserva lados antigos, aplica e remove acabamentos sem afetar outros lados', () => {
  const {q,change,data} = setup({superior:'Beige Matt',direita:'Branco'});
  assert.equal(data().fita_superior,'Beige Matt');
  q('[data-edge-side=direita]').click();
  assert.equal(q('[data-edge-finish]').value,'Branco');
  change('[data-edge-finish]','Carvalho');
  assert.equal(data().fita_direita,'Carvalho');
  assert.equal(data().fita_superior,'Beige Matt');
  assert.equal(q('[data-edge-side=direita]').getAttribute('aria-pressed'),'true');
  q('[data-edge-side=inferior]').click(); change('[data-edge-finish]','Carvalho');
  assert.match(q('[data-edge-side=inferior]').textContent,/B2/);
  q('[data-edge-side=superior]').click(); change('[data-edge-finish]','');
  assert.equal(data().fita_superior,'');
  assert.match(q('[data-edge-side=direita]').textContent,/B1/);
  assert.equal(data().fita_esquerda,'');
});

test('nova fita fica disponível para os outros lados e Enter aplica sem enviar o formulário', () => {
  const {dom,form,q,change,data} = setup(); let submits=0;
  form.addEventListener('submit',e=>{submits++; e.preventDefault();});
  change('[data-edge-finish]','__new__');
  q('[data-edge-name]').value='  Marrom <claro> & natural  ';
  q('[data-edge-name]').dispatchEvent(new dom.window.Event('input'));
  assert.equal(form.checkValidity(),false);
  q('[data-edge-name]').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  assert.equal(submits,0); assert.equal(form.checkValidity(),true);
  assert.equal(data().fita_superior,'Marrom <claro> & natural');
  q('[data-edge-side=esquerda]').click();
  change('[data-edge-finish]','Marrom <claro> & natural');
  assert.equal(data().fita_esquerda,data().fita_superior);
  assert.equal(q('.edge-picker-summary claro'),null);
  assert.match(q('.edge-picker-summary').textContent,/Marrom <claro> & natural/);
});

test('medidas acompanham edição; giro não remapeia as fitas da ficha e da etiqueta', () => {
  const fitas={superior:'Branco',direita:'Carvalho',inferior:'Branco',esquerda:''};
  const {dom,q,change,data} = setup(fitas);
  q('[name=largura]').value=1200; q('[name=largura]').dispatchEvent(new dom.window.Event('input'));
  assert.match(q('[data-edge-dimensions]').textContent,/1\.200 × 400 mm/);
  change('[name=rotacaoFixa]','90');
  const saved=Object.fromEntries(Object.entries(data()).filter(([k])=>k.startsWith('fita_')).map(([k,v])=>[k.slice(5),v]));
  assert.deepEqual(saved,fitas);
  assert.deepEqual(edgeLegend(saved).sides,{superior:'B1',direita:'B2',inferior:'B1',esquerda:''});
});
