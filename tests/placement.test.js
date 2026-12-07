import test from "node:test";
import assert from "node:assert/strict";
import { placementError, findFreePosition } from "../public/placement.js";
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
