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
