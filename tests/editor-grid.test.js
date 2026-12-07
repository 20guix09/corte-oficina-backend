import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { drawBoard,setupDrag } from "../public/editor.js";
import { placementError,resolveDragPosition } from "../public/placement.js";
const stock={comprimento:1000,largura:800,refilos:{esquerda:15,direita:15,superior:15,inferior:15}};
const moving={unitId:"a",x:15,y:15,w:200,h:100};
const sample=()=>({stock,pieces:[{...moving},{unitId:"b",x:220,y:15,w:200,h:100}]});

test("grade usa padrões leves, respeita refilos e fica fora dos desenhos de relatório",()=>{
  const b=sample(),before=structuredClone(b),dom=new JSDOM(drawBoard(b,null,null,String,{gridStep:50}));
  const grid=dom.window.document.querySelector('[data-editor-grid]');
  assert.equal(grid.getAttribute('x'),'15');assert.equal(grid.getAttribute('width'),'970');
  assert.equal(grid.getAttribute('pointer-events'),'none');
  assert.equal(dom.window.document.querySelectorAll('pattern').length,2);
  assert.equal(dom.window.document.querySelector('pattern').getAttribute('width'),'50');
  assert.doesNotMatch(drawBoard(b,null,null,String),/data-editor-grid/);
  assert.doesNotMatch(drawBoard(b,null,null,String,{gridStep:0}),/data-editor-grid/);
  assert.deepEqual(b,before);dom.window.close();
});

test("arraste mantém a última posição livre, aceita novo movimento e cancela sem salvar",()=>{
  const b=sample(),m={serra:5},dom=new JSDOM(drawBoard(b,null,null,String,{gridStep:50}));
  const svg=dom.window.document.querySelector('svg'),rect=svg.querySelector('[data-unit="a"]');
  const saved=globalThis.DOMPoint;globalThis.DOMPoint=class{constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
  const moves=[],previews=[];
  try {
    svg.getScreenCTM=()=>({inverse:()=>({a:1,b:0,c:0,d:1})});svg.setPointerCapture=()=>{};
    setupDrag(svg,b,()=>{},(...args)=>moves.push(args),(id,x,y)=>!placementError(b,{...moving,x,y},m,id),
      {resolve:(p,x,y,o)=>resolveDragPosition(b,p,x,y,m,o),onPreview:p=>previews.push(p)});
    const fire=(el,type,x,y,options={})=>el.dispatchEvent(new dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,...options}));
    fire(rect,'pointerdown',20,20);
    fire(svg,'pointermove',18,205);assert.equal(rect.parentElement.getAttribute('transform'),'translate(0 185)');
    fire(svg,'pointermove',225,20);assert.equal(rect.parentElement.getAttribute('transform'),'translate(0 185)');
    assert.equal(previews.at(-1).blocked,true);
    fire(svg,'pointerup',225,20);assert.deepEqual(moves,[['a',15,200]]);
    assert.equal(rect.parentElement.hasAttribute('transform'),false);
    fire(rect,'pointerdown',20,20);fire(svg,'pointermove',20,305);fire(svg,'pointercancel',20,305);
    assert.equal(moves.length,1);assert.equal(rect.parentElement.hasAttribute('transform'),false);
    fire(rect,'pointerdown',20,20);fire(svg,'pointermove',20,305);fire(svg,'lostpointercapture',20,305);
    assert.equal(moves.length,1);
  } finally {globalThis.DOMPoint=saved;dom.window.close();}
});

test("apenas selecionar preserva coordenadas de três casas decimais",()=>{
  const b=sample();b.pieces[0].x=15.123;
  const dom=new JSDOM(drawBoard(b,null,null,String)),svg=dom.window.document.querySelector('svg'),rect=svg.querySelector('rect.part');
  const saved=globalThis.DOMPoint;globalThis.DOMPoint=class{constructor(x,y){this.x=x;this.y=y;}matrixTransform(){return this;}};
  try {
    svg.getScreenCTM=()=>({inverse:()=>({})});svg.setPointerCapture=()=>{};
    let move;setupDrag(svg,b,()=>{},(...args)=>{move=args;});
    rect.dispatchEvent(new dom.window.MouseEvent('pointerdown',{bubbles:true,clientX:50,clientY:50}));
    svg.dispatchEvent(new dom.window.MouseEvent('pointerup',{bubbles:true,clientX:50,clientY:50}));
    assert.deepEqual(move,['a',15.123,15]);
  } finally {globalThis.DOMPoint=saved;dom.window.close();}
});
