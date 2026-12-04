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
import { materialConvention, CADASTRO_PROFILES } from "./material-conventions.js";
import { buildReport, reportSections } from "./report.js";
import { mountViewport } from "./viewport.js";
import { titaniumView } from "./titanium-view.js";
const $ = (s) => document.querySelector(s),
  app = $("#app"),
  modal = $("#modal");
const state = {
  user: null,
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
  navOpen: false,
  menuScreen: true,
};
let navigationId = 0, sessionEpoch = 0, menuEdited = false, brandShown = false;
const workspaceCache = createDataCache(() => readWorkspace(api));
const teamCache = createDataCache(async () => (await api("/api/equipe")).dados);
app.addEventListener("input", () => { menuEdited = true; });
app.addEventListener("change", () => { menuEdited = true; });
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
  return note ? `<br><small>${esc(note.texto)}</small>` : "";
};
const unitIndex = createUnitIndex();
const units = () => unitIndex(state.pieces).units;
const unitById = id => unitIndex(state.pieces).byId.get(id);
const draftReport = createReportMemo(buildReport);
const path = () => `/api/projetos/${state.project.id}`;
async function downloadPdf(route, filename) {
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
  modal.showModal();
  $("#modal-form").onsubmit = async (event) => {
    event.preventDefault();
    const button =
      event.submitter || event.target.querySelector("button[type=submit]");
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
  state.viewportCleanup?.();
  state.viewportCleanup = null;
  return mountAccess(app, api, boot);
}
function shell(content, title, subtitle = "") {
  state.viewportCleanup?.();
  state.viewportCleanup = null;
  const links = [
    ["projetos", "Projetos"],
    ["materiais", "Chapas"],
    ["retalhos", "Sobras em estoque"],
    ["maquina", "Regras de corte"],
    ...(state.user.role === "admin" ? [["equipe", "Equipe"]] : []),
    ["conta", "Minha conta"],
  ];
  const role = {admin:"Administrador",planejador:"Planejador",operador:"Operador"}[state.user.role] || state.user.role;
  const initials = state.user.name?.trim().split(/\s+/).slice(0,2).map(word=>word[0]).join("").toUpperCase() || "P";
  app.innerHTML = `<div class="shell"><aside class="sidebar ${state.navOpen?'nav-open':''}" id="main-sidebar"><div class="sidebar-head"><a class="logo" href="/" aria-label="Pontual Móveis"><img class="brand-logo" src="/assets/pontual-logo.png" alt="Pontual Móveis" width="1568" height="334"></a><button type="button" id="toggle-menu" class="mobile-menu" aria-label="Abrir ou fechar menu" aria-controls="workspace-nav" aria-expanded="${state.navOpen}">${icon('menu')}</button></div><p class="workspace-caption">Planejamento de corte</p><nav id="workspace-nav" aria-label="Navegação principal"><span class="nav-label">PRODUÇÃO</span>${links.map(([id,label],index)=>`${index===4?'<span class="nav-label nav-settings">GESTÃO</span>':''}<button data-nav="${id}" aria-current="${state.view===id?'page':'false'}" class="${state.view===id?'active':''}">${icon(id)}<span>${label}</span>${state.view===id?'<span class="nav-active-dot" aria-hidden="true"></span>':''}</button>`).join('')}</nav><div class="bottom"><div class="sidebar-profile"><span class="avatar">${esc(initials)}</span><span><strong>${esc(state.user.name)}</strong><small>${esc(role)}</small></span><button id="logout" title="Sair da conta" aria-label="Sair da conta">${icon('logout')}</button></div></div></aside><main class="main"><div class="workspace-bar no-print"><div class="breadcrumbs">${icon('grid')}<span>Pontual</span>${icon('chevron')}<span>${esc(title)}</span></div><div class="topbar-actions"><span class="workspace-unit">Medidas em mm</span>${state.menuScreen && !state.draft ? `<button type="button" id="refresh-view" class="refresh-view" aria-label="Atualizar dados desta tela" title="Atualizar dados">${icon("refresh")}</button>` : ""}${themeControl()}<span class="avatar avatar-small" title="${esc(state.user.name)}">${esc(initials)}</span></div></div><div class="workspace-content"><header class="topbar"><div><h1>${esc(title)}</h1>${subtitle?`<p class="muted">${esc(subtitle)}</p>`:''}</div></header>${content}</div></main></div>`;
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
  shell(
    `<section class="production-intro"><div><h2>Olá, ${esc(state.user.name?.trim().split(/\s+/)[0] || "equipe")}.</h2><p>Escolha um projeto ou importe as peças para começar.</p></div>${editable()?`<div class="intro-actions"><button class="primary" id="new-import">${icon('upload')}<span>Importar XML</span></button><button id="new-project">${icon('plus')}<span>Novo projeto</span></button></div>`:''}</section><div class="stats dashboard-stats"><div class="stat"><span class="stat-mark">${icon('projetos')}</span><span class="muted">Projetos na oficina</span><strong>${state.projects.length}</strong><small>Pedidos e revisões de corte</small></div><div class="stat"><span class="stat-mark">${icon('materiais')}</span><span class="muted">Tipos de chapa</span><strong>${state.materials.length}</strong><small>Materiais e espessuras</small></div><div class="stat"><span class="stat-mark">${icon('retalhos')}</span><span class="muted">Sobras disponíveis</span><strong>${state.scraps.filter(s=>s.status==='disponivel').length}</strong><small>Material para reaproveitar</small></div></div><section class="card projects-panel"><div class="row between"><div><h2>Projetos da oficina <span class="count-badge">${state.projects.length}</span></h2><p class="muted">Peças, planos e histórico em um só lugar.</p></div><label class="search-field">${icon('search')}<input id="search-project" aria-label="Buscar projeto" placeholder="Buscar nome, cliente ou pedido"></label></div><div class="table-wrap"><table><thead><tr><th>Projeto</th><th>Cliente / pedido</th><th>Última atualização</th><th></th></tr></thead><tbody id="project-rows"></tbody></table></div></section><div class="integration-note">${icon('shield')}<p><strong>Preparação e revisão do plano</strong><br>A exportação para a Titanium aguarda integração e validação na máquina.</p></div>`,
    "Projetos",
    "Importe as peças, planeje as chapas e acompanhe as versões.",
  );
  mountTable($("#project-rows"),state.projects,{
    columns:4,search:$("#search-project"),text:p=>`${p.nome} ${p.cliente} ${p.pedido}`,
    empty:'Nenhum projeto encontrado. Importe um XML ou crie seu primeiro projeto.',
    row:p=>`<tr><td><div class="project-cell"><span class="project-file">${icon('file')}</span><span><strong>${esc(p.nome)}</strong><small>${p.pedido?'Pedido '+esc(p.pedido):'Projeto de corte'}</small></span></div></td><td>${esc(p.cliente || '—')}<br><small>${esc(p.pedido)}</small></td><td><span class="date-cell">${new Date(p.atualizadoEm).toLocaleDateString('pt-BR')}</span></td><td><button class="open-project" data-open="${esc(p.id)}">Abrir projeto</button></td></tr>`,
    onRender:()=>document.querySelectorAll('[data-open]').forEach(button=>button.onclick=()=>openProject(button.dataset.open).catch(error=>toast(error.message)))
  });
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
        return `<tr><td>${state.plans.length - i} · ${esc(p.status || "antigo")}${p.retalhosRegistrados ? " · produzido" : ""}${p.projectVersion !== state.project.versao ? " · desatualizado" : ""}<br><small>${esc(p.autor || "")}</small>${!m ? '<br><span class="tag warn">Sem resumo salvo</span>' : ""}</td><td>${m?.chapasNovas ?? "—"}</td><td>${m?.retalhosUsados ?? "—"}</td><td>${m ? fmt(m.aproveitamento) + "%" : "—"}</td><td>${m ? fmt(m.maiorRetalho / 1e6, 3) + " m²" : "—"}</td><td>${m ? money(m.custoChapas) : "—"}</td><td>${p.relatorioDisponivel ? `<button data-plan="${esc(p.id)}">Ver plano</button>` : '<span class="muted">Gere um novo plano</span>'}</td></tr>`;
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
    `<div class="row between"><button id="back-projects">Projetos</button><div class="row">${can ? '<button id="edit-project">Editar dados</button><button class="danger" id="delete-project">Excluir</button>' : ""}</div></div>${produced ? '<div class="notice">Produção confirmada. Este projeto está disponível para consulta; crie outro para uma nova execução.</div>' : ""}<div class="stats" style="margin-top:16px"><div class="stat"><span>Unidades</span><strong>${quantity}</strong></div><div class="stat"><span>Materiais e espessuras</span><strong>${new Set(state.pieces.map(key)).size}</strong></div><div class="stat"><span>Planos salvos</span><strong>${state.plans.length}</strong></div><div class="stat"><span>Revisão das peças</span><strong>${state.project.versao}</strong></div></div><section class="card"><div class="row between"><h2>Peças do projeto</h2>${can ? '<div class="row"><button class="primary" id="import-xml">' + icon("upload") + ' Importar XML</button><button id="add-piece">+ Peça</button><button id="setup-materials">Ver chapas do XML</button></div>' : ""}</div><p class="muted">Medidas originais em mm, já no tamanho de corte. A posição exigida define a orientação inicial. Giro adicional só com permissão explícita.</p><div class="piece-tools"><label class="search-field">${icon("search")}<input id="search-pieces" aria-label="Buscar peças" placeholder="Buscar peça, material ou acabamento"></label></div><div class="table-wrap"><table><thead><tr><th>Peça</th><th>Medidas</th><th>Qtde</th><th>Material</th><th>Giro</th><th></th></tr></thead><tbody id="piece-rows"></tbody></table></div><div class="actions">${can ? `<button id="optimize" class="primary" ${quantity ? "" : "disabled"}>Otimizar automaticamente</button><button id="manual" ${quantity ? "" : "disabled"}>Montar manualmente</button>` : ""}</div></section><section class="card titanium-panel"><div class="row between"><h2>Conferência da Titanium</h2>${editable() ? '<button id="analyze-titanium">Conferir arquivo .lote</button>' : ""}</div><p class="muted">Compare um lote de referência com as peças deste projeto. A análise não altera materiais nem envia comandos à máquina.</p>${titaniumView(state.reference)}</section>${state.historyError ? `<div class="notice">${esc(state.historyError)}</div>` : ""}<section class="card"><h2>Histórico de planos</h2><p class="muted">Os números abaixo comparam as alternativas deste projeto. Custo de chapa é uma estimativa de compra, sem mão de obra.</p><div class="table-wrap"><table><thead><tr><th>Versão</th><th>Chapas novas</th><th>Sobras usadas</th><th>Aproveitamento</th><th>Maior sobra útil</th><th>Custo de chapas</th><th></th></tr></thead><tbody>${historyRows()}</tbody></table></div></section>`,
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
  click("optimize", optimizeDialog);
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
function pieceDialog(p) {
  dialog(
    p ? "Editar peça" : "Nova peça",
    `<div class="grid">${field("codigo", "Código", p?.codigo || "", "", "required")}${field("descricao", "Descrição", p?.descricao || "", "", "required")}${field("largura", "Dimensão X / largura (mm)", p?.largura || 600, "number", 'required min="0.001" step="0.001"')}${field("comprimento", "Dimensão Y / comprimento (mm)", p?.comprimento || 400, "number", 'required min="0.001" step="0.001"')}${field("espessura", "Espessura (mm)", p?.espessura || 15, "number", 'required min="0.001" step="0.001"')}${field("quantidade", "Quantidade", p?.quantidade || 1, "number", 'required min="1" max="500" step="1"')}${field("material", "Material / nome no XML", p?.material || "MDF", "", "required")}${field("acabamento", "Acabamento / cor", p?.acabamento || "Branco", "", "required")}${field("fornecedor", "Fornecedor", p?.fornecedor || "")}${field("linha", "Linha", p?.linha || "")}${select("rotacaoFixa", "Posição exigida na chapa", [[0,"0° · dimensões X/Y originais"],[90,"90° · dimensões X/Y invertidas no plano"]], p?.rotacaoFixa ?? 0)}</div><label class="check"><input name="giroPermitido" type="checkbox" ${p?.giroPermitido ? "checked" : ""}>Permitir giro adicional de 90° desta peça</label><p class="muted">A posição exigida define a direção inicial. A convenção Pontual interpreta Y como posição a 90° e N como 0°, conforme a correspondência observada no PDF Vet Care. Confira com o projeto e o operador antes de produzir ou liberar giro adicional.</p><label>Informação de bordas<textarea name="bordas">${esc(p?.bordas || "Não informadas")}</textarea></label>${p ? `<p class="muted">Orientação recebida no XML: ${esc(p.orientacaoXml || "não informada")}. Dimensão de chapa no XML: ${esc(JSON.stringify(p.chapaXml || {}))}.</p>` : ""}`,
    async (data) => {
      const body = {
        ...p,
        ...Object.fromEntries(data),
        giroPermitido: data.has("giroPermitido"),
        giroOrigem: "manual",
      };
      for (const n of ["largura", "comprimento", "espessura", "quantidade", "rotacaoFixa"])
        body[n] = num(data, n);
      await api(
        path() + "/pecas" + (p ? `/${p.id}` : ""),
        p ? "PUT" : "POST",
        body,
      );
      await loadProject();
      renderProject();
    },
  );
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
  return `${scrap ? `<div class="grid">${field("codigo", "Código da sobra", s.codigo || "", "", "required")}${field("local", "Local no estoque", s.local || "", "", "required")}</div>` : ""}<div class="grid">${field("material", "Material / nome no XML", s.material || "", "", "required")}${field("acabamento", "Acabamento / cor", s.acabamento || "", "", "required")}${field("fornecedor", "Fornecedor", s.fornecedor || "")}${field("linha", "Linha", s.linha || "")}${field("codigoMaterial", "Código do material", s.codigoMaterial || "")}${field("descricaoMaterial", "Descrição do material", s.descricaoMaterial || "")}${field("espessura", "Espessura (mm)", s.espessura || 15, "number", 'required min="0.001" step="0.001"')}${field("comprimento", "Comprimento horizontal X (mm)", s.comprimento || 2750, "number", 'required min="1" step="0.001"')}${field("largura", "Largura vertical Y (mm)", s.largura || DEFAULT_SHEET.largura, "number", 'required min="1" step="0.001"')}${field("custo", "Custo por chapa (R$)", s.custo ?? 0, "number", 'required min="0" step="0.01"')}</div><label class="check"><input type="checkbox" name="giroPadrao" ${s.giroPadrao ? "checked" : ""}>Permitir giro de 90° nas próximas importações deste material</label><h3 style="margin-top:18px">Refilo em cada lado (mm)</h3><div class="grid">${Object.entries(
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
  shell(
    `<section class="card"><div class="row between"><h2>${scrap ? "Sobras registradas" : "Tipos de chapa"}</h2>${editable() ? '<button class="primary" id="add-stock">+ Cadastrar</button>' : ""}</div><p class="muted">${scrap ? "Registre somente sobras que existem fisicamente. A otimização considera as disponíveis, preservando seu eixo original." : "Cada cadastro é um tipo de chapa que pode ser comprado. O piloto não controla saldo de chapas novas."}</p><div class="table-wrap"><table><thead><tr><th>${scrap ? "Código / local" : "Material"}</th><th>Acabamento / espessura</th><th>Dimensões X × Y</th><th>${scrap ? "Situação" : "Custo"}</th><th></th></tr></thead><tbody>${
      values
        .map(
          (s) =>
            `<tr><td>${esc(scrap ? s.codigo : s.material)}<br><small>${esc(scrap ? s.local : "")}</small>${scrap && s.origemProjeto ? `<br><small>Projeto: ${esc(s.origemProjeto)}<br>Pedido: ${esc(s.origemPedido || "—")} · Chapa ${esc(s.origemChapaNumero || s.origemChapa)}</small>` : ""}</td><td>${esc(s.acabamento)} · ${fmt(s.espessura)} mm${materialHint(s)}${scrap ? `<br><small>${esc(s.material)}</small>` : ""}</td><td>${fmt(s.comprimento)} × ${fmt(s.largura)} mm<br><small>Refilo E/D/S/I: ${Object.values(
              s.refilos,
            )
              .map((v) => fmt(v))
              .join(
                " / ",
              )}</small></td><td>${scrap ? esc(s.status) : money(s.custo)}</td><td>${editable() && (!scrap || s.status === "disponivel") ? `<button data-edit-stock="${s.id}">Editar</button> <button class="danger" data-remove-stock="${s.id}">Excluir</button>` : ""}</td></tr>`,
        )
        .join("") ||
      '<tr><td colspan="5" class="empty">Nada cadastrado ainda.</td></tr>'
    }</tbody></table></div></section>`,
    scrap ? "Sobras em estoque" : "Chapas",
    scrap
      ? "Reaproveite material disponível nos próximos projetos."
      : "Dimensões, margens e custo por material e espessura.",
  );
  const url = "/api/" + view;
  function form(s) {
    dialog(
      scrap ? "Cadastrar / editar sobra" : "Cadastrar / editar chapa",
      stockFields(s, scrap),
      async (data) => {
        await api(url + (s ? "/" + s.id : ""), s ? "PUT" : "POST", {
          ...stockBody(data),
          ...(s ? { versao: s.versao } : {}),
        });
        await refreshStock();
        renderStock(view);
      },
    );
  }
  click("add-stock", () => form());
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
    `<section class="card"><h2>Perfil de corte</h2><p class="muted">O valor das fases limita mudanças de direção ao longo de cada ramo da sequência. A interpretação do controlador ainda precisa ser conferida.</p><form id="machine-form">${select("perfilCadastros", "Convenção dos cadastros e orientação XML", CADASTRO_PROFILES, m.perfilCadastros || "literal")}<p class="muted">No perfil Pontual, Rosa identifica branco de uma face; ISOPOR é o apelido da chapa de formato especial. Na orientação XML, Y exige posição a 90° e N exige 0°, sem giro adicional. Essa interpretação foi inferida do PDF Vet Care e exige conferência do operador. Os nomes e as medidas originais são preservados. Configure o giro no cadastro de cada material.</p><div class="grid">${field("nome", "Nome do perfil", m.nome)}${field("serra", "Espaço consumido pela serra (mm)", m.serra, "number", 'min="0.01" step="0.01" required')}${field("corteMaximo", "Comprimento máximo de corte (mm)", m.corteMaximo, "number", 'min="1" required')}${field("fases", "Limite de fases", m.fases, "number", 'min="1" max="20" required')}${field("minimoRetalhoLargura", "Lado menor mínimo da sobra útil (mm)", m.minimoRetalhoLargura, "number", 'min="1" required')}${field("minimoRetalhoComprimento", "Lado maior mínimo da sobra útil (mm)", m.minimoRetalhoComprimento, "number", 'min="1" required')}</div><div class="actions">${state.user.role === "admin" ? '<button class="primary">Salvar regras</button>' : '<p class="muted">Somente o administrador altera o perfil.</p>'}</div></form></section><div class="notice">Parâmetros iniciais: serra de 5 mm, corte de 2800 mm e 6 fases, conforme a foto do plugin. Os limites de sobra de 200 × 400 mm são uma sugestão configurável. Refilo interno, resto de fase, pinças e acabamento manual ainda não são simulados. O plano exige conferência do operador.</div>`,
    "Regras de corte",
    "Uma sequência passante, com as peças e o sentido do veio preservados.",
  );
  $("#machine-form").onsubmit = async (event) => {
    event.preventDefault();
    try {
      const data = new FormData(event.target),
        body = Object.fromEntries(data);
      for (const k of [
        "serra",
        "corteMaximo",
        "fases",
        "minimoRetalhoLargura",
        "minimoRetalhoComprimento",
      ])
        body[k] = num(data, k);
      await api("/api/maquina", "PUT", { ...body, versao: m.versao });
      await refreshStock();
      state.reference = null;
      renderMachine();
      toast("Regras salvas para os próximos planos.");
    } catch (e) {
      toast(e.message);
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
function optimizeDialog(planoBaseId = null) {
  planoBaseId = typeof planoBaseId === "string" ? planoBaseId : null;
  const stocks = state.materials.filter((m) =>
    state.pieces.some((p) => key(p) === key(m)),
  );
  dialog(
    "Otimizar automaticamente",
    `<p>As chapas foram obtidas do XML e dos cadastros existentes. O cálculo usa primeiro as sobras disponíveis compatíveis e depois chapas novas.</p><ul>${stocks.map((m) => `<li>${esc(m.acabamento)} · ${m.espessura} mm · ${m.comprimento} × ${m.largura} mm</li>`).join("")}</ul>${field("tentativas", "Alternativas por material", 80, "number", 'required min="1" max="200" step="1"')}<p class="muted">O sistema salva a melhor alternativa encontrada. Depois você pode ajustar manualmente e baixar o plano em PDF.</p>`,
    async (data) => {
      const result = (
        await api(path() + "/otimizar", "POST", {
          tentativas: num(data, "tentativas"),
          confirmado: true,
          ...(planoBaseId ? { planoBaseId } : {}),
        })
      ).dados;
      await loadProject();
      openPlan(result);
    },
    "Gerar plano de corte",
  );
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
  return `${index + 1} · ${board.stock.acabamento} · ${board.stock.espessura} mm${board.stock.fornecedor ? " · " + board.stock.fornecedor : ""}${board.stock.linha ? " · " + board.stock.linha : ""} · ${board.stock.source === "scrap" ? "Sobra " + board.stock.codigo : "Chapa nova"}`;
}
function goBoard(index) {
  state.board = Math.max(
    0,
    Math.min(Number(index) || 0, state.draft.boards.length - 1),
  );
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
  return `<details class="card material-analysis no-print" open><summary>Materiais e espessuras deste plano</summary><p class="muted">Cada linha é um grupo compatível. Peças de espessuras, fornecedores ou linhas diferentes ficam separadas mesmo quando a cor é igual.</p>${analysis ? `<div class="${analysis.minimoChapasComprovado ? "success-note" : "notice"}">${analysis.minimoChapasComprovado ? `Este plano atingiu o mínimo de ${analysis.limiteInferiorChapasNovas} chapa(s) nova(s) permitido pela área útil e pelo estoque considerado.` : `O limite inferior por área é ${analysis.limiteInferiorChapasNovas} chapa(s) nova(s). Isso não comprova que essa quantidade seja executável com todos os cortes.`} A distribuição e as sobras ainda podem ter outras alternativas.</div>` : ""}<div class="table-wrap"><table><thead><tr><th>Material / acabamento</th><th>Espessura</th><th>Unidades</th><th>Chapas novas</th><th>Sobras usadas</th><th>Mínimo por área</th><th>Maior sobra útil</th><th></th></tr></thead><tbody>${groups.map((g) => `<tr><td>${esc(g.material)} · ${esc(g.acabamento)}<br><small>${esc([g.fornecedor, g.linha].filter(Boolean).join(" · "))}</small></td><td><strong>${g.espessura} mm</strong></td><td>${g.unidades}</td><td>${g.chapasNovas}</td><td>${g.sobrasUsadas}</td><td>${g.limiteInferiorChapasNovas ?? "—"}</td><td>${fmt(g.maiorSobra / 1e6, 3)} m²</td><td><button data-material-board="${plan.boards.findIndex((b) => b.id === g.chapas[0])}">Ver chapas</button></td></tr>`).join("")}</tbody></table></div></details>`;
}
function bindInspector(p,board,selected) {
  if ($("#position-form"))
    $("#position-form").onsubmit = (event) => {
      event.preventDefault();
      const data = new FormData(event.target);
      checkpoint();
      selected.x = num(data, "x");
      selected.y = num(data, "y");
      renderEditor();
    };
  click("rotate", () => {
    checkpoint();
    [selected.w, selected.h] = [selected.h, selected.w];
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
    checkpoint();
    board.pieces = board.pieces.filter((q) => q.unitId !== selected.unitId);
    target.pieces.push({
      ...selected,
      x: target.stock.refilos.esquerda,
      y: target.stock.refilos.superior,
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
  shell(
    `<div class="row between no-print"><button id="back-detail">← Peças e histórico</button><div class="row">${can ? `<button id="undo" ${state.undo.length ? "" : "disabled"}>Desfazer</button><button id="redo" ${state.redo.length ? "" : "disabled"}>Refazer</button><button id="save-plan" class="primary">Validar e salvar</button>` : ""}<span class="tag ${state.dirty ? "warn" : ""}">${state.dirty ? "Alterações não validadas" : p.retalhosRegistrados ? "Produção confirmada" : p.status === "aprovado" ? "Revisão aprovada" : "Em revisão"}</span></div></div>${state.dirty ? '<div class="notice no-print">As posições foram alteradas. Valide e salve para reconstruir a sequência de cortes e atualizar os indicadores.</div>' : ""}${p.projectVersion !== state.project.versao ? '<div class="notice no-print">Este plano pertence a uma revisão anterior das peças. Ele serve para consulta. Gere um novo plano.</div>' : ""}${metrics ? `<div class="stats no-print" style="margin-top:15px"><div class="stat"><span>Chapas novas</span><strong>${metrics.chapasNovas}</strong></div><div class="stat"><span>Aproveitamento${state.dirty ? " salvo" : ""}</span><strong>${fmt(metrics.aproveitamento)}%</strong></div><div class="stat"><span>Maior sobra útil${state.dirty ? " salva" : ""}</span><strong>${fmt(metrics.maiorRetalho / 1e6, 3)} m²</strong></div><div class="stat"><span>Custo de chapas${state.dirty ? " salvo" : ""}</span><strong>${money(metrics.custoChapas)}</strong></div></div>` : ""}<section class="card no-print"><div class="row editor-controls"><button id="editor-prev" ${state.board <= 0 ? "disabled" : ""}>← Anterior</button><button id="editor-next" ${state.board >= p.boards.length - 1 ? "disabled" : ""}>Próxima →</button><label style="flex:1">Chapa<select id="board-select">${p.boards.map((b, i) => `<option value="${i}" ${state.board === i ? "selected" : ""}>${esc(boardLabel(b, i))}</option>`).join("")}</select></label>${can ? '<button id="add-board">+ Chapa / sobra</button><button id="remove-board">Remover chapa vazia</button>' : ""}</div><div class="editor-layout" style="margin-top:16px"><div>${board ? `<div class="row between"><h3>${esc(board.stock.acabamento)} <span class="thickness-badge">${board.stock.espessura} mm</span> · ${fmt(board.stock.comprimento)} × ${fmt(board.stock.largura)} mm</h3><small>Desenho em cm · posição X/Y em mm · sobras brancas</small></div><section id="editor-canvas-panel" class="canvas-panel"><div class="zoom-toolbar"><span>Visualização</span><button type="button" data-zoom-out aria-label="Diminuir zoom">−</button><output data-zoom-label aria-live="polite">100%</output><button type="button" data-zoom-in aria-label="Aumentar zoom">+</button><button type="button" data-zoom-fit>Ajustar à tela</button><button type="button" data-zoom-expand>Tela cheia</button></div><div id="editor-viewport" class="canvas" data-viewport tabindex="0" aria-label="Área da chapa com zoom"><div data-surface>${drawBoard(board, state.selected, !state.dirty && state.cut?.chapa === board.id ? state.cut : null, esc, { showRemnants: !state.dirty })}</div></div><small class="zoom-help">Ctrl + roda: zoom. Arraste o fundo ampliado para navegar. As medidas das peças permanecem iguais.</small></section>` : '<div class="empty canvas">Adicione uma chapa para começar.</div>'}${missing.length ? `<h3 style="margin-top:15px">Unidades sem posição (${missing.length})</h3><div class="tray">${missing.map((p) => `<button data-place="${esc(p.unitId)}" ${can && board && key(p) === key(board.stock) ? "" : "disabled"} title="${esc(p.descricao)}">${esc(p.codigo)} · ${fmt(p.largura)} × ${fmt(p.comprimento)}</button>`).join("")}</div>` : '<p class="muted" style="margin-top:12px">Todas as unidades estão posicionadas.</p>'}</div><aside class="inspector">${inspectorContent(p,board,can,selected,original)}</aside></div></section>${!state.dirty && p.id ? materialAnalysis(p) : ""}${!state.dirty && p.steps ? `<section class="card no-print"><div class="row between"><h2>Sequência de cortes internos</h2><button id="clear-cut">Limpar destaque</button></div><p class="muted">Cortes passantes no bloco indicado; as posições são coordenadas do desenho original. Refilos externos não estão incluídos nestes passos.</p><div class="steps">${p.steps.map((s, i) => `<button data-step="${i}">${i + 1}. ${esc(s.chapa)} · ${s.eixo === "x" ? "Vertical (X)" : "Horizontal (Y)"} em ${fmt(s.posicao)} mm · bloco ${fmt(s.bloco.w)} × ${fmt(s.bloco.h)} mm · fase ${s.fase}</button>`).join("")}</div></section>` : ""}<section class="card no-print"><h2>Revisão e saída</h2><p>Confira o plano com o operador. A aprovação registra sua revisão das regras implementadas; os parâmetros específicos da Titanium ainda precisam ser validados.</p><div class="actions">${can && !state.dirty && p.id ? `<button id="approve" class="primary">Aprovar revisão</button>${p.status === "aprovado" ? '<button id="release">Retornar à revisão</button>' : ""}` : ""}${can && !state.dirty && p.id ? '<button id="refine-plan">Melhorar este plano</button>' : ""}<button id="download-pdf" class="primary" ${state.dirty || !p.id ? "disabled" : ""}>Baixar plano de corte PDF</button><button id="download-labels" title="Etiquetas da ficha preservada no plano salvo" ${state.dirty || !p.id || !p.pecasSnapshot?.length ? "disabled" : ""}>Baixar etiquetas PDF</button><button id="print-plan" ${state.dirty || !p.id ? "disabled" : ""}>Imprimir plano</button><button id="export-plan" ${state.dirty || p.status !== "aprovado" ? "disabled" : ""}>Baixar JSON do plano</button>${editable() && !state.dirty && p.status === "aprovado" && !p.retalhosRegistrados ? '<button id="register-scraps">Confirmar produção e registrar sobras</button>' : ""}<button disabled title="Leitor de referência disponível; exportação depende da homologação da integração">Exportar Titanium .lote · pendente</button></div><p class="muted">Etiquetas: uma página de 100 × 60 mm por unidade, com medidas em cm. Imprima em tamanho real (100%). Bordas mantêm a referência do cadastro original. O JSON é o formato interno de revisão do sistema. Não é um programa de corte para a máquina.</p></section>${report ? `<details id="report-preview" class="report-preview no-print" open><summary>Plano de corte · Chapa ${state.board + 1} de ${report.boards.length}</summary><div class="report-nav" role="group" aria-label="Navegar pelas chapas do relatório"><button type="button" id="report-prev" ${state.board === 0 ? "disabled" : ""}>← Anterior</button><label>Ver chapa<select id="report-board-select">${p.boards.map((b, i) => `<option value="${i}" ${state.board === i ? "selected" : ""}>${esc(boardLabel(b, i))}</option>`).join("")}</select></label><button type="button" id="report-next" ${state.board === p.boards.length - 1 ? "disabled" : ""}>Próxima →</button></div>${reportSections({ ...report, boards: [report.boards[state.board]] }, "screen")}</details><div id="print-area" class="print-only"></div>` : ""}`,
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
        if (piece.x !== x || piece.y !== y) {
          checkpoint();
          piece.x = x;
          piece.y = y;
        }
        state.selected = id;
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
  click("download-pdf", () => downloadPdf(`/planos/${p.id}/relatorio.pdf`, `plano-de-corte-${p.id}.pdf`));
  click("download-labels", () => downloadPdf(`/planos/${p.id}/etiquetas.pdf`, `etiquetas-${p.id}.pdf`));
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
  const r = board.stock.refilos,
    k = machine.serra,
    maxX = board.stock.comprimento - r.direita,
    maxY = board.stock.largura - r.inferior;
  const xs = [r.esquerda, ...board.pieces.map((p) => p.x + p.w + k)].sort(
      (a, b) => a - b,
    ),
    ys = [r.superior, ...board.pieces.map((p) => p.y + p.h + k)].sort(
      (a, b) => a - b,
    ),
    shapes = pieceShapes(original);
  for (const y of ys)
    for (const x of xs)
      for (const shape of shapes)
        if (
          x + shape.w <= maxX &&
          y + shape.h <= maxY &&
          board.pieces.every(
            (q) =>
              x + shape.w + k <= q.x ||
              q.x + q.w + k <= x ||
              y + shape.h + k <= q.y ||
              q.y + q.h + k <= y,
          )
        )
          return { x, y, ...shape };
  return null;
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
