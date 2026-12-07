import { pieceColor } from "./domain.js";
const cm = (n) =>
  (Number(n) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export function drawBoard(board, selected, cut, escape, options = {}) {
  const stock = board.stock,
    r = stock.refilos,
    W = stock.comprimento,
    H = stock.largura,
    dim = options.dimensions !== false,
    F = Math.max(24, W / 66),
    id = options.id || "board-svg";
  const grid = [10,25,50,100].includes(options.gridStep) ? options.gridStep : 0;
  const truncate = (s, n) =>
    String(s).length > n
      ? String(s).slice(0, Math.max(1, n - 1)) + "…"
      : String(s);
  return `<svg id="${escape(id)}" class="sheet-svg" viewBox="${dim ? "-95 -65 " + (W + 145) + " " + (H + 165) : "0 0 " + W + " " + H}" role="img" aria-label="Plano da chapa ${W} por ${H} milímetros; peças coloridas e sobras em branco">
 <rect class="stock-border" width="${W}" height="${H}" fill="#edf0f2" stroke="#536775" stroke-width="3"/>
 <rect x="${r.esquerda}" y="${r.superior}" width="${W - r.esquerda - r.direita}" height="${H - r.superior - r.inferior}" fill="#fff"/>
 ${(options.showRemnants === false ? [] : board.retalhos || []).map((q) => (q.w > 1 && q.h > 1 ? `<g class="remnant"><rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="#ffffff" stroke="#8c9ca5" stroke-width="1.3" stroke-dasharray="7 5"/>${q.w > 260 && q.h > 100 ? `<text x="${q.x + q.w / 2}" y="${q.y + q.h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="${Math.min(F * 0.8, q.h * 0.4)}" fill="#596b76">${cm(q.w)} × ${cm(q.h)}</text>` : ""}</g>` : "")).join("")}
 ${grid ? `<defs><pattern id="${escape(id)}-grid-small" width="${grid}" height="${grid}" patternUnits="userSpaceOnUse"><path d="M ${grid} 0 H 0 V ${grid}" fill="none" stroke="#adc0c7" stroke-width="0.65" vector-effect="non-scaling-stroke"/></pattern><pattern id="${escape(id)}-grid-major" width="${grid*5}" height="${grid*5}" patternUnits="userSpaceOnUse"><rect width="${grid*5}" height="${grid*5}" fill="url(#${escape(id)}-grid-small)"/><path d="M ${grid*5} 0 H 0 V ${grid*5}" fill="none" stroke="#78949f" stroke-width="0.9" vector-effect="non-scaling-stroke"/></pattern></defs><rect data-editor-grid="${grid}" pointer-events="none" x="${r.esquerda}" y="${r.superior}" width="${W-r.esquerda-r.direita}" height="${H-r.superior-r.inferior}" fill="url(#${escape(id)}-grid-major)"/>` : ""}
 ${board.pieces
   .map((p, index) => {
     const f = Math.max(5, Math.min(F, p.h / 3.8, p.w / 5)),
       left = f * 1.6,
       name = truncate(p.descricao || "Peça", Math.floor(Math.max(0, p.w - left - 12) / (f * 0.55))),
       clipId = `${id}-part-${index}`;
     return `<g><rect class="part ${p.unitId === selected ? "selected" : ""}" data-unit="${escape(p.unitId)}" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${p.color || pieceColor(p.unitId)}" stroke="#627c8c" stroke-width="1.5"/><clipPath id="${escape(clipId)}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}"/></clipPath><g clip-path="url(#${escape(clipId)})"><text class="part-code" x="${p.x + 7}" y="${p.y + f}" font-size="${f * 0.7}">${escape(p.identificacao || p.codigo || p.unitId.split(":").at(-1))}</text>${p.w > 80 && p.h > 65 ? `<text x="${p.x + left + (p.w - left - 12) / 2}" y="${p.y + p.h / 2}" text-anchor="middle" dominant-baseline="middle" font-size="${f}">${escape(name)}</text><text x="${p.x + p.w / 2}" y="${p.y + p.h - 9}" text-anchor="middle" font-size="${f * 0.88}">${cm(p.w)}</text><text transform="translate(${p.x + f * 0.85} ${p.y + p.h / 2}) rotate(-90)" text-anchor="middle" font-size="${f * 0.88}">${cm(p.h)}</text>` : ""}</g><title>${escape(p.codigo || "")} · ${escape(p.descricao || "Peça")} · ${p.w} × ${p.h} mm</title></g>`;
   })
   .join("")}
 ${cut ? `<line class="cutline" x1="${cut.eixo === "x" ? cut.posicao : cut.bloco.x}" x2="${cut.eixo === "x" ? cut.posicao : cut.bloco.x + cut.bloco.w}" y1="${cut.eixo === "y" ? cut.posicao : cut.bloco.y}" y2="${cut.eixo === "y" ? cut.posicao : cut.bloco.y + cut.bloco.h}"/>` : ""}
 ${dim ? `<g class="dimension" fill="#294b61" stroke="#294b61" stroke-width="2"><path d="M 0 ${H + 27} v 24 M ${W} ${H + 27} v 24 M 0 ${H + 39} H ${W}" fill="none"/><text x="${W / 2}" y="${H + 82}" text-anchor="middle" stroke="none" font-size="${F}">${cm(W)} cm</text><path d="M -25 0 h -24 M -25 ${H} h -24 M -37 0 V ${H}" fill="none"/><text transform="translate(-59 ${H / 2}) rotate(-90)" text-anchor="middle" stroke="none" font-size="${F}">${cm(H)} cm</text></g>` : ""}
 </svg>`;
}
export function setupDrag(svg, board, onSelect, onMove, canMove = () => true, options = {}) {
  let drag, frame=null, pending;
  const view=svg.ownerDocument.defaultView;
  const point=(event,matrix)=>new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix);
  function destination(event) {
    const p=point(event,drag.matrix);
    if(p.x===drag.start.x && p.y===drag.start.y)return {x:drag.piece.x,y:drag.piece.y};
    const x=Math.round((p.x-drag.dx)*1000)/1000,y=Math.round((p.y-drag.dy)*1000)/1000;
    const scale=Math.max(Math.hypot(drag.matrix.a||1,drag.matrix.b||0),Math.hypot(drag.matrix.c||0,drag.matrix.d||1));
    const resolved=options.resolve ? options.resolve(drag.piece,x,y,{tolerance:8*scale,snap:!event.altKey}) : {x:Math.round(x*100)/100,y:Math.round(y*100)/100};
    return resolved && canMove(drag.piece.unitId,resolved.x,resolved.y) ? resolved : null;
  }
  function preview(event) {
    const candidate=destination(event);
    if(candidate)drag.last=candidate;
    const p=drag.last;
    if(p && (p.x!==drag.piece.x || p.y!==drag.piece.y))drag.group.setAttribute("transform",`translate(${p.x-drag.piece.x} ${p.y-drag.piece.y})`);
    else drag.group.removeAttribute("transform");
    svg.style.cursor=candidate ? "grabbing" : "not-allowed";
    options.onPreview?.(p ? {...p,blocked:!candidate,unitId:drag.piece.unitId} : null);
    return candidate;
  }
  function paint() {
    frame=null;
    if(drag && pending)preview(pending);
  }
  function cancel() {
    if(frame!==null)view.cancelAnimationFrame?.(frame);
    frame=null;pending=null;svg.style.removeProperty("cursor");
  }
  svg.addEventListener("pointerdown",event=>{
    if(drag || event.button!==0 || event.isPrimary===false)return;
    const target=event.target.closest("[data-unit]");if(!target)return;
    const piece=board.pieces.find(p=>p.unitId===target.dataset.unit);if(!piece)return;
    const matrix=svg.getScreenCTM().inverse(),p=point(event,matrix);
    drag={piece,matrix,start:p,dx:p.x-piece.x,dy:p.y-piece.y,group:target.parentNode,pointerId:event.pointerId,
      last:canMove(piece.unitId,piece.x,piece.y)?{x:piece.x,y:piece.y}:null};
    svg.setPointerCapture(event.pointerId);event.preventDefault();
  });
  svg.addEventListener("pointermove",event=>{
    if(!drag || event.pointerId!==drag.pointerId)return;
    pending={clientX:event.clientX,clientY:event.clientY,altKey:event.altKey};
    if(view.requestAnimationFrame) { if(frame===null)frame=view.requestAnimationFrame(paint); }
    else paint();
  });
  svg.addEventListener("pointerup",event=>{
    if(!drag || event.pointerId!==drag.pointerId)return;
    preview(event);
    const d=drag;cancel();drag=null;d.group.removeAttribute("transform");
    options.onPreview?.(null);
    if(d.last)onMove(d.piece.unitId,d.last.x,d.last.y);
    onSelect(d.piece.unitId);
  });
  const abort=()=>{cancel();if(drag)drag.group.removeAttribute("transform");drag=null;options.onPreview?.(null);};
  svg.addEventListener("pointercancel",abort);
  svg.addEventListener("lostpointercapture",()=>{if(drag)abort();});
}
