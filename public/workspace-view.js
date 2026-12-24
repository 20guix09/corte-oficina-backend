import {overviewPanels} from "./dashboard-view.js";
import {icon,themeControl} from './interface.js';
import {escapeHtml as e} from './report.js';

export function workspaceView({content,title,subtitle,user,view,navOpen,showRefresh,editor,headerActions}) {
  const role={admin:'Administrador',planejador:'Planejador',operador:'Operador'}[user.role] || user.role;
  const initials=user.name?.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase() || 'P';
  const production=[['projetos','Projetos'],['materiais','Chapas e materiais'],['retalhos','Banco de sobras']];
  const management=[['maquina','Regras de corte'],...(user.role==='admin'?[['equipe','Equipe']]:[]),['conta','Minha conta']];
  const links=list=>list.map(([id,label])=>`<button type="button" data-nav="${id}" aria-current="${view===id?'page':'false'}" class="${view===id?'active':''}">${icon(id)}<span>${label}</span></button>`).join('');
  const overview=view==='projetos'&&showRefresh;
  const hour=new Date().getHours(),salutation=hour<12?'Bom dia':hour<18?'Boa tarde':'Boa noite';
  const heading=overview?`${salutation}, ${user.name?.trim().split(/\s+/)[0] || 'equipe'}`:title;
  return `<div class="shell" data-screen="${editor?'editor':e(view)}">
    <aside class="sidebar ${navOpen?'nav-open':''}" id="main-sidebar">
      <div class="sidebar-head"><a class="logo" id="workspace-home" href="/" aria-label="Pontual Móveis, início"><img class="brand-logo" src="/assets/pontual-logo.png" width="1568" height="334" alt="Pontual Móveis"></a><button type="button" id="toggle-menu" class="mobile-menu" aria-label="Abrir ou fechar menu" aria-controls="workspace-nav" aria-expanded="${navOpen}">${icon('menu')}</button></div>

      <nav id="workspace-nav" aria-label="Navegação principal"><div class="nav-group"><span class="nav-label">Produção</span>${links(production)}</div><div class="nav-group"><span class="nav-label">Gerenciar</span>${links(management)}</div></nav>

      <div class="bottom"><div class="sidebar-profile"><span class="avatar">${e(initials)}</span><span><strong>${e(user.name)}</strong><small>${e(role)}</small></span><button id="logout" title="Sair da conta" aria-label="Sair da conta">${icon('logout')}</button></div></div>
    </aside>
    <main class="main" id="main-content"><div class="workspace-bar no-print"><form id="workspace-search" class="workspace-search" role="search"><label class="sr-only" for="workspace-search-input">Buscar projetos da oficina</label>${icon('search')}<input type="search" id="workspace-search-input" placeholder="Buscar projetos, clientes ou pedidos" autocomplete="off"><kbd>Ctrl K</kbd></form><div class="topbar-actions"><span class="workspace-today">${icon('calendar')}${new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric'}).format(new Date())}</span><span class="workspace-unit">mm</span>${showRefresh?`<button type="button" id="refresh-view" class="refresh-view icon-button" aria-label="Atualizar dados desta tela" title="Atualizar dados">${icon('refresh')}</button>`:''}${themeControl()}<span class="avatar avatar-small" title="${e(user.name)}">${e(initials)}</span></div></div>
      <div class="workspace-content"><header class="topbar"><div><h1>${e(heading)}</h1>${subtitle?`<p class="muted">${e(subtitle)}</p>`:''}</div>${headerActions?`<div class="page-heading-actions no-print">${headerActions}</div>`:`<span class="workspace-date no-print">${new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'long'}).format(new Date())}</span>`}</header>${content}<footer class="workspace-footer no-print"><span>Pontual Móveis</span><span>Planejamento de produção</span></footer></div>
    </main></div>`;
}

