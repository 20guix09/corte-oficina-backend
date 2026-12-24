import {mountEdgePicker} from './edge-picker.js';
import {edgeSides} from './piece-details.js';
import {optimizationSummary,awaitOptimization,planCost} from "./optimization-view.js";
import {enhancePasswords} from "./password-visibility.js";
import {prepareResponsiveTables,observeContentWidth} from "./responsive.js";
import {chartView} from "./dashboard-view.js";
import {workspaceView,dashboardView,projectRow,stockView,stockRow,projectActions} from "./workspace-view.js";
import {machineView,bindMachineHelp} from "./machine-view.js";
import {createDataCache} from "./data-cache.js";
import {readWorkspace} from "./workspace-client.js";
import {showLoading,taskLoading,brandCompletion} from "./loading.js";
import {createUnitIndex,createReportMemo} from "./performance.js";
import {mountTable} from "./table.js";
import { requestJson, readJson } from "./api-client.js";
import { icon, themeControl } from "./interface.js";
import { mountAccess } from "./access-view.js";
import { drawBoard, setupDrag } from "./editor.js";
import { materialKey, DEFAULT_SHEET, pieceShapes } from "./domain.js";
import { placementError, findFreePosition, resolveDragPosition } from "./placement.js";
import { createBoardChangeGuard } from "./board-navigation.js";
import { materialConvention } from "./material-conventions.js";
import { buildReport, reportSections } from "./report.js";
import { mountViewport } from "./viewport.js";
import { titaniumView } from "./titanium-view.js";
const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("#modal");
const state = {
  user: null,
  dashboardMetric: "projects",
  chartWidth: 760,
  chartCleanup: null,
  view: "projetos",
  projects: [],
  materials: [],
  scraps: [],
  machine: null,
  project: null,
  pieces: [],
  plans: [],
  reference: null,
  draft: null,
  board: 0,
  selected: null,
  dirty: false,
  undo: [],
  redo: [],
  cut: null,
  viewports: new Map(),
  viewportCleanup: null,
  draftRevision: 0,
  editorGrid: 50,
  editorSnap: true,
  navOpen: false,
  menuScreen: true,
};
let navigationId = 0, sessionEpoch = 0, menuEdited = false, brandShown = false;
const workspaceCache = createDataCache(() => readWorkspace(api));
const teamCache = createDataCache(async () => (await api("/api/equipe")).dados);
app.addEventListener("input", () => { menuEdited = true; });
app.addEventListener("change", () => { menuEdited = true; });
document.addEventListener("keydown",event=>{
  const search=$("#workspace-search-input");
  if(search && !modal.open && (event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="k") {
    event.preventDefault();search.focus();
  }
});
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (n, d = 1) =>
  Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: d });
const money = (n) =>
  Number(n || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const editable = () => state.user?.role !== "operador";
const key = materialKey;
const materialHint = p => {
  const note = materialConvention(p, state.machine?.perfilCadastros);
  return (note ? `<br><small>${esc(note.texto)}</small>` : "") +
    (p.classificacao && !p.refilos ? `<br><small>${esc(p.classificacao)}</small>`:"") +
    (p.referenciaPrecoId ? '<br><small>Preço vinculado à tabela</small>' : '');
};
const unitIndex = createUnitIndex();
const units = () => unitIndex(state.pieces).units;
const unitById = id => unitIndex(state.pieces).byId.get(id);
const draftReport = createReportMemo(buildReport);
const boardChanges = createBoardChangeGuard();
const path = () => `/api/projetos/${state.project.id}`;
async function downloadFile(route, filename) {
  const response = await fetch(path() + route, {credentials: "same-origin"});
  if (!response.ok) await readJson(response);
  const url = URL.createObjectURL(await response.blob()), a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").hidden = false;
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => ($("#toast").hidden = true), 5500);
}
async function api(url, method = "GET", body) {
  const message = method === "POST" && (/\/otimizar$/.test(url) ? "Calculando alternativas de corte…" : /\/importar$/.test(url) ? "Importando e validando as peças…" : /\/planos(?:\/[^/]+)?$/.test(url) ? "Validando posições e sequência de cortes…" : "");
  const finish = message ? taskLoading(message) : () => {};
  try {
    const result = await requestJson(url, method, body);
    if (method !== "GET") { workspaceCache.clear(); teamCache.clear(); }
    return result;
  }
  catch (error) {
    if (error.status === 401 && state.user) { state.user = null; renderAuth(); }
    throw error;
  } finally { finish(); }
}

