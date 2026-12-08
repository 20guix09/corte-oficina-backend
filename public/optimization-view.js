const escape = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function optimizationSummary(plan) {
  const a=plan.analysis,s=plan.search;
  if(!s?.tentativas || !a || typeof a.precosCompletos!=='boolean')return '';
  const proof = !a.precosCompletos ? 'Existem chapas sem preço informado. Nesses materiais, a busca priorizou a quantidade de chapas. Cadastre os custos para comparar a economia em reais.' : a.menorCustoComprovado ?
    `Menor custo de compra comprovado para os materiais, sobras e preços deste cálculo: ${money(a.custoChapas)}. Isso não comprova as melhores sobras nem a melhor sequência.` :
    `Melhor custo encontrado: ${money(a.custoChapas)}. Limite inferior teórico: ${money(a.limiteInferiorCusto)}. Ainda pode haver um plano melhor; o limite não garante um encaixe executável.`;
  const c=s.comparacaoInicial;
  return `<section class="card optimization-summary no-print"><h2>Resultado da busca</h2><p>${escape(proof)}</p><p class="muted">${s.tentativas} alternativas · ${s.reorganizacoes||0} reconstruções de grupos de chapas · ${(s.tempoMs/1000).toFixed(1).replace('.',',')} s${s.interrompido?' · Busca interrompida; melhor plano completo preservado':s.limiteTempoAtingido?' · Limite de tempo atingido':''}.</p>${c?`<p>Primeiro plano completo: ${c.antes.chapasNovas} chapa(s) nova(s). Resultado: ${c.depois.chapasNovas} chapa(s). ${a.precosCompletos?`Redução de compra nesta busca: <strong>${money(Math.max(0,c.economiaCompra))}</strong>.`:''}</p>`:''}</section>`;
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
