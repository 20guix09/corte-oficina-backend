import {escapeHtml as e} from './report.js';
import {icon} from './interface.js';

const number=(n,d=0)=>Number(n).toLocaleString('pt-BR',{maximumFractionDigits:d});
const dateKey=date=>[date.getFullYear(),date.getMonth(),date.getDate()].join('-');

export function chartData(projects,scraps,metric='projects',now=new Date()) {
  if(metric==='scraps') {
    const groups=new Map();
    for(const s of scraps) {
      if(s.status!=='disponivel')continue;
      const thickness=Number(s.espessura),area=Number(s.comprimento)*Number(s.largura)/1e6;
      if(!Number.isFinite(thickness)||!Number.isFinite(area)||thickness<=0||area<=0)continue;
      groups.set(thickness,(groups.get(thickness)||0)+area);
    }
    let values=[...groups].sort((a,b)=>a[0]-b[0]).map(([t,value])=>({label:number(t,3)+' mm',value}));
    if(values.length>12)values=[...values.slice(0,12),{label:'Outras',value:values.slice(12).reduce((n,p)=>n+p.value,0)}];
    return {title:'Área disponível por espessura',subtitle:'Sobras disponíveis · área bruta, antes dos refilos',unit:'m²',values,
      total:values.reduce((n,p)=>n+p.value,0),empty:'Nenhuma sobra disponível',detail:'As sobras cadastradas aparecerão aqui, agrupadas por espessura.'};
  }
  const days=Array.from({length:7},(_,i)=>new Date(now.getFullYear(),now.getMonth(),now.getDate()-6+i));
  const counts=new Map(days.map(d=>[dateKey(d),0]));
  for(const p of projects) {
    const date=new Date(p.criadoEm);
    if(!Number.isNaN(date.valueOf())&&counts.has(dateKey(date)))counts.set(dateKey(date),counts.get(dateKey(date))+1);
  }
  const values=days.map(d=>({label:d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'}),value:counts.get(dateKey(d))}));
  return {title:'Projetos criados',subtitle:'Últimos 7 dias · data de criação do projeto',unit:'projetos',values,
    total:values.reduce((n,p)=>n+p.value,0),empty:'Sem novos projetos neste período',detail:'Novos projetos aparecem neste gráfico conforme forem cadastrados.'};
}

export function chartView(projects,scraps,metric='projects',now=new Date(),viewportWidth=760) {
  const original=chartData(projects,scraps,metric,now),W=Math.max(260,Math.min(900,Number(viewportWidth)||760));
  const compact=W<480;
  const values=compact&&metric==='scraps'&&original.values.length>6
    ? [...original.values.slice(0,5),{label:'Outras',value:original.values.slice(5).reduce((n,p)=>n+p.value,0)}] : original.values;
  const data={...original,values},H=compact?238:265,left=compact?35:44,right=compact?10:18,top=20,bottom=43;
  const max=Math.max(0,...data.values.map(p=>p.value));
  const upper=metric==='scraps'?Math.max(1,Math.ceil(max*1.15)):Math.max(4,Math.ceil(max/4)*4);
  const width=W-left-right,height=H-top-bottom,step=width/Math.max(1,data.values.length),bar=Math.min(44,step*.48);
  const grid=Array.from({length:5},(_,i)=>{
    const y=top+height*i/4,value=upper*(1-i/4);
    return `<g class="chart-grid"><line x1="${left}" x2="${W-right}" y1="${y}" y2="${y}"/><text x="${left-12}" y="${y+4}" text-anchor="end">${number(value,metric==='scraps'?1:0)}</text></g>`;
  }).join('');
  const bars=data.values.map((p,i)=>{
    const h=height*p.value/upper,x=left+step*i+(step-bar)/2,y=top+height-h;
    return `<g class="chart-column"><rect class="chart-bar ${i===data.values.length-1?'latest':''}" style="--bar-index:${i}" x="${x}" y="${y}" width="${bar}" height="${h}" rx="3"><title>${e(p.label)}: ${number(p.value,metric==='scraps'?2:0)} ${data.unit}</title></rect><text class="chart-label" x="${left+step*i+step/2}" y="${H-17}" text-anchor="middle">${compact&&metric==='projects'&&i%2===1?'':e(p.label)}</text></g>`;
  }).join('');
  return `<div class="chart-heading"><div><h2>${data.title}</h2><p>${data.subtitle}</p></div><div class="chart-tabs" role="group" aria-label="Indicador do gráfico"><button type="button" data-chart-metric="projects" aria-pressed="${metric==='projects'}" class="${metric==='projects'?'selected':''}">Projetos</button><button type="button" data-chart-metric="scraps" aria-pressed="${metric==='scraps'}" class="${metric==='scraps'?'selected':''}">Sobras</button></div></div>
    <div class="chart-plot ${data.total?'':'is-empty'}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${e(data.title)}. Total: ${number(data.total,metric==='scraps'?2:0)} ${data.unit}">${grid}${bars}</svg>${!data.total?`<div class="chart-empty">${icon(metric==='scraps'?'retalhos':'projetos')}<strong>${data.empty}</strong><p>${data.detail}</p></div>`:''}</div>
    <div class="chart-footer"><span class="chart-legend"><i></i>${metric==='scraps'?'Área bruta disponível':'Projetos cadastrados'}</span><span>Total <strong>${number(data.total,metric==='scraps'?2:0)}</strong> ${data.unit}</span></div>
    <table class="sr-only"><caption>${data.title}</caption><thead><tr><th>${metric==='scraps'?'Espessura':'Dia'}</th><th>${data.unit}</th></tr></thead><tbody>${original.values.map(p=>`<tr><td>${e(p.label)}</td><td>${number(p.value,3)}</td></tr>`).join('')}</tbody></table>`;
}

export function overviewPanels({projects,scraps,canEdit,metric='projects'}) {
  const recent=[...projects].sort((a,b)=>new Date(b.atualizadoEm)-new Date(a.atualizadoEm))[0];
  const recentDate=recent?new Date(recent.atualizadoEm):null;
  const available=scraps.filter(s=>s.status==='disponivel').length,reserved=scraps.filter(s=>s.status==='reservado').length;
  const other=scraps.length-available-reserved,ratio=scraps.length?Math.round(100*available/scraps.length):null;
  return `<div class="overview-layout"><section class="card activity-card" id="dashboard-chart" aria-label="Indicadores da oficina">${chartView(projects,scraps,metric)}</section><aside class="overview-aside" aria-label="Resumo do planejamento">
    <section class="quick-project-card"><div class="quick-card-label">${icon('layers')}<span>${recent?'Continuar planejamento':'Comece por um projeto'}</span></div>${recent?`<h2>${e(recent.nome)}</h2><p>${e(recent.cliente||'Projeto da oficina')}${recent.pedido?' · Pedido '+e(recent.pedido):''}</p><button type="button" data-open="${e(recent.id)}">${icon('folder')} Abrir projeto</button><small>Atualizado em ${recentDate&&!Number.isNaN(recentDate.valueOf())?recentDate.toLocaleDateString('pt-BR'):'data não informada'}</small>`:`<h2>Do projeto<br>ao plano de corte.</h2><p>${canEdit?'Importe as peças ou comece um planejamento manual.':'Os projetos compartilhados pela equipe aparecerão aqui.'}</p>${canEdit?`<button type="button" id="quick-project">${icon('plus')} Criar projeto</button>`:''}`}</section>
    <section class="card availability-card"><h2>Banco de sobras</h2><div class="availability-content"><div class="availability-ring" style="--availability:${ratio??0}%" role="img" aria-label="${scraps.length?available+' de '+scraps.length+' sobras cadastradas estão disponíveis':'Nenhuma sobra cadastrada'}"><div><strong>${ratio===null?'—':ratio+'%'}</strong><span>${ratio===null?'Sem registros':'disponíveis'}</span></div></div><dl><div><dt><i class="available-key"></i>Disponíveis</dt><dd>${available}</dd></div><div><dt><i class="reserved-key"></i>Reservadas</dt><dd>${reserved}</dd></div><div><dt><i class="other-key"></i>Outras situações</dt><dd>${other}</dd></div></dl></div><button type="button" id="dashboard-scraps">Consultar banco de sobras ${icon('chevron')}</button></section>
  </aside></div>`;
}
