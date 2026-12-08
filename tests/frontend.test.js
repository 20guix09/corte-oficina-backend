import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { optimize } from "../src/engine.js";
// Teste de DOM com API simulada: não usa credenciais nem uma sessão de navegador.
test("telas de projeto e editor: selecionar, mover, desfazer e salvar revisão", async () => {
  const dom = new JSDOM(
    readFileSync(new URL("../public/index.html", import.meta.url), "utf8"),
    { url: "http://localhost:3000" },
  );
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  globalThis.DOMPoint = class {
    constructor(x, y) {
      this.x = x;
      this.y = y;
    }
    matrixTransform() {
      return this;
    }
  };
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  globalThis.FormData = dom.window.FormData;
  globalThis.confirm = () => true;
  const project = {
      id: "pr",
      nome: "Cozinha teste",
      cliente: "Cliente teste",
      pedido: "123",
      versao: 2,
      atualizadoEm: new Date().toISOString(),
    },
    piece = {
      id: "p",
      codigo: "PORTA",
      descricao: "Porta teste",
      observacao: 'Conferir <lado> & fita',
      modulo:'Bancada aberta',fitas:{superior:'Branco',direita:'Beige Matt'},
      largura: 400,
      comprimento: 300,
      quantidade: 2,
      material: "MDF",
      acabamento: "Branco",
      espessura: 15,
      giroPermitido: false,
    };
  const material = {
    id: "m",
    versao: 1,
    material: "MDF",
    acabamento: "Branco",
    espessura: 15,
    comprimento: 2750,
    largura: 1850,
    custo: 500,
    refilos: { esquerda: 15, direita: 15, superior: 15, inferior: 15 },
  };
  const machine = {
    versao: 1,
    serra: 5,
    fases: 6,
    corteMaximo: 2800,
    minimoRetalhoLargura: 200,
    minimoRetalhoComprimento: 400,
  };
  let plans = [];
  let savedBody, savedPiece;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    let result;
    if (url === "/api/workspace" || url === "/api/workspace?projeto=pr") result = {dados:{
      user:{name:"Teste",role:"admin",company:"Oficina teste"},projects:[project],materials:[material],scraps:[],machine,
      ...(url.includes("?") ? {project,pieces:[piece],plans,prepareCatalog:false} : {}),
    }};
    else if (url === "/api/auth/me")
      result = {
        dados: { name: "Teste", role: "admin", company: "Oficina teste" },
      };
    else if (url === "/api/materiais") result = { dados: [material] };
    else if (url === "/api/retalhos") result = { dados: [] };
    else if (url === "/api/maquina") result = { dados: machine };
    else if (url === "/api/projetos") result = { dados: [project] };
    else if (url === "/api/projetos/pr") result = { dados: project };
    else if (url === "/api/projetos/pr/preparar-chapas")
      result = { dados: [material], criadas: 0, reutilizadas: 1 };
    else if (url === "/api/projetos/pr/pecas/p" && options.method === "PUT") {
      savedPiece = JSON.parse(options.body); Object.assign(piece,savedPiece); result = {dados:piece};
    }
    else if (url === "/api/projetos/pr/pecas") result = { dados: [piece] };
    else if (url === "/api/projetos/pr/planos") result = { dados: plans };
    else if (url === "/api/projetos/pr/otimizar") {
      const p = {
        ...optimize({
          lines: [piece],
          materials: [material],
          scraps: [],
          machine,
          attempts: 2,
        }),
        id: "plan1",
        versao: 1,
        projectVersion: 2,
        status: "revisao",
      };
      plans = [p];
      result = { dados: p };
    } else if (
      url === "/api/projetos/pr/planos/plan1" &&
      options.method === "PUT"
    ) {
      savedBody = JSON.parse(options.body);
      const p = {
        ...plans[0],
        id: "plan2",
        boards: savedBody.boards.map((b) => ({
          ...b,
          stock: { ...material, source: "material" },
        })),
      };
      plans.push(p);
      result = { dados: p };
    } else throw new Error("API inesperada " + url);
    return Response.json(result);
  };
  const tick = () => new Promise((r) => setTimeout(r, 20)),
    el = (s) => document.querySelector(s);
  try {
    await import("../public/app.js");
    assert.match(el("h1").textContent, /^(Bom dia|Boa tarde|Boa noite), Teste$/);
    assert.ok(el("#project-rows"));
    el("[data-open]").click();
    await tick();
    assert.match(el("h1").textContent, /Cozinha/);
    el("[data-edit-piece]").click();
    assert.equal(el('[name=observacao]').value,'Conferir <lado> & fita');
    assert.equal(el('[name=observacao]').maxLength,120);
    assert.equal(el('[name=modulo]').value,'Bancada aberta');
    assert.equal(el('[name=fita_direita]').value,'Beige Matt');
    el('[data-edge-side=inferior]').click();
    el('[data-edge-finish]').value='Beige Matt';
    el('[data-edge-finish]').dispatchEvent(new dom.window.Event('change'));
    el('#modal-form').requestSubmit(el('#modal-form button[type=submit]'));
    await tick();
    assert.deepEqual(savedPiece.fitas,{superior:'Branco',direita:'Beige Matt',inferior:'Beige Matt',esquerda:''});
    el('[data-edit-piece]').click();
    assert.equal(el('[name=fita_inferior]').value,'Beige Matt');
    el('[data-edge-side=direita]').click();
    el('[data-edge-finish]').value='';
    el('[data-edge-finish]').dispatchEvent(new dom.window.Event('change'));
    el('#cancel-modal').click();
    el('[data-edit-piece]').click();
    assert.equal(el('[name=fita_direita]').value,'Beige Matt');
    el('#cancel-modal').click();
    el("#optimize").click();
    el("#modal-form [name=tentativas]").value = "2";
    el("#modal-form").requestSubmit(el("#modal-form button[type=submit]"));
    await tick();
    assert.match(el("h1").textContent, /Editor/);
    assert.equal(document.querySelectorAll("#board-svg rect.part").length, 2);
    assert.ok(el("#save-plan"));
    el('#change-first-cut').click();
    assert.ok(el('[name=primeiroCorte]'));
    el('#cancel-modal').click();
    const svg = el("#board-svg"),
      part = el("#board-svg rect.part");
    svg.getScreenCTM = () => ({ inverse: () => ({}) });
    svg.setPointerCapture = () => {};
    part.dispatchEvent(
      new dom.window.MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 100,
        clientY: 100,
      }),
    );
    svg.dispatchEvent(
      new dom.window.MouseEvent("pointerup", {
        bubbles: true,
        clientX: 100,
        clientY: 100,
      }),
    );
    assert.equal(el("#board-svg"), svg, "Selecionar uma peça preserva o desenho e a navegação do editor");
    assert.ok(el("#position-form"));
    assert.equal(el("#rotate").disabled, true);
    const selectedId=part.dataset.unit;
    const other=plans[0].boards[0].pieces.find(p=>p.unitId!==selectedId);
    const originalPosition={x:Number(el('#position-form [name=x]').value),y:Number(el('#position-form [name=y]').value)};
    for(const position of [{x:other.x,y:other.y},{x:other.x+other.w+4.99,y:other.y},{x:-1,y:1000}]) {
      el('#position-form [name=x]').value=String(position.x);
      el('#position-form [name=y]').value=String(position.y);
      el('#position-form').requestSubmit(el('#position-form button'));
      assert.equal(Number(el('#position-form [name=x]').value),originalPosition.x);
      assert.equal(Number(el('#position-form [name=y]').value),originalPosition.y);
      assert.equal(el('#undo').disabled,true,"Tentativa recusada não entra no histórico");
    }
    // Soltar sobre a outra peça preserva a posição e não torna o plano editado.
    const dragSvg=el('#board-svg'),dragPart=dragSvg.querySelector(`[data-unit="${selectedId}"]`);
    dragSvg.getScreenCTM=()=>({inverse:()=>({})});dragSvg.setPointerCapture=()=>{};
    dragPart.dispatchEvent(new dom.window.MouseEvent('pointerdown',{bubbles:true,clientX:originalPosition.x,clientY:originalPosition.y}));
    dragSvg.dispatchEvent(new dom.window.MouseEvent('pointermove',{bubbles:true,clientX:other.x,clientY:other.y}));
    assert.equal(dragPart.parentElement.hasAttribute('transform'),false);
    dragSvg.dispatchEvent(new dom.window.MouseEvent('pointerup',{bubbles:true,clientX:other.x,clientY:other.y}));
    assert.equal(el('#undo').disabled,true);
    assert.equal(Number(el('#position-form [name=x]').value),originalPosition.x);
    el("#position-form [name=y]").value = "1000";
    el("#position-form").requestSubmit(el("#position-form button"));
    assert.match(document.body.textContent, /Alterações não validadas/);
    el("#undo").click();
    await tick();
    assert.notEqual(el("#position-form [name=y]").value, "1000");
    el("#redo").click();
    await tick();
    assert.equal(el("#position-form [name=y]").value, "1000");
    el('#add-board').click();
    el('#modal-form').requestSubmit(el('#modal-form button[type=submit]'));
    await tick();
    let confirmations=0,answer=false;
    globalThis.confirm=()=>{confirmations++;return answer;};
    el('#editor-prev').click();await tick();
    assert.equal(el('#board-select').value,'0');
    assert.equal(confirmations,0,"Chapa sem alterações não pergunta");
    el('#editor-next').click();await tick();
    assert.equal(confirmations,1);assert.equal(el('#board-select').value,'0');
    el('#board-select').value='1';el('#board-select').dispatchEvent(new dom.window.Event('change'));
    assert.equal(confirmations,2);assert.equal(el('#board-select').value,'0',"Cancelar restaura o seletor");
    answer=true;el('#editor-next').click();await tick();
    assert.equal(confirmations,3);assert.equal(el('#board-select').value,'1');
    el('#editor-prev').click();await tick();el('#editor-next').click();await tick();
    assert.equal(confirmations,3,"Navegar sem outra alteração não repete a pergunta");
    el('#remove-board').click();await tick();
    el("#save-plan").click();
    await tick();
    assert.ok(savedBody.boards[0].pieces.some((p) => p.y === 1000));
    assert.equal(savedBody.versao, 1);
    assert.ok(!document.body.textContent.includes("Alterações não validadas"));
    assert.equal(el("#export-plan").disabled, true);
    assert.ok(el("#print-plan"));
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.FormData;
    delete globalThis.confirm;
    delete globalThis.DOMPoint;
  }
});
