// Mesma tolerância geométrica usada pelo validador de cortes do servidor.
const EPS = 1e-6;
export function placementError(board, candidate, machine, ignoreUnitId = null) {
  const k = machine?.serra, r = board.stock.refilos;
  if (!Number.isFinite(k) || k <= 0) return "Confira a espessura da serra nas regras de corte.";
  if (![candidate.x, candidate.y, candidate.w, candidate.h].every(Number.isFinite) || candidate.w <= 0 || candidate.h <= 0)
    return "Informe coordenadas e medidas válidas em milímetros.";
  if (candidate.x < r.esquerda - EPS || candidate.y < r.superior - EPS ||
      candidate.x + candidate.w > board.stock.comprimento - r.direita + EPS ||
      candidate.y + candidate.h > board.stock.largura - r.inferior + EPS)
    return "A peça precisa ficar dentro da área útil da chapa, respeitando os refilos.";
  for (const q of board.pieces) {
    if (ignoreUnitId !== null && q.unitId === ignoreUnitId) continue;
    if (!(candidate.x + candidate.w + k <= q.x + EPS || q.x + q.w + k <= candidate.x + EPS ||
          candidate.y + candidate.h + k <= q.y + EPS || q.y + q.h + k <= candidate.y + EPS))
      return `Posição bloqueada: sobreposição ou distância menor que ${k.toLocaleString("pt-BR")} mm para a serra. A peça ficou na posição anterior.`;
  }
  return null;
}

export function findFreePosition(board, shapes, machine) {
  const r = board.stock.refilos, k = machine.serra;
  const xs = [...new Set([r.esquerda, ...board.pieces.map(p => p.x + p.w + k)])].sort((a,b)=>a-b);
  const ys = [...new Set([r.superior, ...board.pieces.map(p => p.y + p.h + k)])].sort((a,b)=>a-b);
  for (const y of ys) for (const x of xs) for (const shape of shapes) {
    const candidate = { x, y, ...shape };
    if (!placementError(board, candidate, machine)) return candidate;
  }
  return null;
}

// Encaixe local, nunca uma reorganização automática do plano. A tolerância é
// convertida de pixels pelo editor e todos os candidatos passam pela mesma regra.
export function resolveDragPosition(board, piece, x, y, machine, { tolerance = 20, snap = true } = {}) {
  if (![x,y,tolerance].every(Number.isFinite)) return null;
  const r=board.stock.refilos, k=machine.serra;
  const maxX=board.stock.comprimento-r.direita-piece.w, maxY=board.stock.largura-r.inferior-piece.h;
  if(maxX<r.esquerda-EPS || maxY<r.superior-EPS) return null;
  x=Math.max(r.esquerda,Math.min(maxX,x)); y=Math.max(r.superior,Math.min(maxY,y));
  const xs=[r.esquerda,maxX,piece.x],ys=[r.superior,maxY,piece.y];
  if(snap) for(const q of board.pieces) {
    if(q.unitId===piece.unitId)continue;
    xs.push(q.x,q.x+q.w-piece.w,q.x+q.w+k,q.x-piece.w-k);
    ys.push(q.y,q.y+q.h-piece.h,q.y+q.h+k,q.y-piece.h-k);
  }
  function candidates(values,value,min,max) {
    const anchors=snap ? [...new Set(values)].filter(v=>v>=min-EPS && v<=max+EPS && Math.abs(v-value)<=Math.max(0,tolerance))
      .sort((a,b)=>Math.abs(a-value)-Math.abs(b-value)).slice(0,6).map(v=>({value:v,anchor:true})) : [];
    if(!anchors.some(a=>Math.abs(a.value-value)<EPS)) anchors.push({value,anchor:false});
    return anchors;
  }
  const choices=[];
  for(const a of candidates(xs,x,r.esquerda,maxX))for(const b of candidates(ys,y,r.superior,maxY))
    choices.push({x:a.value,y:b.value,anchors:Number(a.anchor)+Number(b.anchor),distance:Math.hypot(a.value-x,b.value-y)});
  choices.sort((a,b)=>b.anchors-a.anchors || a.distance-b.distance);
  for(const p of choices)if(!placementError(board,{...piece,x:p.x,y:p.y},machine,piece.unitId))
    return {x:p.x,y:p.y};
  return null;
}
