const escape = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function planCost(plan){
  if(!plan.metrics)return '—';
  const verified=plan.analysis?.precosCompletos ??
    (plan.boards?.length && plan.boards.every(b=>b.stock?.source==='scrap'||b.stock?.custo>0));
  return verified?money(plan.metrics.custoChapas):'Falta preço';
}
export function optimizationSummary(plan) {
  const a=plan.analysis,s=plan.search;
  if(!a||typeof a.precosCompletos!=='boolean')return '';
  const missing=(a.grupos||[]).filter(g=>!g.precosCompletos);
  const proof=!a.precosCompletos ?
    'Faltam preços para calcular a compra total. Nos materiais sem preço completo, o sistema prioriza menos chapas novas.' :
    a.menorCustoComprovado ? 'Menor custo de compra comprovado para os preços e o estoque usados. Isso não comprova as melhores sobras nem a melhor sequência.' :
    'Compra estimada com os preços deste cálculo. Pode existir uma opção mais barata.';
  const c=s?.comparacaoInicial;
  const delta=c?c.antes.chapasNovas-c.depois.chapasNovas:0;
  const status=a.minimoChapasComprovado?'Mínimo de chapas comprovado':s?.tentativas?'Melhor plano encontrado':'Plano conferido';
  const rows=(a.grupos||[]).map(g=>`<tr><td>${escape([g.material,g.acabamento,g.espessura+' mm',g.fornecedor,g.classificacao].filter(Boolean).join(' · '))}</td><td>${g.chapasNovas}</td><td>${g.sobrasUsadas}</td><td>${g.precosCompletos?money(g.custoChapas):'Falta preço'}</td></tr>`).join('');
  const comparison=c?`<p>Primeira tentativa da busca · ${c.antes.chapasNovas} novas. Plano selecionado · ${c.depois.chapasNovas} novas. <strong>${Math.abs(delta)} a ${delta<0?'mais':'menos'}${a.precosCompletos?' · '+money(c.economiaCompra)+' de economia estimada':''}</strong></p>`:'';
  const confirmed=plan.conferencia?.geometria?`<p>${plan.conferencia.unidades} peças conferidas · Medidas, posição, distância da serra e sequência de corte verificadas no sistema.</p>`:'';
  return `<section class="card optimization-summary no-print"><h2>${status}</h2>
    ${confirmed}<p>${proof}</p>${comparison}
    ${missing.length?'<p>Complete os preços em Chapas e materiais para recalcular a compra.</p>':''}
    <details><summary>Relatório de economia do pedido</summary>
    <div class="table-wrap"><table><thead><tr><th>Material</th><th>Novas</th><th>Sobras usadas</th><th>Compra prevista</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p>Compra estimada · ${planCost(plan)}. Considera apenas chapas novas. A diferença é calculada sobre a primeira tentativa desta busca, sem comparação com compras realizadas ou com o Promob.</p>
    ${s?.tentativas?`<small>${s.tentativas} tentativas · ${((s.tempoMs||0)/1000).toFixed(1).replace('.',',')} s${s.interrompido?' · Busca interrompida':s.limiteTempoAtingido?' · Tempo de busca encerrado':''}</small>`:''}
    </details></section>`;
}
export async function awaitOptimization(api,url,initial,{onProgress=()=>{},onReady=()=>{},wait=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
  if(initial.dados)return initial.dados; // Compatibilidade com servidores anteriores.
  if(!initial.tarefa)throw new Error('O servidor não confirmou o início do cálculo.');
  const jobUrl=`${url}/otimizacoes/${encodeURIComponent(initial.tarefa)}`;
  onReady(()=>api(jobUrl+'/parar','POST',{}));
  let failures=0;
  for(;;) {
    let job;
    try {job=await api(jobUrl);failures=0;}
    catch(error){if(![0,502,503,504].includes(error.status)||++failures>3)throw error;await wait(1500);continue;}
    onProgress(job.progresso||{});
    if(job.status==='erro')throw new Error(job.erro||'Não foi possível concluir a busca.');
    if(job.status==='concluido') {
      const plans=(await api(url+'/planos')).dados;
      const plan=plans.find(p=>p.id===job.planoId);
      if(!plan)throw new Error('Plano salvo. Reabra o histórico do projeto para consultá-lo.');
      return plan;
    }
    await wait(700);
  }
}
