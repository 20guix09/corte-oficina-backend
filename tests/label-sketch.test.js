import test from 'node:test';
import assert from 'node:assert/strict';
import {labelData, labelSketch, renderLabelsPdf} from '../src/services/labels.js';
import {piece} from '../src/validation.js';

const report = {company:'Pontual Móveis',project:{nome:'Cozinha de demonstração',cliente:'Exemplo',pedido:'123'},importado:{},projectVersion:1,status:'Em revisão',dateLabel:'08/12/2026',boards:[{numero:1,stock:{material:'MDF',acabamento:'Branco',espessura:18},pieces:[{unitId:'a',identificacao:'AA1',codigo:'264',descricao:'Tamponamento inferior',larguraOriginal:2550,comprimentoOriginal:120,w:120,h:2550,bordas:'Não informadas'}]}]};

test('desenho preserva proporção e medidas originais de uma peça girada',()=>{
  const p=labelData(report)[0],shape=labelSketch(p.largura,p.comprimento);
  assert.equal(p.giro,true);
  assert.equal(shape.w/shape.h,2550/120);
  assert.ok(shape.w>shape.h);
  for(const [w,h] of [[600,400],[400,600],[500,500],[1,2800],[2800,1],[62.21,7.99]]) {
    const s=labelSketch(w,h);
    assert.ok(Math.abs(s.w/s.h-w/h)<1e-8);
    assert.ok(s.x>=207 && s.y>=79 && s.x+s.w<=271.000001 && s.y+s.h<=119.000001);
  }
  assert.throws(()=>labelSketch(NaN,400),/inválidas/);
  assert.throws(()=>labelSketch(0,400),/inválidas/);
});

test('etiquetas com desenho continuam com uma página 100 x 60 mm por unidade e não alteram o plano',async()=>{
  const copy=structuredClone(report);
  for(const [i,[w,h]] of [[600,400],[400,600],[500,500],[2800,1]].entries()) copy.boards[0].pieces.push({...copy.boards[0].pieces[0],unitId:'p'+i,larguraOriginal:w,comprimentoOriginal:h,w,h});
  const before=structuredClone(copy);
  const pdf=await renderLabelsPdf(copy),content=pdf.toString('latin1');
  assert.equal((content.match(/\/Type \/Page\b/g)||[]).length,5);
  assert.equal((content.match(/\/MediaBox \[0 0 283\.464567 170\.07874\]/g)||[]).length,5);
  assert.deepEqual(copy,before);
});

test('observação é opcional, limitada e repetida nas etiquetas de cada unidade',async()=>{
  const input={codigo:'A',descricao:'Porta',largura:400,comprimento:600,espessura:18,quantidade:2,material:'MDF',acabamento:'Branco'};
  assert.equal(piece(input).observacao,'');
  assert.equal(piece({...input,observacao:'  Furar lado direito  '}).observacao,'Furar lado direito');
  assert.throws(()=>piece({...input,observacao:'A'.repeat(121)}),/120 caracteres/);
  assert.throws(()=>piece({...input,observacao:{}}),/120 caracteres/);
  for(const note of ['Furar lado direito','W'.repeat(120),'Conferir a fita e a face aparente antes de furar. '.repeat(2)]) {
    const copy=structuredClone(report);copy.boards[0].pieces[0].observacao=note;
    copy.boards[0].pieces.push({...copy.boards[0].pieces[0],unitId:'segunda'});
    assert.deepEqual(labelData(copy).map(p=>p.observacao),[note,note]);
    const pdf=await renderLabelsPdf(copy);
    assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,2,'A observação não cria folhas extras');
  }
});
