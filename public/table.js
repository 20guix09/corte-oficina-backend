import {prepareResponsiveTables} from "./responsive.js";
// Mantém todos os registros disponíveis, com um número limitado de linhas no DOM.
export function mountTable(body, items, {row, columns, empty='Nenhum registro encontrado.', search, text=item=>JSON.stringify(item), pageSize=40, onRender=()=>{}}) {
  const doc=body.ownerDocument, pager=doc.createElement('div');
  pager.className='table-pagination';
  body.closest('.table-wrap').after(pager);
  let page=0, query='', filtered=items;
  function paint() {
    const pages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.max(0,Math.min(page,pages-1));
    const start=page*pageSize;
    body.innerHTML=filtered.slice(start,start+pageSize).map(row).join('') || `<tr><td colspan="${columns}" class="empty">${empty}</td></tr>`;
    pager.innerHTML=`<span>${filtered.length ? start+1 : 0}–${Math.min(start+pageSize,filtered.length)} de ${filtered.length} registros</span><div><button type="button" data-page="prev" ${page===0?'disabled':''} aria-label="Página anterior">Anterior</button><span>${page+1} / ${pages}</span><button type="button" data-page="next" ${page===pages-1?'disabled':''} aria-label="Próxima página">Próxima</button></div>`;
    pager.querySelector('[data-page=prev]').onclick=()=>{page--;paint();};
    pager.querySelector('[data-page=next]').onclick=()=>{page++;paint();};
    prepareResponsiveTables(body.closest(".table-wrap"));
    onRender();
  }
  function filter(value) { query=value.trim().toLocaleLowerCase('pt-BR');filtered=query?items.filter(item=>text(item).toLocaleLowerCase('pt-BR').includes(query)):items;page=0;paint(); }
  if(search)search.oninput=()=>filter(search.value);
  paint();
  return {filter};
}
