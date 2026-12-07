import test from "node:test";
import assert from "node:assert/strict";
import { placementError, findFreePosition, resolveDragPosition } from "../public/placement.js";
const board = () => ({stock:{comprimento:1000,largura:800,refilos:{esquerda:15,direita:20,superior:10,inferior:25}},
  pieces:[{unitId:"a",x:15,y:10,w:200,h:150}]});
test("edição bloqueia sobreposição, contato e vão inferior à serra, incluindo casas decimais",()=>{
  const b=board(), machine={serra:4.2};
  const c={unitId:"b",x:100,y:10,w:100,h:100};
  for(const x of [100,215,219.199]) assert.match(placementError(b,{...c,x},machine),/sobreposição/);
  assert.equal(placementError(b,{...c,x:219.2},machine),null);
  assert.equal(placementError(b,{...c,x:15,y:164.2},machine),null);
  assert.match(placementError(b,{...c,x:15,y:164.199},machine),/sobreposição/);
  assert.equal(placementError(b,b.pieces[0],machine,"a"),null);
  assert.match(placementError(b,{...c,x:215.1,y:160.1},machine),/sobreposição/);
  assert.equal(placementError(b,{...c,x:220}, {serra:5}),null);
  assert.match(placementError(b,{...c,x:220}, {serra:6}),/6 mm/);
});

test("arraste encaixa no vão exato da serra e desliza junto às bordas sem exigir precisão do mouse",()=>{
  const b=board(),m={serra:4.2},p={unitId:"b",x:400,y:300,w:100,h:100};b.pieces.push(p);
  assert.deepEqual(resolveDragPosition(b,p,218,11,m,{tolerance:8}),{x:219.2,y:10});
  assert.equal(resolveDragPosition(b,p,218,11,m,{tolerance:8,snap:false}),null);
  assert.deepEqual(resolveDragPosition(b,p,-8,300,m),{x:15,y:300});
  const moved=resolveDragPosition(b,p,9000,9000,m);
  assert.deepEqual(moved,{x:880,y:675});
  assert.equal(placementError(b,{...p,...moved},m,p.unitId),null);
  const right={unitId:"c",x:219.2,y:10,w:100,h:100};b.pieces.push(right);
  const slide=resolveDragPosition(b,b.pieces[0],14,300,m,{tolerance:8});
  assert.deepEqual(slide,{x:15,y:300});
});

test("alinhamento não reduz a serra nem invade peças em posições aleatórias",()=>{
  const b=board(),m={serra:5},p={unitId:"moving",x:500,y:500,w:120,h:80};
  b.pieces.push(p,{unitId:"c",x:400,y:10,w:100,h:300},{unitId:"d",x:15,y:400,w:300,h:120});
  let seed=42,valid=0;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  for(let i=0;i<3000;i++) {
    const result=resolveDragPosition(b,p,random()*1200-100,random()*1000-100,m,{tolerance:4+random()*40,snap:i%2===0});
    if(result) {valid++;assert.equal(placementError(b,{...p,...result},m,p.unitId),null);}
  }
  assert.ok(valid>1500);
});
test("edição respeita os quatro refilos e não permite giro invadindo outra peça",()=>{
  const b=board(), m={serra:5}, c={x:400,y:300,w:100,h:100};
  for(const props of [{x:14.999},{y:9.999},{x:880.001},{y:675.001}])
    assert.match(placementError(b,{...c,...props},m),/área útil/);
  assert.equal(placementError(b,{...c,x:880,y:675},m),null);
  b.pieces.push({unitId:"b",x:15,y:165,w:200,h:100});
  assert.match(placementError(b,{...b.pieces[0],w:150,h:200},m,"a"),/sobreposição/);
  assert.match(placementError(b,{...c,x:NaN},m),/válidas/);
});
test("inserção e transferência procuram posição livre e retornam sem modificar chapa cheia",()=>{
  const b=board(),before=structuredClone(b),m={serra:5};
  const p=findFreePosition(b,[{w:200,h:150}],m);
  assert.deepEqual(p,{x:220,y:10,w:200,h:150});
  assert.equal(placementError(b,p,m),null);
  assert.deepEqual(b,before);
  b.pieces=[{unitId:"full",x:15,y:10,w:965,h:765}];
  const full=structuredClone(b);
  assert.equal(findFreePosition(b,[{w:10,h:10}],m),null);
  assert.deepEqual(b,full);
});
