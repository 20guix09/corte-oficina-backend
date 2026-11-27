import test from "node:test";
import assert from "node:assert/strict";
import {importOrientation,pieceShapes,materialKey} from "../public/domain.js";
import {piece} from "../src/validation.js";

test("Y/N ficam restritos à convenção Pontual, sem confundir orientação com giro livre", () => {
  const stock={giroPadrao:true};
  for(const [flag,angle] of [["Y",90],["N",0],[" y ",90]]) {
    assert.deepEqual(importOrientation({orientacaoXml:flag},stock,"pontual"),{rotacaoFixa:angle,giroPermitido:false,giroOrigem:"xml"});
  }
  assert.equal(importOrientation({orientacaoXml:"Y"},stock).giroPermitido,false);
  assert.equal(importOrientation({orientacaoXml:"Y"},stock).rotacaoFixa,0);
  for(const flag of ["NONE",""]) assert.equal(importOrientation({orientacaoXml:flag},stock).giroPermitido,true);
  assert.equal(importOrientation({orientacaoXml:"DESCONHECIDO"},stock,"pontual").giroPermitido,false);
  const original={largura:100,comprimento:200,rotacaoFixa:90,giroPermitido:false,material:"MDF",acabamento:"Rosa",espessura:15};
  assert.deepEqual(pieceShapes(original),[{w:200,h:100}]);
  assert.notEqual(materialKey(original),materialKey({...original,acabamento:"Branco"}));
  assert.throws(()=>piece({...original,codigo:"P",descricao:"Peça",quantidade:1,rotacaoFixa:45}),/0 ou 90/);
});
