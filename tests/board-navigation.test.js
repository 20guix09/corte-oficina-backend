import test from "node:test";
import assert from "node:assert/strict";
import { createBoardChangeGuard } from "../public/board-navigation.js";

test("confirmação depende da chapa alterada e não se repete sem uma nova alteração",()=>{
  const a={id:"a",pieces:[{unitId:"p",x:10,y:20,w:100,h:200}]}, b={id:"b",pieces:[]};
  const guard=createBoardChangeGuard();guard.reset([a,b]);
  assert.equal(guard.changed(a),false);
  a.pieces[0].color="red";assert.equal(guard.changed(a),false);
  a.pieces[0].x=30;assert.equal(guard.changed(a),true);
  assert.equal(guard.changed(b),false);
  a.pieces[0].x=10;assert.equal(guard.changed(a),false,"Desfazer a mudança dispensa confirmação");
  a.pieces[0].x=30;guard.acknowledge(a);
  assert.equal(guard.changed(a),false,"Voltar à chapa sem editar não repete a pergunta");
  a.pieces[0].y=40;assert.equal(guard.changed(a),true);
  guard.reset([a,b]);assert.equal(guard.changed(a),false,"Salvar/reabrir reinicia a comparação");
  b.pieces.push(a.pieces.pop());assert.equal(guard.changed(a),true);assert.equal(guard.changed(b),true);
});
