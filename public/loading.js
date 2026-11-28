const outline = 'M24 150V32L65 17h62c40 0 65 24 65 60s-25 60-65 60H68v42H24v-29m44-47h57c19 0 31-10 31-26s-12-26-31-26H68v52Z';
export function loadingMarkup(stage = 'Preparando seu ambiente…') {
  return `<section class="brand-loading" role="status" aria-live="polite" aria-label="Carregamento da Pontual"><div class="loader-grid" aria-hidden="true"></div><div class="loader-content"><svg class="loader-symbol" viewBox="0 0 216 196" aria-hidden="true"><path d="${outline}" pathLength="1"/></svg><div class="loader-wordmark" aria-hidden="true"><img src="/assets/pontual-logo.png" alt="" width="1568" height="334"><span class="loader-shimmer"></span></div><p data-loading-stage>${stage}</p><span class="loader-caption">PONTUAL MÓVEIS · PLANEJAMENTO DE CORTE</span></div></section>`;
}
export function showLoading(root, stage) {
  root.innerHTML = loadingMarkup(stage);
  return text => { const node = root.querySelector('[data-loading-stage]'); if (node) node.textContent = text; };
}
export function taskLoading(text) {
  const doc = window.document;
  let host = doc.querySelector('#task-loading');
  if (!host) { host = doc.createElement('div'); host.id = 'task-loading'; host.className = 'task-loading no-print'; host.setAttribute('role','status'); host.setAttribute('aria-live','polite'); doc.body.append(host); }
  const token = Symbol(); host.taskToken = token;
  host.replaceChildren();
  const mark = doc.createElement('span'), label = doc.createElement('span');
  mark.className = 'task-spinner'; mark.setAttribute('aria-hidden','true'); label.textContent = text;
  host.append(mark,label); host.hidden = false;
  return () => { if (host.taskToken === token) host.hidden = true; };
}