function click(id, action) {
  const el = document.getElementById(id);
  if (el)
    el.onclick = async (event) => {
      try {
        await action(event);
      } catch (e) {
        toast(e.message);
      }
    };
}
function field(name, label, value = "", type = "text", extra = "") {
  return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
}
function select(name, label, options, value) {
  return `<label>${label}<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
}
const num = (data, name) => Number(data.get(name));
function dialog(title, body, onSubmit, submit = "Salvar") {
  modal.innerHTML = `<div class="dialog-top"><h2>${esc(title)}</h2><button type="button" id="close-modal" aria-label="Fechar">×</button></div><form id="modal-form">${body}<div class="error" id="modal-error" hidden></div><div class="actions"><button class="primary" type="submit">${submit}</button><button id="cancel-modal" type="button">Cancelar</button></div></form>`;
  click("close-modal", () => modal.close());
  click("cancel-modal", () => modal.close());
  enhancePasswords(modal);
  prepareResponsiveTables(modal);
  modal.showModal();
  $("#modal-form").onsubmit = async (event) => {
    event.preventDefault();
    const button =
      event.submitter || event.target.querySelector("button[type=submit]");
    if(button.disabled)return;
    button.disabled = true;
    $("#modal-error").hidden = true;
    try {
      const after = await onSubmit(new FormData(event.target));
      modal.close();
      if (typeof after === "function") after();
    } catch (e) {
      $("#modal-error").textContent = e.message;
      $("#modal-error").hidden = false;
    } finally {
      button.disabled = false;
    }
  };
}
function resetPageScroll() { if (document.scrollingElement) document.scrollingElement.scrollTop=0; }
function allowLeave() {
  return (
    !state.dirty ||
    confirm("Há posições não salvas. Descartar essas alterações?")
  );
}
function renderAuth() {
  navigationId++; sessionEpoch++;
  workspaceCache.clear(); teamCache.clear();
  state.chartCleanup?.();
  state.chartCleanup = null;
  state.viewportCleanup?.();
  state.viewportCleanup = null;
  return mountAccess(app, api, boot);
}
function shell(content, title, subtitle = "", headerActions = "") {
  state.chartCleanup?.();
  state.chartCleanup = null;
  state.viewportCleanup?.();
  state.viewportCleanup = null;
  app.innerHTML = workspaceView({content,title,subtitle,user:state.user,view:state.view,
    navOpen:state.navOpen,showRefresh:state.menuScreen && !state.draft,editor:Boolean(state.draft),headerActions});
  enhancePasswords(app);
  prepareResponsiveTables(app);
  const searchForm=$("#workspace-search");
  if(searchForm)searchForm.onsubmit=async event=>{
    event.preventDefault();const query=$("#workspace-search-input").value;
    try {
      await navigate("projetos");
      if(state.view!=="projetos"||!state.menuScreen)return;
      const field=$("#search-project");
      if(field){field.value=query;field.dispatchEvent(new window.Event("input",{bubbles:true}));field.focus();field.scrollIntoView?.({block:"center"});}
      if($("#workspace-search-input"))$("#workspace-search-input").value=query;
    }catch(error){toast(error.message);}
  };
  click("workspace-home", event => { event.preventDefault(); return navigate("projetos"); });
  click("refresh-view", () => {
    if (menuEdited && !confirm("Há campos preenchidos nesta tela. Descartar e atualizar?")) return;
    return navigate(state.view, {force:true});
  });
  click("toggle-menu",()=>{state.navOpen=!state.navOpen;document.getElementById("main-sidebar").classList.toggle("nav-open",state.navOpen);document.getElementById("toggle-menu").setAttribute("aria-expanded",String(state.navOpen));});
  document
    .querySelectorAll("[data-nav]")
    .forEach(
      (el) =>
        (el.onclick = () =>
          navigate(el.dataset.nav).catch((e) => toast(e.message))),
    );
  click("logout", async () => {
    if (!allowLeave()) return;
    await api("/api/auth/logout", "POST");
    state.user = null;
    state.dirty = false;
    renderAuth();
  });
}
function applyWorkspace(data) {
  state.user = data.user;
  state.materials = data.materials;
  state.scraps = data.scraps;
  state.machine = data.machine;
}
function applyMenuSnapshot(data) {
  applyWorkspace(data);
  state.projects = data.projects;
}
async function boot() {
  const epoch = ++sessionEpoch;
  workspaceCache.clear(); teamCache.clear();
  const first = !brandShown;
  brandShown = true;
  if (first) showLoading(app,"Carregando sua oficina…");
  const finish = first ? () => {} : taskLoading("Carregando sua oficina…");
  const completeBrand = brandCompletion({duration:first ? 3000 : 0,
    reducedMotion:window.matchMedia?.("(prefers-reduced-motion: reduce)").matches});
  try {
    let result;
    try { result = await workspaceCache.read(); } finally { await completeBrand(); }
    if (epoch !== sessionEpoch) return;
    applyMenuSnapshot(result.dados);
    state.view = "projetos";
    state.menuScreen = true;
    state.project = null;
    state.draft = null;
    state.dirty = false;
    menuEdited = false;
    renderProjects();
  } finally { finish(); }
}
async function refreshStock() {
  const epoch = sessionEpoch;
  const {dados} = await workspaceCache.read({force:true});
  if (epoch === sessionEpoch) applyMenuSnapshot(dados);
}
async function navigate(view, {force = false} = {}) {
  if (!allowLeave()) return;
  const ticket = ++navigationId, epoch = sessionEpoch;
  state.view = view;
  state.menuScreen = true;
  state.navOpen = false;
  state.dirty = false;
  state.draft = null;
  menuEdited = false;
  const current = () => ticket === navigationId && epoch === sessionEpoch && state.user && state.view === view;
  if (view === "conta") { renderAccount(); resetPageScroll(); return; }
  const cache = view === "equipe" ? teamCache : workspaceCache;
  function draw(data) {
    if (view === "equipe") drawTeam(data);
    else {
      applyMenuSnapshot(data.dados);
      if (view === "projetos") renderProjects();
      else if (view === "maquina") renderMachine();
      else renderStock(view);
    }
  }
  const cached = cache.peek();
  if (!force && cached !== undefined) {
    draw(cached);
    resetPageScroll();
    if (cache.fresh()) return;
    // Não bloqueia a tela nem substitui pesquisas, formulários ou janelas em uso.
    void cache.read().then(data => {
      if (!current() || cache.peek() !== data || menuEdited || modal.open) return;
      const top = document.scrollingElement?.scrollTop || 0;
      draw(data);
      if (document.scrollingElement) document.scrollingElement.scrollTop = top;
    }).catch(error => { if (current()) toast("Não foi possível atualizar os dados. " + error.message); });
    return;
  }
  const finish = taskLoading("Atualizando dados da oficina…", {delay:250});
  try {
    const data = await cache.read({force});
    if (!current() || cache.peek() !== data) return;
    draw(data);
    resetPageScroll();
  } finally { finish(); }
}

function renderProjects() {
  shell(dashboardView({user:state.user,projects:state.projects,materials:state.materials,
    scraps:state.scraps,canEdit:editable(),metric:state.dashboardMetric}), "Projetos", "Acompanhe seus pedidos e prepare os próximos cortes.",projectActions(editable()));
  mountTable($("#project-rows"),state.projects,{
    columns:5,search:$("#search-project"),text:p=>`${p.nome} ${p.cliente} ${p.pedido}`,
    empty:'Nenhum projeto encontrado. Importe um XML ou crie seu primeiro projeto.',
    row:projectRow,
    onRender:()=>document.querySelectorAll('[data-open]').forEach(button=>button.onclick=()=>openProject(button.dataset.open).catch(error=>toast(error.message)))
  });
  function bindChart() {
    document.querySelectorAll('[data-chart-metric]').forEach(button=>button.onclick=()=>{
      state.dashboardMetric=button.dataset.chartMetric;
      $("#dashboard-chart").innerHTML=chartView(state.projects,state.scraps,state.dashboardMetric,new Date(),state.chartWidth);
      bindChart();
    });
  }
  bindChart();
  state.chartCleanup=observeContentWidth($("#dashboard-chart"),width=>{
    state.chartWidth=width;
    $("#dashboard-chart").innerHTML=chartView(state.projects,state.scraps,state.dashboardMetric,new Date(),width);
    bindChart();
  });
  click("dashboard-scraps",()=>navigate("retalhos"));
  click("quick-project",()=>projectDialog());
  click("new-project",()=>projectDialog());
  click("new-import",()=>projectDialog(undefined,true));
}

function projectDialog(existing, importAfter = false) {
  dialog(
    existing ? "Editar projeto" : "Novo projeto",
    `<div class="grid">${field("nome", "Nome do projeto", existing?.nome || "", "", "required")}${field("cliente", "Cliente", existing?.cliente || "")}${field("pedido", "Pedido", existing?.pedido || "")}</div><label>Observações<textarea name="observacoes">${esc(existing?.observacoes || "")}</textarea></label>`,
    async (data) => {
      const result = (
        await api(
          existing ? path() : "/api/projetos",
          existing ? "PUT" : "POST",
          {
            ...Object.fromEntries(data),
            ...(existing ? { versao: existing.versao } : {}),
          },
        )
      ).dados;
      await openProject(result.id);
      if (importAfter) return () => importDialog();
    },
  );
}
async function loadProject(prepared = false) {
  const {dados} = await readWorkspace(api,state.project.id);
  if (!dados.project?.id || !Array.isArray(dados.pieces))
    throw new Error("Resposta do projeto incompatível. Atualize o servidor e a página juntos.");
  if (state.reference?.projectVersion !== dados.project.versao) state.reference = null;
  applyWorkspace(dados);
  state.project = dados.project;
  state.pieces = dados.pieces;
  state.historyError = "";
  state.plans = dados.plans;
  if (!prepared && editable() && dados.prepareCatalog) {
    await api(path() + "/preparar-chapas", "POST", {});
    return loadProject(true);
  }
}
async function openProject(id) {
  const finish=taskLoading("Carregando peças e histórico do projeto…");
  try {
  if (!allowLeave()) return;
  const ticket = ++navigationId, epoch = sessionEpoch;
  state.menuScreen = false;
  state.project = { id };
  state.reference = null;
  state.pieces = [];
  state.plans = [];
  state.view = "projetos";
  state.dirty = false;
  state.draft = null;
  await loadProject();
  if (ticket !== navigationId || epoch !== sessionEpoch || !state.user) return;
  renderProject();
  resetPageScroll();

  } finally { finish(); }
}

function historyRows() {
  return (
    state.plans
      .map((p, i) => {
        const m = p.metrics;
        return `<tr><td>${state.plans.length - i} · ${esc(p.status || "antigo")}${p.retalhosRegistrados ? " · produzido" : ""}${p.projectVersion !== state.project.versao ? " · desatualizado" : ""}<br><small>${esc(p.autor || "")}</small>${!m ? '<br><span class="tag warn">Sem resumo salvo</span>' : ""}</td><td>${m?.chapasNovas ?? "—"}</td><td>${m?.retalhosUsados ?? "—"}</td><td>${m ? fmt(m.aproveitamento) + "%" : "—"}</td><td>${m ? fmt(m.maiorRetalho / 1e6, 3) + " m²" : "—"}</td><td>${m ? planCost(p) : "—"}</td><td>${p.relatorioDisponivel ? `<button data-plan="${esc(p.id)}">Ver plano</button>` : '<span class="muted">Gere um novo plano</span>'}</td></tr>`;
      })
      .join("") ||
    '<tr><td colspan="7" class="empty">Nenhum plano gerado ainda.</td></tr>'
  );
}
function renderProject() {
  const produced = state.plans.some((p) => p.retalhosRegistrados);
  const can = editable() && !produced;
  const quantity = state.pieces.reduce((n, p) => n + p.quantidade, 0);
  shell(
    `<div class="row between"><button id="back-projects">Projetos</button><div class="row">${can ? '<button id="edit-project">Editar dados</button><button class="danger" id="delete-project">Excluir</button>' : ""}</div></div>${produced ? '<div class="notice">Produção confirmada. Este projeto está disponível para consulta; crie outro para uma nova execução.</div>' : ""}<div class="stats" style="margin-top:16px"><div class="stat"><span>Unidades</span><strong>${quantity}</strong></div><div class="stat"><span>Materiais e espessuras</span><strong>${new Set(state.pieces.map(key)).size}</strong></div><div class="stat"><span>Planos salvos</span><strong>${state.plans.length}</strong></div><div class="stat"><span>Revisão das peças</span><strong>${state.project.versao}</strong></div></div><section class="card"><div class="row between"><h2>Peças do projeto</h2>${can ? '<div class="row"><button id="import-xml">' + icon("upload") + ' Importar XML</button><button id="add-piece">+ Peça</button><button id="setup-materials">Ver chapas do XML</button></div>' : ""}</div><p class="muted">Medidas originais em mm, já no tamanho de corte. ${state.machine?.perfilCadastros==="pontual"?"Orientação do XML · Y fixa a peça a 90° e N mantém a posição original.":"Confira a orientação do XML nas regras de corte."}</p><div class="piece-tools"><label class="search-field">${icon("search")}<input id="search-pieces" aria-label="Buscar peças" placeholder="Buscar peça, material ou acabamento"></label></div><div class="table-wrap"><table><thead><tr><th>Peça</th><th>Medidas</th><th>Qtde</th><th>Material</th><th>Giro</th><th></th></tr></thead><tbody id="piece-rows"></tbody></table></div><div class="actions">${can ? `<button id="optimize" class="primary" ${quantity ? "" : "disabled"}>Gerar plano de corte</button><details><summary>Mais opções</summary><button id="choose-search" type="button" ${quantity?"":"disabled"}>Ajustar tempo de busca</button><button id="manual" ${quantity ? "" : "disabled"}>Montar manualmente</button></details>` : ""}</div></section><details class="card titanium-panel"><summary>Comparar com um arquivo da máquina</summary><div class="row between"><h2>Conferência da Titanium</h2>${editable() ? '<button id="analyze-titanium">Conferir arquivo .lote</button>' : ""}</div><p class="muted">Compare um lote de referência com as peças deste projeto. A análise não altera materiais nem envia comandos à máquina.</p>${titaniumView(state.reference)}</details>${state.historyError ? `<div class="notice">${esc(state.historyError)}</div>` : ""}<section class="card"><h2>Histórico de planos</h2><p class="muted">Os números abaixo comparam as alternativas deste projeto. Custo de chapa é uma estimativa de compra, sem mão de obra.</p><div class="table-wrap"><table><thead><tr><th>Versão</th><th>Chapas novas</th><th>Sobras usadas</th><th>Aproveitamento</th><th>Maior sobra útil</th><th>Custo de chapas</th><th></th></tr></thead><tbody>${historyRows()}</tbody></table></div></section>`,
    state.project.nome,
    `${state.project.cliente} ${state.project.pedido ? `· Pedido ${state.project.pedido}` : ""}`,
  );
  click("back-projects", () => navigate("projetos"));
  click("edit-project", () => projectDialog(state.project));
  click("delete-project", async () => {
    if (confirm("Excluir este projeto, suas peças e seus planos?")) {
      await api(path() + `?versao=${state.project.versao}`, "DELETE");
      await navigate("projetos");
    }
  });
  click("add-piece", () => pieceDialog());
  click("import-xml", importDialog);
  click("analyze-titanium", titaniumDialog);
  click("setup-materials", setupMaterials);
  click("optimize", () => optimizeDialog(null,null,true));
  click("choose-search", () => optimizeDialog());
  click("manual", startManual);
  mountTable($("#piece-rows"),state.pieces,{columns:6,search:$("#search-pieces"),text:p=>`${p.codigo} ${p.descricao} ${p.material} ${p.acabamento}`,empty:"Importe um XML ou cadastre as peças do projeto.",row:p=>`<tr><td><strong>${esc(p.codigo)}</strong><br>${esc(p.descricao)}</td><td>${fmt(p.largura)} × ${fmt(p.comprimento)}<br><small>${fmt(p.espessura)} mm de espessura</small></td><td>${p.quantidade}</td><td>${esc(p.material)}<br><small>${esc(p.acabamento)}</small>${materialHint(p)}</td><td>${p.giroPermitido ? "Permitido" : "Bloqueado"}${p.rotacaoFixa === 90 ? "<br><small>Posição exigida a 90°</small>" : ""}</td><td>${can ? `<button data-edit-piece="${p.id}">Editar</button> <button data-delete-piece="${p.id}" class="danger">Excluir</button>` : ""}</td></tr>`,onRender:()=>{
  document
    .querySelectorAll("[data-edit-piece]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          pieceDialog(state.pieces.find((p) => p.id === b.dataset.editPiece))),
    );
  document.querySelectorAll("[data-delete-piece]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          const p = state.pieces.find((p) => p.id === b.dataset.deletePiece);
          if (confirm(`Excluir ${p.codigo} e suas ${p.quantidade} unidades?`)) {
            await api(path() + `/pecas/${p.id}?versao=${p.versao}`, "DELETE");
            await loadProject();
            renderProject();
          }
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  }});
  document
    .querySelectorAll("[data-plan]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          openPlan(state.plans.find((p) => p.id === b.dataset.plan))),
    );
}
const quality = s=>select("classificacao","Classificação",[["","Não informada"],["Primeira","Primeira"],["PD","PD"],["LD","LD"]],s?.classificacao||"");
const stockName=s=>[s.material,s.acabamento,s.espessura+" mm",s.fornecedor,s.linha,s.classificacao,s.custo>0?money(s.custo):"Falta preço"].filter(Boolean).join(" · ");
function pieceDialog(p) {
  dialog(
    p ? "Editar peça" : "Nova peça",
    `${select("chapaCatalogo","Preencher pelo catálogo",[["","Manter os campos abaixo"],...state.materials.map(m=>[m.id,stockName(m)])],"")}<div class="grid">${field("codigo", "Código", p?.codigo || "", "", "required")}${field("descricao", "Descrição", p?.descricao || "", "", "required")}${field("largura", "Dimensão X / largura (mm)", p?.largura || 600, "number", 'required min="0.001" step="0.001"')}${field("comprimento", "Dimensão Y / comprimento (mm)", p?.comprimento || 400, "number", 'required min="0.001" step="0.001"')}${field("espessura", "Espessura (mm)", p?.espessura || 15, "number", 'required min="0.001" step="0.001"')}${field("quantidade", "Quantidade", p?.quantidade || 1, "number", 'required min="1" max="500" step="1"')}${field("material", "Material / nome no XML", p?.material || "MDF", "", "required")}${field("acabamento", "Acabamento / cor", p?.acabamento || "Branco", "", "required")}${field("fornecedor", "Fornecedor", p?.fornecedor || "")}${field("linha", "Linha", p?.linha || "")}${quality(p)}${select("rotacaoFixa", "Posição exigida na chapa", [[0,"0° · dimensões X/Y originais"],[90,"90° · dimensões X/Y invertidas no plano"]], p?.rotacaoFixa ?? 0)}</div><label class="check"><input name="giroPermitido" type="checkbox" ${p?.giroPermitido ? "checked" : ""}>Permitir giro adicional de 90° desta peça</label><p class="muted">A posição exigida define a direção inicial. A convenção Pontual interpreta Y como posição a 90° e N como 0°, conforme a correspondência observada no PDF Vet Care. Confira com o projeto e o operador antes de produzir ou liberar giro adicional.</p>${field("modulo","Módulo / agrupamento",p?.modulo || "", "text",'maxlength="100" placeholder="Ex.: 6293 — Bancada aberta"')}<fieldset id="piece-edge-picker" class="edge-picker"></fieldset><label>Observação para a etiqueta<textarea name="observacao" maxlength="120" rows="2" placeholder="Ex.: Furar para dobradiça / conferir lado da fita">${esc(p?.observacao || "")}</textarea><small>Até 120 caracteres. Sai na etiqueta de cada unidade desta peça.</small></label><label>Informação de bordas<textarea name="bordas">${esc(p?.bordas || "Não informadas")}</textarea></label>${p ? `<p class="muted">Orientação recebida no XML: ${esc(p.orientacaoXml || "não informada")}. Dimensão de chapa no XML: ${esc(JSON.stringify(p.chapaXml || {}))}.</p>` : ""}`,
    async (data) => {
      const body = {
        ...p,
        ...Object.fromEntries(data),
        giroPermitido: data.has("giroPermitido"),
        giroOrigem: "manual",
        fitas: Object.fromEntries(edgeSides.map(([side])=>[side,data.get("fita_"+side)||""])),
      };
      for (const n of ["largura", "comprimento", "espessura", "quantidade", "rotacaoFixa"])
        body[n] = num(data, n);
      if(p && key(p)===key(body) && p.rotacaoFixa===body.rotacaoFixa && p.giroPermitido===body.giroPermitido &&
          ["","Y","N","NONE"].includes((p.orientacaoXml||"").trim().toUpperCase())) body.giroOrigem=p.giroOrigem||"manual";
      if(p && key(p)!==key(body)){
        const source=state.materials.find(m=>key(m)===key(body));
        body.codigoMaterial=source?.codigoMaterial||"";
        body.descricaoMaterial=source?.descricaoMaterial||"";
      }
      await api(
        path() + "/pecas" + (p ? `/${p.id}` : ""),
        p ? "PUT" : "POST",
        body,
      );
      await loadProject();
      renderProject();
    },
  );
  $('#modal-form [name=chapaCatalogo]').onchange=e=>{
    const m=state.materials.find(row=>row.id===e.target.value);
    if(!m)return;
    const fields=$("#modal-form").elements;
    for(const k of ["material","acabamento","espessura","fornecedor","linha","classificacao"])fields[k].value=m[k]??"";
    fields.giroPermitido.checked=false;
  };
  mountEdgePicker($("#piece-edge-picker"), $("#modal-form"), {fitas:p?.fitas, pieces:state.pieces});
}
function importDialog() {
  dialog(
    "Importar listagem do Promob",
    `<p>Selecione o XML de listagem de chapas, em milímetros. A importação substitui as peças deste projeto; os planos anteriores ficam desatualizados.</p><div class="filebox">${field("arquivo", "Arquivo XML", "", "file", 'required accept=".xml,text/xml,application/xml"')}</div><label class="check"><input type="checkbox" name="confirmar" required>Entendi que as peças atuais serão substituídas.</label>`,
    async (data) => {
      const file = data.get("arquivo");
      if (file.size > 2 * 1024 * 1024)
        throw new Error("Arquivo acima de 2 MB.");
      const result = await api(path() + "/importar", "POST", {
        xml: await file.text(),
        versao: state.project.versao,
        substituir: true,
      });
      await loadProject();
      renderProject();
      toast(
        `${result.linhas} linhas e ${result.unidades} unidades importadas. ${result.chapasCriadas || 0} chapas cadastradas e ${result.chapasReutilizadas || 0} cadastros reutilizados.`,
      );
    },
    "Importar peças",
  );
}
function titaniumDialog() {
  dialog(
    "Conferir lote SCM Titanium",
    `<p>Convenção ativa: ${state.machine?.perfilCadastros === "pontual" ? "Pontual (Rosa = branco de uma face; ISOPOR = formato especial)" : "nomes literais. O administrador pode selecionar a convenção Pontual em Regras de corte"}.</p><p>Selecione o arquivo .lote do mesmo pedido. Esta ação lê o arquivo e compara com o projeto atual, sem importar suas peças ou executar cortes.</p><div class="filebox">${field("arquivo", "Arquivo de referência (.lote ou .lot)", "", "file", 'required accept=".lote,.lot,.xml"')}</div>${select("unidadeEtiqueta", "Unidade das medidas escritas nas etiquetas", [["cm", "Centímetros (ex.: 60 × 40 × 1,5)"], ["mm", "Milímetros (ex.: 600 × 400 × 15)"]], "cm")}<p class="muted">Os exemplos recebidos usam centímetros nas etiquetas e milímetros nos comandos. Confirme a unidade se o modelo de etiqueta for diferente. Tamanho máximo: 2 MB.</p>`,
    async (data) => {
      const file = data.get("arquivo");
      if (!file?.size || file.size > 2 * 1024 * 1024) throw new Error("Selecione um lote de até 2 MB.");
      state.reference = (await api(path() + "/titanium/analisar", "POST", {
        xml: await file.text(), unidadeEtiqueta: data.get("unidadeEtiqueta"),
      })).dados;
      renderProject();
      toast("Lote conferido. Nenhum dado do projeto foi alterado.");
    },
    "Conferir lote",
  );
}
function stockFields(s = {}, scrap = false) {
  const r = s.refilos || {
    esquerda: 15,
    direita: 15,
    superior: 15,
    inferior: 15,
  };
  return `${scrap ? `<div class="grid">${field("codigo", "Código da sobra", s.codigo || "", "", "required")}${field("local", "Local no estoque", s.local || "", "", "required")}</div>` : ""}<div class="grid">${field("material", "Material / nome no XML", s.material || "", "", "required")}${field("acabamento", "Acabamento / cor", s.acabamento || "", "", "required")}${field("fornecedor", "Fornecedor", s.fornecedor || "")}${field("linha", "Linha", s.linha || "")}${quality(s)}${field("codigoMaterial", "Código do material", s.codigoMaterial || "")}${field("descricaoMaterial", "Descrição do material", s.descricaoMaterial || "")}${field("espessura", "Espessura (mm)", s.espessura || 15, "number", 'required min="0.001" step="0.001"')}${field("comprimento", "Comprimento horizontal X (mm)", s.comprimento || 2750, "number", 'required min="1" step="0.001"')}${field("largura", "Largura vertical Y (mm)", s.largura || (scrap?DEFAULT_SHEET.largura:1850), "number", 'required min="1" step="0.001"')}${field("custo", "Custo por chapa (R$)", s.custo ?? 0, "number", 'required min="0" step="0.01"')}</div><label class="check"><input type="checkbox" name="giroPadrao" ${s.giroPadrao ? "checked" : ""}>Permitir giro de 90° nas próximas importações deste material</label><h3 style="margin-top:18px">Refilo em cada lado (mm)</h3><div class="grid">${Object.entries(
    r,
  )
    .map(([k, v]) =>
      field(
        "refilo_" + k,
        k[0].toUpperCase() + k.slice(1),
        v,
        "number",
        'required min="0" step="0.001"',
      ),
    )
    .join(
      "",
    )}</div><p class="muted">O refilo informado já inclui toda a margem descartada nesse lado. Os cortes internos usam a espessura de serra cadastrada.</p>`;
}
function stockBody(data) {
  return {
    ...Object.fromEntries(data),
    giroPadrao: data.has("giroPadrao"),
    espessura: num(data, "espessura"),
    comprimento: num(data, "comprimento"),
    largura: num(data, "largura"),
    custo: num(data, "custo"),
    refilos: Object.fromEntries(
      ["esquerda", "direita", "superior", "inferior"].map((k) => [
        k,
        num(data, "refilo_" + k),
      ]),
    ),
  };
}
function renderStock(view) {
  const scrap = view === "retalhos",
    values = scrap ? state.scraps : state.materials;
  shell(stockView({scrap,values,canEdit:editable()}),scrap ? "Sobras em estoque" : "Chapas",
    scrap ? "Dê um novo destino ao material da oficina." : "Organize os materiais usados nos seus projetos.");
  const url = "/api/" + view;
  function form(s) {
    dialog(
      scrap ? "Cadastrar / editar sobra" : "Cadastrar / editar chapa",
      stockFields(s, scrap) + (!scrap && s && !s.classificacao ? select("referenciaPrecoId","Usar preço da tabela (mantém as medidas do projeto)",[["","Preço próprio"],...values.filter(m=>m.classificacao && !m.referenciaPrecoId && m.material===s.material && m.espessura===s.espessura && m.id!==s.id && (m.custo>0||s.referenciaPrecoId===m.id)).map(m=>[m.id,stockName(m)])],s.referenciaPrecoId||""):""),
      async (data) => {
        await api(url + (s ? "/" + s.id : ""), s ? "PUT" : "POST", {
          ...stockBody(data),
          ...(s ? { versao: s.versao } : {}),
        });
        await refreshStock();
        renderStock(view);
      },
    );
    const ref=$("#modal-form [name=referenciaPrecoId]");
    if(ref){
      const cost=$("#modal-form [name=custo]");
      ref.onchange=()=>{
        const target=values.find(m=>m.id===ref.value);
        cost.readOnly=Boolean(target);
        cost.value=target?.custo??s.custo;
      };
      ref.onchange();
    }
  }
  mountTable($("#stock-rows"),values,{columns:5,search:$("#search-stock"),
    text:s=>[s.material,s.acabamento,s.codigo,s.local,s.fornecedor,s.linha,s.classificacao,s.espessura].filter(Boolean).join(" "),
    empty:"Nenhum cadastro encontrado.",
    row:s=>stockRow(s,{scrap,canEdit:editable(),hint:materialHint,fmt,money}),onRender:bindStockRows});
  click("add-stock", () => form());
  function bindStockRows() {
  document
    .querySelectorAll("[data-edit-stock]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          form(values.find((s) => s.id === b.dataset.editStock))),
    );
  document.querySelectorAll("[data-remove-stock]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          const s = values.find((s) => s.id === b.dataset.removeStock);
          if (confirm("Excluir este cadastro?")) {
            await api(url + `/${s.id}?versao=${s.versao}`, "DELETE");
            await refreshStock();
            renderStock(view);
          }
        } catch (e) {
          toast(e.message);
        }
      }),
  );
  }
}
async function setupMaterials() {
  await api(path() + "/preparar-chapas", "POST", {});
  await refreshStock();
  const stocks = state.materials.filter((m) =>
    state.pieces.some((p) => key(p) === key(m)),
  );
  dialog(
    "Chapas cadastradas a partir do XML",
    `<p>Estes cadastros ficam salvos para outros pedidos. Se o material já existe, o cadastro é reutilizado.</p><div class="table-wrap"><table><thead><tr><th>Material</th><th>Chapa (mm)</th><th>Giro nas importações</th></tr></thead><tbody>${stocks.map((m) => `<tr><td>${esc(m.material)} · ${esc(m.acabamento)} · ${m.espessura} mm<br><small>${esc(m.fornecedor || "Fornecedor não informado")}</small>${materialHint(m)}</td><td>${m.comprimento} × ${m.largura}</td><td>${m.giroPadrao ? "Permitido" : "Bloqueado"}</td></tr>`).join("")}</tbody></table></div><p>Para ajustar custo, refilos ou a regra do material, use a tela Chapas.</p>`,
    async () => {},
    "Fechar",
  );
}
function renderMachine() {
  const m = state.machine;
  shell(
    machineView(m, state.user.role === "admin"),
    "Regras de corte",
    "Uma sequência passante, com as peças e o sentido do veio preservados.",
  );
  const form = $("#machine-form"), save = $("#save-machine");
  bindMachineHelp(form);
  const markChanged = () => { if(save) $("#machine-form-status").textContent = "Alterações não salvas."; };
  form.addEventListener("input",markChanged);
  form.addEventListener("change",markChanged);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!save || save.disabled) return;
    const ticket = navigationId, epoch = sessionEpoch;
    save.disabled = true;
    save.textContent = "Salvando…";
    try {
      const data = new FormData(event.target),
        body = Object.fromEntries(data);
      for (const k of [
        "serra",
        "corteMaximo",
        "fases",
        "minimoRetalhoLargura",
        "minimoRetalhoComprimento",
        "refiloInterno", "restoFase", "fasesMaquina", "empilhamentoMaximo",
      ])
        body[k] = num(data, k);
      await api("/api/maquina", "PUT", { ...body, versao: m.versao });
      await refreshStock();
      state.reference = null;
      if (ticket === navigationId && epoch === sessionEpoch && state.view === "maquina") renderMachine();
      if (epoch === sessionEpoch) toast("Regras salvas para os próximos planos.");
    } catch (e) {
      toast(e.message);
    } finally {
      if (save.isConnected) { save.disabled = false; save.textContent = "Salvar regras"; }
    }
  };
}
async function renderTeam() {
  const ticket = navigationId, epoch = sessionEpoch;
  const users = await teamCache.read({force:true});
  if (ticket === navigationId && epoch === sessionEpoch && state.user && state.view === "equipe") drawTeam(users);
}
function drawTeam(users) {
  shell(
    `<section class="card"><div class="row between"><h2>Pessoas da empresa</h2><button class="primary" id="add-user">+ Cadastrar pessoa</button></div><div class="table-wrap"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Acesso</th></tr></thead><tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${u.role === "admin" ? "Administrador" : `<button data-recover="${esc(u.id)}">Gerar link de recuperação</button>`}</td></tr>`).join("")}</tbody></table></div><p class="muted">Planejador pode editar e aprovar. Operador consulta planos, imprime e baixa o JSON aprovado. O administrador também gerencia pessoas e regras de corte.</p></section>`,
    "Equipe",
  );
  document.querySelectorAll("[data-recover]").forEach(button => {
    button.onclick = async () => {
      button.disabled = true;
      try {
        const {caminho} = await api("/api/equipe/" + button.dataset.recover + "/recuperar", "POST", {});
        dialog("Recuperar acesso", field("link","Link de uso único",new URL(caminho,window.location.origin).href,"text","readonly") + "<p>Entregue este link diretamente ao colaborador. Ele expira em 30 minutos.</p>", async () => {}, "Concluir");
        modal.querySelector("input").select();
      } catch (e) { toast(e.message); }
      finally { button.disabled = false; }
    };
  });
  click("add-user", () =>
    dialog(
      "Cadastrar pessoa",
      `<div class="grid">${field("nome", "Nome", "", "text", "required")}${field("email", "E-mail", "", "email", "required")}${field("senha", "Senha inicial", "", "password", 'required minlength="10" maxlength="128"')}${select(
        "perfil",
        "Perfil",
        [
          ["planejador", "Planejador"],
          ["operador", "Operador"],
          ["admin", "Administrador"],
        ],
        "planejador",
      )}</div><p class="muted">Entregue a senha à pessoa diretamente. Ela poderá alterá-la na conta.</p>`,
      async (data) => {
        await api("/api/equipe", "POST", Object.fromEntries(data));
        await renderTeam();
      },
    ),
  );
}
function renderAccount() {
  shell(
    `<section class="card"><h2>${esc(state.user.name)}</h2><p>${esc(state.user.email)} · ${esc(state.user.company)}</p><form id="password-form"><div class="grid">${field("atual", "Senha atual", "", "password", 'required autocomplete="current-password"')}${field("nova", "Nova senha", "", "password", 'required minlength="10" maxlength="128" autocomplete="new-password"')}</div><div class="actions"><button class="primary">Alterar senha</button><button type="button" id="account-logout">Sair da conta</button></div></form></section>`,
    "Minha conta",
  );
  $("#password-form").onsubmit = async (event) => {
    event.preventDefault();
    try {
      await api(
        "/api/auth/password",
        "PUT",
        Object.fromEntries(new FormData(event.target)),
      );
      state.user = null;
      renderAuth();
      toast("Senha alterada. Entre novamente.");
    } catch (e) {
      toast(e.message);
    }
  };
  click("account-logout", async () => {
    await api("/api/auth/logout", "POST");
    state.user = null;
    renderAuth();
  });
}
function optimizeDialog(planoBaseId = null, boardId = null, automatic=false) {
  boardId=typeof boardId==="string"?boardId:null;
  planoBaseId = typeof planoBaseId === "string" ? planoBaseId : null;
  const stocks = state.materials.filter((m) =>
    state.pieces.some((p) => key(p) === key(m)),
  );
  dialog(
    boardId?"Alterar primeiro corte da chapa":"Gerar plano de corte",
    `${boardId?select("primeiroCorte","Primeiro corte desta chapa",[["y","Horizontal — linha da esquerda para a direita"],["x","Vertical — linha de cima para baixo"]],"x")+'<p class="muted">Reorganiza somente esta chapa. Mantém as peças e o veio; cria uma nova revisão se encontrar um encaixe válido. Refilos externos são uma etapa anterior.</p>':""}<div ${automatic?"hidden":""}>${select("modo","Tempo de busca",[["rapido","Rápida · até 3 segundos"],["equilibrado","Equilibrada · até 10 segundos"],["aprofundado","Aprofundada · até 30 segundos"]],"equilibrado")}<p>O sistema compara os encaixes e confere a distância da serra. Com preços completos, prioriza o menor custo de compra.</p><details><summary>Preços e medidas</summary><ul>${stocks.map(m=>`<li>${esc(stockName(m))} · ${m.comprimento} × ${m.largura} mm</li>`).join("")}</ul></details></div><div id="optimization-progress" class="notice" role="status" hidden></div>`,
    async (data) => {
      const url=path(),progress=$("#optimization-progress"),cancel=$("#cancel-modal"),close=$("#close-modal");
      progress.hidden=false;progress.textContent="Preparando o primeiro plano completo…";
      cancel.disabled=true;close.disabled=true;
      const block=event=>{event.preventDefault();};modal.addEventListener("cancel",block);
      try {
        const initial=await api(url+"/otimizar","POST",{modo:data.get("modo"),segundoPlano:true,...(planoBaseId?{planoBaseId}:{}),...(boardId?{reorientar:{chapa:boardId,eixo:data.get("primeiroCorte")}}:{})});
        const result=await awaitOptimization(api,url,initial,{
          onReady:stop=>{cancel.disabled=false;cancel.textContent="Parar busca";cancel.onclick=async()=>{
            cancel.disabled=true;
            try{await stop();progress.textContent="Interrompendo a busca. O melhor plano completo será mantido.";}
            catch(error){toast(error.message);cancel.disabled=false;}
          };},
          onProgress:p=>{if(cancel.disabled&&cancel.textContent==="Parar busca")return;
            progress.textContent=p.metrics?`${p.stage}. ${p.tentativas} alternativas · ${p.metrics.chapasNovas} chapa(s) nova(s)${p.precosCompletos?" · "+money(p.metrics.custoChapas):" · Faltam preços"}.`:p.stage||"Preparando o primeiro plano completo…";}
        });
        await loadProject();openPlan(result);
        if(boardId){state.board=Math.max(0,result.boards.findIndex(b=>b.id===boardId));renderEditor();}
      } finally {
        $("#modal-form button[type=submit]").hidden=false;modal.removeEventListener("cancel",block);close.disabled=false;cancel.disabled=false;cancel.textContent="Cancelar";cancel.onclick=()=>modal.close();
      }
    },
    "Gerar plano de corte",
  );
  if(automatic){
    const submit=$("#modal-form button[type=submit]");
    submit.hidden=true;
    $("#modal-form").requestSubmit(submit);
  }
}
async function startManual() {
  navigationId++;
  state.menuScreen = false;
  await api(path() + "/preparar-chapas", "POST", {});
  await refreshStock();
  const groups = [...new Map(state.pieces.map((p) => [key(p), p])).values()];
  const boards = groups.map((p, i) => {
    const stock = state.materials.find((m) => key(m) === key(p));
    if (!stock)
      throw new Error("Não foi encontrada a chapa de " + p.acabamento);
    return {
      id: "chapa-" + (i + 1),
      stock: { ...structuredClone(stock), source: "material" },
      pieces: [],
    };
  });
  state.viewports = new Map();
  state.draft = {
    projectVersion: state.project.versao,
    machine: structuredClone(state.machine),
    boards,
    status: "revisao",
  };
  boardChanges.reset(state.draft.boards);
  state.board = 0;
  state.selected = null;
  state.dirty = true;
  state.undo = [];
  state.redo = [];
  state.cut = null;
  renderEditor();
}
function openPlan(plan) {
  if (!allowLeave()) return;
  navigationId++;
  state.menuScreen = false;
  if (!Array.isArray(plan?.boards) || !plan.boards.length || !plan.machine) {
    toast("Este plano antigo não tem o desenho completo. Gere um novo plano.");
    return;
  }
  state.viewports = new Map();
  state.draft = structuredClone(plan);
  boardChanges.reset(state.draft.boards);
  state.board = 0;
  state.selected = null;
  state.dirty = false;
  state.undo = [];
  state.redo = [];
  state.cut = null;
  renderEditor();
  resetPageScroll();
}
function checkpoint() {
  state.draftRevision++;
  state.undo.push(structuredClone(state.draft.boards));
  if (state.undo.length > 30) state.undo.shift();
  state.redo = [];
  state.dirty = true;
  state.cut = null;
}
function annotate() {
  const report = draftReport(state.draft,state.draftRevision,state.draft.projetoSnapshot || state.project,state.pieces,state.user.company);
  if (report) state.draft.boards = report.boards;
  return report;
}