export function dashboardView({user,projects,materials,scraps,canEdit,metric}) {
  const available=scraps.filter(s=>s.status==='disponivel').length;
  const totalArea=scraps.filter(s=>s.status==='disponivel').reduce((n,s)=>n+s.comprimento*s.largura/1e6,0);
  return `<div class="stats dashboard-stats"><div class="stat"><span class="stat-mark">${icon('projetos')}</span><span>Projetos na oficina</span><strong>${projects.length}</strong><small>Planejamentos cadastrados</small></div><div class="stat"><span class="stat-mark">${icon('materiais')}</span><span>Tipos de chapa</span><strong>${materials.length}</strong><small>Formatos no catálogo</small></div><div class="stat"><span class="stat-mark">${icon('retalhos')}</span><span>Sobras disponíveis</span><strong>${available}</strong><small>Entre ${scraps.length} sobras cadastradas</small></div><div class="stat"><span class="stat-mark">${icon('layers')}</span><span>Área disponível</span><strong>${totalArea.toLocaleString('pt-BR',{maximumFractionDigits:2})}<em>m²</em></strong><small>Área bruta, antes dos refilos</small></div></div>
    ${overviewPanels({projects,scraps,canEdit,metric})}
    <section class="card projects-panel"><div class="projects-heading"><div><h2>Todos os projetos <span class="count-badge">${projects.length}</span></h2><p class="muted">Continue de onde parou ou comece um novo pedido.</p></div><label class="search-field">${icon('search')}<input id="search-project" aria-label="Buscar projeto" placeholder="Buscar projeto, cliente ou pedido"></label></div><div class="table-wrap"><table><thead><tr><th>Projeto</th><th>Cliente</th><th>Origem</th><th>Atualizado em</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody id="project-rows"></tbody></table></div></section>
    <div class="integration-note">${icon('shield')}<p><strong>Planeje, confira, produza.</strong> Revise os planos com o operador. A integração Titanium permanece em validação.</p></div>`;
}

export function projectRow(p) {
  const date=new Date(p.atualizadoEm);
  return `<tr><td><div class="project-cell"><span class="project-file">${icon('folder')}</span><span><strong>${e(p.nome)}</strong><small>${p.pedido?'Pedido '+e(p.pedido):'Projeto de corte'}</small></span></div></td><td>${e(p.cliente || 'Cliente não informado')}</td><td><span class="source-tag">${p.origemXml?'XML Promob':'Não informada'}</span></td><td><span class="date-cell">${Number.isNaN(date.valueOf())?'—':date.toLocaleDateString('pt-BR')}</span></td><td><button class="open-project" data-open="${e(p.id)}">Abrir projeto ${icon('chevron')}</button></td></tr>`;
}

export function stockView({scrap,values,canEdit}) {
  return `<section class="card stock-panel"><div class="projects-heading"><div><h2>${scrap?'Banco de sobras':'Catálogo de chapas'} <span class="count-badge">${values.length}</span></h2><p class="muted">${scrap?'Material que já existe na oficina, pronto para um próximo projeto.':'Formatos, acabamentos e custos para planejar seus pedidos.'}</p></div>${canEdit?`<button class="primary" id="add-stock">${icon('plus')} ${scrap?'Cadastrar sobra':'Cadastrar chapa'}</button>`:''}</div><div class="stock-tools"><label class="search-field">${icon('search')}<input id="search-stock" aria-label="Buscar ${scrap?'sobras':'chapas'}" placeholder="Buscar material, acabamento ou código"></label><span>${scrap?'Somente as sobras disponíveis entram na otimização.':'Catálogo de formatos · não representa saldo de estoque'}</span></div><div class="table-wrap"><table><thead><tr><th>${scrap?'Código / local':'Material'}</th><th>Acabamento / espessura</th><th>Formato e margens</th><th>${scrap?'Situação':'Custo por chapa'}</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody id="stock-rows"></tbody></table></div></section>`;
}

export function stockRow(s,{scrap,canEdit,hint,fmt,money}) {
  return `<tr><td><div class="project-cell"><span class="project-file">${icon(scrap?'retalhos':'layers')}</span><span><strong>${e(scrap?s.codigo:s.material)}</strong><small>${e(scrap?s.local:[s.fornecedor,s.linha,s.classificacao].filter(Boolean).join(' · '))}</small>${scrap&&s.origemProjeto?`<small>Projeto: ${e(s.origemProjeto)}<br>Pedido ${e(s.origemPedido||'—')} · Chapa ${e(s.origemChapaNumero||s.origemChapa)}</small>`:''}</span></div></td><td><strong>${e(s.acabamento)}</strong> <span class="thickness-badge">${fmt(s.espessura)} mm</span>${hint(s)}${scrap?`<br><small>${e(s.material)}</small>`:''}</td><td>${fmt(s.comprimento)} × ${fmt(s.largura)} mm<br><small>Margens (esq., dir., sup., inf.) ${Object.values(s.refilos).map(v=>fmt(v)).join(' / ')}</small></td><td>${scrap?`<span class="tag ${s.status==='disponivel'?'':'warn'}">${e(s.status)}</span>`:s.custo>0?money(s.custo):"Falta preço"}</td><td>${canEdit&&(!scrap||s.status==='disponivel')?`<div class="stock-actions"><button data-edit-stock="${e(s.id)}">Editar</button><button class="danger" data-remove-stock="${e(s.id)}">Excluir</button></div>`:''}</td></tr>`;
}

export function projectActions(canEdit) {
  return canEdit ? `<button type="button" id="new-project">${icon('plus')} Novo projeto</button><button class="primary" id="new-import">${icon('upload')} Importar XML</button>` : '';
}
