// Só as posições e dimensões editáveis contam como alteração; seleção, zoom,
// cores e anotações do relatório não provocam uma confirmação.
const signature = board => JSON.stringify(board.pieces.map(p =>
  [p.unitId, p.x, p.y, p.w, p.h]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
export function createBoardChangeGuard() {
  const acknowledged = new Map();
  return {
    reset(boards) {
      acknowledged.clear();
      for (const board of boards) acknowledged.set(board.id, signature(board));
    },
    acknowledge(board) { acknowledged.set(board.id, signature(board)); },
    changed(board) { return Boolean(board) && acknowledged.get(board.id) !== signature(board); },
  };
}
