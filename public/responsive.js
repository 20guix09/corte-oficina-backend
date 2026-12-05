// Tabelas operacionais viram cartões em contêineres estreitos. Relatórios mantêm o desenho técnico.
export function prepareResponsiveTables(root) {
  if (!root) return;
  const tables = root.matches?.('table') ? [root] : root.querySelectorAll('.table-wrap table');
  for (const table of tables) {
    if (table.matches('.sr-only') || table.closest('.cut-report,.print-only,.titanium-commands')) continue;
    const headers = [...(table.tHead?.rows || [])].at(-1)?.cells;
    if (!headers?.length || [...headers].some(h => h.colSpan !== 1)) continue;
    const labels = [...headers].map((h,i) => h.textContent.trim() || (i === headers.length-1 ? 'Ações' : 'Informação'));
    table.classList.add('responsive-table');table.setAttribute('role','table');
    table.tHead.setAttribute('role','rowgroup');
    for (const header of headers) { header.scope = 'col';header.setAttribute('role','columnheader'); }
    for (const body of table.tBodies) {
      body.setAttribute('role','rowgroup');
      for (const row of body.rows) {
        row.setAttribute('role','row');
        const cells = [...row.cells];
        if (cells.length !== labels.length || cells.some(c => c.colSpan !== 1)) {
          row.dataset.mobileEmpty = '';continue;
        }
        delete row.dataset.mobileEmpty;
        cells.forEach((cell,i) => { cell.dataset.label = labels[i];cell.setAttribute('role','cell');cell.toggleAttribute('data-cell-actions',labels[i] === 'Ações'); });
      }
    }
  }
}

// Uma atualização por quadro e descarte de respostas após sair da tela.
export function observeContentWidth(node, paint) {
  const view = node.ownerDocument.defaultView;
  let stopped = false, frame = null, width = 0, painted = 0;
  const schedule = value => {
    if (stopped || !Number.isFinite(value) || value <= 0) return;
    width = Math.round(value);
    if (width === painted || frame !== null) return;
    const draw = () => {
      frame = null;
      if (!stopped && node.isConnected && width !== painted) { painted = width;paint(width); }
    };
    if (view.requestAnimationFrame) frame = view.requestAnimationFrame(draw);
    else draw();
  };
  let observer = null, resize = null;
  if (view.ResizeObserver) {
    observer = new view.ResizeObserver(entries => {
      const entry = entries.find(e => e.target === node);
      if (entry) schedule(entry.contentRect.width);
    });
    observer.observe(node);
  } else {
    resize = () => {
      const style = view.getComputedStyle(node);
      schedule(node.clientWidth - (parseFloat(style.paddingLeft)||0) - (parseFloat(style.paddingRight)||0));
    };
    view.addEventListener('resize',resize);resize();
  }
  return () => {
    stopped = true;observer?.disconnect();
    if (resize) view.removeEventListener('resize',resize);
    if (frame !== null) view.cancelAnimationFrame?.(frame);
  };
}
