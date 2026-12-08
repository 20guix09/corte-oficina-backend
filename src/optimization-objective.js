import {useful} from './cuts.js';
// Custos são comparados em centavos. Zero significa preço ainda não informado.
export const cents = value => Math.round(Number(value || 0) * 100);
export const knownPrices = stocks => stocks.filter(s => s.source !== 'scrap').every(s => Number.isFinite(s.custo) && s.custo > 0);
export const purchaseCost = plan => plan.boards.filter(b => b.stock.source === 'material').reduce((n,b)=>n+cents(b.stock.custo),0);
// O estoque não consumido também tem valor. Subtrair a área das sobras usadas
// equivale a somar o estoque intacto (constante entre candidatos do mesmo pedido).
export const netRemnantArea = plan => plan.metrics.areaRetalhos - plan.boards
  .filter(b=>b.stock.source==='scrap').reduce((n,b)=>{const r=useful(b.stock);return n+r.w*r.h;},0);
function largestRemaining(plan,stocks) {
  const used=new Set(plan.boards.filter(b=>b.stock.source==='scrap').map(b=>b.stock.id));
  return Math.max(plan.metrics.maiorRetalho,...stocks.filter(s=>s.source==='scrap'&&!used.has(s.id))
    .map(s=>{const r=useful(s);return r.w*r.h;}));
}
export function comparePlans(a,b,costKnown=true,stocks=[]) {
  if(!b) return -1;
  const x=a.metrics,y=b.metrics;
  const hasScraps=stocks.some(s=>s.source==='scrap');
  const remaining=plan=>hasScraps?[-netRemnantArea(plan),-largestRemaining(plan,stocks)]:[-largestRemaining(plan,stocks),-netRemnantArea(plan)];
  const ax=[costKnown?purchaseCost(a):x.chapasNovas,...remaining(a),x.cortes,a.boards.length,x.chapasNovas];
  const bx=[costKnown?purchaseCost(b):y.chapasNovas,...remaining(b),y.cortes,b.boards.length,y.chapasNovas];
  for(let i=0;i<ax.length;i++) if(Math.abs(ax[i]-bx[i])>1e-6) return ax[i]-bx[i];
  return 0;
}