function canEditPlan() {
  return (
    editable() &&
    !state.draft.retalhosRegistrados &&
    state.draft.projectVersion === state.project.versao
  );
}
function boardLabel(board, index) {
  return `${index + 1} · ${board.stock.acabamento} · ${board.stock.espessura} mm${board.stock.classificacao?" · "+board.stock.classificacao:""}${board.stock.fornecedor ? " · " + board.stock.fornecedor : ""}${board.stock.linha ? " · " + board.stock.linha : ""} · ${board.stock.source === "scrap" ? "Sobra " + board.stock.codigo : "Chapa nova"}`;
}
function goBoard(index) {
  const destination = Math.max(
    0,
    Math.min(Number(index) || 0, state.draft.boards.length - 1),
  );
  if (destination === state.board) return;
  const current = state.draft.boards[state.board];
  if (state.dirty && boardChanges.changed(current)) {
    if (!confirm("Você alterou esta chapa. Deseja trocar de chapa? As alterações serão mantidas no editor, mas ainda precisam ser validadas e salvas.")) {
      for (const selector of ["#board-select", "#report-board-select"])
        if ($(selector)) $(selector).value = String(state.board);
      return;
    }
    boardChanges.acknowledge(current);
  }
  state.board = destination;
  state.selected = null;
  state.cut = null;
  renderEditor();
}
function materialAnalysis(plan) {
  const analysis = plan.analysis,
    groups =
      analysis?.grupos ||
      [
        ...new Map(plan.boards.map((b) => [key(b.stock), b.stock])).values(),
      ].map((stock) => {
        const boards = plan.boards.filter((b) => key(b.stock) === key(stock)),
          rs = boards
            .flatMap((b) => b.retalhos || [])
            .filter(
              (r) =>
                Math.min(r.w, r.h) >= plan.machine.minimoRetalhoLargura &&
                Math.max(r.w, r.h) >= plan.machine.minimoRetalhoComprimento,
            );
        return {
          ...stock,
          chave: key(stock),
          unidades: boards.reduce((n, b) => n + b.pieces.length, 0),
          chapasNovas: boards.filter((b) => b.stock.source !== "scrap").length,
          sobrasUsadas: boards.filter((b) => b.stock.source === "scrap").length,
          limiteInferiorChapasNovas: null,
          maiorSobra: Math.max(0, ...rs.map((r) => r.w * r.h)),
          chapas: boards.map((b) => b.id),
        };
      });
  return `<details class="card material-analysis no-print"><summary>Materiais e espessuras deste plano</summary><p class="muted">Cada linha é um grupo compatível. Peças de espessuras, fornecedores ou linhas diferentes ficam separadas mesmo quando a cor é igual.</p>${analysis ? `<div class="${analysis.minimoChapasComprovado ? "success-note" : "notice"}">${analysis.minimoChapasComprovado ? `Este plano atingiu o mínimo de ${analysis.limiteInferiorChapasNovas} chapa(s) nova(s) para as medidas e o estoque deste cálculo.` : `O mínimo teórico é ${analysis.limiteInferiorChapasNovas} chapa(s) nova(s). Isso não comprova que essa quantidade seja executável com todos os cortes.`} A distribuição e as sobras ainda podem ter outras alternativas.</div>` : ""}<div class="table-wrap"><table><thead><tr><th>Material / acabamento</th><th>Espessura</th><th>Unidades</th><th>Chapas novas</th><th>Sobras usadas</th><th>Mínimo teórico</th><th>Maior sobra útil</th><th></th></tr></thead><tbody>${groups.map((g) => `<tr><td>${esc(g.material)} · ${esc(g.acabamento)}<br><small>${esc([g.fornecedor, g.linha, g.classificacao].filter(Boolean).join(" · "))}</small></td><td><strong>${g.espessura} mm</strong></td><td>${g.unidades}</td><td>${g.chapasNovas}</td><td>${g.sobrasUsadas}</td><td>${g.limiteInferiorChapasNovas ?? "—"}</td><td>${fmt(g.maiorSobra / 1e6, 3)} m²</td><td><button data-material-board="${plan.boards.findIndex((b) => b.id === g.chapas[0])}">Ver chapas</button></td></tr>`).join("")}</tbody></table></div></details>`;
}
function bindInspector(p,board,selected) {
  if ($("#position-form"))
    $("#position-form").onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.target);
      const candidate = { ...selected, x: num(data, "x"), y: num(data, "y") };
      const error = placementError(board, candidate, p.machine, selected.unitId);
      if (error) { toast(error); renderEditor(); return; }
      if (candidate.x === selected.x && candidate.y === selected.y) return;
      checkpoint();
      Object.assign(selected, candidate);
      renderEditor();
    };
  click("rotate", () => {
    if (!unitById(selected.unitId)?.giroPermitido) throw new Error("O giro desta peça está bloqueado pelo veio ou pela orientação do cadastro.");
    const candidate = { ...selected, w: selected.h, h: selected.w };
    const error = placementError(board, candidate, p.machine, selected.unitId);
    if (error) throw new Error(error);
    checkpoint();
    Object.assign(selected, candidate);
    renderEditor();
  });
  click("unplace", () => {
    checkpoint();
    board.pieces = board.pieces.filter((q) => q.unitId !== selected.unitId);
    state.selected = null;
    renderEditor();
  });
  click("transfer", () => {
    const target = p.boards.find((b) => b.id === $("[name=destination]").value);
    if (!target) throw new Error("Adicione outra chapa do mesmo material.");
    if (target === board || key(target.stock) !== key(board.stock)) throw new Error("Escolha outra chapa do mesmo material.");
    const position = findFreePosition(target, [{ w: selected.w, h: selected.h }], p.machine);
    if (!position) throw new Error("Não foi encontrada uma posição livre na chapa de destino com espaço para a serra. A peça permaneceu na chapa de origem.");
    checkpoint();
    board.pieces = board.pieces.filter((q) => q.unitId !== selected.unitId);
    target.pieces.push({
      ...selected,
      ...position,
    });
    state.board = p.boards.indexOf(target);
    renderEditor();
  });
}
function inspectorContent(p,board,can,selected,original) {
  return `<h3>Peça selecionada</h3>${
      selected
        ? `<p><strong>${esc(selected.codigo)}</strong><br>${esc(selected.descricao)}<br>${fmt(selected.w)} × ${fmt(selected.h)} mm</p>${
            can
              ? `<form id="position-form">${field("x", "X (mm)", selected.x, "number", 'step="0.001" required')}${field("y", "Y (mm)", selected.y, "number", 'step="0.001" required')}<button type="submit">Aplicar posição</button></form><div class="actions"><button id="rotate" ${original?.giroPermitido ? "" : "disabled"}>Girar 90°</button><button id="unplace">Retirar da chapa</button></div><div style="margin-top:12px">${select(
                  "destination",
                  "Mover para outra chapa",
                  p.boards
                    .filter(
                      (b) =>
                        b.id !== board.id && key(b.stock) === key(board.stock),
                    )
                    .map((b) => [b.id, b.id]),
                  "",
                )}<button id="transfer" style="margin-top:8px">Transferir</button></div>`
              : "<p>Consulta do plano.</p>"
          }`
        : '<p class="muted">Toque em uma peça. Para ajustar, arraste ou informe X e Y.</p>'
    }<hr><small>Dimensões das peças não são alteradas pelo editor. O giro segue a permissão da lista de peças.</small>`;
}
function selectPiece(id) {
  state.selected = id;
  const p=state.draft,board=p.boards[state.board],selected=board?.pieces.find(piece=>piece.unitId===id);
  document.querySelectorAll('#board-svg rect.part').forEach(rect=>rect.classList.toggle('selected',rect.dataset.unit===id));
  const inspector=document.querySelector('.inspector');
  if(inspector)inspector.innerHTML=inspectorContent(p,board,canEditPlan(),selected,unitById(id));
  bindInspector(p,board,selected);
}
function renderEditor() {
  state.board = Math.max(
    0,
    Math.min(state.board, state.draft.boards.length - 1),
  );
  const annotated = annotate();
  const p = state.draft,
    board = p.boards[state.board],
    metrics = p.metrics,
    can = canEditPlan(),
    used = new Set(p.boards.flatMap((b) => b.pieces.map((p) => p.unitId))),
    missing = units().filter((p) => !used.has(p.unitId)),
    selected = board?.pieces.find((p) => p.unitId === state.selected),
    original = unitById(selected?.unitId);
  const report = !state.dirty && p.id ? annotated : null;
  const outdated=Boolean(p.id && !p.retalhosRegistrados && (
    p.machine?.versao!==state.machine?.versao ||
    p.boards.some(b=>b.stock.source==="material" && !state.materials.some(m=>m.id===b.stock.id && m.versao===b.stock.versao))
  ));
  shell(
    `<div class="row between no-print"><button id="back-detail">Peças e histórico</button><div class="row">${can ? `<button id="undo" ${state.undo.length ? "" : "disabled"}>Desfazer</button><button id="redo" ${state.redo.length ? "" : "disabled"}>Refazer</button><button id="save-plan" class="primary">Conferir e salvar plano</button>` : ""}<span class="tag ${state.dirty ? "warn" : ""}">${state.dirty ? "Alterações não validadas" : p.retalhosRegistrados ? "Produção confirmada" : p.status === "aprovado" ? "Revisão aprovada" : "Em revisão"}</span></div></div>${state.dirty ? '<div class="notice no-print">As posições foram alteradas. Valide e salve para reconstruir a sequência de cortes e atualizar os indicadores.</div>' : ""}${p.projectVersion !== state.project.versao ? '<div class="notice no-print">Este plano pertence a uma revisão anterior das peças. Ele serve para consulta. Gere um novo plano.</div>' : ""}${outdated?'<div class="notice">O cadastro de chapas ou as regras mudaram. Os números são da revisão anterior. Gere um novo plano para atualizar.</div>':""}${metrics ? `<div class="stats no-print" style="margin-top:15px"><div class="stat"><span>Chapas novas</span><strong>${metrics.chapasNovas}</strong></div><div class="stat"><span>Aproveitamento${state.dirty ? " salvo" : ""}</span><strong>${fmt(metrics.aproveitamento)}%</strong></div><div class="stat"><span>Maior sobra útil${state.dirty ? " salva" : ""}</span><strong>${fmt(metrics.maiorRetalho / 1e6, 3)} m²</strong></div><div class="stat"><span>Custo de chapas${state.dirty ? " salvo" : ""}</span><strong>${planCost(p)}</strong></div></div>` : ""}<section class="card no-print"><div class="row editor-controls"><button id="editor-prev" ${state.board <= 0 ? "disabled" : ""}>Anterior</button><button id="editor-next" ${state.board >= p.boards.length - 1 ? "disabled" : ""}>Próxima</button><label style="flex:1">Chapa<select id="board-select">${p.boards.map((b, i) => `<option value="${i}" ${state.board === i ? "selected" : ""}>${esc(boardLabel(b, i))}</option>`).join("")}</select></label>${can && !state.dirty && p.id && board ? '<button id="change-first-cut">Mudar o primeiro corte desta chapa</button>' : ""}${can ? '<button id="add-board">+ Chapa / sobra</button><button id="remove-board">Remover chapa vazia</button>' : ""}</div><div class="editor-layout" style="margin-top:16px"><div>${board ? `<div class="row between"><h3>${esc(board.stock.acabamento)} <span class="thickness-badge">${board.stock.espessura} mm</span> · ${fmt(board.stock.comprimento)} × ${fmt(board.stock.largura)} mm</h3><small>Desenho em cm · posições X e Y em mm · branco indica sobra</small></div><section id="editor-canvas-panel" class="canvas-panel"><div class="zoom-toolbar"><span>Visualização</span><label class="editor-grid-control">Grade<select id="editor-grid" aria-label="Tamanho dos quadrados da grade">${[[0,"Oculta"],[10,"1 cm"],[25,"2,5 cm"],[50,"5 cm"],[100,"10 cm"]].map(([value,label])=>`<option value="${value}" ${state.editorGrid===value?"selected":""}>${label}</option>`).join("")}</select></label><label class="editor-snap-control"><input id="editor-snap" type="checkbox" ${state.editorSnap?"checked":""}>Alinhar ao arrastar</label><button type="button" data-zoom-out aria-label="Diminuir zoom">−</button><output data-zoom-label aria-live="polite">100%</output><button type="button" data-zoom-in aria-label="Aumentar zoom">+</button><button type="button" data-zoom-fit>Ajustar à tela</button><button type="button" data-zoom-expand>Tela cheia</button></div><div id="editor-viewport" class="canvas" data-viewport tabindex="0" aria-label="Área da chapa com zoom"><div data-surface>${drawBoard(board, state.selected, !state.dirty && state.cut?.chapa === board.id ? state.cut : null, esc, { showRemnants: !state.dirty, gridStep: state.editorGrid })}</div></div><output id="drag-position" class="drag-position">Arraste para posicionar. Serra: ${fmt(p.machine.serra)} mm.</output><small class="zoom-help">A grade é uma referência visual. O alinhamento respeita a serra e os refilos. Segure Alt para mover sem alinhamento. Ctrl + roda: zoom.</small></section>` : '<div class="empty canvas">Adicione uma chapa para começar.</div>'}${missing.length ? `<h3 style="margin-top:15px">Unidades sem posição (${missing.length})</h3><div class="tray">${missing.map((p) => `<button data-place="${esc(p.unitId)}" ${can && board && key(p) === key(board.stock) ? "" : "disabled"} title="${esc(p.descricao)}">${esc(p.codigo)} · ${fmt(p.largura)} × ${fmt(p.comprimento)}</button>`).join("")}</div>` : '<p class="muted" style="margin-top:12px">Todas as unidades estão posicionadas.</p>'}</div><aside class="inspector">${inspectorContent(p,board,can,selected,original)}</aside></div></section>${!state.dirty && p.id ? (outdated?"":optimizationSummary(p))+materialAnalysis(p) : ""}${!state.dirty && p.steps ? `<details class="card no-print"><summary>Ver sequência de cortes internos</summary><div class="row between"><button id="clear-cut">Limpar destaque</button></div><p class="muted">Cortes passantes no bloco indicado; as posições são coordenadas do desenho original. Refilos externos não estão incluídos nestes passos.</p><div class="steps">${p.steps.map((s, i) => `<button data-step="${i}">${i + 1}. ${esc(s.chapa)} · ${s.eixo === "x" ? "Vertical (X)" : "Horizontal (Y)"} em ${fmt(s.posicao)} mm · bloco ${fmt(s.bloco.w)} × ${fmt(s.bloco.h)} mm · fase ${s.fase}</button>`).join("")}</div></details>` : ""}<section class="card no-print"><h2>Revisão e saída</h2><p>Confira o plano com o operador. A aprovação registra sua revisão das regras implementadas; os parâmetros específicos da Titanium ainda precisam ser validados.</p><div class="actions">${can && !state.dirty && p.id ? `<button id="approve" class="primary">Aprovar revisão</button>${p.status === "aprovado" ? '<button id="release">Retornar à revisão</button>' : ""}` : ""}${can && !state.dirty && p.id ? '<button id="refine-plan">Melhorar este plano</button>' : ""}<button id="download-packet" class="primary" ${state.dirty || !p.id || p.projectVersion !== state.project.versao ? "disabled" : ""}>Baixar pacote de conferência ZIP</button><button id="download-pdf" ${state.dirty || !p.id ? "disabled" : ""}>Baixar plano de corte PDF</button><button id="download-labels" title="Etiquetas da ficha preservada no plano salvo" ${state.dirty || !p.id || !p.pecasSnapshot?.length ? "disabled" : ""}>Baixar etiquetas PDF</button><button id="print-plan" ${state.dirty || !p.id ? "disabled" : ""}>Imprimir plano</button><button id="download-sequence" ${state.dirty || !p.id ? "disabled" : ""}>Baixar sequência de conferência</button><button id="export-plan" ${state.dirty || p.status !== "aprovado" ? "disabled" : ""}>Baixar JSON do plano</button>${editable() && !state.dirty && p.status === "aprovado" && !p.retalhosRegistrados ? '<button id="register-scraps">Confirmar produção e registrar sobras</button>' : ""}<button disabled title="Leitor de referência disponível; exportação depende da homologação da integração">Exportar Titanium .lote · pendente</button></div><p class="muted">Etiquetas: uma página de 100 × 60 mm por unidade, com medidas em cm. Imprima em tamanho real (100%). Bordas mantêm a referência do cadastro original. A sequência de conferência contém os blocos, a ordem e as cotas locais de cada corte. Os arquivos JSON servem à revisão; não são programas de corte para a máquina.</p></section>${report ? `<details id="report-preview" class="report-preview no-print" open><summary>Plano de corte · Chapa ${state.board + 1} de ${report.boards.length}</summary><div class="report-nav" role="group" aria-label="Navegar pelas chapas do relatório"><button type="button" id="report-prev" ${state.board === 0 ? "disabled" : ""}>Anterior</button><label>Ver chapa<select id="report-board-select">${p.boards.map((b, i) => `<option value="${i}" ${state.board === i ? "selected" : ""}>${esc(boardLabel(b, i))}</option>`).join("")}</select></label><button type="button" id="report-next" ${state.board === p.boards.length - 1 ? "disabled" : ""}>Próxima</button></div>${reportSections({ ...report, boards: [report.boards[state.board]] }, "screen")}</details><div id="print-area" class="print-only"></div>` : ""}`,
    "Editor de chapas",
    state.project.nome,
  );
  click("back-detail", () => {
    if (!allowLeave()) return;
    state.dirty = false;
    renderProject();
  });
  if ($("#board-select"))
    $("#board-select").onchange = (e) => goBoard(e.target.value);
  if ($("#report-board-select"))
    $("#report-board-select").onchange = (e) => goBoard(e.target.value);
  click("editor-prev", () => goBoard(state.board - 1));
  click("editor-next", () => goBoard(state.board + 1));
  click("report-prev", () => goBoard(state.board - 1));
  click("report-next", () => goBoard(state.board + 1));
  click("change-first-cut",()=>optimizeDialog(p.id,board.id));
  click("refine-plan", () => optimizeDialog(p.id));
  document
    .querySelectorAll("[data-material-board]")
    .forEach(
      (button) =>
        (button.onclick = () => goBoard(button.dataset.materialBoard)),
    );
  if (board && $("#editor-canvas-panel")) {
    const id = board.id,
      controller = mountViewport(
        $("#editor-canvas-panel"),
        state.viewports.get(id),
        (view) => state.viewports.set(id, view),
      );
    state.viewportCleanup = () => controller.destroy();
  }
  if ($("#editor-grid")) $("#editor-grid").onchange = event => {
    state.editorGrid = Number(event.target.value);
    renderEditor();
  };
  if ($("#editor-snap")) $("#editor-snap").onchange = event => { state.editorSnap = event.target.checked; };
  click("add-board", addBoard);
  click("remove-board", () => {
    if (board?.pieces.length)
      throw new Error("Retire ou transfira as peças antes de remover a chapa.");
    if (board) {
      checkpoint();
      p.boards.splice(state.board, 1);
      state.board = Math.max(0, state.board - 1);
      renderEditor();
    }
  });
  click("undo", () => {
    state.redo.push(structuredClone(p.boards));
    p.boards = state.undo.pop();
    state.draftRevision++;
    state.dirty = true;
    state.board = Math.max(0, Math.min(state.board, p.boards.length - 1));
    state.cut = null;
    renderEditor();
  });
  click("redo", () => {
    state.undo.push(structuredClone(p.boards));
    p.boards = state.redo.pop();
    state.draftRevision++;
    state.dirty = true;
    state.board = Math.max(0, Math.min(state.board, p.boards.length - 1));
    state.cut = null;
    renderEditor();
  });
  const renderedRevision = state.draftRevision;
  if (board && can)
    setupDrag(
      $("#board-svg"),
      board,
      id => {
        if (state.draftRevision !== renderedRevision) { state.selected=id; renderEditor(); }
        else selectPiece(id);
      },
      (id, x, y) => {
        const piece = board.pieces.find((q) => q.unitId === id);
        const error = placementError(board, { ...piece, x, y }, p.machine, id);
        if (error) { toast(error); return; }
        if (piece.x !== x || piece.y !== y) {
          checkpoint();
          piece.x = x;
          piece.y = y;
        }
        state.selected = id;
      },
      (id, x, y) => !placementError(board, { ...board.pieces.find(q => q.unitId === id), x, y }, p.machine, id),
      {
        resolve: (piece,x,y,options) => resolveDragPosition(board,piece,x,y,p.machine,{...options,snap:options.snap && state.editorSnap}),
        onPreview: position => {
          const output=$("#drag-position");
          if(output) {
            output.textContent=position ? `X: ${fmt(position.x,3)} mm · Y: ${fmt(position.y,3)} mm · ${position.blocked ? "Limite alcançado — mantida a última posição livre." : "Posição livre, com espaço para a serra."}` : `Arraste para posicionar. Serra: ${fmt(p.machine.serra)} mm.`;
            output.classList.toggle("is-blocked", Boolean(position?.blocked));
          }
        },
      },
    );
  else
    document.querySelectorAll("[data-unit]").forEach(
      (el) =>
        (el.onclick = () => {
          selectPiece(el.dataset.unit);
        }),
    );
  document.querySelectorAll("[data-place]").forEach(
    (el) =>
      (el.onclick = () => {
        const o = unitById(el.dataset.place);
        const position = freePosition(board, o, p.machine);
        if (!position) {
          toast(
            "Essa peça não cabe em uma posição livre nesta chapa. Adicione outra chapa ou ajuste as posições.",
          );
          return;
        }
        checkpoint();
        board.pieces.push({ unitId: o.unitId, ...position });
        state.selected = o.unitId;
        renderEditor();
      }),
  );
  bindInspector(p,board,selected);
  click("save-plan", savePlan);
  click("approve", async () => {
    if (
      confirm(
        "Confirmar que você revisou as peças, dimensões e sequência com os critérios configurados?",
      )
    ) {
      const result = (
        await api(path() + `/planos/${p.id}/aprovar`, "POST", {
          versao: p.versao,
        })
      ).dados;
      await loadProject();
      openPlan(result);
      toast("Revisão aprovada.");
    }
  });
  click("release", async () => {
    const result = (
      await api(path() + `/planos/${p.id}/liberar`, "POST", {
        versao: p.versao,
      })
    ).dados;
    await loadProject();
    openPlan(result);
  });
  click("print-plan", () => { preparePrint(); window.print(); });
  click("download-packet", async (event) => {
    const button = event.currentTarget;
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "Preparando arquivos…";
    try { await downloadFile(`/planos/${p.id}/pacote.zip`, `conferencia-${p.id}.zip`); }
    finally { button.disabled = false; button.textContent = "Baixar pacote de conferência ZIP"; }
  });
  click("download-pdf", () => downloadFile(`/planos/${p.id}/relatorio.pdf`, `plano-de-corte-${p.id}.pdf`));
  click("download-labels", () => downloadFile(`/planos/${p.id}/etiquetas.pdf`, `etiquetas-${p.id}.pdf`));
  click("download-sequence", async () => {
    const response = await fetch(path() + `/planos/${p.id}/sequencia`);
    if (!response.ok) await readJson(response);
    const url = URL.createObjectURL(await response.blob()), a = document.createElement("a");
    a.href = url; a.download = `conferencia-cortes-${p.id}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  click("export-plan", async () => {
    const response = await fetch(path() + `/planos/${p.id}/exportar`);
    if (!response.ok) await readJson(response);
    const url = URL.createObjectURL(await response.blob()),
      a = document.createElement("a");
    a.href = url;
    a.download = `plano-${p.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  click("register-scraps", () =>
    dialog(
      "Confirmar produção",
      `<p>Use esta ação somente depois dos cortes físicos. Ela consome sobras reservadas, cadastra as sobras úteis calculadas e bloqueia a edição deste plano.</p>${field("local", "Local para guardar as novas sobras", "", "text", "required")}<label class="check"><input type="checkbox" required>O plano foi produzido e conferi as sobras na oficina.</label>`,
      async (data) => {
        await api(path() + `/planos/${p.id}/retalhos`, "POST", {
          versao: p.versao,
          produzidos: true,
          local: data.get("local"),
        });
        await loadProject();
        openPlan(state.plans.find((q) => q.id === p.id));
        toast("Produção confirmada e sobras registradas.");
      },
      "Confirmar produção",
    ),
  );
  document.querySelectorAll("[data-step]").forEach(
    (el) =>
      (el.onclick = () => {
        state.cut = p.steps[Number(el.dataset.step)];
        state.board = p.boards.findIndex((b) => b.id === state.cut.chapa);
        renderEditor();
      }),
  );
  click("clear-cut", () => {
    state.cut = null;
    renderEditor();
  });
}
function freePosition(board, original, machine) {
  return findFreePosition(board, pieceShapes(original), machine);
}

function addBoard() {
  const p = state.draft,
    used = new Set(
      p.boards.filter((b) => b.stock.source === "scrap").map((b) => b.stock.id),
    ),
    stocks = [
      ...state.materials.map((s) => ({ ...s, source: "material" })),
      ...state.scraps
        .filter(
          (s) =>
            (s.status === "disponivel" || s.reservadoPor === p.id) &&
            !used.has(s.id),
        )
        .map((s) => ({ ...s, source: "scrap" })),
    ].filter((s) => state.pieces.some((q) => key(q) === key(s)));
  if (!stocks.length) {
    toast(
      "Cadastre uma chapa compatível com o material, acabamento e espessura das peças.",
    );
    return;
  }
  dialog(
    "Adicionar chapa ou sobra",
    `${select(
      "stock",
      "Material disponível",
      stocks.map((s, i) => [
        i,
        `${s.source === "scrap" ? "Sobra " + s.codigo : "Chapa nova"} · ${s.acabamento} ${s.espessura} mm · ${s.comprimento} × ${s.largura}`,
      ]),
      0,
    )}<p class="muted">A orientação do eixo da sobra permanece igual à da chapa que a gerou.</p>`,
    async (data) => {
      checkpoint();
      p.boards.push({
        id: "chapa-" + crypto.randomUUID().slice(0, 8),
        stock: structuredClone(stocks[num(data, "stock")]),
        pieces: [],
      });
      state.board = p.boards.length - 1;
      boardChanges.acknowledge(p.boards[state.board]);
      state.selected = null;
      renderEditor();
    },
    "Adicionar",
  );
}
async function savePlan() {
  const p = state.draft,
    body = {
      projectVersion: p.projectVersion,
      versao: p.versao,
      boards: p.boards.map((b) => ({
        id: b.id,
        source: b.stock.source,
        sourceId: b.stock.id,
        pieces: b.pieces.map((q) => ({
          unitId: q.unitId,
          x: q.x,
          y: q.y,
          w: q.w,
          h: q.h,
        })),
      })),
    };
  const result = (
    await api(
      path() + (p.id ? `/planos/${p.id}` : "/planos/manual"),
      p.id ? "PUT" : "POST",
      body,
    )
  ).dados;
  state.dirty = false;
  await loadProject();
  openPlan(result);
  toast("Plano salvo com sequência de cortes reconstruída.");
}
function preparePrint() {
  const area=document.getElementById("print-area");
  if(!area || !state.draft || state.dirty || area.childElementCount)return;
  const report=annotate();
  if(report)area.innerHTML=reportSections(report,"print");
}
window.addEventListener("beforeprint",preparePrint);
window.addEventListener("afterprint",()=>document.getElementById("print-area")?.replaceChildren());
window.addEventListener("beforeunload", (event) => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
window.addEventListener("hashchange", () => {
  if (window.location.hash.startsWith("#redefinir=") && allowLeave()) {
    state.dirty = false;
    state.user = null;
    if (modal.open) modal.close();
    renderAuth();
  }
});
if (/^#(?:redefinir=|google)/.test(window.location.hash)) {
  await renderAuth();
} else {
  try { await boot(); } catch { await renderAuth(); }
}
