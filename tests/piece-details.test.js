import test from 'node:test';
import assert from 'node:assert/strict';
import {edgeLegend} from '../public/piece-details.js';
import {piece} from '../src/validation.js';
import {parsePromob} from '../src/xml.js';
import {readFileSync} from 'node:fs';
import {optimize,reorientBoard,validatePlan} from '../src/engine.js';
import {buildReport} from '../public/report.js';
import {labelData,renderLabelsPdf} from '../src/services/labels.js';
const line={id:'p',codigo:'P',descricao:'Porta',largura:400,comprimento:300,espessura:18,quantidade:3,material:'MDF',acabamento:'Carvalho',giroPermitido:false,modulo:'6293 — Bancada aberta',fitas:{superior:'Carvalho Hanover',direita:'Branco',inferior:'Carvalho Hanover',esquerda:''}};
const stock={id:'m',source:'material',material:'MDF',acabamento:'Carvalho',espessura:18,comprimento:1000,largura:800,custo:100,refilos:{esquerda:15,direita:15,superior:15,inferior:15}};
const machine={serra:5,corteMaximo:2800,fases:6,minimoRetalhoLargura:100,minimoRetalhoComprimento:200};
const input={lines:[line],materials:[stock],scraps:[],machine,attempts:16};
test('fitas por lado geram legenda estável sem confundir com o material da chapa',()=>{
 const clean=piece(line);assert.equal(clean.modulo,line.modulo);assert.deepEqual(clean.fitas,line.fitas);
 const legend=edgeLegend(clean.fitas);assert.deepEqual(legend.names,[{codigo:'B1',nome:'Carvalho Hanover'},{codigo:'B2',nome:'Branco'}]);
 assert.equal(legend.sides.inferior,'B1');assert.equal(legend.sides.esquerda,'');
 assert.throws(()=>piece({...line,fitas:{superior:'X'.repeat(41)}}),/40 caracteres/);
});
test('módulo e fita preservam lados originais na etiqueta e no snapshot',async()=>{
 const plan={...optimize(input),pecasSnapshot:[line],projectVersion:1,status:'revisao'};
 const report=buildReport(plan,{nome:'Projeto'},[{...line,modulo:'Outro',fitas:{}}],'Pontual');
 assert.ok(labelData(report).every(p=>p.modulo===line.modulo&&p.fitas.direita==='Branco'));
 const pdf=await renderLabelsPdf(report);assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,3);
});
test('primeiro corte horizontal/vertical reorganiza uma chapa preservando demais chapas e veio',()=>{
 const lines=[line,{...line,id:'q',quantidade:1,acabamento:'Rosa'}],materials=[stock,{...stock,id:'rosa',acabamento:'Rosa'}];
 const baselinePlan=optimize({...input,lines,materials});
 const id=baselinePlan.boards[0].id;
 for(const eixo of ['x','y']){
  const plan=reorientBoard({...input,lines,materials,baselinePlan,reorientar:{chapa:id,eixo}});
  assert.equal(plan.boards[0].tree.eixo,eixo);
  assert.equal(plan.boards[0].primeiroCorte,eixo);
  assert.deepEqual(plan.boards.slice(1),baselinePlan.boards.slice(1));
  assert.equal(plan.boards[0].pieces.length,3);
  assert.ok(plan.boards[0].pieces.every(p=>p.w===400&&p.h===300));
  validatePlan(plan,lines);
  assert.equal(validatePlan(plan,lines).boards[0].tree.eixo,eixo,'Reconstrução manual mantém direção');
 }
});
test('direção impossível pelo alcance é recusada e não modifica plano anterior',()=>{
 const machine2={...machine,corteMaximo:1000};const wider={...stock,comprimento:1500};
 const baselinePlan=optimize({...input,machine:machine2,materials:[wider]});const before=structuredClone(baselinePlan);
 assert.throws(()=>reorientBoard({...input,machine:machine2,materials:[wider],baselinePlan,reorientar:{chapa:baselinePlan.boards[0].id,eixo:'y'}}),/Não foi encontrado/);
 assert.deepEqual(baselinePlan,before);
});

test('importação aproveita descrição do módulo pai sem inventar cor de fita ou lado',()=>{
 const xml=readFileSync(new URL('../exemplos/projeto-conferencia.xml',import.meta.url),'utf8');
 const nested=xml.replace(/(<ITEMS>)/,'$1<ITEM DESCRIPTION="Bancada aberta"><ITEMS>').replace('</ITEMS>','</ITEMS></ITEM></ITEMS>');
 const pieces=parsePromob(nested);
 assert.ok(pieces.every(p=>p.modulo==='Bancada aberta'));
 assert.ok(pieces.every(p=>Object.values(p.fitas).every(v=>v==='')));
});
